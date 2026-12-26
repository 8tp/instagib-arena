// Where people come back in King of the Hill: never in sight of the hill in play
// or of the one that shows next, and about the same way from it for everybody.
// THREE-free.
import type { ArenaMap } from '../arena-map-data';
import { findPath, navFor, nearestNode } from '../bot-nav';
import * as Math from '../sim-math';
import { canSee } from '../spawns';
import type { Vec3 } from '../types';
import { hillsOf, type Hill } from './hills';

const WALK = 32; // m of way to the hill everybody should have
const NEAR = 14; // under this a spawn is on top of the hill, seen or not
const PER_M = 0.6; // what a metre more or less than WALK costs (spawns.ts counts in metres)

type Way = { walk: number; sees: boolean };
const cache = new WeakMap<ArenaMap, Map<string, Way[]>>();

const corners = (h: Hill): Vec3[] =>
  [[0, 0], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]].map(([a, b]) => ({ x: h.x + a * h.w, y: h.y, z: h.z + b * h.d }));

// From every spawn of the map to a hill: how far, and whether they see each
// other. Worked out once.
export function waysTo(map: ArenaMap, h: Hill): Way[] {
  let of = cache.get(map);
  if (!of) cache.set(map, (of = new Map()));
  let ways = of.get(h.id);
  if (!ways) {
    const nav = navFor(map);
    const goal = nearestNode(nav, h, 4, true);
    const spots = corners(h);
    ways = map.spawns.map((s, i) => {
      const path = findPath(nav, nav.spawnNodes[i], goal);
      let walk = path ? 0 : Infinity;
      for (let k = 1; path && k < path.length; k++) {
        const [a, b] = [nav.nodes[path[k - 1]], nav.nodes[path[k]]];
        walk += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      }
      return { walk, sees: spots.some((c) => canSee(map, c, s) || canSee(map, s, c)) };
    });
    of.set(h.id, ways);
  }
  return ways;
}

// What spawns.ts asks about every spawn: is it out of the question, and what it
// costs. `next` only while it shows.
export function hillSpawns(map: ArenaMap, now: Hill, next: Hill | null): (i: number) => { shut: boolean; cost: number } {
  const a = waysTo(map, now);
  const b = next && waysTo(map, next);
  return (i) => ({
    shut: a[i].sees || a[i].walk < NEAR || !!b && (b[i].sees || b[i].walk < NEAR),
    cost: Math.min(30, Math.abs((b ? b[i] : a[i]).walk - WALK) * PER_M),
  });
}

export const warmHills = (map: ArenaMap, id: string): void => {
  for (const h of hillsOf(id)) waysTo(map, h);
};
