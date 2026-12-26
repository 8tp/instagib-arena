// Where the water meets the building at a given level: for each cell of the
// pool, the distance to the nearest wall standing in the water and how far
// down the bottom is. Drives foam at walls and steps, the thin edge on the
// steps, and which cells ripples run into. THREE-free.

import type { AABB } from '../types';
import type { WaterSpec } from './pool';

export type Grid = { nx: number; nz: number; cell: number; x0: number; z0: number };

export function gridFor(s: WaterSpec, cell: number): Grid {
  return { nx: Math.round((s.x1 - s.x0) / cell), nz: Math.round((s.z1 - s.z0) / cell), cell, x0: s.x0, z0: s.z0 };
}

export type Shore = {
  solid: Uint8Array; // 1 = no water in this cell
  data: Uint8Array<ArrayBuffer>; // rg: distance to a wall (0…SHORE_DIST), bottom height (0…SHORE_TOP)
};
export const SHORE_DIST = 2.5;
export const SHORE_TOP = 7;

// Heights at which the outline of the water changes: the tops and undersides
// of everything standing in the pool.
export function shoreBands(boxes: AABB[], s: WaterSpec): number[] {
  const ys = new Set<number>();
  for (const b of boxes) {
    if (b.max.x <= s.x0 || b.min.x >= s.x1 || b.max.z <= s.z0 || b.min.z >= s.z1) continue;
    for (const y of [b.min.y, b.max.y]) if (y > s.tide.low - 0.5 && y < s.tide.high + 0.5) ys.add(Math.round(y * 1000) / 1000);
  }
  return [...ys].sort((a, b) => a - b);
}

export function bandOf(bands: number[], level: number): number {
  let i = 0;
  while (i < bands.length && bands[i] <= level) i++;
  return i;
}

export function buildShore(boxes: AABB[], g: Grid, level: number): Shore {
  const n = g.nx * g.nz;
  const solid = new Uint8Array(n);
  const data = new Uint8Array(n * 4);
  const near = boxes.filter((b, i) => i !== 1 && b.max.x > g.x0 - 3 && b.min.x < g.x0 + g.nx * g.cell + 3 && b.max.z > g.z0 - 3 && b.min.z < g.z0 + g.nz * g.cell + 3);
  const walls = near.filter((b) => b.min.y < level && b.max.y > level);
  const floors = near.filter((b) => b.max.y <= level);
  for (let iz = 0, i = 0; iz < g.nz; iz++) {
    const z = g.z0 + (iz + 0.5) * g.cell;
    for (let ix = 0; ix < g.nx; ix++, i++) {
      const x = g.x0 + (ix + 0.5) * g.cell;
      let d = SHORE_DIST;
      for (const b of walls) {
        const dx = Math.max(b.min.x - x, x - b.max.x);
        const dz = Math.max(b.min.z - z, z - b.max.z);
        const q = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
        if (q < d) d = q;
      }
      let top = 0;
      for (const b of floors) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y > top) top = b.max.y;
      solid[i] = d <= 0 ? 1 : 0;
      data[i * 4] = Math.max(0, Math.min(255, (d / SHORE_DIST) * 255));
      data[i * 4 + 1] = (top / SHORE_TOP) * 255;
      data[i * 4 + 3] = 255;
    }
  }
  return { solid, data };
}
