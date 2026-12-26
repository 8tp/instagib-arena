// Small moves for page elements. They write the separate `translate`, `scale`
// and `rotate` properties, so they never fight an element's own transform, and
// only those and opacity: nothing here causes a layout.
import { FEEL, Spring, clamp01, ease } from './spring';
import { level } from './level';
import { hushed } from './sound';
import { run, type Stop } from './loop';

type Body = { s: Spring; x: Spring; y: Spring; r: Spring; stop: Stop | null };
const bodies = new WeakMap<HTMLElement, Body>();

function bodyOf(el: HTMLElement): Body {
  let b = bodies.get(el);
  if (!b) {
    b = { s: new Spring(1), x: new Spring(0), y: new Spring(0), r: new Spring(0), stop: null };
    bodies.set(el, b);
  }
  return b;
}

function write(el: HTMLElement, b: Body): void {
  el.style.scale = b.s.still && b.s.to === 1 ? '' : b.s.x.toFixed(4);
  const x = b.x.x;
  const y = b.y.x;
  el.style.translate = Math.abs(x) < 0.05 && Math.abs(y) < 0.05 ? '' : `${x.toFixed(2)}px ${y.toFixed(2)}px`;
  el.style.rotate = Math.abs(b.r.x) < 0.02 ? '' : `${b.r.x.toFixed(2)}deg`;
}

function wake(el: HTMLElement, b: Body): void {
  if (b.stop) return;
  b.stop = run((dt) => {
    b.s.step(dt);
    b.x.step(dt);
    b.y.step(dt);
    b.r.step(dt);
    const still = b.s.still && b.x.still && b.y.still && b.r.still;
    if (still) {
      b.s.snap(b.s.to);
      b.x.snap(b.x.to);
      b.y.snap(b.y.to);
      b.r.snap(b.r.to);
    }
    write(el, b);
    if (still || !el.isConnected) {
      b.stop = null;
      return false;
    }
  });
}

// Everything back to rest now.
export function rest(el: HTMLElement): void {
  const b = bodies.get(el);
  if (!b) return;
  b.stop?.();
  b.stop = null;
  b.s.snap(1);
  b.x.snap(0);
  b.y.snap(0);
  b.r.snap(0);
  write(el, b);
}

const calm = (): boolean => level() === 'off' || hushed();

// Takes a hit and settles: a counter catching a coin. Repeats add up.
export function bump(el: HTMLElement | null, power = 1): void {
  if (!el || calm()) return;
  const b = bodyOf(el);
  b.s.hz = FEEL.bump.hz;
  b.s.damp = FEEL.bump.damp;
  b.s.v = Math.min(9, b.s.v + 3.4 * power);
  wake(el, b);
}

// One no: side to side, once.
export function shake(el: HTMLElement | null, px = 9): void {
  if (!el || calm()) return;
  const b = bodyOf(el);
  b.x.hz = 6;
  b.x.damp = 0.26;
  b.x.snap(0);
  b.x.v = px * 55;
  wake(el, b);
}

// Something dropped onto it, or it was knocked: `x`, `y` px/s, `turn` deg/s.
export function knock(el: HTMLElement | null, k: { x?: number; y?: number; turn?: number }): void {
  if (!el || calm()) return;
  const b = bodyOf(el);
  b.x.hz = b.y.hz = b.r.hz = 4.4;
  b.x.damp = b.y.damp = b.r.damp = 0.42;
  b.x.v += k.x ?? 0;
  b.y.v += k.y ?? 0;
  b.r.v += k.turn ?? 0;
  wake(el, b);
}

// Hops up and lands: an icon that has something new.
export function hop(el: HTMLElement | null, px = 16): void {
  if (!el || calm()) return;
  const b = bodyOf(el);
  b.y.hz = 3.6;
  b.y.damp = 0.3;
  b.y.v -= px * 34;
  b.s.hz = FEEL.bump.hz;
  b.s.damp = 0.4;
  b.s.v += 1.6;
  wake(el, b);
}

// ── Entrances ───────────────────────────────────────────────────────────────
// Each is a function of k (0..1, linear), so a Timeline can own it and a skip
// lands it. At k = 1 the element carries no inline style.

const clear = (el: HTMLElement): void => {
  el.style.scale = el.style.translate = el.style.opacity = el.style.rotate = '';
};

// Drops in large and stops dead, then gives a little: words with weight.
export function landIn(el: HTMLElement, k: number, from = 1.5): void {
  if (k >= 1 || level() === 'off') return clear(el);
  const hit = 0.42; // the moment of contact
  if (k < hit) {
    const u = ease.in3(k / hit);
    el.style.scale = String(from + (1 - from) * u);
    el.style.opacity = String(clamp01((k / hit) * 1.8));
    el.style.translate = `0 ${(-14 * (1 - u)).toFixed(2)}px`;
  } else {
    // Squash: wide and low, back up, a hair over.
    const u = (k - hit) / (1 - hit);
    const q = Math.exp(-5.5 * u) * Math.cos(u * 11);
    el.style.scale = `${(1 + 0.055 * q).toFixed(4)} ${(1 - 0.12 * q).toFixed(4)}`;
    el.style.opacity = '1';
    el.style.translate = '';
  }
}
export const LAND_HIT = 0.42;

export function popIn(el: HTMLElement, k: number): void {
  if (k >= 1 || level() === 'off') return clear(el);
  el.style.scale = String(Math.max(0, ease.back(k)));
  el.style.opacity = String(clamp01(k * 4));
}

export function slideIn(el: HTMLElement, k: number, dx = -28, dy = 0): void {
  if (k >= 1 || level() === 'off') return clear(el);
  const u = 1 - ease.out5(k);
  el.style.translate = `${(dx * u).toFixed(2)}px ${(dy * u).toFixed(2)}px`;
  el.style.opacity = String(clamp01(k * 2.4));
}

export function hide(el: HTMLElement): void {
  el.style.opacity = '0';
}

export type Point = { x: number; y: number };
export type Where = Element | Point;
export function centre(w: Where): Point {
  if (!(w instanceof Element)) return w;
  const r = w.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
