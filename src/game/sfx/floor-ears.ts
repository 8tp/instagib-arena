// Floors underfoot, box by box (floors.ts says how far a step carries on each;
// this is what it sounds like). Where somebody walks can be told with closed
// eyes: stone clicks, boards knock and creak, the old stairs groan, carpet hardly speaks.
import type { ArenaMap } from '../arena-map-data';
import { stepReach, tagUnder } from '../floors';
import { glide, perc, vary, type Voice } from './core';
import type { Ears } from './engine';
import { mapAudio } from './map-audio';
import type { SurfaceProfile } from './movement-sfx';

// One board in three complains.
const creak = (v: Voice, share = 0.34) => {
  if (Math.random() > share) return;
  const t = v.t + 0.03;
  const f = vary(310, 0.25);
  const o = v.osc('sawtooth', f, t, t + 0.16);
  glide(o.frequency, t, f, f * vary(1.35, 0.12), 0.12);
  const bp = v.filter('bandpass', vary(900, 0.2), 6);
  o.connect(bp);
  const g = v.gain(0, v.out);
  bp.connect(g);
  perc(g.gain, t, 0.5, 0.03, 0.09);
};
// An old staircase: every tread does, and the case under it booms.
const groan = (v: Voice) => {
  creak(v, 1);
  const o = v.osc('sine', vary(128, 0.06), v.t, v.t + 0.2);
  const g = v.gain(0, v.out);
  o.connect(g);
  perc(g.gain, v.t, 0.45, 0.002, 0.14);
};

const STONE: SurfaceProfile = { thump: 92, body: 1750, click: 4200, grit: 0.6, ring: 2100, ringQ: 7, ringAmt: 0.025 };
const CARPET: SurfaceProfile = { thump: 78, body: 520, click: 1500, grit: 0.06, ring: 0, ringQ: 1, ringAmt: 0 };
const BOARDS: SurfaceProfile = { thump: 118, body: 980, click: 1900, grit: 0.3, ring: 230, ringQ: 6, ringAmt: 0.09, extra: (v) => creak(v) };
const FLIGHT: SurfaceProfile = { thump: 104, body: 1150, click: 2300, grit: 0.35, ring: 190, ringQ: 9, ringAmt: 0.16, extra: groan };
const MADE: Record<string, SurfaceProfile> = {
  floor: STONE, plinth: STONE, stair: STONE, rug: CARPET, upper: CARPET, loft: CARPET, flight: FLIGHT,
};

export class FloorEars implements Ears {
  constructor(private readonly map: ArenaMap, private readonly id: string) {}
  hear() {}
  leave() {}
  floor(x: number, y: number, z: number): SurfaceProfile {
    return MADE[tagUnder(this.map, { x, y, z }, 2.5)] ?? BOARDS;
  }
  reach(x: number, y: number, z: number): number {
    return stepReach(this.map, { x, y, z }, 1, 0);
  }
  bed() {
    return mapAudio(this.id).bed;
  }
}
