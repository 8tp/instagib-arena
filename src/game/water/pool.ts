// Water on a map: where the pool is and how its tide runs. A map without
// `water` never touches any of this. THREE-free (server + bots import it).

import type { Vec3 } from '../types';
import { tideAt, type Tide, type TideSpec } from './tide';

export type WaterSpec = {
  // Footprint of the pool (everything solid inside it simply stays dry).
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  well: { x: number; z: number }; // middle of the deepest part: drain and inlets
  tide: TideSpec;
};

// What a body is moving through this tick. null = air (every other map).
export type Medium = {
  surfaceY: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
} | null;

type WetMap = { water?: WaterSpec };

export function tideFor(map: WetMap, matchMs: number): Tide | null {
  return map.water ? tideAt(map.water.tide, matchMs) : null;
}

export function mediumAt(map: WetMap, matchMs: number): Medium {
  const w = map.water;
  if (!w) return null;
  return { surfaceY: tideAt(w.tide, matchMs).level, x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1 };
}

// How far a body standing at `feet` is under the surface (m, ≤ 0 = dry).
export function depthAt(m: Medium, feet: Vec3): number {
  if (!m || feet.x < m.x0 || feet.x > m.x1 || feet.z < m.z0 || feet.z > m.z1) return 0;
  return m.surfaceY - feet.y;
}
