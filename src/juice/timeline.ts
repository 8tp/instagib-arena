// A sequence that can be skipped at any moment and always ends in the same
// state: skip() runs every tween to its end and every event that hasn't happened
// yet, in order, silently (no sound, no particles). A tab that goes to the
// background skips too, so the numbers are right when the player comes back.
import { run, type Stop } from './loop';
import { clamp01, ease, type Ease } from './spring';
import { hush } from './sound';

type Item = { t: number; dur: number; fn: (k: number) => void; ease: Ease; done: boolean };

const live = new Set<Timeline>();
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) for (const t of [...live]) if (t.skipsWhenHidden) t.skip();
  });
}

export class Timeline {
  skipsWhenHidden = true;
  private items: Item[] = [];
  private t = 0;
  private stop: Stop | null = null;
  private ended = false;
  private resolve: () => void = () => {};
  readonly done: Promise<void> = new Promise((r) => (this.resolve = r));

  // `t` and `dur` in seconds from the start (or from now, once playing: use `t()`).
  at(t: number, fn: () => void): this {
    this.items.push({ t, dur: 0, fn, ease: ease.linear, done: false });
    return this;
  }
  tween(t: number, dur: number, fn: (k: number) => void, e: Ease = ease.out3): this {
    this.items.push({ t, dur, fn, ease: e, done: false });
    return this;
  }
  get time(): number {
    return this.t;
  }
  get length(): number {
    return this.items.reduce((m, i) => Math.max(m, i.t + i.dur), 0);
  }
  get finished(): boolean {
    return this.ended;
  }

  play(): this {
    if (this.ended || this.stop) return this;
    live.add(this);
    this.advance(0);
    if (!this.ended) this.stop = run((dt) => this.advance(dt));
    return this;
  }

  private advance(dt: number): boolean {
    this.t += dt;
    // Events added by events are picked up in the same pass.
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.done || this.t < it.t || this.ended) continue;
      const k = it.dur > 0 ? clamp01((this.t - it.t) / it.dur) : 1;
      if (k >= 1) it.done = true;
      it.fn(it.ease(k));
    }
    if (this.ended) return false;
    if (this.items.every((i) => i.done)) this.finish();
    return !this.ended;
  }

  skip(): void {
    if (this.ended) return;
    hush(() => {
      for (let guard = 0; guard < 1000; guard++) {
        const next = this.items.filter((i) => !i.done).sort((a, b) => a.t + a.dur - (b.t + b.dur))[0];
        if (!next) break;
        next.done = true;
        this.t = Math.max(this.t, next.t + next.dur);
        next.fn(1);
      }
    });
    this.finish();
  }

  // Drop it where it stands (the screen is gone).
  cancel(): void {
    this.items = [];
    this.finish();
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    live.delete(this);
    this.stop?.();
    this.stop = null;
    this.resolve();
  }
}

// One tween outside a sequence.
export function tween(ms: number, fn: (k: number) => void, e: Ease = ease.out3): Timeline {
  return new Timeline().tween(0, ms / 1000, fn, e).play();
}
