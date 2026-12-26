// Floors that carry you: the slides and the car wash of the Plaza. A box of the map with
// `carry` moves whoever stands on it that way, at that speed. You walk on it as on any floor,
// only the floor moves; what speed you have when you leave it is yours. No other map has one
// (tests/carry.test.ts). Shared: browser and server work it out the same.
import { PLAYER_RADIUS } from './constants';
import type { MapBox } from './maps/kit';
import type { Vec3 } from './types';

export type Carry = { x: number; z: number }; // m/s

const ON = 0.02; // m between the feet and the floor they stand on
// A slide is a stair of low boxes, best 0.25 m long (the eyes come down evenly then), and nobody
// hops on it: this far below, the next one still holds you, until you jump or boost.
export const HOLD = 0.45;

// Most maps have none: then nothing is looked for.
const known = new WeakMap<readonly MapBox[], readonly MapBox[]>();
function belts(boxes: readonly MapBox[]): readonly MapBox[] {
  let some = known.get(boxes);
  if (!some) known.set(boxes, (some = boxes.filter((b) => b.carry)));
  return some;
}

const under = (b: MapBox, p: Vec3, r: number) => p.x - r < b.max.x && p.x + r > b.min.x && p.z - r < b.max.z && p.z + r > b.min.z;

// What the floor under these feet does. Half on it, half beside it: the one in the middle counts,
// and if there is none, the highest.
export function carryUnder(boxes: readonly MapBox[], feet: Vec3): Carry | null {
  const some = belts(boxes);
  if (!some.some((b) => under(b, feet, PLAYER_RADIUS) && Math.abs(b.max.y - feet.y) < ON)) return null;
  let edge: MapBox | null = null;
  for (const b of boxes) {
    if (Math.abs(b.max.y - feet.y) >= ON || !under(b, feet, PLAYER_RADIUS)) continue;
    if (under(b, feet, 0)) return b.carry ?? null;
    edge ??= b;
  }
  return edge?.carry ?? null;
}

// The same for somebody else, whose place comes over the line and is rounded: nearly on it is on it.
export function carriedAt(boxes: readonly MapBox[], feet: Vec3): Carry | null {
  return belts(boxes).find((b) => under(b, feet, 0) && feet.y > b.max.y - 0.1 && feet.y < b.max.y + 0.25)?.carry ?? null;
}

// The next box of a slide right below the feet: its top. Null: another floor comes first, or none.
export function slideBelow(boxes: readonly MapBox[], feet: Vec3): number | null {
  let top: MapBox | null = null;
  for (const b of belts(boxes)) if (b.max.y <= feet.y + 1e-3 && b.max.y > feet.y - HOLD && under(b, feet, PLAYER_RADIUS) && (!top || b.max.y > top.max.y)) top = b;
  if (!top) return null;
  for (const b of boxes) if (b.max.y <= feet.y + 1e-3 && b.max.y > top.max.y && under(b, feet, PLAYER_RADIUS)) return null;
  return top.max.y;
}
