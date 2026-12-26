// What the map is made of where something hits it: how it sounds, what flies off, and in
// which color. Read when a shot lands or a robot bursts, never per frame.
import { rayAabb, rayAabbNormal } from '../collision';
import { mapIdOf, surfaceKindFor, type ArenaMap } from '../map';
import type { SurfaceKind } from '../textures';
import type { AABB, Vec3 } from '../types';
import { defaultSlot, themeForMapId } from '../world/themes';
import { fxWorld, type Meets } from './fx-settings';

export type Stuff = 'stone' | 'tile' | 'wood' | 'metal' | 'soft' | 'grass';
export type Surface = { stuff: Stuff; dust: number; lit: number };

type Row = readonly [Stuff, number];
// `lit`: about how bright a pale thing looks there (what flies isn't lit by the lamps).
const MAPS: Record<string, { lit: number } & Record<SurfaceKind, Row>> = {
  backrooms: { lit: 0.72, wall: ['soft', 0xdcc572], platform: ['soft', 0xb49c62], ceiling: ['stone', 0xe4dcb8], floor: ['tile', 0xeaf3f0], tower: ['tile', 0xf1f4f0], cover: ['wood', 0xe6dcc4] },
  causeway: { lit: 0.5, floor: ['stone', 0x7a8094], wall: ['stone', 0x8f84a6], ceiling: ['stone', 0x7a8094], platform: ['stone', 0xc4c2c0], cover: ['metal', 0x5a5e72], tower: ['stone', 0x55526e] },
  containeryard: { lit: 0.42, floor: ['stone', 0x9a9fa6], wall: ['metal', 0xa9aca8], ceiling: ['wood', 0xb98d60], platform: ['metal', 0x8a9099], cover: ['metal', 0xb8b6b2], tower: ['metal', 0xc8b070] },
  deepend: { lit: 0.85, floor: ['tile', 0xc4e6e6], wall: ['tile', 0xfcf1dd], ceiling: ['wood', 0xa8713f], platform: ['tile', 0xe3d6bf], cover: ['wood', 0xf2efe8], tower: ['tile', 0xf0efe8] },
  derrick: { lit: 0.6, floor: ['stone', 0x9c9e9a], wall: ['metal', 0xb8b6ae], ceiling: ['metal', 0xb8b6ae], platform: ['metal', 0xaaa8a0], cover: ['metal', 0xb4b2ac], tower: ['metal', 0xa8705a] },
  library: { lit: 0.8, floor: ['stone', 0xc4beb0], wall: ['soft', 0xd8ccb0], ceiling: ['wood', 0x9c8468], platform: ['soft', 0xb2b4b0], cover: ['stone', 0xece8de], tower: ['wood', 0xa8855a] },
  lounge: { lit: 0.8, floor: ['wood', 0xc9a47a], wall: ['stone', 0xeeeae2], ceiling: ['stone', 0xf3f1ec], platform: ['wood', 0xd8c4a4], cover: ['soft', 0xd8d2c8], tower: ['wood', 0xe6e2da] },
  nuketown: { lit: 0.68, floor: ['grass', 0x8a7a50], wall: ['wood', 0xe0d8cc], ceiling: ['wood', 0xdcd0ba], platform: ['wood', 0xb48a62], cover: ['metal', 0xc0beba], tower: ['stone', 0xd8d2c8] },
  plaza: { lit: 0.6, floor: ['stone', 0x7a7074], wall: ['wood', 0xd8d0c4], ceiling: ['wood', 0xcabfae], platform: ['wood', 0xa87448], cover: ['metal', 0xb8b4b0], tower: ['stone', 0xd8cfbd] },
  reactor: { lit: 0.5, floor: ['stone', 0x8c9095], wall: ['stone', 0x9aa1a8], ceiling: ['metal', 0xb2b8bc], platform: ['metal', 0xa8aeb4], cover: ['metal', 0xb0b0ac], tower: ['metal', 0xb8b6b0] },
  training: { lit: 0.7, floor: ['soft', 0x7d6a59], wall: ['metal', 0xc0b4a4], ceiling: ['metal', 0xb0a898], platform: ['wood', 0xc4b8a4], cover: ['wood', 0xd2cabc], tower: ['wood', 0xc0b4a4] },
};
const PLAIN: Surface = { stuff: 'stone', dust: 0xb0aca4, lit: 0.6 };
const found: Surface = { ...PLAIN };

// A map drawn in flat colors: what flies off a wall has that color. null = painted.
let flat: { walls: number; floor: number; ceiling: number; light: number } | null = null;
export function setFlatSurfaces(look: { walls: string; floor: string; ceiling: string } | null): void {
  const hex = (c: string) => parseInt(c.slice(1), 16) || 0;
  if (!look) flat = null;
  else {
    const walls = hex(look.walls);
    const lum = (0.3 * (walls >> 16) + 0.59 * ((walls >> 8) & 255) + 0.11 * (walls & 255)) / 255;
    flat = { walls, floor: hex(look.floor), ceiling: hex(look.ceiling), light: 0.45 + 0.5 * lum };
  }
}

// The same object every time: read it at once.
export function surfaceAt(map: ArenaMap | null | undefined, index: number, n: Vec3): Surface {
  const id = map && mapIdOf(map);
  const m = id ? MAPS[id] : undefined;
  const b = map?.boxes[index];
  if (!m || !b) return PLAIN;
  const theme = themeForMapId(id ?? undefined);
  const kind = surfaceKindFor(index, b);
  let slot = theme.slotFor ? theme.slotFor(index, b, kind) : defaultSlot(index, b, kind);
  if (theme.faceLook) {
    const axis = n.x ? 0 : n.y ? 1 : 2;
    const sign = n.x + n.y + n.z > 0 ? 1 : -1;
    const [U, V] = axis === 0 ? (['z', 'y'] as const) : axis === 1 ? (['x', 'z'] as const) : (['x', 'y'] as const);
    const k = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
    const look = theme.faceLook(b, { axis, sign, plane: sign > 0 ? b.max[k] : b.min[k], u0: b.min[U], u1: b.max[U], v0: b.min[V], v1: b.max[V] });
    slot = look?.slot ?? slot;
  }
  found.stuff = m[slot][0];
  found.dust = flat ? (n.y > 0.5 ? flat.floor : n.y < -0.5 ? flat.ceiling : flat.walls) : m[slot][1];
  found.lit = flat ? 0.95 : m.lit;
  return found;
}

// …and at a point on some face, when all you know is where the rail ended.
export function stuffAt(map: ArenaMap, p: Vec3): Stuff {
  const E = 0.03;
  for (let i = 0; i < map.boxes.length; i++) {
    const { min, max } = map.boxes[i];
    if (p.x < min.x - E || p.x > max.x + E || p.y < min.y - E || p.y > max.y + E || p.z < min.z - E || p.z > max.z + E) continue;
    side.x = Math.abs(p.x - max.x) < E ? 1 : Math.abs(p.x - min.x) < E ? -1 : 0;
    side.y = side.x ? 0 : Math.abs(p.y - max.y) < E ? 1 : Math.abs(p.y - min.y) < E ? -1 : 0;
    side.z = side.x || side.y ? 0 : Math.abs(p.z - max.z) < E ? 1 : -1;
    return surfaceAt(map, i, side).stuff;
  }
  return PLAIN.stuff;
}
const side = { x: 0, y: 0, z: 0 };

// ── The map that is being played, for what flies off a robot ─────────────────
export function setFxWorld(get: (() => ArenaMap) | null): void {
  fxWorld.light = () => flat?.light ?? (get ? MAPS[mapIdOf(get()) ?? '']?.lit : undefined) ?? PLAIN.lit;
  fxWorld.ray = get && ((o, d, max) => firstHit(get().boxes, o, d, max));
}

// The first thing a straight line meets within `max` metres, or null.
export function firstHit(boxes: readonly AABB[], o: Vec3, d: Vec3, max: number): Meets | null {
  let box: AABB | null = null;
  let t = max;
  for (const b of boxes) {
    const near = rayAabb(o, d, b);
    if (near === null || near <= 0.01 || near >= t) continue;
    t = near;
    box = b;
  }
  const h = box && rayAabbNormal(o, d, box);
  return h && { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z, far: t, box: box! };
}
