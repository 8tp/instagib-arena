// ── Voice packs on Web Audio ─────────────────────────────────────────────────
// Loads the chosen pack and plays its lines for the Announcer. A line is always
// played at playbackRate 1: nothing in here may change its speed or pitch, and
// there is no browser speech synthesis behind it.
//
// Files: /sounds/voice/<pack>/pack.json + <clip>_<n>.mp3 (scripts/gen-announcers.ts).
// The compressed files (about half a MB per pack) are kept once per page and
// shared by every match; decoded audio is per match, decoded one file at a time
// off the main thread, and capped.
import { decodeSound, forgetSoundFiles, inParallel, NO_CLIPS, soundFile } from '../sfx/files';
import type { PlayingLine, VoiceOut } from './announcer';
import { ANNOUNCER_CLIPS, CORE_CLIPS, type AnnouncerClip } from './clips';
import type { AnnouncerPackId } from './packs';

/** Per clip, per variant: [seconds, ...seconds where a word ends]. */
type Manifest = { v: string; clips: Partial<Record<AnnouncerClip, number[][]>> };

const BASE = '/sounds/voice';
const PARALLEL = 4;
const DECODED_CAP = 8 * 1024 * 1024;
const DECODED_CAP_LOW = 4 * 1024 * 1024;

const manifests = new Map<AnnouncerPackId, Promise<Manifest | null>>();

function manifest(pack: AnnouncerPackId): Promise<Manifest | null> {
  if (NO_CLIPS) return Promise.resolve(null);
  let m = manifests.get(pack);
  if (!m) {
    m = fetch(`${BASE}/${pack}/pack.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null);
    manifests.set(pack, m);
    void m.then((x) => { if (!x) manifests.delete(pack); }); // offline for a moment: try again next time
  }
  return m;
}

const urlOf = (pack: AnnouncerPackId, m: Manifest, clip: AnnouncerClip, n: number) => `${BASE}/${pack}/${clip}_${n}.mp3?v=${m.v}`;

/**
 * Download a pack's match lines (first variants first). Safe to call from the
 * menu: no AudioContext, nothing decoded. Lines for modes load when first asked for.
 */
export async function downloadPack(pack: AnnouncerPackId): Promise<void> {
  const m = await manifest(pack);
  if (!m) return;
  forgetSoundFiles(`${BASE}/`, `${BASE}/${pack}/`); // only one pack is kept in memory
  const urls: string[] = [];
  for (const more of [false, true]) {
    for (const clip of CORE_CLIPS) {
      m.clips[clip]?.forEach((_, i) => { if (i > 0 === more) urls.push(urlOf(pack, m, clip, i + 1)); });
    }
  }
  await inParallel(PARALLEL, urls.map((url) => () => soundFile(url)));
}

export class WebVoiceOut implements VoiceOut {
  private pack: AnnouncerPackId;
  private man: Manifest | null = null;
  private decoded = new Map<string, AudioBuffer>(); // insertion order = least recently used first
  private decodedBytes = 0;
  private busy = new Set<string>();
  private gone = new Map<string, number>(); // url → when it failed (tried again after a while)
  private lastVariant = new Map<AnnouncerClip, number>();
  private cur: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private opened = '';
  private lowSpec = false;
  private disposed = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly dest: AudioNode,
    pack: AnnouncerPackId,
    /** A file became playable, or turned out not to exist. */
    private readonly onChange: () => void,
    /** A line of this many seconds begins (duck the rest). */
    private readonly onLine: (sec: number) => void = () => {},
  ) {
    this.pack = pack;
  }

  /** Nothing is fetched before this. `preload` also gets the match lines ready. Safe to call again. */
  load(preload = true): Promise<void> {
    const want = `${this.pack}${preload ? '+' : ''}`;
    if (this.opened === want || this.opened === `${this.pack}+`) return Promise.resolve();
    this.opened = want;
    return this.openPack(preload);
  }

  setLowSpec(on: boolean) {
    this.lowSpec = on;
  }

  /** Lines from now on come from this pack (load() it). The one being said is not touched. */
  setPack(pack: AnnouncerPackId) {
    if (pack === this.pack) return;
    this.pack = pack;
    this.opened = '';
    this.man = null;
    this.decoded.clear();
    this.decodedBytes = 0;
    this.gone.clear();
    this.lastVariant.clear();
  }

  ready(): boolean {
    return this.ctx.state === 'running';
  }

  start(clip: AnnouncerClip, volume: number): PlayingLine | 'wait' | null {
    const m = this.man;
    if (!m) return 'wait';
    const variants = m.clips[clip];
    if (!variants?.length) return null;
    const n = this.pick(clip, variants.length);
    let use = n;
    let buf = this.decoded.get(urlOf(this.pack, m, clip, n));
    if (!buf) {
      void this.decode(urlOf(this.pack, m, clip, n));
      for (let i = 1; i <= variants.length && !buf; i++) {
        buf = this.decoded.get(urlOf(this.pack, m, clip, i));
        use = i;
      }
      if (!buf) return variants.every((_, i) => this.failed(urlOf(this.pack, m, clip, i + 1))) ? null : 'wait';
    }
    this.lastVariant.set(clip, use);
    const url = urlOf(this.pack, m, clip, use);
    this.decoded.delete(url);
    this.decoded.set(url, buf); // most recently used
    const [dur, ...edges] = variants[use - 1];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.dest);
    src.start();
    this.cur = { src, g };
    src.onended = () => { if (this.cur?.src === src) this.cur = null; };
    this.onLine(dur);
    return { dur, edges };
  }

  length(clip: AnnouncerClip): number {
    return Math.max(0, ...(this.man?.clips[clip] ?? []).map(([sec]) => sec));
  }

  fade(delay: number, sec: number) {
    const c = this.cur;
    if (!c) return;
    const t = this.ctx.currentTime + delay;
    const p = c.g.gain;
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(0, t + Math.max(0.005, sec));
    try {
      c.src.stop(t + Math.max(0.005, sec) + 0.005);
    } catch {
      // already ended
    }
  }

  dispose() {
    this.disposed = true;
    this.decoded.clear();
  }

  private pick(clip: AnnouncerClip, count: number): number {
    const last = this.lastVariant.get(clip);
    const n = 1 + Math.floor(Math.random() * count);
    return n === last ? (n % count) + 1 : n;
  }

  private async openPack(preload: boolean) {
    const pack = this.pack;
    const m = await manifest(pack);
    if (this.disposed || this.pack !== pack) return;
    if (!m) this.opened = ''; // try again on the next load()
    this.man = m ?? { v: '', clips: {} };
    this.onChange();
    if (!m || !preload) return;
    void downloadPack(pack);
    // One variant of every match line, ready before it is needed.
    for (const clip of CORE_CLIPS) {
      if (this.disposed || this.pack !== pack || this.decodedBytes > this.cap * 0.8) return;
      const count = m.clips[clip]?.length ?? 0;
      if (count) await this.decode(urlOf(pack, m, clip, 1 + Math.floor(Math.random() * count)));
    }
  }

  private failed(url: string): boolean {
    const at = this.gone.get(url);
    return at !== undefined && performance.now() - at < 20_000;
  }

  private get cap(): number {
    return this.lowSpec ? DECODED_CAP_LOW : DECODED_CAP;
  }

  private async decode(url: string) {
    if (this.busy.has(url) || this.failed(url) || this.decoded.has(url)) return;
    this.busy.add(url);
    const pack = this.pack;
    try {
      const buf = await decodeSound(this.ctx, url);
      if (this.disposed || this.pack !== pack) return;
      if (!buf) {
        this.gone.set(url, performance.now());
        return;
      }
      this.decoded.set(url, buf);
      this.decodedBytes += sizeOf(buf);
      for (const [old, b] of this.decoded) {
        if (this.decodedBytes <= this.cap || old === url) break;
        this.decoded.delete(old);
        this.decodedBytes -= sizeOf(b);
      }
    } finally {
      this.busy.delete(url);
      if (!this.disposed) this.onChange();
    }
  }

  /** For tests and the console: what this pack can say right now. */
  get readyClips(): AnnouncerClip[] {
    const m = this.man;
    if (!m) return [];
    return ANNOUNCER_CLIPS.filter((c) => m.clips[c]?.some((_, i) => this.decoded.has(urlOf(this.pack, m, c, i + 1))));
  }
}

const sizeOf = (b: AudioBuffer) => b.length * b.numberOfChannels * 4;
