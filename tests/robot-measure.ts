// Measures the player robots without a browser: poses the real skeleton with the
// real animator, then rasterises the body from all sides. Used by
// tests/robots.test.ts, which holds every robot to one size.
import * as THREE from 'three';
import { getBodyGeometry } from '../src/game/character/body';
import type { BodyId } from '../src/game/character/robots/registry';
import { Character } from '../src/game/character/character';
import { SCEN } from '../src/game/character/scenarios';
import { B, BONE_COUNT, REST_ABS } from '../src/game/character/rig';
import { CharacterAnimator } from '../src/game/character-anim';

// The hitbox, in metres: the server's PLAYER_RADIUS / PLAYER_HEIGHT.
export const HALF = 0.4;
export const TALL = 1.8;

const CELL = 0.008;
const W = Math.round(2.2 / CELL);
const H = Math.round(2.3 / CELL);
const Y0 = -0.2;
const SIDES = 12;
// A body can meet the axis-aligned box from any world direction, so every view is
// scored against the box square on, at 45° and in between.
const TURNS = [0, 15, 30, 45].map((d) => HALF * (Math.cos((d * Math.PI) / 180) + Math.sin((d * Math.PI) / 180)));
const TURN_W = [1 / 6, 1 / 3, 1 / 3, 1 / 6];

// Posed vertices, relative to the feet.
export function posed(body: BodyId, scen: string, t: number): Float32Array {
  // The animator adds small random touches: give every robot the same ones.
  const random = Math.random;
  let seed = 7;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  try {
    return pose(body, scen, t);
  } finally {
    Math.random = random;
  }
}

function pose(body: BodyId, scen: string, t: number): Float32Array {
  const ch = new Character({ colorHex: '#27b8ff', body });
  const anim = new CharacterAnimator(ch, { driveYaw: true, holdGun: true });
  const o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const p = new THREE.Vector3();
  const dt = 1 / 120;
  for (let s = dt; s <= t + 1e-9; s += dt) {
    SCEN[scen].at(s, o);
    anim.update({ dt, yaw: 0, pitch: o.pitch, pos: p.set(o.x, o.y, o.z) });
  }
  ch.root.updateMatrixWorld(true);
  const g = getBodyGeometry(body).geometry;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const b = skin.getX(i);
    const r = REST_ABS[b];
    v.fromBufferAttribute(pos, i);
    v.set(v.x - r[0], v.y - r[1], v.z - r[2]).applyMatrix4(ch.rig.bones[b].matrixWorld);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  ch.dispose();
  return out;
}

export type Shape = {
  area: number; // m², averaged over all sides
  sides: number[]; // front, side, back, other side
  outside: number; // m² of it a shot would miss
  paint: number; // share of it in the player's colour
  light: number; // share of it in light neutral parts
  lamp: number; // share of it that glows
  bright: number; // mean brightness with a mid player colour
  top: number;
  wide: number; // furthest reach to either side, seen from the front
  over: number[]; // the part of `outside` that belongs to each bone
};

const depth = new Float32Array(W * H);
const tri = new Int32Array(W * H);

function raster(p: Float32Array, az: number): void {
  depth.fill(1e9);
  tri.fill(-1);
  const c = Math.cos(az);
  const s = Math.sin(az);
  const X = (i: number) => (p[i] * c + p[i + 2] * s) / CELL + W / 2;
  const Y = (i: number) => (p[i + 1] - Y0) / CELL;
  const Z = (i: number) => -(p[i] * s - p[i + 2] * c); // distance along the view, seen from −Z at az 0
  for (let t = 0; t < p.length; t += 9) {
    const x0 = X(t), y0 = Y(t), z0 = Z(t), x1 = X(t + 3), y1 = Y(t + 3), z1 = Z(t + 3), x2 = X(t + 6), y2 = Y(t + 6), z2 = Z(t + 6);
    const d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(d) < 1e-9) continue;
    const lx = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5));
    const hx = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    const ly = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5));
    const hy = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    for (let y = ly; y <= hy; y++) {
      for (let x = lx; x <= hx; x++) {
        const px = x + 0.5 - x0;
        const py = y + 0.5 - y0;
        const u = (px * (y2 - y0) - (x2 - x0) * py) / d;
        const v = ((x1 - x0) * py - px * (y1 - y0)) / d;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const z = z0 + u * (z1 - z0) + v * (z2 - z0);
        const k = y * W + x;
        if (z < depth[k]) {
          depth[k] = z;
          tri[k] = t / 3;
        }
      }
    }
  }
}

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function shape(body: BodyId, poses: readonly (readonly [string, number])[]): Shape {
  const g = getBodyGeometry(body).geometry;
  const mat = g.getAttribute('aMat') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const over: number[] = new Array(BONE_COUNT).fill(0);
  const player = 0.35; // luminance of a middling player colour
  let n = 0, out = 0, paint = 0, light = 0, lamp = 0, bright = 0, views = 0, top = 0, wide = 0;
  const sides = [0, 0, 0, 0];
  for (const [scen, t] of poses) {
    const p = posed(body, scen, t);
    for (let k = 0; k < SIDES; k++) {
      raster(p, (k / SIDES) * Math.PI * 2);
      views++;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = tri[y * W + x];
          if (i < 0) continue;
          n++;
          if (k % 3 === 0) sides[k / 3]++;
          const hx = Math.abs((x + 0.5 - W / 2) * CELL);
          const hy = Y0 + (y + 0.5) * CELL;
          TURNS.forEach((w, j) => { if (hx > w || hy > TALL || hy < 0) { out += TURN_W[j]; over[skin.getX(i)] += TURN_W[j]; } });
          if (hy > top) top = hy;
          if (k === 0 && hx > wide) wide = hx;
          const emit = mat.getW(i);
          const l = luma(col.getX(i), col.getY(i), col.getZ(i));
          if (emit > 0.5) { lamp++; bright += player; }
          else if (mat.getX(i) > 0.5) { paint++; bright += l * player; }
          else { if (l > 0.3) light++; bright += l; }
        }
      }
    }
  }
  const A = (CELL * CELL) / views;
  return { area: n * A, sides: sides.map((s) => (s * CELL * CELL) / poses.length), outside: out * A, paint: paint / n, light: light / n, lamp: lamp / n, bright: bright / n, top, wide, over: over.map((v) => v * A) };
}

// Size of one group of bones in the rest pose: [x half-width, y low, y high, z front, z back].
export function box(body: BodyId, bones: readonly number[]): [number, number, number, number, number] {
  const g = getBodyGeometry(body).geometry;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const r: [number, number, number, number, number] = [0, 9, -9, 9, -9];
  for (let i = 0; i < pos.count; i++) {
    if (!bones.includes(skin.getX(i))) continue;
    r[0] = Math.max(r[0], Math.abs(pos.getX(i)));
    r[1] = Math.min(r[1], pos.getY(i));
    r[2] = Math.max(r[2], pos.getY(i));
    r[3] = Math.min(r[3], pos.getZ(i));
    r[4] = Math.max(r[4], pos.getZ(i));
  }
  return r;
}

// Rest-pose outline of each bone's parts alone, front and side (m²): where the size sits.
export function perBone(body: BodyId): Record<string, [number, number]> {
  const g = getBodyGeometry(body).geometry;
  const pos = g.getAttribute('position').array as Float32Array;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const out: Record<string, [number, number]> = {};
  const names = Object.keys(B) as (keyof typeof B)[];
  for (let b = 0; b < BONE_COUNT; b++) {
    const v: number[] = [];
    for (let i = 0; i < skin.count; i++) if (skin.getX(i) === b) v.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (!v.length) continue;
    const p = new Float32Array(v);
    const area = (az: number) => { raster(p, az); let c = 0; for (const q of tri) if (q >= 0) c++; return +(c * CELL * CELL).toFixed(4); };
    out[names.find((k) => B[k] === b) ?? String(b)] = [area(0), area(Math.PI / 2)];
  }
  return out;
}
