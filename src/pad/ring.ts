// The frame around where you are, as one thing that travels from button to button. It
// follows what it is around, whatever that does: scrolls, drops, grows.
import { level } from '../juice/level';

const TRAVEL = 0.13; // s
const out = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2; // a little too far, and back
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export class Ring {
  readonly el = document.createElement('i');
  private around: Element | null = null;
  private from = { x: 0, y: 0, w: 0, h: 0 };
  private now = { x: 0, y: 0, w: 0, h: 0 };
  private t = 1;
  private room = -1; // a slider's row: px of it over and under what is in it (-1: something else)

  constructor() {
    this.el.className = 'pad-ring';
    this.el.hidden = true;
  }

  to(el: Element | null): void {
    if (el === this.around) return;
    const was = this.around !== null;
    this.around = el;
    if (!el) return;
    this.from = { ...this.now };
    this.t = was && level() !== 'off' ? 0 : 1;
    const r = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const { width, height, top, bottom } = el.getBoundingClientRect();
    const kids = el.matches('.k-slide') ? [...el.children].map((c) => c.getBoundingClientRect()) : [];
    this.room = kids.length ? Math.max(0, Math.min(...kids.map((c) => Math.min(c.top - top, bottom - c.bottom)))) : -1;
    this.el.style.setProperty('--r', `${Math.min(r, width / 2, height / 2) + 3}px`);
  }

  step(dt: number, u: number): void {
    const { around, el } = this;
    const box = around?.isConnected ? around.getBoundingClientRect() : null;
    el.hidden = !box || box.width === 0 || around!.matches('[data-pad=sticks]'); // that one shows it itself
    if (!box || !around) return;
    this.t = Math.min(1, this.t + dt / TRAVEL);
    const k = out(this.t);
    // A slab's lip belongs to it; it is gone while the slab is down.
    const slab = around.classList.contains('k-slab') && !around.matches('.is-down, :active');
    const lip = slab ? (around.classList.contains('k-s') ? 5 : 7) * u : 0;
    const gap = 3 * u;
    // Rows of sliders lie close: around all of one, the frame would lie on the next one's name.
    const row = this.room >= 0;
    const tall = row ? gap - Math.min(this.room, 8 * u) : gap;
    const n = this.now;
    n.x = mix(this.from.x, box.left - gap, k);
    n.y = mix(this.from.y, box.top - tall, k);
    n.w = mix(this.from.w, box.width + 2 * gap, k);
    n.h = mix(this.from.h, box.height + lip + 2 * tall - (row ? 5 * u : 0), k);
    el.style.transform = `translate(${n.x.toFixed(1)}px, ${n.y.toFixed(1)}px)`;
    el.style.width = `${n.w.toFixed(1)}px`;
    el.style.height = `${n.h.toFixed(1)}px`;
  }
}
