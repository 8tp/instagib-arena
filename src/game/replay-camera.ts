// Where the replay cameras stand: pure geometry against the map's boxes, so no
// lens ends up in a wall. THREE-free.

import { rayAabb } from './collision';
import { EYE_HEIGHT } from './constants';
import type { AABB, Vec3 } from './types';

const MARGIN = 0.3; // the lens stays this far off walls
const CHEST = 1.1;
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box: AABB = { min: v(0, 0, 0), max: v(0, 0, 0) };

// How far a lens can go from `from` along `dir` (any length) before a wall,
// up to `dist`: a sphere sweep, so it can't graze a corner or slip a crack.
export function room(boxes: readonly AABB[], from: Vec3, dir: Vec3, dist: number, margin = MARGIN): number {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-6) return 0;
  const d = v(dir.x / len, dir.y / len, dir.z / len);
  let best = dist;
  for (const b of boxes) {
    box.min.x = b.min.x - margin; box.min.y = b.min.y - margin; box.min.z = b.min.z - margin;
    box.max.x = b.max.x + margin; box.max.y = b.max.y + margin; box.max.z = b.max.z + margin;
    const t = rayAabb(from, d, box);
    if (t !== null && t < best) best = Math.max(0, t);
  }
  return best;
}

export function clearLine(boxes: readonly AABB[], a: Vec3, b: Vec3): boolean {
  const dir = v(b.x - a.x, b.y - a.y, b.z - a.z);
  const len = Math.hypot(dir.x, dir.y, dir.z);
  return len < 1e-3 || room(boxes, a, dir, len, 0) >= len - 0.05;
}

const at = (p: Vec3, d: Vec3, k: number): Vec3 => v(p.x + d.x * k, p.y + d.y * k, p.z + d.z * k);
const turn = (x: number, z: number, a: number): Vec3 =>
  v(x * Math.cos(a) + z * Math.sin(a), 0, -x * Math.sin(a) + z * Math.cos(a));

// ── The portraits (killcam, winner, play-of-the-game intro) ──────────────────

const ramp = (x: number, from: number, to: number) => Math.max(0, Math.min(1, (x - from) / (to - from)));
const HALF_VIEW = 0.47; // radians either side of the lens's axis, at 16:9
const LEAN = 0.17; // the axis points this far left of the robot (they stand on the right)

// How far you see from `from` along the unit vector `d`, up to `far`.
function sight(boxes: readonly AABB[], from: Vec3, d: Vec3, far: number): number {
  let best = far;
  for (const b of boxes) {
    const t = rayAabb(from, d, b);
    if (t !== null && t < best) best = t;
  }
  return best;
}

// How good a background is, 0–1: a wall close behind is a black slab, a view into
// the map is the point. The left side counts for more: nothing stands in front.
function backdrop(boxes: readonly AABB[], lens: Vec3, yaw: number): number {
  let sum = 0;
  let of = 0;
  for (let i = -2; i <= 2; i++) {
    const a = yaw + LEAN + (i / 2) * HALF_VIEW;
    const deep = sight(boxes, lens, v(-Math.sin(a), 0, -Math.cos(a)), 45);
    const w = i > 0 ? 1.4 : 1;
    sum += w * ramp(deep, 5, 15) * (deep >= 45 ? 0.75 : 1); // (only sky is a little plain)
    of += w;
  }
  return sum / of;
}

// Where a portrait is taken: which of the places (best first), and the yaw of the
// lens around the subject. Room for the lens, then the background, then the side
// that was asked for (`wanted`), then the order of the places.
export function portraitSpot(boxes: readonly AABB[], places: readonly Vec3[], wanted: number | null, dist: number): { feet: Vec3; yaw: number } {
  let best = { feet: places[0], yaw: wanted ?? 0 };
  let bestS = -Infinity;
  let bestN = 0;
  let bestOff = 0;
  const judge = (n: number, off: number) => {
    const p = places[n];
    const focus = v(p.x, p.y + 1.1, p.z);
    const yaw = (wanted ?? 0) + off;
    const d = v(Math.sin(yaw), 0, Math.cos(yaw));
    const reach = room(boxes, focus, d, dist);
    const front = reach / dist;
    const base = front * 2 - n * 0.06 - (wanted === null ? 0 : Math.abs(off) * 0.35);
    if (base + (front > 0.6 ? 2.4 : 0) <= bestS) return; // (the best background would not save it)
    const s = base + (front > 0.6 ? backdrop(boxes, at(focus, d, reach), yaw) * 2.4 : 0);
    if (s <= bestS + 1e-6) return;
    bestS = s;
    best = { feet: p, yaw };
    bestN = n;
    bestOff = off;
  };
  // Eight ways round each place, then a little either side of the best.
  for (let n = 0; n < places.length; n++) {
    for (let i = 0; i < 8; i++) judge(n, (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4));
  }
  const n = bestN;
  const off = bestOff;
  judge(n, off + Math.PI / 8);
  judge(n, off - Math.PI / 8);
  return best;
}

// ── The killcam's board ──────────────────────────────────────────────────────

// The killer's card stands behind them as a real board. Metres; `side`: its
// middle is this far right of them, `lens`: how far the camera stands, looking
// level from `eye`, with them `off` right of the middle of the picture.
export const BOARD = { w: 4.2, h: 1.83, frame: 0.1, thick: 0.08, back: 0.9, side: 0.87, wall: 1.5, lens: 7, eye: 1.25, off: 0.54 };
const LENS_MIN = 4.2;
const REACH = BOARD.w / 2 + BOARD.frame;
const NUDGES = [1, 2]; // a step or two aside may be all it takes
const HEIGHTS = [0.35, 1.1, 1.9];

export type BoardSpot = { feet: Vec3; yaw: number; dist: number };

// The board's own axes for a lens at `yaw`: x to the right in the picture, z away.
export function boardAt(feet: Vec3, yaw: number, x: number, y: number, z: number): Vec3 {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return v(feet.x + c * x - s * z, feet.y + y, feet.z - s * x - c * z);
}

function floorNear(boxes: readonly AABB[], p: Vec3): boolean {
  const deep = sight(boxes, p, v(0, -1, 0), 2);
  return deep > 0.2 && deep < 0.75; // (`p` is half a metre above the feet)
}

// Room for the board behind `feet` seen from `yaw`: nothing within 1.5 m behind
// them, nothing in the board, floor under it, and the lens sees it. How far the
// lens may stand, or 0.
function boardFits(boxes: readonly AABB[], feet: Vec3, yaw: number): number {
  const p = (x: number, y: number, z: number) => boardAt(feet, yaw, x, y, z);
  const back = v(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = v(Math.cos(yaw), 0, -Math.sin(yaw));
  const left = v(-right.x, 0, -right.z);
  for (const y of HEIGHTS) if (room(boxes, p(0, y, 0), back, BOARD.wall, 0.2) < BOARD.wall) return 0;
  if (!floorNear(boxes, p(-1, 0.5, BOARD.back)) || !floorNear(boxes, p(BOARD.side, 0.5, BOARD.back))) return 0;
  const toLeft = REACH - BOARD.side;
  const toRight = REACH + BOARD.side;
  for (const y of HEIGHTS) {
    if (room(boxes, p(0, y, BOARD.back), left, toLeft, 0.1) < toLeft) return 0;
    if (room(boxes, p(0, y, BOARD.back), right, toRight, 0.1) < toRight) return 0;
  }
  const from = p(0, BOARD.eye, 0);
  const to = p(-BOARD.off, BOARD.eye, -BOARD.lens);
  const free = room(boxes, from, v(to.x - from.x, 0, to.z - from.z), BOARD.lens) / BOARD.lens;
  const dist = Math.floor(free * BOARD.lens * 10) / 10;
  if (dist < LENS_MIN) return 0;
  const lens = p(-BOARD.off, BOARD.eye, -dist);
  let hidden = 0;
  for (const x of [-1.1, BOARD.side, 2.4]) for (const y of [0.5, 1.6]) if (!clearLine(boxes, lens, p(x, y, BOARD.back - 0.1))) hidden++;
  return hidden > 1 ? 0 : dist;
}

// Where the killer and their board can stand: at `at`, or a step aside, seen from
// as near to `wanted` (where you fell) as the walls allow. Null = no room for it.
export function boardSpot(all: readonly AABB[], at: Vec3, wanted: number): BoardSpot | null {
  const far = BOARD.lens + 4;
  const boxes = all.filter((b) => b.max.x > at.x - far && b.min.x < at.x + far && b.max.z > at.z - far && b.min.z < at.z + far && b.max.y > at.y - 1.6 && b.min.y < at.y + 3);
  const best = (feet: Vec3, ways: number): BoardSpot | null => {
    let spot: BoardSpot | null = null;
    let top = -Infinity;
    for (let i = 0; i < ways; i++) {
      const off = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * ((Math.PI * 2) / ways);
      if (1 - Math.abs(off) * 0.2 <= top) break; // (they only get worse from here)
      const dist = boardFits(boxes, feet, wanted + off);
      const s = dist / BOARD.lens - Math.abs(off) * 0.2;
      if (dist && s > top) {
        top = s;
        spot = { feet, yaw: wanted + off, dist };
      }
    }
    return spot;
  };
  const here = best(at, 24);
  if (here) return here;
  const chest = v(at.x, at.y + CHEST, at.z);
  for (const far of NUDGES) {
    for (let i = 0; i < 8; i++) {
      const a = wanted + (i * Math.PI) / 4;
      const d = v(Math.sin(a), 0, Math.cos(a));
      const feet = v(at.x + d.x * far, at.y, at.z + d.z * far);
      if (room(boxes, chest, d, far) < far || !floorNear(boxes, v(feet.x, feet.y + 0.5, feet.z))) continue;
      const spot = best(feet, 12);
      if (spot) return spot;
    }
  }
  return null;
}

// ── The run-in ───────────────────────────────────────────────────────────────

type Tracked = Vec3 & { t: number; yaw?: number };

// Where a run-in should start so that it opens on something: just before the
// target comes into the shooter's view for good. Between `min` and `max` seconds
// before the shot. Tracks are oldest first.
export function leadIn(boxes: readonly AABB[], shooter: readonly Tracked[], victim: readonly Tracked[], killT: number, min: number, max: number): number {
  let from = killT;
  let missed = 0;
  let j = victim.length - 1;
  for (let i = shooter.length - 1; i >= 0; i--) {
    const s = shooter[i];
    if (s.t < killT - max) break;
    while (j > 0 && victim[j].t > s.t + 1e-3) j--;
    const q = victim[j];
    if (!q || Math.abs(q.t - s.t) > 0.1) break; // (they had not spawned yet)
    const eye = v(s.x, s.y + EYE_HEIGHT, s.z);
    const look = s.yaw ?? 0;
    const dx = q.x - s.x;
    const dz = q.z - s.z;
    const facing = (-Math.sin(look) * dx - Math.cos(look) * dz) / Math.max(1e-3, Math.hypot(dx, dz));
    const seen = facing > 0.75 && (clearLine(boxes, eye, v(q.x, q.y + CHEST, q.z)) || clearLine(boxes, eye, v(q.x, q.y + 1.7, q.z)));
    if (seen) {
      from = s.t;
      missed = 0;
    } else if (++missed > 6) break; // out of view for a fifth of a second: that was another moment
  }
  return Math.max(killT - max, Math.min(killT - min, from - 0.25));
}

// ── Outside views of a kill ──────────────────────────────────────────────────

export type OutsideView = {
  from: Vec3; // lens at the cut…
  to: Vec3; // …and where it has drifted to by the last frame
  look: Vec3;
  fov: number;
  rides?: Vec3; // over the shoulder: the head it was set up behind, and moves with
};

// By the victim: they stand in the foreground, the rail arrives from the
// shooter behind them. Null when the walls leave no such view.
export function victimView(boxes: readonly AABB[], shooterFeet: Vec3, victimFeet: Vec3): OutsideView | null {
  const chest = v(victimFeet.x, victimFeet.y + CHEST, victimFeet.z);
  const eye = v(shooterFeet.x, shooterFeet.y + EYE_HEIGHT, shooterFeet.z);
  const dx = victimFeet.x - shooterFeet.x;
  const dz = victimFeet.z - shooterFeet.z;
  const flat = Math.hypot(dx, dz);
  if (flat < 1.5) return null;
  const range = Math.hypot(flat, victimFeet.y - shooterFeet.y);
  const want = 3.6;
  let best: OutsideView | null = null;
  let bestS = 0;
  for (const deg of [38, 55, 24, 75, 95, 120]) {
    for (const side of [1, -1]) {
      const d = turn(dx / flat, dz / flat, side * deg * (Math.PI / 180));
      d.y = 0.16;
      const r = room(boxes, chest, d, want);
      if (r < 2.3) continue;
      const from = at(chest, d, r);
      let s = r / want - Math.abs(deg - 38) / 160;
      if (clearLine(boxes, from, eye)) s += 0.9;
      if (clearLine(boxes, from, v(shooterFeet.x, shooterFeet.y + 0.6, shooterFeet.z))) s += 0.2;
      if (s <= bestS) continue;
      bestS = s;
      // Aim between the two, nearer the victim: both stay in the picture.
      const toV = v(chest.x - from.x, chest.y - from.y, chest.z - from.z);
      const toS = v(eye.x - from.x, eye.y - from.y, eye.z - from.z);
      const lv = Math.hypot(toV.x, toV.y, toV.z);
      const ls = Math.hypot(toS.x, toS.y, toS.z);
      const look = v(
        from.x + ((toV.x / lv) * 0.62 + (toS.x / ls) * 0.38) * lv,
        from.y + ((toV.y / lv) * 0.62 + (toS.y / ls) * 0.38) * lv,
        from.z + ((toV.z / lv) * 0.62 + (toS.z / ls) * 0.38) * lv,
      );
      const d2 = turn(d.x, d.z, side * 0.12);
      d2.y = d.y;
      const to = at(chest, d2, Math.min(r, room(boxes, chest, d2, want)) * 0.94);
      best = { from, to, look, fov: range < 8 ? 62 : 54 };
    }
  }
  return best;
}

const FAR = 42; // past this the victim is a speck from behind anyone's shoulder

// Over the shooter's shoulder: their robot in the foreground, the victim down
// range. Null without room behind them.
export function shoulderView(boxes: readonly AABB[], shooterFeet: Vec3, victimFeet: Vec3): OutsideView | null {
  const head = v(shooterFeet.x, shooterFeet.y + EYE_HEIGHT - 0.05, shooterFeet.z);
  const chest = v(victimFeet.x, victimFeet.y + CHEST, victimFeet.z);
  const dx = chest.x - head.x;
  const dy = chest.y - head.y;
  const dz = chest.z - head.z;
  const flat = Math.hypot(dx, dz);
  const range = Math.hypot(flat, dy);
  if (flat < 2 || range > FAR) return null;
  const fx = dx / flat;
  const fz = dz / flat;
  let best: OutsideView | null = null;
  let bestS = 0;
  // Over the left shoulder first: they stand on the right, the plate is on the left.
  for (const side of [-1, -0.75, 1]) {
    // Right of the facing (fx,fz) is (−fz, fx).
    const back = v(-fx * 2.9 - fz * 1.35 * side, 0.45 - (dy / range) * 1.4, -fz * 2.9 + fx * 1.35 * side);
    const want = Math.hypot(back.x, back.y, back.z);
    const r = room(boxes, head, back, want);
    if (r < (side < 0 ? 1.7 : 2)) continue;
    const from = at(head, back, r / want);
    let s = r / want + (side < 0 ? 0.6 : 0);
    if (clearLine(boxes, from, chest)) s += 0.8;
    if (s <= bestS) continue;
    bestS = s;
    // The victim, a little toward the shooter.
    const toH = v(head.x - from.x, head.y - from.y, head.z - from.z);
    const toC = v(chest.x - from.x, chest.y - from.y, chest.z - from.z);
    const lh = Math.hypot(toH.x, toH.y, toH.z);
    const lc = Math.hypot(toC.x, toC.y, toC.z);
    const mix = (a: number, b: number) => ((a / lc) * 0.88 + (b / lh) * 0.12) * lc;
    const look = v(from.x + mix(toC.x, toH.x), from.y + mix(toC.y, toH.y), from.z + mix(toC.z, toH.z));
    // A long shot is watched through a longer lens, so the hit is seen.
    const fov = Math.max(32, Math.min(56, 62 - range * 0.75));
    best = { from, to: v(from.x + fx * 0.35, from.y + 0.02, from.z + fz * 0.35), look, fov, rides: head };
  }
  return best;
}
