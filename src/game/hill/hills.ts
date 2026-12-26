// Where the hills are (King of the Hill). A hill is a rectangle on a floor, 5 to
// 7 m across, and the air over it: a jump on it still counts, a ledge below it
// does not. Shared by the server (which decides who is on it), the browser
// (which draws it) and scripts/hill-sim.ts (which these were chosen with).
// THREE-free.
import * as Math from '../sim-math';
import type { Vec3 } from '../types';

export type Hill = {
  id: string;
  x: number; // the middle
  y: number; // the floor
  z: number;
  w: number; // along x
  d: number; // along z
};

const UP = 3.7; // m over the floor: a jump and the air jump, or a block that stands on it
const DOWN = 0.7; // a crumb of the edge, not the next ledge

const hill = (id: string, x: number, y: number, z: number, w: number, d: number): Hill => ({ id, x, y, z, w, d });

// Three to five a map, thrown out without mercy: a grave (nobody stands on it for
// two seconds), a fortress (nobody gets the holder off), or a place nobody is at.
export const HILLS: Readonly<Record<string, readonly Hill[]>> = {
  causeway: [
    hill('north-gate', 0, 6, -24, 7, 6),
    hill('south-gate', 0, 6, 24, 7, 6),
    hill('west-keep', -39, 10.5, 0, 7, 7),
    hill('east-keep', 39, 10.5, 0, 7, 7),
  ],
  containeryard: [
    hill('west-roof', -28.5, 7.8, 2, 7, 7),
    hill('east-roof', 28.5, 7.8, -2, 7, 7),
    hill('west-stack', -13, 7.8, -5, 5, 6),
    hill('east-stack', 13, 7.8, 5, 5, 6),
  ],
  derrick: [
    hill('tower', 0, 6, 0, 6, 6),
    hill('south-pumps', -4, 3, 19, 7, 5),
    hill('north-pumps', 4, 3, -19, 7, 5),
  ],
  deepend: [
    hill('stands', -21.5, 7.2, 0, 6, 7),
    hill('tower', 21.5, 9.6, 0, 5, 9),
    hill('south-end', 13, 6, 11.3, 7, 6),
    hill('north-deck', -8.5, 6, -11.3, 7, 6),
  ],
  reactor: [
    hill('south-balcony', 0, 6, 31.8, 7, 6),
    hill('north-balcony', 0, 6, -31.8, 7, 6),
    hill('south-casing', -33, 4.5, 11, 7, 7),
    hill('north-tier', 35.5, 6, -14.5, 5, 7),
  ],
  lounge: [
    hill('table', 21, 7.5, 0, 7, 7),
    hill('coffee', -27.5, 4, 23, 7, 6),
    hill('carton', 22, 4.5, 19, 7, 6),
    hill('armchair', 1.2, 4.5, 20, 6.4, 5),
  ],
  nuketown: [
    hill('west-roof', -27, 9, 0, 7, 7),
    hill('east-roof', 27, 9, 0, 7, 7),
    hill('west-garage', -25, 4.5, -16.5, 7, 7),
    hill('east-garage', 25, 4.5, -16.5, 7, 7),
  ],
  backrooms: [
    hill('exit', 14, 8.2, -15, 7, 6),
    hill('pillars', -10, 8.2, -14.6, 6, 6),
    hill('wrong', 15, 8.2, 13, 7, 6),
    hill('shallows', -18.5, 2, 0, 7, 7),
  ],
  library: [
    hill('north-loft', 13, 7.6, -15, 7, 6),
    hill('south-loft', -13, 7.6, 15, 7, 6),
    hill('east-room', 13.45, 3.8, -4.6, 4.8, 6),
    hill('west-room', -13.45, 3.8, 4.6, 4.8, 6),
  ],
};

export const hillsOf = (mapId: string): readonly Hill[] => HILLS[mapId] ?? [];

export const onHill = (h: Hill, p: Vec3): boolean =>
  Math.abs(p.x - h.x) <= h.w / 2 && Math.abs(p.z - h.z) <= h.d / 2 && p.y >= h.y - DOWN && p.y <= h.y + UP;
