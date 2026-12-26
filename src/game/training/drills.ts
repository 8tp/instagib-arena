// What happens in each drill: which robots come, from where, and what they do.
// Where they stand follows the real maps, where a kill's distance is 6.5 m (one in
// ten), 10 (one in four), 16 (half), 22 (three in four) and 29 m (nine in ten).

import { DECK } from '../maps/training';
import * as Math from '../sim-math';
import type { AABB, Vec3 } from '../types';
import type { DrillId } from './hud';
import { circle, drop, flier, peek, shuffle, strafe, type Area, type Pilot } from './robots';
import type { Dice } from './seed';

export type AimDrill = 'flick' | 'strafe' | 'air' | 'doors' | 'behind' | 'heads';
export type { DrillId } from './hud';
export const DRILLS: readonly DrillId[] = ['warmup', 'flick', 'strafe', 'air', 'doors', 'behind', 'heads', 'duel', 'course'];

export const LENGTH: Record<AimDrill, number> = { flick: 40, strafe: 40, air: 40, doors: 40, behind: 40, heads: 40 };
// The warm-up, without a stop: hands, then feet, then somebody who shoots back.
export type Part = AimDrill | 'roam' | 'duel';
export const WARMUP: readonly { drill: Part; seconds: number }[] = [
  { drill: 'flick', seconds: 20 },
  { drill: 'roam', seconds: 25 },
  { drill: 'duel', seconds: 30 },
];

const p = (x: number, z: number, top = DECK): Vec3 => ({ x, y: top + 0.05, z });

// ── somebody steps out ──────────────────────────────────────────────────────
type Band = 'close' | 'near' | 'mid' | 'far' | 'long';
const BANDS: readonly { band: Band; weight: number }[] = [
  { band: 'close', weight: 24 }, // to 11 m
  { band: 'near', weight: 26 }, // to 16
  { band: 'mid', weight: 26 }, // to 22
  { band: 'far', weight: 15 }, // to 31
  { band: 'long', weight: 9 },
];
export type Spot = { band: Band; hide: Vec3; show: Vec3; via?: Vec3; door?: boolean };
export const SPOTS: readonly Spot[] = [
  { band: 'close', hide: p(-25.7, 10.6), show: p(-22.4, 10.8), door: true }, // round the end of the near wall
  { band: 'close', hide: p(-9, 9.2), show: p(-13.2, 11.2), via: p(-11.6, 9.6), door: true }, // round the near ledge
  { band: 'near', hide: p(-30.6, 10.6), show: p(-27.9, 12), via: p(-27.9, 10.7), door: true }, // the near doorway
  { band: 'near', hide: p(-25.7, 10.6), show: p(-27.8, 13), via: p(-27.8, 10.8), door: true }, // … and through it
  { band: 'near', hide: p(-9, 9.2), show: p(-12.4, 8.2) },
  { band: 'near', hide: p(-25.7, 10.6), show: p(-21.6, 7.8) },
  { band: 'mid', hide: p(-26.3, 0), show: p(-24, 0.4), door: true }, // the house
  { band: 'mid', hide: p(-22, 0), show: p(-19.7, 0.4), door: true },
  { band: 'mid', hide: p(-30.6, 0), show: p(-28.4, 0.4), door: true },
  { band: 'mid', hide: p(-22, 0), show: p(-19.6, 2.8), via: p(-19.6, 0.4) },
  { band: 'far', hide: p(-5.5, -5), show: p(-9.2, -4.4), door: true },
  { band: 'far', hide: p(-17.4, -11), show: p(-14.4, -10), door: true },
  { band: 'long', hide: p(-4, -15), show: p(-8.6, -14.2) },
  { band: 'long', hide: p(-11.7, -24), show: p(-7.6, -20.4), via: p(-9.3, -23.8) },
];

// ── somebody is out there ───────────────────────────────────────────────────
type Zone = Area & { weight: number; top: number };
const z = (weight: number, x0: number, x1: number, z0: number, z1: number, top = DECK): Zone => ({ weight, x0, x1, z0, z1, top });
export const GROUND: readonly Zone[] = [
  z(24, -23.6, -12, 9.4, 13.2),
  z(28, -24, -14.4, 5.6, 9.2),
  z(20, -26, -14.2, 2.9, 5.4),
  z(7, -31, -17, -4, 1.2, DECK + 3.5), // the lower roof
  z(7, -15.4, -9.6, -9.4, -4.4),
  z(3, -15.4, -9, -15.2, -11),
];
export const SKY: readonly Zone[] = [
  z(26, -24, -12, 9.4, 13.2),
  z(30, -25, -14, 4.6, 9.2),
  z(16, -31, -17, -4, 1.2, DECK + 3.5),
  z(16, -15.4, -9.6, -9.4, -2),
  z(12, -31, -14, -9.4, -5.6, DECK + 7),
];
const LEDGES: readonly { from: Vec3; edge: Vec3; below: Zone; weight: number }[] = [
  { weight: 3, from: p(-7, 10.8, DECK + 3), edge: p(-11.4, 12, DECK + 3), below: SKY[0] },
  { weight: 3, from: p(-24, -3.6, DECK + 3.5), edge: p(-22, 3, DECK + 3.5), below: SKY[1] },
  { weight: 2, from: p(-3, -12, DECK + 5), edge: p(-8, -9, DECK + 5), below: SKY[3] },
];

// Only the head: robots behind chest-high walls, and robots in the open whose
// body does not count.
const LOW_WALLS: readonly { a: Vec3; b: Vec3; weight: number }[] = [
  { weight: 4, a: p(-13, 4.2), b: p(-8.5, 4.2) },
  { weight: 2, a: p(-14.5, -17.6), b: p(-9.5, -17.6) },
];

export type Entry = { at: Vec3; pilot: Pilot; stay: number; key: string };

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

// The next place somebody steps out of: not where the last one stood, and far
// enough from it that you have to move the mouse.
export function nextSpot(d: Dice, from: Vec3, last: Spot | null, doors: boolean): Spot {
  const angle = (s: Spot) => Math.atan2(s.show.x - from.x, from.z - s.show.z);
  const list = SPOTS.filter((s) => s !== last && (!doors || s.door) && (!last || Math.abs(angle(s) - angle(last)) > 0.17));
  const bands = BANDS.filter((b) => list.some((s) => s.band === b.band));
  const band = d.weighted(bands).band;
  return d.pick(list.filter((s) => s.band === band));
}

export const stepOut = (s: Spot): Pilot => peek(s.hide, s.show, s.via);

const place = (d: Dice, a: Zone): Vec3 => ({ x: d.range(a.x0 + 1, a.x1 - 1), y: a.top + 0.05, z: d.range(a.z0 + 0.8, a.z1 - 0.8) });
const other = <T extends { weight: number }>(d: Dice, list: readonly T[], taken: readonly string[]): { zone: T; key: string } => {
  const free = list.map((zone, i) => ({ zone, key: String(i), weight: zone.weight })).filter((x) => !taken.includes(x.key));
  return d.weighted(free.length ? free : list.map((zone, i) => ({ zone, key: String(i), weight: zone.weight })));
};

export function strafer(d: Dice, taken: readonly string[]): Entry {
  const { zone, key } = other(d, GROUND, taken);
  return { at: place(d, zone), pilot: strafe(zone, d.fork()), stay: Infinity, key };
}

export function airborne(d: Dice, taken: readonly string[]): Entry {
  if (d.chance(0.25)) {
    const l = d.weighted(LEDGES);
    return { at: { ...l.from }, pilot: drop(l.edge, l.below, d.fork()), stay: Infinity, key: 'ledge' };
  }
  const { zone, key } = other(d, SKY, taken);
  return { at: place(d, zone), pilot: flier(zone, d.fork()), stay: Infinity, key };
}

export function headOnly(d: Dice, taken: readonly string[]): Entry {
  if (d.chance(0.5)) {
    const list = LOW_WALLS.map((w, i) => ({ ...w, key: `low${i}` })).filter((w) => !taken.includes(w.key));
    if (list.length) {
      const w = d.weighted(list);
      const k = d.next();
      return { at: { x: w.a.x + (w.b.x - w.a.x) * k, y: w.a.y, z: w.a.z }, pilot: shuffle(w.a, w.b, d.fork()), stay: Infinity, key: w.key };
    }
  }
  const { zone, key } = other(d, GROUND, taken);
  const y = zone.top + 0.05;
  const mid = (zone.z0 + zone.z1) / 2;
  const a = { x: zone.x0 + 0.8, y, z: mid };
  const b = { x: zone.x1 - 0.8, y, z: mid };
  return { at: { x: d.range(a.x, b.x), y, z: mid }, pilot: shuffle(a, b, d.fork()), stay: Infinity, key };
}

// ── out there with them ─────────────────────────────────────────────────────
// The warm-up's second part: you are on the floor of the range, they are around
// you, as near as in a match. Free ground, box by box.
export const ROAM_AT: Vec3 = p(-17.5, 13);
export const ROAM_ZONE: AABB = { min: { x: -34.8, y: DECK - 0.5, z: -25.5 }, max: { x: -0.2, y: DECK + 9, z: 17.4 } };
const FLOORS: readonly Zone[] = [
  z(5, -23.6, -11.4, 6.4, 16.6), z(3, -34, -25, 2.8, 10.8), z(2, -34, -25.4, 13, 16.6), z(3, -15.2, -8, -9.4, 4.3), z(2, -4.8, -0.8, -1.8, 16), z(2, -31, -17, -4, 1.2, DECK + 3.5),
];
export function around(d: Dice, me: Vec3, yaw: number, others: readonly Vec3[]): Entry {
  let best: { zone: Zone; at: Vec3 } | null = null;
  let most = -Infinity;
  for (let i = 0; i < 14; i++) {
    const zone = d.weighted(FLOORS);
    const at = place(d, zone);
    const far = dist(at, me);
    const turn = Math.atan2(-(at.x - me.x), -(at.z - me.z)) - yaw;
    const side = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    // 8 to 15 m away, to the front or the side, and not where another one is.
    const good = -Math.max(0, 8 - far) * 2 - Math.max(0, far - 15) - Math.max(0, side - 1.5) * 4 - (others.some((o) => dist(o, at) < 5) ? 3 : 0) + d.next();
    if (good > most) [most, best] = [good, { zone, at }];
  }
  const { zone, at } = best!;
  const part = { ...zone, x0: Math.max(zone.x0, at.x - 5), x1: Math.min(zone.x1, at.x + 5), z0: Math.max(zone.z0, at.z - 4), z1: Math.min(zone.z1, at.z + 4) };
  return { at, pilot: d.chance(0.7) ? strafe(part, d.fork()) : flier(part, d.fork()), stay: Infinity, key: '' };
}

// ── somebody behind you ─────────────────────────────────────────────────────
// In the pit, around this spot.
export const BEHIND_AT: Vec3 = p(21, 0.5, 0);
export const BEHIND_ZONE: AABB = { min: { x: 18.5, y: -0.5, z: -2 }, max: { x: 23.5, y: 6, z: 3 } };
const RING: readonly Vec3[] = [
  p(29.5, 1, 0), p(28.5, -4, 0), p(24, -5.5, 0), p(29, 5.5, 0), p(23, 8.5, 0), p(18.6, 9.5, 0),
  p(14.5, 7.5, 0), p(13, 2.5, 0), p(12.4, -1.6, 0), p(8.6, 0.5, 3), p(28.5, -8.2, 4.6),
];
// A place out of your sight, `yaw` being where you look. Not right behind you:
// there both ears hear the same, and nobody could say which way to turn.
export function behindYou(d: Dice, me: Vec3, yaw: number, stop: number): Entry {
  const off = (s: Vec3) => Math.abs(Math.atan2(Math.sin(Math.atan2(-(s.x - me.x), -(s.z - me.z)) - yaw), Math.cos(Math.atan2(-(s.x - me.x), -(s.z - me.z)) - yaw)));
  let list = RING.filter((s) => dist(s, me) > 5 && off(s) > 1.75 && off(s) < 2.7);
  if (!list.length) list = [...RING].sort((a, b) => off(b) - off(a)).slice(0, 2);
  const s = d.pick(list);
  return { at: { ...s, y: s.y + 0.9 }, pilot: circle(d.fork(), stop), stay: Infinity, key: 'behind' };
}
