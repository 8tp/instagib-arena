// How much the menus move.
//   full — everything
//   low  — a third of the particles, no trails (weak machine, or the graphics
//          setting is on low; also where a slow machine ends up by itself)
//   off  — no flight and no flash: numbers and results simply appear
//          (the system asks for less motion, "Reduce effects", or the
//          "Menu motion" switch is off)
export type Level = 'full' | 'low' | 'off';

const KEY = 'instagib-menu-motion';
let wanted = read();
let lowSpec = false;
let reduced = false;
let tired = false; // this machine couldn't keep up; stays for the visit
let system = false;

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

if (typeof matchMedia !== 'undefined') {
  const q = matchMedia('(prefers-reduced-motion: reduce)');
  system = q.matches;
  q.addEventListener?.('change', (e) => {
    system = e.matches;
  });
}

export const menuMotion = (): boolean => wanted;
export function setMenuMotion(on: boolean): void {
  wanted = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode: lasts for the visit */
  }
}

// The game's own graphics settings; call whenever they change.
export function setGraphics(g: { lowSpec?: boolean; reducedEffects?: boolean }): void {
  lowSpec = !!g.lowSpec;
  reduced = !!g.reducedEffects;
}

export function level(): Level {
  if (!wanted || system || reduced) return 'off';
  return lowSpec || tired ? 'low' : 'full';
}

// For what goes by the match's own "Reduced effects": the system's wish counts too.
export const calmly = (reducedEffects: boolean): boolean => reducedEffects || system;

// Particle budget multiplier.
export const amount = (): number => (level() === 'full' ? 1 : level() === 'low' ? 0.34 : 0);

// ── Turning itself down ─────────────────────────────────────────────────────
// 45 frames in a row averaging under 36 fps while something moves: go to low.
let sum = 0;
let n = 0;
export function reportFrame(dt: number): void {
  if (tired) return;
  sum += dt;
  if (++n < 45) return;
  if (sum / n > 1 / 36) tired = true;
  sum = 0;
  n = 0;
}
export const isTired = (): boolean => tired;
