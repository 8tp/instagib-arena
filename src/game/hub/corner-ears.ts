// The sound of the corner: plays what corner-sounds.ts says for the machine you sit at, the
// hall's own music (behind a wall, inside, at a machine) and what others win. Nothing is
// fetched before it is near: the music at 15 m, a machine's sounds when somebody sits down.
import { audio, effectsLevel, menuContext } from '../audio';
import { quietMusic, musicNow } from '../../music/signals';
import type { GameId } from '../casino/rules';
import { decodeSound, inParallel, soundFile } from '../sfx/files';
import type { AABB, Vec3 } from '../types';
import { battleHits, CORNER_FILES, knows, momentOf, mood, setsOf, type BattleCue, type CornerFile, type CornerSet, type Hit, type Mood } from './corner-sounds';
import type { HubSeat } from './places';
import type { HubShown } from './protocol';

const VERSION = 1; // raise it when a file changes: it is part of the address
const urlOf = (file: CornerFile, n: number): string => (CORNER_FILES[file][0] === 'coins' ? `/sounds/sfx/${file}_${n}.mp3?v=2` : `/sounds/corner/${file}_${n}.mp3?v=${VERSION}`);

// ── Where you hear the hall from ─────────────────────────────────────────────
export type Hall = { room: AABB; shutters: readonly AABB[] }; // (of HubPlaces.casino)
export const HALL = {
  far: 15, // m from its walls: here the lot's songs begin to go…
  from: 9, // …and here they are gone, and the hall begins. Never both
  wallHz: 250, // only the bass comes through
  doorHz: 8_000,
  door: 5, // m from an opening, until that is all that comes out of it
  wall: 0.2, // of the music's volume, right behind the wall: as loud as inside, but only the bass of it
  inside: 0.126,
  seat: 0.2,
  win: { win: 8, good: 12 }, // m: how far others' wins carry. A big one: the hall's bell; a jackpot: the whole lot
} as const;
const outside = (p: Vec3, b: AABB): number => Math.hypot(Math.max(b.min.x - p.x, 0, p.x - b.max.x), Math.max(b.min.z - p.z, 0, p.z - b.max.z));
export type HallHeard = { gain: number; hz: number; songs: number }; // songs: how much is left of the lot's own
export function hallFrom(ear: Vec3, { room, shutters }: Hall, seated: boolean): HallHeard {
  const off = seated ? 0 : outside(ear, room);
  if (off === 0) return { gain: seated ? HALL.seat : HALL.inside, hz: 20_000, songs: 0 };
  const door = Math.min(1, Math.min(HALL.door, ...shutters.map((s) => outside(ear, s))) / HALL.door); // 0 in it
  return {
    gain: (HALL.inside + (HALL.wall - HALL.inside) * door) * Math.max(0, 1 - off / HALL.from),
    hz: HALL.doorHz * (HALL.wallHz / HALL.doorHz) ** door,
    songs: Math.max(0, Math.min(1, (off - HALL.from) / (HALL.far - HALL.from))),
  };
}
export function winFrom(ear: { pos: Vec3; yaw: number }, seat: Vec3, what: HubShown, inside: boolean): { gain: number; pan: number } {
  const [x, z] = [seat.x - ear.pos.x, seat.z - ear.pos.z];
  const far = Math.hypot(x, z);
  const pan = far < 0.5 ? 0 : ((x * Math.cos(ear.yaw) - z * Math.sin(ear.yaw)) / far) * 0.7;
  if (what === 'jackpot') return { gain: 1, pan };
  if (what === 'big') return { gain: inside ? 0.5 : 0, pan };
  return { gain: 0.5 * Math.max(0, 1 - far / HALL.win[what]), pan };
}

// ── The music in there ───────────────────────────────────────────────────────
type Tune = 'night-shift' | 'film-western' | 'film-monster';
const TUNES: Record<Tune, { long: number; bar: number }> = { // s; each goes round without a seam
  'night-shift': { long: 100, bar: 2.5 },
  'film-western': { long: 16 * (240 / 116), bar: 240 / 116 },
  'film-monster': { long: 33, bar: 3 },
};
const TUNE_HZ = 24_000; // it stays quiet: half the memory, and nobody hears it
const PAD = 1105 / 48_000; // what an mp3 has before its beginning, where a browser leaves that in
const BAND = 11.25; // s: the jackpot's band, to the bar line after its last chord

const TRIM = 0.49; // beside the rest of the game: a jackpot is about as loud as the winner's tune
// (0.7 of it. The browser's compressor adds 3 dB of its own to whatever goes through it.)
const PINS = 6;
const TWICE = 0.025; // s: the same thing twice in one moment is one thing

type Playing = { g: GainNode; src: AudioBufferSourceNode; file: CornerFile; ends: number; own: boolean };

export class CornerEars {
  private ctx: AudioContext | null = null;
  private bus!: GainNode; // the effects
  private hall!: GainNode; // the music, by its slider and by where you are
  private wall!: BiquadFilterNode;
  private room!: GainNode; // the music makes room for something
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly sets = new Map<CornerSet, Promise<unknown>>();
  private readonly last = new Map<CornerFile, { at: number; n: number }>();
  private readonly tunes = new Map<Tune, Promise<AudioBuffer | null>>();
  private playing: Playing[] = [];
  private reels: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private tune: { name: Tune; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private wants: Tune | null = null;
  private quietTill = 0; // no music until then
  private pot: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private mood: Mood | null = null;
  private ear: { pos: Vec3; yaw: number } | null = null;
  private heard: HallHeard = { gain: 0, hz: HALL.wallHz, songs: 1 };
  private inside = false;
  private quiet = 1;
  private unquiet: (() => void) | null = null;
  private lookedAt = 0;

  private ready(): AudioContext | null {
    const ctx = menuContext();
    if (!ctx || ctx.state !== 'running') return null;
    if (this.ctx === ctx) return ctx;
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    this.bus = ctx.createGain();
    this.bus.connect(comp).connect(ctx.destination);
    this.hall = ctx.createGain();
    this.hall.gain.value = 0;
    this.wall = ctx.createBiquadFilter();
    this.wall.type = 'lowpass';
    this.wall.Q.value = 0;
    this.wall.frequency.value = HALL.wallHz;
    this.room = ctx.createGain();
    this.wall.connect(this.room).connect(this.hall).connect(ctx.destination);
    document.addEventListener('visibilitychange', this.levels);
    return ctx;
  }

  // ── What the game says ────────────────────────────────────────────────────
  // Every frame in the Drive-in; null: you left it, or the hall is shut for you.
  step(ear: { pos: Vec3; yaw: number } | null, casino?: Hall, seats: readonly HubSeat[] = [], taken: Iterable<number> = []): void {
    this.ear = ear;
    const here = ear && casino ? hallFrom(ear.pos, casino, this.mood !== null) : null;
    if (!here || here.songs === 1) {
      if (this.heard.songs < 1) { this.heard = { ...this.heard, gain: 0, songs: 1 }; this.levels(); }
      if (!ear) this.leave();
      return;
    }
    this.inside = outside(ear!.pos, casino!.room) === 0;
    if (Math.abs(here.gain - this.heard.gain) > 0.004 || Math.abs(here.songs - this.heard.songs) > 0.1 || Math.abs(here.hz / this.heard.hz - 1) > 0.03) { this.heard = here; this.levels(); }
    const now = performance.now();
    if (now - this.lookedAt < 500) return;
    this.lookedAt = now;
    if (!this.ready()) return;
    this.levels(); // the sliders too
    if (!this.wants) this.wants = 'night-shift';
    this.follow();
    if (!this.inside) return;
    void this.load('pot'); // what one hears of others
    for (const n of taken) if (seats[n]) void this.load(`win-${seats[n].game as GameId}`);
  }

  // You sit down at a machine, or stand up.
  sit(game: GameId | null): void {
    if (this.mood?.game === game) return;
    const was = this.mood;
    this.mood = game && mood(game);
    this.stopReels();
    if (was?.show) this.wants = 'night-shift';
    if (!this.ready()) return;
    if (was?.pot) this.quietTill = Math.min(this.quietTill, this.ctx!.currentTime + BAND); // gone before the film began
    if (!game) {
      if (was) this.hit({ file: 'stand-up' });
      return this.follow();
    }
    void (async () => {
      for (const set of setsOf(game)) {
        await this.load(set);
        if (set === 'all' && this.mood?.game === game) { this.hit({ file: 'sit' }); this.hit({ file: 'wake', after: 0.35 }); }
      }
      if (setsOf(game).includes('pot')) void this.file('jackpot-band');
    })();
  }

  // A moment at your machine. Any name may come: what has no sound is silent.
  play(name: string, detail?: number): void {
    const { mood: m } = this;
    if (!m) return;
    if (import.meta.env?.DEV && !knows(m.game, name)) console.warn(`[corner] ${m.game} says '${name}': not in corner-sounds.ts`);
    const is = momentOf(m, name, detail);
    const ctx = this.ready();
    if (!ctx) return;
    if (name === 'press') this.makeWay();
    is.hits?.forEach((h) => this.hit(h));
    if (is.reels === 'run') this.runReels();
    if (is.reels === 'stand') this.stopReels();
    if (is.film !== undefined) { this.wants = is.film ? `film-${is.film}` : 'night-shift'; this.follow(is.film ? 0.02 : 1.2); }
    if (is.room) this.makeRoom(...is.room);
    if (is.hush) this.hush(ctx.currentTime + 30); // the bell says when
    if (is.pot) this.jackpot(ctx, true);
    if (is.paid) this.stopPot();
  }

  battle(cue: BattleCue, detail?: number): void {
    if (this.ready()) battleHits(cue, detail).forEach((h) => this.hit(h));
  }
  prepareBattle(): void {
    if (this.ready()) void this.load('battle');
  }

  // Somebody else won, at that seat.
  won(what: HubShown, seat: HubSeat): void {
    const ctx = this.ready();
    if (!ctx || !this.ear) return;
    const { gain, pan } = winFrom(this.ear, seat, what, this.inside);
    if (gain <= 0) return;
    if (what === 'jackpot') return this.jackpot(ctx, false, pan);
    if (what === 'big') return void this.hit({ file: 'bell', pan, db: 20 * Math.log10(gain) }, false);
    this.hit({ file: `win-${seat.game as GameId}`, take: what === 'good' ? 2 : 1, pan, db: 20 * Math.log10(gain) }, false);
  }

  // ── Files ─────────────────────────────────────────────────────────────────
  private load(set: CornerSet): Promise<unknown> {
    let p = this.sets.get(set);
    if (p) return p;
    const { ctx } = this;
    const names = (Object.keys(CORNER_FILES) as CornerFile[]).filter((f) => CORNER_FILES[f][0] === set);
    p = inParallel(2, names.flatMap((f) => Array.from({ length: CORNER_FILES[f][1] }, (_, i) => async () => {
      const buf = await decodeSound(ctx!, urlOf(f, i + 1));
      if (buf && this.sets.has(set)) this.buffers.set(`${f}_${i + 1}`, buf);
    })));
    this.sets.set(set, p);
    return p;
  }
  private file(name: string): Promise<ArrayBuffer | null> { return soundFile(`/sounds/corner/music/${name}.mp3?v=${VERSION}`); }
  private async tuneOf(name: Tune): Promise<AudioBuffer | null> {
    const bytes = await this.file(name);
    if (!bytes) { this.tunes.delete(name); return null; }
    try {
      return await new OfflineAudioContext(2, 1, TUNE_HZ).decodeAudioData(bytes.slice(0));
    } catch {
      return null;
    }
  }

  // ── Effects ───────────────────────────────────────────────────────────────
  private hit({ file, after = 0, st = 0, db = 0, pan = 0, take }: Hit, own = true): void {
    const [set, n, gain] = CORNER_FILES[file];
    if (!this.sets.has(set)) void this.load(set);
    const ctx = this.ctx!;
    const at = ctx.currentTime + after;
    const was = this.last.get(file);
    if (was && Math.abs(at - was.at) < TWICE && !take) return;
    let i = take ?? 1 + Math.floor(Math.random() * n);
    if (!take && n > 1 && i === was?.n) i = (i % n) + 1;
    const buffer = this.buffers.get(`${file}_${i}`);
    if (!buffer || effectsLevel() <= 0) return;
    this.last.set(file, { at, n: i });
    this.playing = this.playing.filter((p) => p.ends > ctx.currentTime);
    let loud = gain * 10 ** (db / 20);
    if (file === 'drop-pin') { // many balls: each a little quieter, and never more than six at once
      const pins = this.playing.filter((p) => p.file === file).length;
      if (pins >= PINS) return;
      loud *= (0.9 + 0.2 * Math.random()) / Math.sqrt(1 + pins * 0.5);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 2 ** (st / 12);
    const g = ctx.createGain();
    g.gain.value = loud;
    src.connect(g);
    this.out(g, pan);
    this.bus.gain.value = effectsLevel() * TRIM;
    src.start(at);
    this.playing.push({ g, src, file, own, ends: at + buffer.duration / src.playbackRate.value });
  }
  // Also in the middle through the panner: past it, a sound would be 3 dB louder than one at the side.
  private out(from: AudioNode, pan = 0): void {
    const p = this.ctx!.createStereoPanner();
    p.pan.value = pan;
    from.connect(p).connect(this.bus);
  }
  // The next bet: a win is over at once, a big one goes on underneath.
  private makeWay(): void {
    const t = this.ctx!.currentTime;
    for (const { g, src, file, own } of this.playing) {
      if (!own || !/^(win|big)-/.test(file)) continue;
      const big = file.startsWith('big-') || this.playing.some((p) => p.own && p.file.startsWith('big-'));
      g.gain.setTargetAtTime(big ? g.gain.value * 0.35 : 0, t, 0.03);
      if (!big) src.stop(t + 0.15);
    }
  }
  private runReels(): void {
    this.stopReels();
    const ctx = this.ctx!;
    const file = `${this.mood!.game}-run` as CornerFile;
    const buffer = this.buffers.get(`${file}_1`);
    if (!buffer || effectsLevel() <= 0) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0.1;
    src.loopEnd = buffer.duration - 0.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime + 0.08);
    g.gain.linearRampToValueAtTime(CORNER_FILES[file][2], ctx.currentTime + 0.14);
    this.out(src.connect(g));
    this.bus.gain.value = effectsLevel() * TRIM;
    src.start(ctx.currentTime + 0.08, 0.1);
    this.reels = { src, g };
  }
  private stopReels(): void {
    if (!this.reels) return;
    fadeOut(this.ctx!, this.reels, 0.05);
    this.reels = null;
  }

  // ── The jackpot ───────────────────────────────────────────────────────────
  // Yours: bell, band and coins while the number counts. Somebody else's: bell and coins, as
  // far as the lot goes; from out there the walls take the edge off.
  private jackpot(ctx: AudioContext, mine: boolean, pan = 0): void {
    const t = ctx.currentTime;
    this.hush(t + (mine ? BAND : 7.5));
    void this.load('pot').then(() => {
      this.hit({ file: 'bell', pan, db: mine ? 0 : this.inside ? -3 : -8 }, mine);
      const buffer = this.buffers.get('fountain_1');
      if (!buffer || effectsLevel() <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = 0.1;
      src.loopEnd = buffer.duration - 0.1;
      const g = ctx.createGain();
      g.gain.value = CORNER_FILES.fountain[2] * (mine ? 0.56 : this.inside ? 0.4 : 0.2);
      this.out(src.connect(g), pan);
      src.start(ctx.currentTime + 0.25);
      this.stopPot();
      this.pot = { src, g };
      src.stop(ctx.currentTime + (mine ? 8 : 6.5)); // (whoever counts may be gone)
      if (!mine) g.gain.setTargetAtTime(0, ctx.currentTime + 5, 0.5);
    });
    if (!mine) return;
    void this.file('jackpot-band').then(async (bytes) => {
      const buffer = bytes && await ctx.decodeAudioData(bytes.slice(0)).catch(() => null);
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = 0.89;
      src.connect(g).connect(this.bus);
      const late = ctx.currentTime - t; // it goes on from where it would be
      if (late < 1) src.start(0, late < 0.03 ? 0 : late);
    });
    setTimeout(() => audio.say('jackpot', { volume: 0.4 }), 1250); // over the band, not over everything
  }
  private stopPot(): void {
    if (this.pot) fadeOut(this.ctx!, this.pot, 0.25);
    this.pot = null;
  }

  // ── Music ─────────────────────────────────────────────────────────────────
  // The slider, where you are, and the lot's own songs: never both.
  private readonly levels = (): void => {
    const { ctx } = this;
    if (!ctx) return;
    const { mode, volume } = musicNow();
    const on = mode === 'all' && document.visibilityState !== 'hidden';
    const { gain, hz, songs } = this.heard;
    this.hall.gain.setTargetAtTime(on ? volume * gain : 0, ctx.currentTime, 0.15);
    this.wall.frequency.setTargetAtTime(hz, ctx.currentTime, 0.12);
    const quiet = this.tune || ctx.currentTime < this.quietTill ? Math.round(songs * 10) / 10 : 1;
    if (quiet === this.quiet) return;
    this.quiet = quiet;
    const was = this.unquiet;
    this.unquiet = quiet < 1 ? quietMusic(quiet) : null;
    was?.();
  };
  // The tune that is wanted plays, unless it has to be quiet.
  private follow(fade = 1.2): void {
    const { ctx, wants } = this;
    if (!ctx || !wants || this.tune?.name === wants || ctx.currentTime < this.quietTill || musicNow().mode !== 'all') return;
    let p = this.tunes.get(wants);
    if (!p) this.tunes.set(wants, (p = this.tuneOf(wants)));
    void p.then((buffer) => {
      if (!buffer || this.wants !== wants || this.tune?.name === wants || ctx.currentTime < this.quietTill) return;
      this.stopTune(wants === 'night-shift' ? 0.8 : 0.4);
      const { long } = TUNES[wants];
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = buffer.duration > long + 0.005 ? PAD : 0;
      src.loopEnd = src.loopStart + long;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
      src.connect(g).connect(this.wall);
      src.start(0, src.loopStart);
      this.tune = { name: wants, src, g };
      this.levels();
    });
  }
  private stopTune(seconds: number): void {
    if (this.tune) fadeOut(this.ctx!, this.tune, seconds);
    this.tune = null;
  }
  private hush(until: number): void {
    this.stopTune(0.05);
    this.quietTill = until;
    this.levels();
  }
  private makeRoom(to: number, seconds: number): void {
    const t = this.ctx!.currentTime;
    this.room.gain.cancelScheduledValues(t);
    this.room.gain.setTargetAtTime(to, t, 0.04);
    this.room.gain.setTargetAtTime(1, t + seconds, 0.5);
  }
  private leave(): void {
    if (!this.ctx || (!this.tune && !this.sets.size)) return;
    this.sit(null);
    this.stopTune(0.6);
    this.stopPot();
    this.wants = null;
    this.tunes.clear();
    this.sets.clear();
    this.buffers.clear();
    this.levels();
  }
}
const fadeOut = (ctx: AudioContext, { src, g }: { src: AudioBufferSourceNode; g: GainNode }, seconds: number): void => {
  const t = ctx.currentTime;
  g.gain.cancelScheduledValues(t);
  g.gain.setTargetAtTime(0, t, seconds / 3);
  src.stop(t + seconds * 1.6);
};

export const cornerEars = new CornerEars();
/** A moment in the window of the machine you sit at: `scene.onCue = (c) => playCorner(c.name, c.pitch)`. */
export const playCorner = (name: string, detail?: number): void => cornerEars.play(name, detail);
