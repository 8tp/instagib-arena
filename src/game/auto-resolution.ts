// Fewer pixels when frames run slow, for players on automatic graphics.
//
// Watches the time between drawn frames while playing. When the usual frame is
// slow it draws at the next lower resolution and looks again. Three steps in a
// row that bring nothing mean the processor is the slow part: the picture goes
// back to where it last helped and stays there. (One or two can be hidden by
// the display's refresh.) Nothing but sharpness changes.

export const STEPS = [1, 0.85, 0.7, 0.6, 0.5] as const;

const SLOW_MS = 22; // the usual frame, below about 45 fps
const WINDOW_MS = 2000;
const MIN_FRAMES = 12;
const SETTLE_MS = 500; // after a change, and when play starts
const STALL_MS = 250; // a pause, not a frame
const GAIN = 0.92;

export class AutoResolution {
  private times: number[] = [];
  private sum = 0;
  private wait = SETTLE_MS;
  private misses = 0;
  private best = Infinity; // usual frame at the last step that helped
  private kept: number; // that step
  private done = false;

  constructor(private level = 0) {
    this.kept = level;
  }

  get scale(): number {
    return STEPS[this.level];
  }

  // The step that is known to help.
  get settled(): number {
    return this.kept;
  }

  // One drawn frame, `ms` after the one before; `capMs` is the player's own
  // frame limit (0: none). True when `scale` changed.
  frame(ms: number, capMs = 0): boolean {
    if (this.done) return false;
    if (ms > STALL_MS) {
      this.clear();
      return false;
    }
    if (this.wait > 0) {
      this.wait -= ms;
      return false;
    }
    this.times.push(ms);
    this.sum += ms;
    if (this.sum < WINDOW_MS || this.times.length < MIN_FRAMES) return false;
    const usual = this.times.sort((a, b) => a - b)[this.times.length >> 1];
    this.clear();
    return this.judge(usual, Math.max(SLOW_MS, capMs * 1.3));
  }

  private judge(usual: number, slow: number): boolean {
    const from = this.level;
    if (usual < this.best * GAIN || this.best === Infinity) {
      this.best = usual;
      this.kept = this.level;
      this.misses = 0;
    } else if (this.level > this.kept) this.misses++;
    if (usual > slow) {
      const last = this.level === STEPS.length - 1;
      if (this.misses >= 3 || (last && this.misses > 0)) {
        this.level = this.kept;
        this.done = true;
      } else if (!last) this.level++;
    } else if (this.level > this.kept) this.kept = this.level;
    if (this.level !== from) this.wait = SETTLE_MS;
    return this.level !== from;
  }

  private clear() {
    this.times = [];
    this.sum = 0;
  }
}

// The step a machine settled on is where its next match starts, for a while:
// it may only have been busy.
const KEY = 'instagib-auto-res';
const KEEP_MS = 3 * 24 * 3600 * 1000;

export function recallStep(now = Date.now()): number {
  try {
    const { step, at } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { step?: number; at?: number };
    if (typeof step === 'number' && step in STEPS && typeof at === 'number' && now - at < KEEP_MS) return step;
  } catch {
    // storage blocked or damaged: start sharp
  }
  return 0;
}

export function rememberStep(step: number, now = Date.now()): void {
  try {
    if (step > 0) localStorage.setItem(KEY, JSON.stringify({ step, at: now }));
    else localStorage.removeItem(KEY);
  } catch {
    // starts sharp next time
  }
}
