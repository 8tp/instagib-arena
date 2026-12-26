// The games hall switched off: its shutters are down and one walks into them. What is seen
// of it changes in scenery.ts (`setCasino`); the walls themselves stay the same.
import type { ArenaMap } from '../arena-map-data';
import type { AABB, Vec3 } from '../types';
import type { Casino } from './places';

const shut = new WeakMap<ArenaMap, ArenaMap>();
export function closeCasino(map: ArenaMap): ArenaMap {
  if (!map.hub?.casino) return map;
  let closed = shut.get(map);
  if (!closed) shut.set(map, (closed = { ...map, boxes: [...map.boxes, ...map.hub.casino.shutters], hub: { ...map.hub, seats: undefined, casino: undefined } }));
  return closed;
}

// Nobody is shut in: where somebody at `p` goes when the shutters come down. Null: they are not in there.
export function outOf({ room }: Casino, p: Vec3, boxes: readonly AABB[]): Vec3 | null {
  if (p.x < room.min.x || p.x > room.max.x + 0.5 || p.z < room.min.z || p.z > room.max.z + 0.5 || p.y > room.max.y) return null;
  const x0 = Math.max(room.min.x + 1.5, Math.min(room.max.x - 1.5, p.x));
  const free = (x: number, z: number) => !boxes.some((b) => x > b.min.x - 0.5 && x < b.max.x + 0.5 && z > b.min.z - 0.5 && z < b.max.z + 0.5 && b.max.y > 0.05 && b.min.y < 1.9);
  for (const z of [1.6, 2.4, 3.2, 4]) for (const x of [0, 1, -1, 2, -2, 3, -3]) if (free(x0 + x, room.max.z + z)) return { x: x0 + x, y: 0.001, z: room.max.z + z };
  return { x: x0, y: 0.001, z: room.max.z + 2.4 };
}
