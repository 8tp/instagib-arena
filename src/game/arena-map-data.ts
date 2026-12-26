// Shared collision geometry + the map registry. Pure data: safe to import on
// the game server. Each arena lives in its own module under ./maps/ (built
// with the helpers in ./maps/kit.ts); its look (materials, lights, sky) lives
// in ./world/looks/<id>.ts.
import type { AABB, Vec3 } from './types';
import type { MapBox } from './maps/kit';
import type { DoorPair } from './doors/doors';
import type { FloorPlan } from './floors';
import type { HubPlaces } from './hub/places';
import { BACKROOMS } from './maps/backrooms';
import { CAUSEWAY } from './maps/causeway';
import { CONTAINERYARD } from './maps/containeryard';
import { DEEPEND } from './maps/deepend';
import { DERRICK } from './maps/derrick';
import { LOUNGE } from './maps/lounge';
import { NUKETOWN } from './maps/nuketown';
import { PLAZA } from './maps/plaza';
import { REACTOR } from './maps/reactor';
import { LIBRARY } from './maps/library';
import { TRAINING } from './maps/training';
import type { WaterSpec } from './water/pool';

export type { MapBox };

// One pass of the menu camera: part of an orbit, looking at a point.
export type Shot = {
  cx: number;
  cz: number;
  rx: number; // orbit radii
  rz: number;
  y: number;
  a0: number; // start angle
  span: number; // signed sweep over the shot (radians)
  target: Vec3;
};

export type ArenaMap = {
  name: string;
  boxes: MapBox[];
  // Offline start position (solo vs bots / practice). Online spawns come
  // from `spawns` (arena-data.ts reads them for the server).
  spawn: Vec3;
  // Hand-placed spawn points: open, standing room (y = surface top + 0.05),
  // spread over the map so the server's pickSpawn always has a safe choice.
  spawns: Vec3[];
  // Where the two players of a duel begin (duel-starts.ts). Absent = two spawns.
  duel?: readonly [Vec3, Vec3];
  bounds: AABB;
  // Open-air arena: the ceiling box (index 1) still collides but isn't drawn,
  // so the skybox shows. Use with tall perimeter walls + a high invisible cap.
  openTop?: boolean;
  // Emissive edge-light colour (trim bars on platforms + cover). Defaults to
  // the brand cyan.
  accent?: number;
  // A pool with a tide (Deep End). Absent = a dry map.
  water?: WaterSpec;
  // Menu camera placed by hand, for a map the orbit planner finds no way round in.
  shots?: Shot[];
  // Lines the bots can walk that their own map cannot find: stairs whose treads
  // are too short to stand on.
  stairs?: readonly Vec3[][];
  // Doorways that let you out somewhere else (Backrooms).
  doors?: readonly DoorPair[];
  // Floors that carry steps further or less far than usual, by box tag (floors.ts).
  floors?: FloorPlan;
  // This map is the Plaza (hub/places.ts).
  hub?: HubPlaces;
};

export { BACKROOMS, CAUSEWAY, CONTAINERYARD, DEEPEND, DERRICK, LOUNGE, NUKETOWN, REACTOR, LIBRARY, TRAINING };

// Selectable map registry — the competitive pool plus the single-player
// practice range. The large maps carry FFA/TDM; the duel maps carry 1v1.
export const MAPS: ReadonlyArray<{ id: string; label: string; map: ArenaMap }> = [
  // larger FFA / TDM maps
  { id: 'causeway', label: 'Causeway (4–8)', map: CAUSEWAY },
  { id: 'reactor', label: 'Reactor (5–8)', map: REACTOR },
  { id: 'lounge', label: 'Lounge (5–8)', map: LOUNGE },
  { id: 'nuketown', label: 'Cul-de-sac (2–8)', map: NUKETOWN },
  // 1v1 duel maps
  { id: 'containeryard', label: 'Container Yard (2–4)', map: CONTAINERYARD },
  { id: 'derrick', label: 'Derrick (2–4)', map: DERRICK },
  { id: 'deepend', label: 'Deep End (2–4)', map: DEEPEND },
  { id: 'library', label: 'Overdue (2–3)', map: LIBRARY },
  // small FFA, up to six
  { id: 'backrooms', label: 'Backrooms (2–6)', map: BACKROOMS },
  // practice
  { id: 'training', label: 'Training Range', map: TRAINING },
  // where nobody fights (hub/): in no pool of a match
  { id: 'plaza', label: 'Plaza', map: PLAZA },
];

export const DEFAULT_MAP: ArenaMap = CAUSEWAY;

export function mapById(id: string): ArenaMap {
  return MAPS.find((m) => m.id === id)?.map ?? DEFAULT_MAP;
}
