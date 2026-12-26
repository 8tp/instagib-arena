// ── The announcer: one voice, one line at a time ─────────────────────────────
//
// Decides WHAT is said and WHEN. It never touches audio itself: a VoiceOut plays
// the line (voice-out.ts, or a fake in tests/announcer.test.ts), a Clock tells
// the time. The rules, in the order they matter:
//
//  1. Lines never overlap and are never cut hard. A line that has started is
//     finished, or faded over FADE_SEC where a word ends.
//  2. Lines asked for in the same moment (one rail, two kills, three medals) are
//     compared before anything is said.
//  3. While they wait, a higher multi-kill replaces a lower one: a fast chain
//     says "Double kill … Quad kill", never a backlog.
//  4. Old news is dropped (LATE_SEC). Match point, victory and defeat always get
//     through: they fade out whatever is talking.
//  5. `onShow` fires once per request, together with the voice, so the banner and
//     the voice land on the same frame. If the voice has to wait longer than
//     SHOW_WAIT_SEC (or can't speak at all) it fires without it.

import { CLIP_RULES, LATE_SEC, MUST_LATE_SEC, type AnnouncerClip, type ClipRule } from './clips';

/** An early ending: this long, starting where a word ends. */
export const FADE_SEC = 0.06;
/** Silence between two lines. */
export const GAP_SEC = 0.05;
/** A line this young can still be swapped for a better one: nothing was heard yet. */
export const SWAP_SEC = 0.05;
/** Longest a banner waits for its voice. */
export const SHOW_WAIT_SEC = 0.35;
/** A lower multi-kill with less than this left is simply allowed to finish. */
const FINISH_SEC = 0.45;
const PATIENT_SEC = 10;

export type PlayingLine = {
  /** Length in seconds. */
  dur: number;
  /** Seconds into the line where a word ends. */
  edges: readonly number[];
};

export interface VoiceOut {
  /** False while the audio device is asleep: nothing may be started then. */
  ready(): boolean;
  /**
   * Start a line now, at natural speed and pitch. 'wait' = its file is still on
   * the way (call `Announcer.kick()` when it arrives), null = there is no such line.
   */
  start(clip: AnnouncerClip, volume: number): PlayingLine | 'wait' | null;
  /** How long the longest take of a line is, once that is known (for `SayOptions.within`). */
  length?(clip: AnnouncerClip): number;
  /** Fade the current line to silence over `sec`, starting `delay` seconds from now. */
  fade(delay: number, sec: number): void;
}

export interface Clock {
  /** Seconds. */
  now(): number;
  after(sec: number, fn: () => void): () => void;
  /** Run once the current event is over (all kills of one shot are in by then). */
  soon(fn: () => void): void;
}

export type SayOptions = {
  volume?: number;
  /** See rule 5. `voiced` is false when it fires without the voice. */
  onShow?: (voiced: boolean) => void;
  /** Only ever show together with the voice (a second medal of the same kill). */
  showOnlyVoiced?: boolean;
  /** Worth waiting for: the play button in Settings, whose pack still has to download. */
  patient?: boolean;
  /**
   * It has to be over this many seconds from now. It follows the line being said if there is
   * time for both, else that one is faded at once; without time for itself it is dropped.
   */
  within?: number;
};

type Line = { clip: AnnouncerClip; at: number; seq: number; volume: number; show: ((voiced: boolean) => void) | null; onlyVoiced: boolean; limit: number; by: number };
type Speaking = { clip: AnnouncerClip; from: number; until: number; edges: readonly number[]; fading: boolean };

export class Announcer {
  private waiting: Line[] = [];
  private speaking: Speaking | null = null;
  private seq = 0;
  private enabled = true;
  private pumpDue = false;
  private cancelTimer: (() => void) | null = null;
  private disposed = false;

  constructor(private readonly out: VoiceOut, private readonly clock: Clock) {}

  /** What is being said, if anything (tests, captions). */
  get current(): AnnouncerClip | null {
    return this.speaking && this.clock.now() < this.speaking.until ? this.speaking.clip : null;
  }

  /** Seconds left of what is being said. */
  get left(): number {
    return this.speaking ? Math.max(0, this.speaking.until - this.clock.now()) : 0;
  }

  /** Ask for a line. False when the announcer is off: nothing will be said. */
  say(clip: AnnouncerClip, opts: SayOptions = {}): boolean {
    if (!this.enabled || this.disposed) {
      const show = opts.showOnlyVoiced ? undefined : opts.onShow;
      if (show) this.clock.soon(() => show(false)); // never inside the caller, voiced or not
      return false;
    }
    const rule = CLIP_RULES[clip];
    // What this makes pointless never gets said, nor shows its banner.
    this.waiting = this.waiting.filter((l) => !replaces(rule, clip, l.clip));
    this.waiting.push({
      clip,
      at: this.clock.now(),
      seq: this.seq++,
      volume: opts.volume ?? 1,
      show: opts.onShow ?? null,
      onlyVoiced: opts.showOnlyVoiced ?? false,
      limit: opts.patient ? PATIENT_SEC : rule.must ? MUST_LATE_SEC : (rule.late ?? LATE_SEC),
      by: this.clock.now() + (opts.within ?? Infinity),
    });
    this.pumpSoon();
    return true;
  }

  /** Something changed outside (a file arrived, the audio device woke up). */
  kick() {
    this.pumpSoon();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.hush();
  }

  /** Stop talking (softly) and forget what was waiting. */
  hush() {
    const now = this.clock.now();
    if (this.speaking && now < this.speaking.until) {
      this.out.fade(0, FADE_SEC);
      this.speaking = { ...this.speaking, until: now + FADE_SEC, fading: true };
    }
    const waiting = this.waiting;
    this.waiting = [];
    for (const l of waiting) this.show(l, false);
    this.schedule(now);
  }

  dispose() {
    this.disposed = true;
    this.waiting = [];
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  // ── Queue ──────────────────────────────────────────────────────────────────

  private pumpSoon() {
    if (this.pumpDue) return;
    this.pumpDue = true;
    this.clock.soon(() => {
      this.pumpDue = false;
      this.pump();
    });
  }

  private pump() {
    if (this.disposed) return;
    const now = this.clock.now();
    if (this.speaking && now >= this.speaking.until + GAP_SEC - 1e-4) {
      // Normally it has just ended. If the device fell asleep mid-line, its rest
      // would come out when it wakes: end it for good.
      this.out.fade(0, 0);
      this.speaking = null;
    }
    this.dropStale(now);
    const awake = this.out.ready();
    let next = this.best();
    if (awake && !this.speaking) {
      while (next && !this.speaking) {
        const started = this.out.start(next.clip, next.volume);
        if (started === 'wait') {
          // Its file isn't here yet; let a line that is ready go first.
          const other = this.startAnyReady(next);
          if (!other) break;
          return this.begin(other.line, other.playing, now);
        }
        this.waiting.splice(this.waiting.indexOf(next), 1);
        if (started) return this.begin(next, started, now);
        this.show(next, false); // no such line in this pack: the banner and the sting stand alone
        next = this.best();
      }
    } else if (awake && next && this.speaking) {
      this.maybeInterrupt(this.speaking, next, now);
    }
    this.schedule(now);
  }

  private startAnyReady(except: Line): { line: Line; playing: PlayingLine } | null {
    for (const l of [...this.waiting].sort(byRank)) {
      if (l === except) continue;
      const r = this.out.start(l.clip, l.volume);
      if (r && r !== 'wait') {
        this.waiting.splice(this.waiting.indexOf(l), 1);
        return { line: l, playing: r };
      }
    }
    return null;
  }

  private begin(line: Line, playing: PlayingLine, now: number) {
    this.speaking = { clip: line.clip, from: now, until: now + playing.dur, edges: playing.edges, fading: false };
    this.show(line, true);
    this.schedule(now);
  }

  /** Should the line being said make room for `next`, and where? */
  private maybeInterrupt(cur: Speaking, next: Line, now: number) {
    if (cur.fading) return;
    if (next.by < Infinity) {
      if (cur.until + GAP_SEC + this.lengthOf(next) <= next.by) return;
      this.out.fade(0, FADE_SEC);
      cur.until = now + FADE_SEC - GAP_SEC; // the fade is the pause
      cur.fading = true;
      return;
    }
    const a = CLIP_RULES[cur.clip];
    const b = CLIP_RULES[next.clip];
    if (b.rank <= a.rank) return;
    if (now - cur.from < SWAP_SEC) {
      this.out.fade(0, 0.02);
      cur.until = now + 0.02 - GAP_SEC; // nothing was heard, so no pause either
      cur.fading = true;
      return;
    }
    const left = cur.until - now;
    const wouldBeLate = cur.until + GAP_SEC - next.at > next.limit;
    const ladder = a.group === 'multi' && b.group === 'multi';
    if (!wouldBeLate && !((b.must || ladder) && left > FINISH_SEC)) return;
    // The next word end that saves anything; without one it is allowed to finish.
    const edge = cur.edges.map((e) => cur.from + e).find((t) => t >= now && t + FADE_SEC < cur.until - 0.1);
    if (edge === undefined) return;
    this.out.fade(edge - now, FADE_SEC);
    cur.until = edge + FADE_SEC;
    cur.fading = true;
  }

  private dropStale(now: number) {
    // Earliest a waiting line could be heard. A `must` line may still cut in, so
    // it is only judged by the time that has really passed.
    const free = this.speaking ? this.speaking.until + GAP_SEC : now;
    const cur = this.speaking ? CLIP_RULES[this.speaking.clip] : null;
    this.waiting = this.waiting.filter((l) => {
      if (l.by < Infinity) {
        const first = !this.speaking || this.speaking.fading ? free : Math.min(free, now + FADE_SEC);
        if (first + this.lengthOf(l) <= l.by + 1e-6) return true;
        this.show(l, false);
        return false;
      }
      const r = CLIP_RULES[l.clip];
      const outranks = cur !== null && r.rank > cur.rank && !this.speaking!.fading;
      const start = r.must || outranks ? now : free;
      if (start - l.at <= l.limit + 1e-6) return true;
      this.show(l, false);
      return false;
    });
  }

  private lengthOf(l: Line): number {
    return this.out.length?.(l.clip) ?? 0;
  }

  private best(): Line | undefined {
    return [...this.waiting].sort(byRank)[0];
  }

  private show(l: Line, voiced: boolean) {
    const fn = l.show;
    if (!fn || (l.onlyVoiced && !voiced)) return;
    l.show = null;
    fn(voiced);
  }

  /** One timer for whatever comes first: the voice is free, a banner is due, a line goes stale. */
  private schedule(now: number) {
    this.cancelTimer?.();
    this.cancelTimer = null;
    let at = Infinity;
    if (this.speaking) at = this.speaking.until + GAP_SEC;
    for (const l of this.waiting) {
      if (l.show && !l.onlyVoiced) {
        const due = l.at + SHOW_WAIT_SEC;
        if (due <= now) this.show(l, false);
        else at = Math.min(at, due);
      }
      const stale = (l.by < Infinity ? l.by - this.lengthOf(l) : l.at + l.limit) + 0.001;
      if (stale > now) at = Math.min(at, stale);
    }
    if (at === Infinity) return;
    this.cancelTimer = this.clock.after(Math.max(0, at - now), () => {
      this.cancelTimer = null;
      this.pump();
    });
  }
}

/** Does asking for `clip` make the waiting line `old` pointless? */
function replaces(rule: ClipRule, clip: AnnouncerClip, old: AnnouncerClip): boolean {
  const r = CLIP_RULES[old];
  if (old === clip) return true;
  switch (rule.group) {
    case 'result': return true; // the match is over
    case 'objective': return r.group === 'objective'; // where the hill is NOW
    case 'multi':
    case 'streak':
    case 'flair': return r.group === rule.group && r.rank <= rule.rank;
    default: return false;
  }
}

function byRank(a: Line, b: Line): number {
  return CLIP_RULES[b.clip].rank - CLIP_RULES[a.clip].rank || a.seq - b.seq;
}

/** The browser's clock. Timers in a hidden tab run late; stale lines are dropped, never crammed in. */
export const realClock: Clock = {
  now: () => performance.now() / 1000,
  after: (sec, fn) => {
    const id = setTimeout(fn, sec * 1000);
    return () => clearTimeout(id);
  },
  soon: (fn) => queueMicrotask(fn),
};
