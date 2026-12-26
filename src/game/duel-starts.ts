// Where a duel begins. A map may name two starting places (`ArenaMap.duel`):
// out of each other's sight and, the map being the same when you turn it half
// round, equally far from everything. Who gets which is chance. THREE-free.
import type { ArenaMap } from './arena-map-data';
import type { Vec3 } from './types';

// The start for the next player to be put on the map: any of the two for the
// first, the far one for the second. null = the map names none, or a third body
// is about: an ordinary spawn then.
export function duelStart(map: ArenaMap, others: readonly { x: number; z: number }[], roll: number): Vec3 | null {
  if (!map.duel || others.length > 1) return null;
  const [a, b] = map.duel;
  if (!others.length) return roll < 0.5 ? a : b;
  const [o] = others;
  const d = (s: Vec3) => (s.x - o.x) * (s.x - o.x) + (s.z - o.z) * (s.z - o.z);
  return d(a) >= d(b) ? a : b;
}
