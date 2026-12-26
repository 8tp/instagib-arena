// A number that runs to its value. The text is only written when it changes, and
// the last text is always the exact value it was given.
import { level } from './level';
import { hushed } from './sound';
import { run, type Stop } from './loop';
import { ease } from './spring';

const plain = (n: number): string => n.toLocaleString('en-US');

export class Rolling {
  shown: number;
  to: number;
  private stop: Stop | null = null;
  constructor(
    readonly el: HTMLElement,
    value: number,
    private readonly format: (n: number) => string = plain,
  ) {
    this.shown = this.to = value;
    this.write(value);
  }

  private last = '';
  private write(v: number): void {
    this.shown = v;
    const t = this.format(Math.round(v));
    if (t !== this.last) this.el.textContent = this.last = t;
  }

  set(v: number): void {
    this.stop?.();
    this.stop = null;
    this.to = v;
    this.write(v);
  }

  // Run there over `ms`; a new target while running just bends the run.
  run(v: number, ms = 420, tick?: (shown: number) => void): void {
    this.stop?.();
    this.stop = null;
    this.to = v;
    if (level() === 'off' || hushed() || ms <= 0 || v === this.shown) return this.write(v);
    const from = this.shown;
    let t = 0;
    let lastInt = Math.round(from);
    this.stop = run((dt) => {
      t += dt * 1000;
      const k = Math.min(1, t / ms);
      this.write(k >= 1 ? v : from + (v - from) * ease.out(k));
      const i = Math.round(this.shown);
      if (i !== lastInt) tick?.((lastInt = i));
      if (k >= 1) {
        this.stop = null;
        return false;
      }
    });
  }

  finish(): void {
    this.set(this.to);
  }
}
