import * as THREE from 'three';
import type { FxContext } from '../fx-pool';
import type { RailCut } from '../cosmetics';
import type { AABB } from '../types';
import { across, bouncing, floorUnder, INK, pow, rnd, some, TAU, thrown, u, v, WHITE } from './cuts';
import { behindBeams } from '../world/flat-sets';
import { fxFlags, fxLevels, fxWorld, viewPos } from './fx-settings';
import type { Surface, Stuff } from './surfaces';

// ─────────────────────────────────────────────────────────────────────────
// The half second round a shot, as one thing: what leaves the muzzle, what comes off the
// wall or out of the water. (What comes off a robot: finishers.ts.)
//
// Fairness (design/refs/quake-direction.md): whatever is bright or covers the aim
// point is gone in 80 ms; dust is thin, small and short; parts and paint are lower
// than an enemy's own colors. Far away things are drawn a little larger so there is
// still something to see, never larger on screen than the same thing at 14 m.
// ─────────────────────────────────────────────────────────────────────────

const n = new THREE.Vector3(), d = new THREE.Vector3(), to = new THREE.Vector3();
const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color(), cD = new THREE.Color(), cP = new THREE.Color();

// What comes off a wall is drawn larger than it would be: a miss has to be felt too.
const wallScale = (x: number, y: number, z: number): number =>
  viewPos.set ? Math.min(2.6, 1.05 + Math.hypot(x - viewPos.x, y - viewPos.y, z - viewPos.z) / 15) : 1.5;

// What stands out against a wall of color `c`: ink on a pale one, paper on a dark one.
function partner(out: THREE.Color, c: THREE.Color) {
  const pale = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b > 0.17; // (linear light)
  return pale ? out.copy(c).multiplyScalar(0.16).lerp(INK, 0.35) : out.copy(c).lerp(WHITE, 0.62);
}

// ── Shot ────────────────────────────────────────────────────────────────────
// The gun carries its own flare (weapon-model.ts); this is what it throws into the
// world. `own`: the gun in your hands, so everything is small and stays low.

export function muzzleBlast(ctx: FxContext, x: number, y: number, z: number, dir: THREE.Vector3 | null, color: THREE.Color, own: boolean) {
  if (dir) d.copy(dir).normalize();
  else d.set(0, 1, 0); // (a gun nobody aims)
  across(d);
  const k = own ? 0.42 : 1;
  cA.copy(color).lerp(behindBeams.light > 0.5 ? INK : WHITE, 0.55);
  if (!own) pow(ctx, x, y, z, 0.42, 0.055, color);
  for (let i = some(own ? 5 : 7); i > 0; i--) {
    const p = thrown(ctx, 'dart', x, y, z, d, 0.55, (6 + rnd() * 7) * (own ? 0.8 : 1));
    if (!p) break;
    p.align = true;
    p.setScale(0.03 * k, 0.03 * k, 0.34 * k * (0.7 + rnd() * 0.6));
    p.drag = 9;
    p.life = 0.1 + rnd() * 0.05;
    p.scaleFade = true;
    const c = i % 3 ? color : cA;
    p.setRGB(c.r * 1.2, c.g * 1.2, c.b * 1.2);
  }
  smoke(ctx, x, y, z, own);
  // The light sits behind the muzzle: a wall right in front of it would burn out white.
  const back = own ? 0.55 : 0.25;
  ctx.lights.pulse(0, x - d.x * back, y - d.y * back + 0.1, z - d.z * back, color.getHex(), 3.4, 0.07, 5);
}

// A wisp off the hot barrel.
function smoke(ctx: FxContext, x: number, y: number, z: number, own: boolean) {
  if (fxFlags.reduced) return;
  const k = own ? 0.3 : 1;
  const lit = fxWorld.light();
  for (let i = 0; i < 3; i++) {
    const p = thrown(ctx, 'puff', x, y, z, d, 0.5, (1.2 + i * 0.9) * k);
    if (!p) return;
    p.vy += 0.35 * k;
    p.drag = 5;
    p.setScale(0.108 * k);
    p.swell = 0.8;
    p.hard = 1;
    p.rot = rnd() * TAU;
    p.life = 0.16 + rnd() * 0.12;
    p.scaleFade = true;
    p.delay = i * 0.015;
    p.setRGB(0.8 * lit, 0.82 * lit, 0.86 * lit);
  }
}

// What a rail sheds along its way: scraps of paper that flutter, cut like the rail
// (rail-looks.ts).
const YELLOW = new THREE.Color(0xffc21f), VIOLET = new THREE.Color(0x120a2a), PALE_GOLD = new THREE.Color(0xfff0c0);
export function railCrumbs(ctx: FxContext, from: THREE.Vector3, end: THREE.Vector3, core: number, color: number, own: boolean, cut?: RailCut) {
  const len = from.distanceTo(end);
  if (len < 5 || fxFlags.low || fxFlags.reduced) return;
  cA.setHex(color);
  cB.copy(cA);
  if (cut === 'twotone') cB.setHex(core);
  else if (cut === 'flame') cB.copy(YELLOW);
  else if (cut === 'slash') cB.copy(VIOLET);
  else if (cut === 'foil' || cut === 'gilded') cB.copy(PALE_GOLD);
  else if (cut) cB.lerp(WHITE, 0.6);
  const wet = cut === 'drip' || cut === 'flame', sharp = cut === 'slash' || cut === 'zigzag' || cut === 'foil';
  d.subVectors(end, from).divideScalar(len);
  across(d);
  const reach = Math.min(len, 45);
  for (let i = some((own ? 16 : 9) * (own ? 1 : fxLevels.others), 2); i > 0; i--) {
    const p = thrown(ctx, wet ? 'drop' : sharp ? 'dart' : 'flake', 0, 0, 0, d, 1, 0.8 + rnd());
    if (!p) return;
    const s = 3.5 + (reach - 4) * Math.pow(rnd(), 1.4);
    p.x = from.x + d.x * s; p.y = from.y + d.y * s; p.z = from.z + d.z * s;
    p.life = 0.3 + rnd() * 0.4;
    p.delay = 0.05;
    const far = Math.min(2, Math.max(1, s / 14));
    p.gravity = cut === 'flame' ? -4 : cut === 'drip' ? 12 : 3;
    p.drag = 3;
    if (wet) {
      p.align = true;
      p.setScale(0.045 * far, 0.045 * far, 0.12 * far);
    } else {
      // (A dart is a flat diamond when it is this short.)
      p.setScale((sharp ? 0.045 : 0.05) * far, (sharp ? 0.02 : 0.09) * far, sharp ? 0.11 * far : 1);
      p.randomOrientation();
      p.randomSpin(9 + rnd() * 12);
    }
    p.scaleFade = true;
    const c = i % 2 ? cA : cB;
    if (cut === 'spectrum') cC.setHSL(rnd(), 1, 0.55);
    else cC.copy(c).multiplyScalar(0.9);
    p.setRGB(cC.r, cC.g, cC.b);
  }
}

// A small one: a robot that was struck, something that opens.
export function hitPop(ctx: FxContext, x: number, y: number, z: number, color: THREE.Color, normal?: THREE.Vector3) {
  if (normal) n.copy(normal);
  else n.set(0, 1, 0);
  across(n);
  if (!fxFlags.reduced) pow(ctx, x, y, z, 0.42, 0.06, color);
  cA.copy(color).lerp(WHITE, 0.5);
  for (let i = some(9, 4); i > 0; i--) {
    const p = thrown(ctx, 'dart', x, y, z, n, 1, 3.5 + rnd() * 4);
    if (!p) return;
    if (!normal && i % 2) p.vy = -p.vy; // all round
    p.align = true;
    p.setScale(0.034, 0.034, 0.26 * (0.7 + rnd() * 0.6));
    p.drag = 8;
    p.life = 0.13 + rnd() * 0.07;
    p.scaleFade = true;
    const c = i % 3 ? color : cA;
    p.setRGB(c.r * 1.05, c.g * 1.05, c.b * 1.05);
  }
}

// ── Wall ────────────────────────────────────────────────────────────────────

type Mix = readonly [darts: number, chips: number, long: number, dust: number];
const MIX: Record<Stuff, Mix> = {
  stone: [10, 10, 1, 6],
  tile: [10, 13, 1.2, 5],
  wood: [8, 13, 3.6, 4],
  metal: [16, 4, 1, 2],
  soft: [7, 9, 1.6, 6],
  grass: [6, 14, 1.4, 5],
};

export function wallHit(ctx: FxContext, point: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3, core: number, helix: number, s: Surface, box: AABB | undefined, own: boolean) {
  const less = own ? 1 : fxLevels.others;
  const [darts, chips, long, dust] = MIX[s.stuff];
  const x = point.x + normal.x * 0.04, y = point.y + normal.y * 0.04, z = point.z + normal.z * 0.04;
  const far = wallScale(x, y, z);
  // It comes back off the face, leaning the way a ball would bounce.
  const dn = dir.dot(normal);
  n.copy(dir).addScaledVector(normal, -2 * dn).multiplyScalar(0.55).add(normal).normalize();
  across(n);
  cA.setHex(helix);
  cB.setHex(core).lerp(WHITE, 0.5);
  cC.setHex(s.dust).multiplyScalar(s.lit);
  partner(cP, cC);
  const floor = normal.y > 0.7 ? point.y : floorUnder(x, y, z);

  pow(ctx, x + normal.x * 0.06, y + normal.y * 0.06, z + normal.z * 0.06, 1.16 * far, 0.075, cP, 1);
  pow(ctx, x + normal.x * 0.14, y + normal.y * 0.14, z + normal.z * 0.14, 0.85 * far, 0.062, cA);
  for (let i = some(darts * less, 4); i > 0; i--) {
    const p = thrown(ctx, 'dart', x, y, z, n, 0.97, (9 + rnd() * 8) * far);
    if (!p) break;
    p.align = true;
    p.setScale(0.062 * far, 0.062 * far, 0.62 * far * (0.6 + rnd() * 0.7));
    p.drag = 8;
    p.life = 0.15 + rnd() * 0.09;
    p.scaleFade = true;
    const c = i % 2 ? cA : i % 4 ? cP : cB;
    p.setRGB(c.r * 1.15, c.g * 1.15, c.b * 1.15);
  }

  for (let i = some(chips * less, 2); i > 0; i--) {
    const p = thrown(ctx, 'chip', x, y, z, n, 0.92, (2.6 + rnd() * 5) * Math.sqrt(far));
    if (!p) break;
    const size = (0.045 + rnd() * rnd() * 0.085) * 1.45 * far;
    p.setScale(size * (long > 2 ? 0.5 : 1), size * 0.6, size * long);
    p.vy += 1.4;
    p.gravity = 17;
    bouncing(p, floor, s.stuff === 'soft' ? 0.05 : 0.34);
    p.randomOrientation();
    p.randomSpin(8 + rnd() * 22);
    p.life = 0.75 + rnd() * 0.6;
    p.scaleFade = true;
    const k = 0.75 + rnd() * 0.45;
    if (s.stuff === 'grass' && i % 2) p.setRGB(0.12 * k, 0.24 * k, 0.05 * k);
    else if (i % 2) p.setRGB(cP.r * k, cP.g * k, cP.b * k);
    else p.setRGB(cC.r * k, cC.g * k, cC.b * k);
  }
  for (let i = fxFlags.low ? Math.min(2, dust) : Math.round(dust * less); i > 0; i--) {
    const p = thrown(ctx, 'puff', x + normal.x * 0.1, y + normal.y * 0.1, z + normal.z * 0.1, n, 0.75, 2.6 + rnd() * 1.8);
    if (!p) break;
    p.drag = 7;
    p.setScale((0.22 + rnd() * 0.12) * far);
    p.swell = 0.9; p.swellRate = 16;
    p.hard = 1;
    p.scaleFade = true;
    p.life = 0.17 + rnd() * 0.13;
    p.rot = rnd() * TAU;
    p.spin = (rnd() - 0.5) * 1.6;
    p.vy += 0.4;
    // Between the wall's color and what stands out on it, or it can't be seen there.
    cD.copy(cC).lerp(cP, (i % 2 ? 0.75 : 0.15) + rnd() * 0.15);
    p.setRGB(cD.r, cD.g, cD.b);
  }

  if (ctx.decals.enabled) ctx.decals.place(point, normal, helix, (0.78 + rnd() * 0.2) * Math.min(1.5, Math.sqrt(far)), box, 'hole');
  ctx.lights.pulse(1, point.x + normal.x * 0.35, point.y + normal.y * 0.35, point.z + normal.z * 0.35, helix, 7, 0.11, 5);
}

// ── Water ───────────────────────────────────────────────────────────────────
// A rail going in: a column thrown up on the way it was going, a crown round it, white
// against dark so it shows on a bright pool. The pool's own drops and rings go with it
// (water/view.ts).
const FOAM = new THREE.Color(0xf2fbff);
const DEEP = new THREE.Color(0x146f8a);

export function waterHit(ctx: FxContext, x: number, y: number, z: number, dx: number, dz: number) {
  const far = wallScale(x, y, z);
  to.set(dx * 0.35, 1, dz * 0.35).normalize();
  across(to);
  const throwUp = (count: number, wide: number, from: number, by: number, size: number) => {
    for (let i = some(count, 4); i > 0; i--) {
      const p = thrown(ctx, 'drop', x, y + 0.05, z, to, wide, (from + rnd() * by) * Math.sqrt(far));
      if (!p) return;
      const s = size * (0.6 + rnd() * 0.8) * far;
      p.align = true;
      p.setScale(s, s, s * (1.6 + rnd() * 1.4));
      p.gravity = 17;
      p.drag = 1.2;
      p.floor = y;
      p.life = 0.5 + rnd() * 0.35;
      p.scaleFade = true;
      const c = i % 3 ? FOAM : DEEP;
      p.setRGB(c.r, c.g, c.b);
    }
  };
  throwUp(18, 0.17, 5.5, 6.5, 0.1);
  throwUp(18, 0.85, 2.8, 3.2, 0.09);
  for (let i = some(6, 2); i > 0; i--) {
    const p = thrown(ctx, 'puff', x, y + 0.12, z, to, 0.9, 2 + rnd() * 2);
    if (!p) break;
    p.drag = 5;
    p.setScale((0.24 + rnd() * 0.16) * far);
    p.swell = 0.9; p.swellRate = 14;
    p.hard = 1;
    p.scaleFade = true;
    p.life = 0.2 + rnd() * 0.16;
    p.rot = rnd() * TAU;
    // One dark one, low and behind the rest.
    if (i === 1) {
      p.x += dx * 0.4 * far; p.z += dz * 0.4 * far;
      p.setRGB(DEEP.r, DEEP.g, DEEP.b);
    } else p.setRGB(FOAM.r, FOAM.g, FOAM.b);
  }
}

// ── Feet ────────────────────────────────────────────────────────────────────
// Your own only: another robot's dust round a corner would give it away.

// Paper dust thrown out over a surface with normal `n`, in `grey` of the light there.
function dust(ctx: FxContext, x: number, y: number, z: number, count: number, reach: number, size: number) {
  const lit = fxWorld.light();
  across(n);
  for (let i = some(count, 3), of = i; i > 0; i--) {
    const p = ctx.pool.alloc('puff');
    if (!p) return;
    const a = ((i + rnd() * 0.7) / of) * TAU, c = Math.cos(a), s = Math.sin(a), sp = reach * (6 + rnd() * 3);
    p.x = x + n.x * 0.08; p.y = y + n.y * 0.08; p.z = z + n.z * 0.08;
    p.vx = (u.x * c + v.x * s) * sp + n.x * 0.7;
    p.vy = (u.y * c + v.y * s) * sp + n.y * 0.7;
    p.vz = (u.z * c + v.z * s) * sp + n.z * 0.7;
    p.drag = 7;
    p.setScale(size * (0.7 + rnd() * 0.6));
    p.swell = 0.6; p.swellRate = 12;
    p.hard = 1;
    p.life = 0.2 + rnd() * 0.12;
    p.rot = rnd() * TAU;
    p.scaleFade = true;
    const g = (i % 2 ? 0.8 : 0.5) * lit;
    p.setRGB(g, g * 0.98, g * 0.94);
  }
}

// The rail throws you off a wall or the floor at `at`; `to` is where you are.
export function kickOff(ctx: FxContext, at: { x: number; y: number; z: number }, body: { x: number; y: number; z: number }, color: number) {
  n.set(body.x - at.x, body.y - at.y, body.z - at.z);
  if (n.lengthSq() < 1e-4) n.set(0, 1, 0);
  n.normalize();
  dust(ctx, at.x, at.y, at.z, 10, 1, 0.2);
  cA.setHex(color);
  cB.copy(cA).lerp(WHITE, 0.6);
  for (let i = some(14, 5), of = i; i > 0; i--) {
    const p = ctx.pool.alloc('dart');
    if (!p) return;
    const a = ((i + rnd() * 0.4) / of) * TAU, c = Math.cos(a), s = Math.sin(a), sp = i % 2 ? 11 : 7;
    p.x = at.x + n.x * 0.05; p.y = at.y + n.y * 0.05; p.z = at.z + n.z * 0.05;
    p.vx = (u.x * c + v.x * s) * sp; p.vy = (u.y * c + v.y * s) * sp; p.vz = (u.z * c + v.z * s) * sp;
    p.drag = 9;
    p.align = true;
    p.setScale(0.05, 0.05, 0.42);
    p.life = 0.18 + rnd() * 0.06;
    p.scaleFade = true;
    const k = i % 3 ? cA : cB;
    p.setRGB(k.r, k.g, k.b);
  }
}

// Coming down hard at `speed` m/s, or leaving in a dash.
export function landing(ctx: FxContext, x: number, y: number, z: number, speed: number) {
  const hard = Math.min(1, (speed - 9) / 9);
  if (hard <= 0) return;
  n.set(0, 1, 0);
  dust(ctx, x, y, z, 5 + 8 * hard, 0.8 + 0.7 * hard, 0.13 + 0.1 * hard);
}
export function dashOff(ctx: FxContext, x: number, y: number, z: number, dx: number, dz: number) {
  n.set(-dx, 0.35, -dz).normalize();
  dust(ctx, x, y, z, 6, 0.45, 0.13);
}
