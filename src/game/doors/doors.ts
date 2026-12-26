// Noclip doors: a black doorway that lets you out of another one across the
// map, still moving as you were relative to the frame. One pure rule for the
// player, the bots, the server and the replays, so nobody has to be told that
// somebody went through: two positions a tick apart say it all. THREE-free.
//
// A door is an opening in a thick wall with a shallow recess behind it. The
// recess is ordinary solid geometry, so a rail that goes in stops there. The
// moment the middle of a body is `sill` metres inside the wall it is standing
// the same distance out of the other door, turned by the angle between the two.

import type { MapBox } from '../maps/kit';
import * as Math from '../sim-math';
import type { Vec3 } from '../types';

export type DoorFace = '+x' | '-x' | '+z' | '-z';
// Middle of the threshold: on the wall's surface, at floor height. `face` is
// the way you walk OUT of it.
export type DoorSpec = { id: string; x: number; y: number; z: number; face: DoorFace };
export type DoorPair = { a: DoorSpec; b: DoorSpec };
type WithDoors = { doors?: readonly DoorPair[] };

export const DOOR = {
  half: 1.2, // half the opening's width
  height: 3.2,
  depth: 1.4, // recess: deep enough that no speed reaches its back wall in one tick
  sill: 0.1, // how far in the change happens
  black: 0.34, // how far in the black sheet hangs (drawn only)
} as const;
// Two samples of one body further apart than this were not walked. Every pair
// is much further apart than that, and nobody covers it between two ticks.
export const DOOR_JUMP = 4;

const N: Record<DoorFace, readonly [number, number]> = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

export type DoorWay = { from: DoorSpec; to: DoorSpec; turn: number; cos: number; sin: number };

// Every way through, both directions, worked out once per map.
const waysOf = new WeakMap<readonly DoorPair[], DoorWay[]>();
export function doorWays(map: WithDoors): readonly DoorWay[] {
  const doors = map.doors;
  if (!doors?.length) return NONE;
  let list = waysOf.get(doors);
  if (!list) {
    list = doors.flatMap(({ a, b }) => [way(a, b), way(b, a)]);
    waysOf.set(doors, list);
  }
  return list;
}
const NONE: readonly DoorWay[] = [];

function way(from: DoorSpec, to: DoorSpec): DoorWay {
  const [ax, az] = N[from.face];
  const [bx, bz] = N[to.face];
  let turn = Math.atan2(bx, bz) - Math.atan2(-ax, -az);
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn <= -Math.PI) turn += Math.PI * 2;
  // Quarter turns: exact, so going there and back is free of rounding.
  return { from, to, turn, cos: Math.round(Math.cos(turn)), sin: Math.round(Math.sin(turn)) };
}

// The way out of a door, as a direction.
export const outward = (d: DoorSpec): { x: number; z: number } => ({ x: N[d.face][0], z: N[d.face][1] });
// How far out of the door's wall a point stands, and how far along it.
export const outOf = (d: DoorSpec, p: { x: number; z: number }): number => (p.x - d.x) * N[d.face][0] + (p.z - d.z) * N[d.face][1];
const along = (d: DoorSpec, p: { x: number; z: number }): number => (p.x - d.x) * N[d.face][1] - (p.z - d.z) * N[d.face][0];

export const inFrame = (d: DoorSpec, p: Vec3, slack: number): boolean =>
  Math.abs(along(d, p)) <= DOOR.half + slack && p.y >= d.y - 0.2 - slack && p.y <= d.y + DOOR.height + slack;

// A direction carried through.
export function turned(w: DoorWay, v: { x: number; z: number }): { x: number; z: number } {
  return { x: v.x * w.cos + v.z * w.sin, z: -v.x * w.sin + v.z * w.cos };
}
// A point carried through (works on either side of the wall).
export function carried(w: DoorWay, p: Vec3): Vec3 {
  const [ax, az] = N[w.from.face];
  const o = turned(w, { x: p.x - (w.from.x - ax * DOOR.sill), z: p.z - (w.from.z - az * DOOR.sill) });
  const [bx, bz] = N[w.to.face];
  return { x: w.to.x - bx * DOOR.sill + o.x, y: p.y + (w.to.y - w.from.y), z: w.to.z - bz * DOOR.sill + o.z };
}

// After a step that left a body at `p`: the way it has just gone through, or
// null. The caller moves it (`carried`) and turns its speed and view.
export function doorAt(map: WithDoors, p: Vec3): DoorWay | null {
  for (const w of doorWays(map)) {
    const out = outOf(w.from, p);
    if (out < -DOOR.sill && out > -DOOR.depth - 0.5 && inFrame(w.from, p, 0)) return w;
  }
  return null;
}

// ── two samples of one body ─────────────────────────────────────────────────
export type Transit = {
  way: DoorWay;
  moved: Vec3; // the distance really covered, in the first room's directions
  t: number; // 0..1 along it: where the threshold was
  at: Vec3; // the threshold on the way in …
  out: Vec3; // … and the same spot on the way out
};

// Did somebody at `from` and then at `to` go through a door in between? `slack`
// widens the frame a little for uploads that skipped a tick.
export function transit(map: WithDoors, from: Vec3, to: Vec3, slack = 0.15): Transit | null {
  const ways = doorWays(map);
  if (!ways.length || Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) < DOOR_JUMP) return null;
  let best: Transit | null = null;
  let bestLen = 12; // further than any gap between two samples can bridge
  for (let i = 0; i < ways.length; i++) {
    const w = ways[i];
    const back = ways[i ^ 1]; // the same pair, the other way
    const d0 = outOf(w.from, from);
    // (Somebody coasted a little way in between two updates counts as well.)
    if (d0 < -DOOR.depth - 0.5) continue;
    // Where `to` would be had the first room gone on behind the wall.
    const there = carried(back, to);
    const d1 = outOf(w.from, there);
    if (d1 > -DOOR.sill + 1e-3) continue;
    const moved = { x: there.x - from.x, y: there.y - from.y, z: there.z - from.z };
    const len = Math.hypot(moved.x, moved.y, moved.z);
    if (len >= bestLen) continue;
    const t = d0 - d1 > 1e-6 ? Math.max(0, Math.min(1, (d0 + DOOR.sill) / (d0 - d1))) : 0;
    const at = { x: from.x + moved.x * t, y: from.y + moved.y * t, z: from.z + moved.z * t };
    if (!inFrame(w.from, at, slack)) continue;
    best = { way: w, moved, t, at, out: carried(w, at) };
    bestLen = len;
  }
  return best;
}

export type Pose = { x: number; y: number; z: number; yaw?: number };
// Somebody between two samples, `f` of the way: straight on, or in one door and
// out of the other. Null = the two samples have no door between them.
export function between(map: WithDoors, a: Pose, b: Pose, f: number): { x: number; y: number; z: number; yaw: number } | null {
  const t = transit(map, a, b, 0.4);
  if (!t) return null;
  const p = { x: a.x + t.moved.x * f, y: a.y + t.moved.y * f, z: a.z + t.moved.z * f };
  const { turn } = t.way;
  let dy = (b.yaw ?? 0) - turn - (a.yaw ?? 0);
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  const yaw = (a.yaw ?? 0) + dy * f;
  return f < t.t ? { ...p, yaw } : { ...carried(t.way, p), yaw: yaw + turn };
}

// ── building one ────────────────────────────────────────────────────────────
// The thick wall a door is cut into: `d` stands on its surface, the wall runs
// from `u0` to `u1` along it (x for doors facing ±z, z for ±x) and up to `top`.
export function doorWall(d: DoorSpec, u0: number, u1: number, top: number, tag: string): MapBox[] {
  const [nx, nz] = N[d.face];
  const c = nx ? d.z : d.x;
  const box = (a: number, b: number, y0: number, y1: number, t = tag): MapBox | null => {
    if (b - a < 0.02 || y1 - y0 < 0.02) return null;
    const p0 = (nx ? d.x : d.z) - (nx + nz) * DOOR.depth;
    const p1 = nx ? d.x : d.z;
    const lo = Math.min(p0, p1);
    const hi = Math.max(p0, p1);
    return {
      min: nx ? { x: lo, y: y0, z: a } : { x: a, y: y0, z: lo },
      max: nx ? { x: hi, y: y1, z: b } : { x: b, y: y1, z: hi },
      tag: t,
    };
  };
  return [
    box(u0, c - DOOR.half, d.y, top),
    box(c + DOOR.half, u1, d.y, top),
    box(c - DOOR.half, c + DOOR.half, d.y + DOOR.height, top),
  ].filter((b): b is MapBox => b !== null);
}
