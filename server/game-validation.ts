import { mapById } from '../src/game/arena-map-data';
import { rayAabb } from '../src/game/collision';
import { transit } from '../src/game/doors/doors';
import { EYE_HEIGHT } from '../src/game/constants';
import type { AABB, Vec3 } from '../src/game/types';

function eyePathClear(boxes: readonly AABB[], from: Vec3, to: Vec3): boolean {
  const origin = { x: from.x, y: from.y + EYE_HEIGHT, z: from.z };
  const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  for (const box of boxes) {
    const hit = rayAabb(origin, delta, box);
    if (hit !== null && hit <= 1) return false;
  }
  return true;
}

// How far a body really went between two of its positions: the difference, or
// the way through a noclip door. `near` is where to measure and look from on
// the far side: the threshold it came out of, or simply where it was.
export function moved(mapId: string, from: Vec3, to: Vec3): { by: Vec3; near: Vec3 } {
  const map = mapById(mapId);
  const door = map.doors ? transit(map, from, to) : null;
  if (door && eyePathClear(map.boxes, from, door.at)) return { by: door.moved, near: door.out };
  return { by: { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, near: from };
}

// Check solid occupancy and the path between uploaded eyes. The small inset
// tolerates collision rounding at floor/wall contacts without permitting noclip.
export function validPlayerMove(mapId: string, from: Vec3, to: Vec3): boolean {
  const map = mapById(mapId);
  if (to.y + 1.8 > map.bounds.max.y + 0.02) return false;
  // Through a noclip door: up to the one and on from the other, each checked.
  const door = transit(map, from, to);
  if (door) return eyePathClear(map.boxes, from, door.at) && validPlayerMove(mapId, door.out, to);
  const origin = { x: from.x, y: from.y + EYE_HEIGHT, z: from.z };
  const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  for (const box of map.boxes) {
    if (to.x - 0.38 < box.max.x && to.x + 0.38 > box.min.x &&
        to.z - 0.38 < box.max.z && to.z + 0.38 > box.min.z &&
        to.y + 0.02 < box.max.y && to.y + 1.78 > box.min.y) return false;
    const hit = rayAabb(origin, delta, box);
    if (hit !== null && hit <= 1) return false;
  }
  return true;
}
