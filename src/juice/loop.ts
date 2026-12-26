// The one animation loop of the menus. Everything that moves outside a match
// (numbers, bars, coins, stamps, the 3D stage) is a step on this loop, so there
// is one requestAnimationFrame, it stops when nothing moves, and a test or a
// video can drive the clock by hand (setManual + advance).
//
// Time is the sum of clamped steps: a hitch slows a motion down for a moment, it
// never makes it jump. Motion is always a function of dt or of elapsed time.
import { reportFrame } from './level';

export type Step = (dt: number) => boolean | void; // false = finished
export type Stop = () => void;

const MAX_DT = 0.1; // s

const steps = new Set<Step>();
let raf = 0;
let last = 0;
let time = 0; // s
let manual = false;

function tick(dt: number): void {
  time += dt;
  // A copy: a step may start or stop others while it runs.
  for (const s of [...steps]) if (steps.has(s) && s(dt) === false) steps.delete(s);
}

function frame(now: number): void {
  raf = 0;
  const raw = (now - last) / 1000;
  last = now;
  if (raw > 0 && raw < 0.5) reportFrame(raw);
  tick(Math.min(MAX_DT, Math.max(0, raw)));
  wake();
}

function wake(): void {
  if (manual || raf || !steps.size || typeof requestAnimationFrame === 'undefined') return;
  raf = requestAnimationFrame(frame);
}

export function run(step: Step): Stop {
  if (!steps.size) last = performance.now();
  steps.add(step);
  wake();
  return () => {
    steps.delete(step);
  };
}

// Loop time in seconds.
export const now = (): number => time;

// `ms` later on the loop's own clock.
export function after(ms: number, fn: () => void): Stop {
  let left = ms / 1000;
  return run((dt) => {
    left -= dt;
    if (left > 0) return;
    fn();
    return false;
  });
}

// Videos and tests: the clock only moves when told to.
export function setManual(on: boolean): void {
  manual = on;
  if (on) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  } else {
    last = performance.now();
    wake();
  }
}
export function advance(dt: number): void {
  tick(dt);
}
export const busy = (): boolean => steps.size > 0;
