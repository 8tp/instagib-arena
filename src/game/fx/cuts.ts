import * as THREE from 'three';
import { getFxQuality, powTexture, type FxContext, type FxParticle, type FxShape } from '../fx-pool';
import { fxFlags, fxWorld } from './fx-settings';

// What every shot, hit and kill is made with: paper and paint, cut out with hard edges.
// All of it claims slots of the scene's pools (fx-pool.ts); nothing is made here.

export const rnd = Math.random;
export const TAU = Math.PI * 2;
export const WHITE = new THREE.Color(1, 1, 1);
export const INK = new THREE.Color(0x10131c);
export const AMBER = new THREE.Color(1, 0.62, 0.12);
export const UP = new THREE.Vector3(0, 1, 0);

// Two directions across the last axis given to across().
export const u = new THREE.Vector3(), v = new THREE.Vector3();
export function across(axis: THREE.Vector3) {
  u.set(0, 1, 0);
  if (Math.abs(axis.y) > 0.9) u.set(1, 0, 0);
  u.cross(axis).normalize();
  v.crossVectors(axis, u).normalize();
}

// Fewer on the lowest graphics, half with reduced motion.
export const some = (count: number, least = 2) => Math.max(least, Math.round(count * getFxQuality() * (fxFlags.reduced ? 0.5 : 1)));

// Speed that carries something about `reach` metres in its first 0.1 s, against `drag`.
export const quick = (reach: number, drag: number) => (reach * drag) / (1 - Math.exp(-drag * 0.1));

// A particle thrown along `axis` (unit; across() has to know it) within `wide` (0 = a line,
// 1 = a half ball).
export function thrown(ctx: FxContext, shape: FxShape, x: number, y: number, z: number, axis: THREE.Vector3, wide: number, speed: number): FxParticle | null {
  const p = ctx.pool.alloc(shape);
  if (!p) return null;
  const a = rnd() * TAU;
  const r = Math.sqrt(rnd()) * wide;
  const f = Math.sqrt(Math.max(0, 1 - r * r));
  p.x = x; p.y = y; p.z = z;
  p.vx = (axis.x * f + (u.x * Math.cos(a) + v.x * Math.sin(a)) * r) * speed;
  p.vy = (axis.y * f + (u.y * Math.cos(a) + v.y * Math.sin(a)) * r) * speed;
  p.vz = (axis.z * f + (u.z * Math.cos(a) + v.z * Math.sin(a)) * r) * speed;
  return p;
}

export function glow(ctx: FxContext, map: THREE.Texture, x: number, y: number, z: number, size: number, sec: number, c: THREE.Color, gain: number, shrink = 0.3) {
  const s = ctx.sprites.alloc(map);
  s.sprite.position.set(x, y, z);
  s.base = size;
  s.shrink = shrink;
  s.life = sec;
  s.fadePow = 1.6;
  s.r = c.r * gain; s.g = c.g * gain; s.b = c.b * gain;
  ctx.sprites.finish(s);
  return s;
}
// The cut-out star: there or not there, it doesn't fade.
export function pow(ctx: FxContext, x: number, y: number, z: number, size: number, sec: number, c: THREE.Color, gain = 2.6) {
  const s = glow(ctx, powTexture(), x, y, z, size, sec, c, gain, -0.25);
  s.fadePow = 0.25;
  s.mat.blending = THREE.NormalBlending;
  return s;
}

// The floor under a point, for what bounces.
export const DOWN = { x: 0, y: -1, z: 0 };
const over = { x: 0, y: 0, z: 0 };
export function floorUnder(x: number, y: number, z: number): number {
  over.x = x; over.y = y + 0.05; over.z = z;
  return fxWorld.ray?.(over, DOWN, 9)?.y ?? -Infinity;
}
export function bouncing(p: FxParticle, floor: number, bounce: number) {
  if (floor === -Infinity) return;
  p.floor = floor;
  p.bounce = bounce;
}
