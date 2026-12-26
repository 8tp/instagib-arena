// What a map's floors are made of, where that matters to a fight: how far steps
// carry on them. The same table feeds the bots' ears and the players' speakers
// (sfx/), so nobody hears more than the other. Pure data: safe on the server.
import type { ArenaMap } from './arena-map-data';
import type { Vec3 } from './types';

// How far a step carries, against the usual floor.
export type FloorPlan = Readonly<Record<string, number>>;

// The tag of the box under a pair of feet ('' for untagged or none within `drop`).
export function tagUnder(map: ArenaMap, at: Vec3, drop = 0.6): string {
  let top = -Infinity;
  let tag = '';
  for (const b of map.boxes) {
    const y = b.max.y;
    if (y <= top || y > at.y + 0.1 || y < at.y - drop) continue;
    if (at.x < b.min.x || at.x > b.max.x || at.z < b.min.z || at.z > b.max.z) continue;
    top = y;
    tag = b.tag ?? '';
  }
  return tag;
}

const loudest = new WeakMap<FloorPlan, number>();

// The reach of a step made at `at`, for ears that hear the usual one `reach`
// metres away. `dist` saves the look-up for somebody too far off to be heard.
export function stepReach(map: ArenaMap, at: Vec3, reach: number, dist: number): number {
  const plan = map.floors;
  if (!plan) return reach;
  let most = loudest.get(plan);
  if (most === undefined) loudest.set(plan, (most = Math.max(1, ...Object.values(plan))));
  if (dist >= reach * most) return 0;
  return reach * (plan[tagUnder(map, at)] ?? 1);
}
