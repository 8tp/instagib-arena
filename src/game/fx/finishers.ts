import * as THREE from 'three';
import type { KillEffectStyle } from '../cosmetics';
import { flashTexture, glowTexture, type FxContext, type FxParticle } from '../fx-pool';
import { across, AMBER, bouncing, DOWN, floorUnder, glow, INK, pow, quick, rnd, some, TAU, thrown, u, UP, v, WHITE } from './cuts';
import { FINISHER_TIMING, fxFlags, fxLevels, fxWorld, killScale, type Struck } from './fx-settings';

// ─────────────────────────────────────────────────────────────────────────
// What a kill throws into the world, for every finisher (cosmetics.ts KILL_EFFECTS). The
// robot's own parts are in character/gibs.ts.
//
// One hand for all of them: a cut-out star and a flare of light for the first 80 ms, then
// only solid paper and paint, thrown wide across the shot. So the place where the robot
// stood is open again at once, whoever stands behind it. A finisher is a shape, a set of
// colors and one idea of its own. A rare one has more of an idea; none is brighter, larger
// or longer than the free one.
//
// All of them take a headshot (gold, and a fountain straight up) and the step of the kill
// (first blood, a chain, a streak: more parts and scraps of paper) the same way.
// ─────────────────────────────────────────────────────────────────────────

const C = (hex: number) => new THREE.Color(hex);
const STEEL = C(0x4a4f58);
const EMBER = new THREE.Color(1, 0.28, 0.04);
const HOT = new THREE.Color(1, 0.86, 0.62);

// The kill being drawn.
let fx: FxContext;
let x = 0, y = 0, z = 0; // where it was struck
let mid = 0; // the height of the splash: the body, also when the head was hit
let k = 1; // how much larger, for the distance
let more = 1; // how many more parts
let less = 1; // the player's own level
let lit = 0.7;
let floor = 0;
let head = false;
let step = 0;
const d = new THREE.Vector3(); // the way the rail went
const to = new THREE.Vector3(), at = new THREE.Vector3(), n = new THREE.Vector3();
const q = new THREE.Quaternion();
const m4 = new THREE.Matrix4();
const cRail = C(0), cHeart = C(0), cBody = C(0), cShade = C(0), cMate = C(0), cPaint = C(0);

type Set = readonly THREE.Color[];
const BODY: Set = [cBody];
const PLAIN: Set = [cMate, cHeart, cRail, cBody];
const TWO: Set = [cBody, cMate];
const GOLD: Set = [C(0xffb000), C(0xffb000), C(0xffe07a), cMate];
const GOLD_BODY: Set = [cBody, C(0xffb000)];
const FIRE: Set = [C(0xffc21f), C(0xff7a14), C(0xe02c0c)];
const SOOT: Set = [C(0x1b1412), C(0x3b2a22)];
const ASH: Set = [C(0x17141a), C(0x3a3540), C(0x8d8890), C(0xff6a1c)];
const ICE: Set = [C(0xffffff), C(0xbfe9ff), C(0x5fb4ea), cBody];
const DEEP: Set = [C(0x5b2bd8), C(0xb79cff), INK];
const CANDY: Set = [C(0xff3d8b), C(0xffd02e), C(0x23c4ff), C(0x63d944), C(0xff7a1c)];
const VOLT: Set = [C(0xf2f8ff), C(0x4a9cff), C(0x1636b8)];
const HUES: Set = Array.from({ length: 12 }, (_, i) => new THREE.Color().setHSL(i / 12, 0.95, 0.53));

// ── Pieces ──────────────────────────────────────────────────────────────────

// The star in front of the body (half of it would be inside), and the body flaring up as
// it breaks: light, for as long as light may be there.
function open(c: THREE.Color, back: THREE.Color | null = null, size = 1.75) {
  if (fxFlags.reduced) return;
  const sx = x - d.x * 0.45, sy = y - d.y * 0.45, sz = z - d.z * 0.45;
  const s = size * k * (head ? 1.25 : 1);
  // On something pale white can't be seen: there the gold star lies on a dark one.
  const under = head ? (lit > 0.65 ? cMate : WHITE) : back ?? (step ? cBody : null);
  if (under) pow(fx, sx + d.x * 0.1, sy + d.y * 0.1, sz + d.z * 0.1, s * 1.36, 0.078, under, under === WHITE ? 1.3 : 1);
  pow(fx, sx, sy, sz, s, 0.066, head ? AMBER : c);
  glow(fx, flashTexture(), sx, sy, sz, 1.15 * k, 0.075, cHeart, 2.2);
  glow(fx, glowTexture(), x, mid, z, 1.7 * k, 0.08, cBody, 1.5, -0.2);
  across(d);
  for (let i = some(12 * more, 4); i > 0; i--) {
    const p = thrown(fx, 'box', x, mid, z, d, 1, quick((0.8 + rnd() * 1.4) * k, 7));
    if (!p) break;
    p.align = true;
    p.setScale(0.03 * k, 0.03 * k, 0.5 * k * (0.5 + rnd() * 0.8));
    p.drag = 7;
    p.life = 0.08 + rnd() * 0.07;
    const h = i % 2 ? cBody : HOT;
    p.setRGB((h.r + 0.24) * 1.8, (h.g + 0.22) * 1.8, (h.b + 0.18) * 1.8);
    p.setRamp(EMBER.r * 0.9, EMBER.g * 0.9, EMBER.b * 0.9);
  }
  fx.lights.pulse(1, x, y + 0.2, z, (head ? AMBER : c).getHex(), 10, 0.13, 7);
}

const tint = (p: FxParticle, set: Set, i: number, low = 0.72) => {
  const c = set[i % set.length], s = low + rnd() * 0.3;
  p.setRGB(c.r * s, c.g * s, c.b * s);
};

// Paint, thrown out across `axis` within `wide` of it, to `reach` metres in 0.1 s.
function drops(set: Set, count: number, axis: THREE.Vector3, wide: number, reach: number, lift: number, size = 1, from = mid) {
  across(axis);
  for (let i = some(count * more, 5); i > 0; i--) {
    const p = thrown(fx, 'drop', x, from, z, axis, wide, quick((0.35 + 0.65 * rnd()) * reach * k, 7));
    if (!p) return;
    const s = (0.1 + rnd() * rnd() * 0.17) * k * size;
    p.align = true;
    p.setScale(s, s, s * (1.5 + rnd() * 1.6));
    p.vy += lift;
    p.gravity = 17;
    p.drag = 7;
    p.life = 0.34 + rnd() * 0.3;
    p.scaleFade = true;
    p.floor = floor;
    tint(p, set, i);
  }
}

// Flat spikes.
function darts(set: Set, count: number, axis: THREE.Vector3, wide: number, reach: number, size = 1, delay = 0, from = mid) {
  across(axis);
  for (let i = some(count * more, 3); i > 0; i--) {
    const p = thrown(fx, 'dart', x, from, z, axis, wide, quick((0.5 + rnd() * 0.6) * reach * k, 9));
    if (!p) return;
    p.align = true;
    p.setScale(0.075 * k * size, 0.075 * k * size, 0.75 * k * size * (0.6 + rnd() * 0.7));
    p.drag = 9;
    p.life = 0.16 + rnd() * 0.1;
    p.delay = delay;
    p.scaleFade = true;
    tint(p, set, i, 0.95);
  }
}

// Something in a ring round the line of the shot, number `i` of `of`.
function ringed(shape: 'drop' | 'dart' | 'puff' | 'cube', i: number, of: number, reach: number, drag: number, loose = 0.8): FxParticle | null {
  const p = fx.pool.alloc(shape);
  if (!p) return null;
  const a = ((i + rnd() * loose) / of) * TAU;
  const sp = quick(reach * k, drag);
  const c = Math.cos(a), s = Math.sin(a);
  const ox = u.x * c + v.x * s, oy = u.y * c + v.y * s, oz = u.z * c + v.z * s;
  p.x = x + ox * 0.2; p.y = mid + oy * 0.2; p.z = z + oz * 0.2;
  p.vx = ox * sp + d.x * 2; p.vy = oy * sp + d.y * 2; p.vz = oz * sp + d.z * 2;
  p.drag = drag;
  p.scaleFade = true;
  return p;
}

// The splash itself: tongues of paint round the middle, not one blot over it. `wheel`:
// the set runs once round it.
function tongues(set: Set, count: number, reach = 1, size = 1, delay = 0, wheel = false) {
  across(d);
  for (let i = some(count * more, 5), of = i; i > 0; i--) {
    const p = ringed('drop', i, of, (0.55 + rnd() * 1.15) * reach, 9);
    if (!p) return;
    const s = (0.15 + rnd() * 0.17) * k * size;
    p.align = true;
    p.setScale(s, s, s * (2.6 + rnd() * 2.4));
    p.gravity = 9;
    p.life = 0.24 + rnd() * 0.14;
    p.delay = delay;
    tint(p, set, wheel ? Math.floor((i / of) * set.length) : i, 0.8);
  }
}

// …and paper clouds that pop behind it.
function clouds(set: Set, count: number, reach = 1, size = 1, delay = 0) {
  across(d);
  for (let i = some(count * more, 2), of = i; i > 0; i--) {
    const p = ringed('puff', i, of, (0.4 + rnd() * 0.7) * reach, 9);
    if (!p) return;
    p.setScale((0.34 + rnd() * 0.3) * k * size);
    p.swell = 0.7; p.swellRate = 22;
    p.hard = 1;
    p.life = 0.12 + rnd() * 0.1;
    p.delay = delay;
    p.rot = rnd() * TAU;
    tint(p, set, i, 0.85);
  }
}

// Screws and plates that bounce.
function parts(count: number, size = 1, set: Set | null = null) {
  across(d);
  for (let i = some(count * more, 4); i > 0; i--) {
    const p = thrown(fx, 'chip', x, mid, z, d, 1, (4 + rnd() * 8) * k);
    if (!p) return;
    const s = (0.06 + rnd() * 0.095) * k * size;
    p.setScale(s, s * 0.55, s * (1 + rnd()));
    p.vy += 2.6;
    p.gravity = 19;
    bouncing(p, floor, 0.42);
    p.randomOrientation();
    p.randomSpin(10 + rnd() * 24);
    p.life = 1.0 + rnd() * 0.7;
    p.scaleFade = true;
    if (set) tint(p, set, i);
    else if (i % 2) p.setRGB(cBody.r * 0.85, cBody.g * 0.85, cBody.b * 0.85);
    else p.setRGB(STEEL.r * (0.6 + lit), STEEL.g * (0.6 + lit), STEEL.b * (0.6 + lit));
  }
}

// Paper that comes down slowly, thrown along `axis`.
function scraps(set: Set, count: number, axis: THREE.Vector3, wide: number, reach: number, size = 1, gravity = 4.5) {
  across(axis);
  for (let i = some(count, 4); i > 0; i--) {
    const p = thrown(fx, 'flake', x, mid + 0.2, z, axis, wide, quick((0.4 + rnd()) * reach * k, 5));
    if (!p) return;
    p.drag = 5;
    p.gravity = gravity;
    p.setScale(0.1 * k * size, 0.17 * k * size, 1);
    p.randomOrientation();
    p.randomSpin(8 + rnd() * 12);
    p.life = 0.55 + rnd() * 0.4;
    p.scaleFade = true;
    p.floor = floor;
    tint(p, set, i, 0.8);
  }
}

// Paint on whatever stands behind it, and on the floor past it. It lands when it would
// have got there.
function paint(set: Set, size = 1) {
  if (!fx.decals.enabled || !fxWorld.ray || less <= 0) return;
  across(d);
  const plain = less < 1 || fxFlags.low;
  const dim = 0.3 + 0.55 * lit;
  const walls = plain ? 1 : 3;
  at.set(x, y, z);
  for (let i = 0; i < walls; i++) {
    to.copy(d);
    if (i) to.addScaledVector(u, (i === 1 ? 1 : -1) * (0.45 + rnd() * 0.3)).addScaledVector(v, (rnd() - 0.4) * 0.35).normalize();
    const w = fxWorld.ray(at, to, i ? 4 : 8);
    if (!w || w.ny > 0.7) continue;
    cPaint.copy(set[i % set.length]).multiplyScalar(dim);
    fx.decals.place(n.set(w.x, w.y, w.z), v2.set(w.nx, w.ny, w.nz), cPaint, 1.5 * size * (i ? 0.65 : 1) * (0.85 + rnd() * 0.3), w.box, 'splat', to, w.far / 14);
  }
  const ground = Math.hypot(d.x, d.z);
  if (floor === -Infinity || ground < 0.05) return;
  for (let i = plain ? 1 : 5; i >= 0; i--) {
    // One large one behind it, the rest in a fan.
    const reach = i ? 0.3 + rnd() * 2.9 : 0.9;
    const turn = i ? (rnd() - 0.5) * 2.6 : 0;
    const c = Math.cos(turn), s = Math.sin(turn);
    to.set((d.x * c - d.z * s) / ground, 0, (d.x * s + d.z * c) / ground);
    at.set(x + to.x * reach, y, z + to.z * reach);
    const f = fxWorld.ray(at, DOWN, 6);
    if (!f || f.ny < 0.7) continue;
    cPaint.copy(set[i % set.length]).multiplyScalar(dim);
    fx.decals.place(n.set(f.x, f.y, f.z), UP, cPaint, 1.9 * size * (i ? 0.3 + rnd() * 0.35 : 1), f.box, 'splat', to, 0.1 + reach * 0.06);
  }
}
const v2 = new THREE.Vector3();

// ── Finishers ───────────────────────────────────────────────────────────────

const HEAD_UP = new THREE.Vector3(), BACK = new THREE.Vector3();

// The free one: a splash of its own color.
function pulse() {
  open(cRail);
  drops(head ? GOLD_BODY : BODY, 26, d, 1, 2.1, 1.6);
  darts(PLAIN, 16, d, 1, 2.4);
  darts(PLAIN, 4, BACK, 0.9, 1.2);
  tongues(head ? GOLD_BODY : BODY, 13);
  clouds(TWO, 6);
  parts(11);
  paint(BODY);
}

// Everything goes up: broad spears leaving the floor, the middle ones first and highest,
// and a crown of paper round their feet.
function nova() {
  open(cRail, cBody, 1.5);
  across(UP);
  for (let i = some(17 * more, 7), of = i; i > 0; i--) {
    const p = fx.pool.alloc('dart');
    if (!p) break;
    const ring = i % 3, a = (i / of) * TAU + rnd() * 0.4, r = (0.1 + 0.3 * ring) * k;
    p.x = x + Math.cos(a) * r; p.y = mid - 0.55; p.z = z + Math.sin(a) * r;
    p.vy = quick((2.6 - 0.65 * ring + rnd() * 0.5) * k, 5.5);
    p.vx = Math.cos(a) * (0.8 + 2.2 * ring); p.vz = Math.sin(a) * (0.8 + 2.2 * ring);
    p.drag = 5.5;
    p.align = true;
    p.setScale(0.27 * k, 0.27 * k, (1.9 - 0.3 * ring) * k);
    p.life = 0.26 + rnd() * 0.08;
    p.delay = ring * 0.022;
    p.scaleFade = true;
    tint(p, SPEARS, i, 0.95);
  }
  drops(BODY, 30, UP, 0.5, 3.1, 1.5, 1.25);
  floorRing(TWO, 14, 1.75);
  parts(11);
  paint(BODY, 0.95);
}
const SPEARS: Set = [cBody, cRail, cBody, cMate, cHeart];

// A crown of paper running out over the floor.
function floorRing(set: Set, count: number, reach: number, delay = 0) {
  const low = floor === -Infinity ? mid - 0.85 : floor;
  for (let i = some(count * more, 5), of = i; i > 0; i--) {
    const p = fx.pool.alloc('puff');
    if (!p) return;
    const a = ((i + rnd() * 0.6) / of) * TAU, sp = quick(reach * (0.8 + rnd() * 0.4) * k, 7);
    p.x = x + Math.cos(a) * 0.2; p.y = low + 0.16 * k; p.z = z + Math.sin(a) * 0.2;
    p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 0.5;
    p.drag = 7;
    p.setScale((0.26 + rnd() * 0.16) * k);
    p.swell = 0.5; p.swellRate = 18;
    p.hard = 1;
    p.life = 0.2 + rnd() * 0.12;
    p.delay = delay;
    p.rot = rnd() * TAU;
    p.scaleFade = true;
    tint(p, set, i, 0.85);
  }
}

// Broad rays that stop dead, each with a star of paper where it ends. The stars drop.
function starburst() {
  open(cRail, cMate, 1.6);
  across(d);
  for (let i = some(16 * more, 8), of = i; i > 0; i--) {
    const long = i % 2;
    const p = ringed('dart', i, of, long ? 1.75 : 1.05, 16, 0.15);
    if (!p) break;
    p.align = true;
    p.setScale((long ? 0.3 : 0.24) * k, (long ? 0.3 : 0.24) * k, (long ? 1.6 : 1) * k);
    p.life = 0.26;
    tint(p, long ? RAYS : BODY, i >> 1, 0.95);
    if (long) star(p.x + p.vx / 16, p.y + p.vy / 16, p.z + p.vz / 16, 0.07 + rnd() * 0.03, (0.6 + rnd() * 0.25) * k, STARS[(i >> 1) % 2]);
  }
  drops(BODY, 16, d, 1, 1.9, 1, 1.1);
  parts(9);
  paint(BODY, 0.95);
}
const STARS: Set = [cBody, cHeart];
// Six points: three spikes across one another, flat to the shot.
function star(px: number, py: number, pz: number, delay: number, size: number, c: THREE.Color) {
  const turn = rnd() * TAU, g = 0.85 + rnd() * 0.15;
  for (let j = 0; j < 3; j++) {
    const p = fx.pool.alloc('dart');
    if (!p) return;
    const a = turn + (j * TAU) / 6, s = Math.sin(a), e = Math.cos(a);
    to.set(u.x * e + v.x * s, u.y * e + v.y * s, u.z * e + v.z * s);
    p.x = px - d.x * 0.05 * j; p.y = py - d.y * 0.05 * j; p.z = pz - d.z * 0.05 * j;
    p.setQuaternion(q.setFromUnitVectors(FORWARD, to));
    p.setScale(size * 0.36, size * 0.36, size);
    p.gravity = 7;
    p.life = 0.34;
    p.delay = delay;
    p.scaleFade = true;
    p.setRGB(c.r * g, c.g * g, c.b * g);
  }
}
const RAYS: Set = [cRail, cHeart, cMate];

// Cubes: a square of them runs out, the rest drop and pile up (the body is cubes, too).
function voxel() {
  open(cRail, null, 1.4);
  across(d);
  tongues(TWO, 8, 0.85, 0.9);
  for (let i = some(32 * more, 12), of = i; i > 0; i--) {
    const p = ringed('cube', i, of, 1, 8, 0);
    if (!p) break;
    // Out to a square, not a circle.
    const a = (i / of) * TAU, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const out = sq * (i % 2 ? 1.5 : 0.95);
    p.vx *= out; p.vy = p.vy * out + 1.5; p.vz *= out;
    p.gravity = 12;
    bouncing(p, floor, 0.35);
    p.setScale((i % 2 ? 0.2 : 0.3) * k);
    p.randomSpin(3);
    p.life = 0.5 + rnd() * 0.5;
    tint(p, i % 2 ? CUBES : BODY, i >> 1, 0.75);
  }
  parts(8);
  paint(BODY, 0.95);
}

const CUBES: Set = [cHeart, cRail, cMate];

// Pyre: paper flames that run out over the floor and stand up, soot behind them.
function ember() {
  open(FIRE[0], FIRE[2]);
  const low = floor === -Infinity ? mid - 0.85 : floor;
  for (let i = some(26 * more, 9), of = i; i > 0; i--) {
    const p = fx.pool.alloc('drop');
    if (!p) break;
    const near = i % 3 === 0;
    const a = ((i + rnd() * 0.6) / of) * TAU, sp = quick((near ? 0.45 : 1.25) * (0.7 + rnd() * 0.6) * k, 6);
    p.x = x + Math.cos(a) * 0.15; p.y = low + 0.12; p.z = z + Math.sin(a) * 0.15;
    p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp;
    p.vy = (near ? 6.5 : 3) + rnd() * 3;
    p.drag = 6;
    p.gravity = -9; // it keeps climbing, so it ends upright
    p.align = true;
    const s = (0.18 + rnd() * 0.15) * k;
    p.setScale(s, s, s * (2.4 + rnd() * 1.8));
    p.life = 0.26 + rnd() * 0.16;
    p.scaleFade = true;
    tint(p, FIRE, i, 0.95);
  }
  tongues(FIRE, 10, 0.9);
  clouds(SOOT, 5, 1.1);
  parts(8);
  paint(SOOT, 0.95);
}

// The heavy one: twice the paint, in lumps that rain down hard.
function gibstorm() {
  open(cBody, cShade, 1.7);
  drops(TWO_BODY, 38, d, 1, 2.4, 3.2, 1.6);
  tongues(BODY, 20, 1.2, 1.5);
  darts(PLAIN, 10, d, 1, 2.2);
  clouds(TWO_BODY, 6);
  parts(22, 1.35);
  paint(BODY, 1.25);
}
const TWO_BODY: Set = [cBody, cBody, cShade];

// Singularity: paper falls into a black hole, then all of it comes back out at once. The
// release has no flash: by then somebody else may stand there.
function singularity() {
  const POP = FINISHER_TIMING.singularityPop;
  open(DEEP[1], DEEP[0], 1.35);
  across(d);
  for (let i = some(28 * more, 10), of = i; i > 0; i--) {
    const p = fx.pool.alloc('dart');
    if (!p) break;
    // In along a curve: aimed a little past the middle.
    const a = (i / of) * TAU + rnd() * 0.2, r = (1.4 + rnd() * 0.9) * k, sec = POP * (0.7 + rnd() * 0.3);
    const c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 1.9) * 0.12, s2 = Math.sin(a + 1.9) * 0.12;
    p.x = x + (u.x * c + v.x * s) * r; p.y = mid + (u.y * c + v.y * s) * r; p.z = z + (u.z * c + v.z * s) * r;
    p.vx = ((u.x * (c2 - c) + v.x * (s2 - s)) * r) / sec;
    p.vy = ((u.y * (c2 - c) + v.y * (s2 - s)) * r) / sec;
    p.vz = ((u.z * (c2 - c) + v.z * (s2 - s)) * r) / sec;
    p.align = true;
    p.setScale(0.17 * k, 0.17 * k, 0.8 * k);
    p.life = sec;
    p.scaleFade = true;
    tint(p, DEEP, i, 0.95);
  }
  for (let i = 0; i < 2; i++) {
    const p = fx.pool.alloc('puff');
    if (!p) break;
    p.x = x - d.x * 0.2 * i; p.y = mid; p.z = z - d.z * 0.2 * i;
    p.setScale((i ? 0.6 : 0.88) * k);
    p.swell = 0.35; p.swellRate = 12;
    p.spin = 14;
    p.hard = 1;
    p.life = POP;
    p.scaleFade = true;
    const c = i ? INK : DEEP[0];
    p.setRGB(c.r, c.g, c.b);
  }
  // Two rings, one behind the other, and the robot's own color among them.
  darts(DEEP, 30, d, 1, 3.1, 1.8, POP);
  tongues(DEEP_BODY, 26, 1.45, 1.5, POP);
  clouds(DEEP, 9, 1.2, 1.2, POP);
  floorRing(DEEP, 12, 1.8, POP);
  parts(11);
  paint(DEEP);
}

const DEEP_BODY: Set = [DEEP[0], cBody, DEEP[1], INK];

// Glass Jaw: it cracks from the hole outward and drops as flat splinters.
function shatter() {
  open(ICE[1], ICE[2]);
  across(d);
  for (let i = some(10 * more, 5), of = i; i > 0; i--) {
    const p = ringed('dart', i, of, 1.1 + rnd() * 0.7, 18, 0.5);
    if (!p) break;
    p.align = true;
    p.setScale(0.05 * k, 0.05 * k, 1.9 * k);
    p.life = 0.12;
    tint(p, i % 3 ? CRACK : ICE, i, 0.95);
  }
  for (let i = some(46 * more, 14); i > 0; i--) {
    const p = thrown(fx, 'dart', x, mid + (rnd() - 0.5) * 0.9, z, d, 1, quick((0.35 + 1.3 * rnd()) * k, 5));
    if (!p) break;
    p.drag = 2.5;
    p.gravity = 18;
    bouncing(p, floor, 0.18);
    const s = (0.2 + rnd() * rnd() * 0.34) * k;
    p.setScale(s, s * 0.12, s * (1.3 + rnd()));
    p.randomOrientation();
    p.randomSpin(6 + rnd() * 12);
    p.life = 0.6 + rnd() * 0.5;
    p.scaleFade = true;
    tint(p, ICE, i, 0.85);
  }
  tongues(ICE, 10, 1.05, 0.9);
  clouds(ICE, 6);
  paint(ICE, 0.85);
}
const CRACK: Set = [WHITE, cMate];

// Party Foul: a cracker. Paper, ribbons, and no robot.
function confetti() {
  open(CANDY[0], CANDY[1]);
  scraps(CANDY, 52 * more, d, 1, 1.8, 1.5, 7);
  // Ribbons, longer than anything else in here.
  darts(CANDY, 16, UP, 0.95, 2.7, 1.6);
  tongues(CANDY, 16, 1.1, 1.05, 0, true);
  clouds(CANDY, 8);
  paint(CANDY, 0.8);
}

// Unspool: cut into broad slices that are pulled out sideways, one after the other from the
// top, each as wide as the robot was there.
function derez() {
  open(cRail, cMate, 1.4);
  across(d);
  // (u lies flat across the shot; the slices lean, so that their face is seen.)
  n.copy(UP).addScaledVector(d, -0.75).normalize();
  m4.makeBasis(to.crossVectors(n, u).normalize(), n, u);
  q.setFromRotationMatrix(m4);
  for (let i = 0, of = some(13 * more, 7); i < of; i++) {
    const p = fx.pool.alloc('dart');
    if (!p) break;
    const side = i % 2 ? 1 : -1, sp = quick((1.15 + rnd() * 1.1) * k, 8) * side;
    p.x = x + u.x * side * 0.25; p.y = mid + (0.95 - (1.9 * (i + 0.5)) / of) * Math.min(1.5, k); p.z = z + u.z * side * 0.25;
    p.vx = u.x * sp; p.vz = u.z * sp;
    p.drag = 8;
    p.setQuaternion(q);
    p.setScale(0.6 * k, 0.03 * k, (1.5 + rnd() * 0.9) * k);
    p.life = 0.26 + rnd() * 0.12;
    p.delay = 0.01 * i;
    p.scaleFade = true;
    tint(p, SLICES, i >> 1, 0.9);
  }
  for (let i = some(24 * more, 8), of = i; i > 0; i--) {
    const p = ringed('cube', i, of, 0.6 + rnd() * 1.3, 8);
    if (!p) break;
    p.gravity = 9;
    p.setScale((0.07 + rnd() * 0.1) * k);
    p.life = 0.35 + rnd() * 0.3;
    tint(p, TWO, i, 0.7);
  }
  parts(9);
  paint(BODY, 0.95);
}
const SLICES: Set = [cBody, cRail, cBody, cMate, cBody, cHeart];

// Vaporize: burnt black where it stands, and gone from the feet up (gibs.ts): flames lick
// up it, and all that is left is black paper going up.
function vaporize() {
  open(FIRE[1], INK, 1.5);
  const low = floor === -Infinity ? mid - 0.85 : floor;
  for (let i = some(24 * more, 9), of = i; i > 0; i--) {
    const p = fx.pool.alloc('drop');
    if (!p) break;
    const late = i / of, a = rnd() * TAU, r = (0.15 + rnd() * 0.6) * k;
    p.x = x + Math.cos(a) * r; p.y = low + 0.15 + late * 1.1; p.z = z + Math.sin(a) * r;
    p.vx = Math.cos(a) * 0.7; p.vz = Math.sin(a) * 0.7;
    p.vy = quick((0.55 + rnd() * 0.75) * k, 5);
    p.drag = 5;
    p.align = true;
    const s = (0.24 + rnd() * 0.16) * k;
    p.setScale(s, s, s * (3 + rnd() * 1.6));
    p.life = 0.2 + rnd() * 0.1;
    p.delay = late * 0.16;
    p.scaleFade = true;
    tint(p, FIRE, i, 0.95);
  }
  scraps(ASH, 46 * more, UP, 0.75, 2.2, 2.5, -1.5);
  for (let i = some(9 * more, 4), of = i; i > 0; i--) {
    const p = fx.pool.alloc('puff');
    if (!p) break;
    p.x = x + (rnd() - 0.5) * 1.3 * k; p.y = mid + 0.3 + (1 - i / of) * 0.6; p.z = z + (rnd() - 0.5) * 1.3 * k;
    p.vy = quick((0.8 + rnd() * 0.9) * k, 4);
    p.drag = 4;
    p.setScale((0.5 + rnd() * 0.4) * k);
    p.swell = 0.6; p.swellRate = 12;
    p.hard = 1;
    p.life = 0.24 + rnd() * 0.14;
    p.delay = 0.03 + (i / of) * 0.14;
    p.rot = rnd() * TAU;
    p.scaleFade = true;
    tint(p, SOOT, i, 0.85);
  }
  floorRing(ASH, 9, 1.3);
  paint(SOOT);
}

// Overload: bolts cut out of paper jump off it, then the armor bursts.
function overload() {
  const T = FINISHER_TIMING.overloadBlast;
  open(VOLT[1], VOLT[2]);
  if (!fxFlags.reduced) {
    for (let i = some(10 * more, 4), of = i; i > 0; i--) bolt(((i + rnd() * 0.6) / of) * TAU, (1.3 + rnd() * 0.8) * k, (i / of) * (T - 0.02), i);
  }
  darts(VOLT, 26, d, 1, 2.8, 1.5, T);
  tongues(VOLT_BODY, 22, 1.25, 1.3, T);
  clouds(VOLT, 7, 1.1, 1, T);
  floorRing(VOLT, 11, 1.7, T);
  drops(BODY, 16, d, 1, 1.9, 1.6);
  parts(13);
  paint(BODY);
}
const VOLT_BODY: Set = [cBody, VOLT[1], cBody, VOLT[0]];
// One zigzag from the middle outward, there for 75 ms.
function bolt(angle: number, long: number, delay: number, i: number) {
  across(d);
  let a = angle, px = x, py = mid, pz = z;
  const seg = long / 4;
  for (let s = 0; s < 4; s++) {
    a = angle + (s % 2 ? -0.65 : 0.65);
    const c = Math.cos(a), e = Math.sin(a);
    to.set(u.x * c + v.x * e, u.y * c + v.y * e, u.z * c + v.z * e);
    const p = fx.pool.alloc('dart');
    if (!p) return;
    p.x = px + to.x * seg * 0.5; p.y = py + to.y * seg * 0.5; p.z = pz + to.z * seg * 0.5;
    px += to.x * seg; py += to.y * seg; pz += to.z * seg;
    const w = 0.24 * k * (1 - s * 0.18);
    p.setQuaternion(q.setFromUnitVectors(FORWARD, to));
    p.setScale(w, w, seg * 1.45);
    p.life = 0.075;
    p.delay = delay + s * 0.006;
    p.scaleFade = true;
    tint(p, VOLT, i, 0.95);
  }
}
const FORWARD = new THREE.Vector3(0, 0, 1);

// Prism: the whole wheel of colors, once round the shot, and all of them on the wall.
function prism() {
  open(WHITE, cMate);
  tongues(HUES, 30, 1.3, 1.25, 0, true);
  across(d);
  for (let i = some(24 * more, 12), of = i; i > 0; i--) {
    const p = ringed('dart', i, of, i % 2 ? 1.75 : 1.2, 10, 0.2);
    if (!p) break;
    p.align = true;
    p.setScale(0.17 * k, 0.17 * k, (i % 2 ? 1.4 : 0.9) * k);
    p.life = 0.2 + rnd() * 0.08;
    tint(p, HUES, Math.floor((i / of) * HUES.length), 0.95);
  }
  for (let i = some(22 * more, 8); i > 0; i--) {
    const p = thrown(fx, 'dart', x, mid, z, d, 1, quick((0.5 + rnd() * 1.1) * k, 5));
    if (!p) break;
    p.drag = 2.5;
    p.gravity = 16;
    p.vy += 2;
    bouncing(p, floor, 0.3);
    const s = (0.18 + rnd() * 0.16) * k;
    p.setScale(s, s * 0.35, s * 1.5);
    p.randomOrientation();
    p.randomSpin(8 + rnd() * 14);
    p.life = 0.7 + rnd() * 0.4;
    p.scaleFade = true;
    tint(p, HUES, i * 5, 0.85);
  }
  parts(8);
  paint(HUES_PAINT, 1);
}
const HUES_PAINT: Set = [HUES[0], HUES[7], HUES[4], HUES[2], HUES[9], HUES[1]];

// Strike: ten pins stand where the robot stood, and the rail is the ball. White, with rings
// in the robot's color; they fly, knock over and roll out.
function strike() {
  open(cRail, null, 1.5);
  across(d);
  const flat = Math.hypot(d.x, d.z) || 1, fx0 = d.x / flat, fz0 = d.z / flat;
  const big = Math.min(1.5, k);
  let i = 0;
  // Three floors of them, as tall as the robot: four, three, three.
  for (const [row, of] of [4, 3, 3].entries()) {
    for (let j = 0; j < of; j++, i++) {
      if (i && less < 0.5 && i % 2) continue;
      const p = fx.pool.alloc('pin');
      if (!p) return;
      const a = ((j + row * 0.5) / of) * TAU, r = 0.21 * big;
      const ox = Math.cos(a) * r, oz = Math.sin(a) * r;
      p.x = x + ox; p.y = mid + (0.52 * row - 0.62) * big; p.z = z + oz;
      // Along the shot, and apart from one another across it.
      const side = ox * -fz0 + oz * fx0, on = 3.2 + rnd() * 4.2;
      p.vx = (fx0 * on - fz0 * (side * 17 + (rnd() - 0.5) * 3)) * big;
      p.vz = (fz0 * on + fx0 * (side * 17 + (rnd() - 0.5) * 3)) * big;
      p.vy = (2.2 + rnd() * 3.4 + row * 0.5) * big;
      p.gravity = 19;
      bouncing(p, floor, 0.42);
      p.setScale(0.56 * big);
      // Over backwards, the way they were hit, each with a twist of its own.
      p.sax = fz0 + (rnd() - 0.5) * 0.8; p.say = (rnd() - 0.5) * 0.8; p.saz = -fx0 + (rnd() - 0.5) * 0.8;
      const l = Math.hypot(p.sax, p.say, p.saz) || 1;
      p.sax /= l; p.say /= l; p.saz /= l;
      p.spin = 9 + rnd() * 12;
      p.life = 1.15 + rnd() * 0.4;
      p.scaleFade = true;
      p.setRGB(cBody.r * 0.92, cBody.g * 0.92, cBody.b * 0.92);
    }
  }
  tongues(PINS, 11, 1.05, 0.95);
  clouds(PINS, 5);
  darts(PLAIN, 9, d, 1, 2.2);
  paint(BODY, 0.85);
}
const PINS: Set = [C(0xf2eee2), cBody, C(0xf2eee2)];

const FINISHERS: Record<KillEffectStyle, () => void> = {
  pulse, nova, starburst, voxel, ember, gibstorm, singularity, shatter, confetti, derez, vaporize, overload, prism, strike,
};

// `hit`: which way the rail went and where it struck. `victim`: the robot's color. `rail`:
// the killer's.
export function killBlast(ctx: FxContext, style: KillEffectStyle, hit: Struck, victim: THREE.Color, rail: THREE.Color, headshot: boolean, grade = 0) {
  fx = ctx;
  x = hit.x; y = hit.y; z = hit.z;
  d.set(hit.dx, hit.dy, hit.dz);
  head = headshot;
  step = grade;
  mid = headshot ? y - 0.35 : y;
  less = fxLevels.kills;
  k = killScale(x, y, z) * (1 + 0.09 * step) * (headshot ? 1.1 : 1);
  more = less * (1 + 0.3 * step + (headshot ? 0.2 : 0));
  lit = fxWorld.light();
  floor = floorUnder(x, y, z);
  cRail.copy(rail);
  cHeart.copy(headshot ? AMBER : rail).lerp(WHITE, 0.6);
  cBody.copy(victim);
  cShade.copy(victim).multiplyScalar(0.3);
  if (lit > 0.65) cMate.copy(victim).multiplyScalar(0.16).lerp(INK, 0.3);
  else cMate.setRGB(0.9, 0.88, 0.82);
  BACK.copy(d).multiplyScalar(-1);
  FINISHERS[style]();
  if (headshot) {
    // Straight up, like a cork: gold, whatever the finisher.
    HEAD_UP.set(d.x * 0.25, 1, d.z * 0.25).normalize();
    darts(GOLD, 14, HEAD_UP, 0.36, 3.1, 1.2, 0, y);
    drops(GOLD, 14, HEAD_UP, 0.32, 2.9, 2.5, 1.15, y);
  }
  // First blood, a chain, a streak: scraps of paper in the killer's color come down.
  if (step && !fxFlags.low && !fxFlags.reduced) scraps(PARTY, 9 * step * less, UP, 0.95, 1);
}
const PARTY: Set = [WHITE, cRail, AMBER];
