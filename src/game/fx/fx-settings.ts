// Device-level FX flags shared by every cosmetic effect that isn't driven
// through EffectsManager.setQuality(): the gib/death animations (gibs.ts),
// the worn unusuals (fx/unusuals.ts). The Game sets them through
// setCharacterFxQuality() (gibs.ts), which writes here.
//
//   reduced — accessibility "reduced effects": calmer, shorter, no flicker
//             or strobing (storm lightning, plasma crackle, derez blinking).
//   low     — low-spec tier: fewer particles, cheaper update rates.

import { holdsFractions } from '../fractions';

export const fxFlags = { reduced: false, low: false };

// How strong the shot, the hit and the kill are drawn. 1 = as designed. The settings
// page writes here, every effect reads here when it starts. Only looks: nobody sees
// more of an enemy with any of them.
export const fxLevels = {
  beamWidth: 1, // your own beam: 0.5 … 1.5
  beamGlow: 1, // your own beam: 0.4 … 1
  beamTime: 1, // how long your own beam stays: 0.5 … 1.5
  others: 1, // everybody else's beams and wall hits: 0.5 = less
  kills: 1, // sparks, parts and paint of a kill: 0.5 = less
  push: 1, // the push of the view with your shot: 0 = none
};

// Recent deaths: every body that bursts (GibBurst.start) records where it
// actually is on screen (feet + 0.9 m — the kill-burst convention) and its
// colour. A kill burst requested WITHOUT a victim tint resolves one frame
// later against this list, so it explodes in the victim's colour and lines
// up with the rendered (interpolation-delayed) body rather than the server
// position. Fixed ring buffer — no allocation.
type Death = { x: number; y: number; z: number; r: number; g: number; b: number; t: number };
const DEATHS: Death[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, t: -1e9 }));
let deathHead = 0;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function noteDeath(x: number, y: number, z: number, r: number, g: number, b: number): void {
  const d = DEATHS[deathHead];
  d.x = x; d.y = y; d.z = z;
  d.r = r; d.g = g; d.b = b;
  d.t = now();
  deathHead = (deathHead + 1) % DEATHS.length;
}

// The nearest death within `maxDist` metres of (x, y, z) in the last `maxAgeMs`.
export function findDeath(x: number, y: number, z: number, maxDist: number, maxAgeMs: number): Readonly<Death> | null {
  const t = now();
  let best: Death | null = null;
  let bestD = maxDist * maxDist;
  for (const d of DEATHS) {
    if (t - d.t > maxAgeMs) continue;
    const dx = d.x - x, dy = d.y - y, dz = d.z - z;
    const q = dx * dx + dy * dy + dz * dz;
    if (q <= bestD) { bestD = q; best = d; }
  }
  return best;
}

// The last shots, as drawn. A body that bursts looks here for the one that struck it:
// which way it flies apart, and where it was hit.
type Shot = { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; len: number; t: number };
const SHOTS: Shot[] = Array.from({ length: 16 }, () => ({ ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1, len: 0, t: -1e9 }));
let shotHead = 0;

type P3 = { x: number; y: number; z: number };
export function noteShot(from: P3, to: P3): void {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-3) return;
  const s = SHOTS[shotHead];
  s.ox = from.x; s.oy = from.y; s.oz = from.z;
  s.dx = dx / len; s.dy = dy / len; s.dz = dz / len;
  s.len = len;
  s.t = now();
  shotHead = (shotHead + 1) % SHOTS.length;
}

export type Struck = { dx: number; dy: number; dz: number; x: number; y: number; z: number; far: number };
// The shot that struck the body centred on (x, y, z), which is the closest one to it
// lately, written into `out`: its direction, the point nearest the body (kept inside it)
// and how far it had come.
// False = none did. (A body is drawn a little behind the server: hence the reach.)
export function shotThrough(x: number, y: number, z: number, out: Struck, maxAgeMs = 700, reach = 2.2): boolean {
  const t = now();
  let best = Infinity;
  for (const s of SHOTS) {
    if (t - s.t > maxAgeMs) continue;
    const along = Math.max(0, Math.min(s.len, (x - s.ox) * s.dx + (y - s.oy) * s.dy + (z - s.oz) * s.dz));
    const px = s.ox + s.dx * along, py = s.oy + s.dy * along, pz = s.oz + s.dz * along;
    const off = Math.hypot(px - x, (py - y) * 0.8, pz - z);
    const score = off + (t - s.t) / maxAgeMs; // of two as close, the later one
    if (along < 0.2 || off > reach || score > best) continue;
    best = score;
    out.dx = s.dx; out.dy = s.dy; out.dz = s.dz;
    out.x = x + Math.max(-0.2, Math.min(0.2, px - x));
    out.y = y + Math.max(-0.8, Math.min(0.85, py - y));
    out.z = z + Math.max(-0.2, Math.min(0.2, pz - z));
    out.far = along;
  }
  return best < Infinity;
}

// The last kills as they were counted: whether it was the head.
const KILLS = Array.from({ length: 8 }, () => holdsFractions({ x: 0, y: 0, z: 0, head: false, step: 0, t: -1e9 }, ['x', 'y', 'z', 't']));
let killHead = 0;
export function noteKill(x: number, y: number, z: number, head: boolean): void {
  const k = KILLS[killHead];
  k.x = x; k.y = y; k.z = z;
  k.head = head;
  k.step = 0;
  k.t = now();
  killHead = (killHead + 1) % KILLS.length;
}
// The head, the body, or null when the kill isn't known (yet).
export function killedByHead(x: number, y: number, z: number, maxAgeMs = 250): boolean | null {
  const t = now();
  let best = -1e9;
  let head: boolean | null = null;
  for (const k of KILLS) {
    if (t - k.t > maxAgeMs || k.t <= best || Math.hypot(k.x - x, k.y - y, k.z - z) > 3) continue;
    best = k.t;
    head = k.head;
  }
  return head;
}

// How much more than a plain kill your last one was: 0 … 3 (first blood, a chain, a
// streak). Known a moment after the kill itself, before anything of it is drawn.
export function gradeKill(step: number): void {
  const k = KILLS[(killHead + KILLS.length - 1) % KILLS.length];
  if (now() - k.t < 250) k.step = step;
}
export function killStep(x: number, y: number, z: number, maxAgeMs = 250): number {
  const t = now();
  let step = 0;
  for (const k of KILLS) if (t - k.t < maxAgeMs && Math.hypot(k.x - x, k.y - y, k.z - z) < 1.5) step = Math.max(step, k.step);
  return step;
}

// How large a kill is drawn: the further away, the larger, so that at 20 m it is still
// two and a half robots high. From 17 m on it takes another third, to stand out round the
// hit marker. (On screen it is never larger than at 8 m.)
export function killScale(x: number, y: number, z: number): number {
  if (!viewPos.set) return 1;
  const far = Math.hypot(x - viewPos.x, y - viewPos.y, z - viewPos.z);
  const t = Math.max(0, Math.min(1, (far - 17) / 7));
  return Math.max(0.8, Math.min(2.3, 0.63 + far * 0.047)) * (1 + 0.33 * t * t * (3 - 2 * t));
}

// The map being played, as far as effects care (fx/surfaces.ts fills it in; pages that
// show a robot without a map leave it empty, and load nothing for it).
export type Meets = { x: number; y: number; z: number; nx: number; ny: number; nz: number; far: number; box: { min: P3; max: P3 } };
export const fxWorld: { ray: ((o: P3, d: P3, max: number) => Meets | null) | null; light: () => number } = { ray: null, light: () => 0.7 };

// Where the viewer was when a combatant was last drawn (character.ts sets
// it). Far kills and wall hits are drawn larger by it.
export const viewPos = { x: 0, y: 0, z: 0, set: false };

// Finisher timing shared by the death animation (gibs.ts) and the burst
// (effects.ts) so their beats line up without a callback between them.
export const FINISHER_TIMING = {
  // Singularity: everything spirals into the point, then comes back out.
  singularityPop: 0.17,
  // Overload: bolts jump off the armor, then it bursts.
  overloadBlast: 0.12,
} as const;
