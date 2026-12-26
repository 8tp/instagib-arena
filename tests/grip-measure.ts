// How a hand sits on a gun, in gun space (m): what touches, what cuts in.
// Every part of a hand is one convex block on one bone, so "how deep" is how far
// the gun's surface gets inside a block.
import * as THREE from 'three';
import { getBodyGeometry } from '../src/game/character/body';
import type { Character } from '../src/game/character/character';
import { AttachedRailgun } from '../src/game/character/gun';
import { GUN_SCALE } from '../src/game/character/hold';
import { B, REST_ABS } from '../src/game/character/rig';
import type { BodyId } from '../src/game/character/robots/registry';
import { RAILGUN_FINISHES } from '../src/game/cosmetics';
import { HAND_BONES, handQuat, poseFingers, restOf } from '../src/game/gun/hands/fingers';
import { ARM_BONES, J, PALM_AT, WRIST, handBlocks, palmX } from '../src/game/gun/hands/geometry';
import { fitted, type Grip } from '../src/game/gun/hands/grips';
import type { FirstPersonHands } from '../src/game/gun/hands';
import { buildGunNow } from '../src/game/gun/custom/prepare';
import { buildRailgun } from '../src/game/weapon-model';

// The twelve guns by their model key.
export const GUNS = [...new Map(RAILGUN_FINISHES.map((f) => [f.data.model ?? 'standard', f.data])).entries()].map(([key, finish]) => ({ key, finish }));
export type Lod = 'high' | 'low' | 'far';
// In a match a special gun is built beside the game, the standard one in its place.
for (const { finish } of GUNS) for (const lod of ['high', 'low', 'far'] as const) if (finish.model) buildGunNow(finish.model, lod);

// Points of the gun's solid surface, 2.5 mm apart, near the hands or at the stock.
const NEAR = new THREE.Box3(new THREE.Vector3(-0.18, -0.33, -0.45), new THREE.Vector3(0.2, 0.1, 0.28));
const STOCK = new THREE.Box3(new THREE.Vector3(-0.06, -0.24, 0.3), new THREE.Vector3(0.06, 0.16, 0.6));
// The trigger's blade: nothing else is in here.
const TRIGGER = new THREE.Box3(new THREE.Vector3(-0.008, -0.087, -0.012), new THREE.Vector3(0.008, -0.052, 0.012));
// `moves`: only the parts that move like this (gun-geometry.ts, the standard gun).
export function surface(finish: (typeof GUNS)[number]['finish'], lod: Lod, part: 'hands' | 'stock' = 'hands', moves?: (move: number) => boolean): Float32Array {
  const near = part === 'hands' ? NEAR : STOCK;
  const root = lod === 'high' ? buildRailgun(finish).group : new AttachedRailgun(finish, lod);
  root.updateMatrixWorld(true);
  const out: number[] = [];
  const seen = new Set<number>();
  const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const tri = new THREE.Box3();
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || /ticker|claw|flash/.test(m.name) || (m.material as THREE.Material).blending === THREE.AdditiveBlending) return;
    const { position, move } = m.geometry.attributes;
    const { index } = m.geometry;
    const at = (v: THREE.Vector3, i: number) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < (index ?? position).count; i += 3) {
      if (moves && !moves(move?.getX(index ? index.getX(i) : i) ?? 0)) continue;
      tri.setFromPoints([at(a, i), at(b, i + 1), at(c, i + 2)]);
      if (!tri.intersectsBox(near)) continue;
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.0025));
      for (let u = 0; u <= n; u++) {
        for (let w = 0; w <= n - u; w++) {
          p.copy(a).multiplyScalar(1 - (u + w) / n).addScaledVector(b, u / n).addScaledVector(c, w / n);
          if (!near.containsPoint(p)) continue;
          const id = Math.round(p.x / 0.002) * 4e6 + Math.round(p.y / 0.002) * 2000 + Math.round(p.z / 0.002);
          if (seen.has(id)) continue;
          seen.add(id);
          out.push(p.x, p.y, p.z);
        }
      }
    }
  });
  return Float32Array.from(out);
}

type Block = { bone: number; name: string; left?: boolean; planes: number[]; mid: THREE.Vector3; r: number };
const blocks = new Map<BodyId, Block[]>();
function blocksOf(id: BodyId): Block[] {
  const have = blocks.get(id);
  if (have) return have;
  const out: Block[] = [];
  const seen: Record<number, number> = {};
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (const { bone, geo, left } of handBlocks(id)) {
    const p = geo.attributes.position;
    const planes: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      n.subVectors(b.fromBufferAttribute(p, i + 1), a).cross(c.fromBufferAttribute(p, i + 2).sub(a));
      if (n.lengthSq() < 1e-14) continue;
      n.normalize();
      planes.push(n.x, n.y, n.z, n.dot(a));
    }
    geo.computeBoundingSphere();
    const { center, radius } = geo.boundingSphere!;
    const j = bone - J.hand;
    const k = (seen[j] = (seen[j] ?? -1) + 1);
    const name = j === 0 ? ['wrist', 'palm', 'back', 'edge', 'inside', 'palm'][k] : j < 3 ? 'thumb' : `finger ${Math.floor((j - 3) / 3)}`;
    out.push({ bone: j, name, left, planes, mid: center.clone(), r: radius });
  }
  blocks.set(id, out);
  return out;
}

// How deep the gun is in one block (m, gun space); − = a gap. `m`: the block's bone
// in gun space, from a hand at rest around that bone.
function depth({ bone, planes, mid, r }: Block, side: 1 | -1, m: THREE.Matrix4, gun: Float32Array, only?: THREE.Box3): number {
  const o = restOf(side)[J.hand + bone];
  const scale = m.getMaxScaleOnAxis();
  const { x, y, z } = new THREE.Vector3(mid.x * side, mid.y, mid.z).sub(o).applyMatrix4(m);
  const back = m.clone().invert();
  const reach = ((r + 0.01) * scale) ** 2;
  const v = new THREE.Vector3();
  let best = -0.01;
  for (let i = 0; i < gun.length; i += 3) {
    if ((gun[i] - x) ** 2 + (gun[i + 1] - y) ** 2 + (gun[i + 2] - z) ** 2 > reach) continue;
    v.set(gun[i], gun[i + 1], gun[i + 2]);
    if (only && !only.containsPoint(v)) continue;
    v.applyMatrix4(back).add(o);
    let d = 1;
    for (let j = 0; j < planes.length && d > best; j += 4) d = Math.min(d, planes[j + 3] - (planes[j] * v.x * side + planes[j + 1] * v.y + planes[j + 2] * v.z));
    if (d > best) best = d;
  }
  return best * scale;
}

// The points within a finger's length of these: a box is quick to look up.
function around(gun: Float32Array, at: THREE.Vector3[]): Float32Array {
  const { min, max } = new THREE.Box3().setFromPoints(at).expandByScalar(0.09);
  const out: number[] = [];
  for (let i = 0; i < gun.length; i += 3) {
    const x = gun[i], y = gun[i + 1], z = gun[i + 2];
    if (x > min.x && x < max.x && y > min.y && y < max.y && z > min.z && z < max.z) out.push(x, y, z);
  }
  return Float32Array.from(out);
}

export type Contact = { palm: number; cut: number; where: string; trigger: number };
// One hand and the gun; `bones`: the hand's, in gun space. Depths: + is inside,
// − is a gap. `trigger`: the last joint of the first finger and the trigger itself.
export function touch(bones: readonly THREE.Matrix4[], side: 1 | -1, id: BodyId, all: Float32Array): Contact {
  const out: Contact = { palm: -1, cut: -1, where: '', trigger: -1 };
  const gun = around(all, bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b)));
  for (const b of blocksOf(id)) {
    if (b.left && side > 0) continue;
    const d = depth(b, side, bones[b.bone], gun);
    if (b.name === 'palm') out.palm = Math.max(out.palm, d);
    if (side > 0 && b.bone === 5) out.trigger = depth(b, side, bones[b.bone], gun, TRIGGER);
    if (d > out.cut) [out.cut, out.where] = [d, b.name];
  }
  return out;
}

// A hold as it is written in grips.ts. `scale`: the hand's size against the gun's.
export function contact(grip: Grip, side: 1 | -1, id: BodyId, gun: Float32Array, scale: number): Contact {
  const p = Array.from({ length: HAND_BONES }, () => new THREE.Vector3());
  const q = Array.from({ length: HAND_BONES }, () => new THREE.Quaternion());
  handQuat(side, grip.f, grip.n, q[0]);
  const palmFromWrist = new THREE.Vector3((palmX(id) - WRIST[0]) * side, PALM_AT[0] - WRIST[1], PALM_AT[1] - WRIST[2]);
  p[0].set(...grip.p).sub(palmFromWrist.multiplyScalar(scale).applyQuaternion(q[0]));
  poseFingers(side, fitted(grip, side, id), scale, p, q, 0);
  const size = new THREE.Vector3(scale, scale, scale);
  return touch(p.map((at, i) => new THREE.Matrix4().compose(at, q[i], size)), side, id, gun);
}

// First person: both hands as they are right now.
export function inHands(hands: FirstPersonHands, group: THREE.Object3D, id: BodyId, gun: Float32Array): { left: Contact; right: Contact } {
  group.updateMatrix();
  const toGun = group.matrix.clone().invert();
  const { bones } = hands.mesh.skeleton;
  const [left, right] = [0, ARM_BONES].map((o) => Array.from({ length: HAND_BONES }, (_, i) => toGun.clone().multiply(bones[o + J.hand + i].matrix)));
  return { left: touch(left, -1, id, gun), right: touch(right, 1, id, gun) };
}

// Seen from outside, up close: both hands with fingers as they are right now.
export function closeUp(ch: Character, gun: THREE.Object3D, surface: Float32Array): { left: Contact; right: Contact } {
  const toGun = gun.matrixWorld.clone().invert();
  const { bones } = (ch.root.getObjectByName('combatant-hands') as THREE.SkinnedMesh).skeleton;
  const [left, right] = [0, ARM_BONES].map((o) => Array.from({ length: HAND_BONES }, (_, i) => toGun.clone().multiply(bones[o + J.hand + i].matrixWorld)));
  return { left: touch(left, -1, ch.body, surface), right: touch(right, 1, ch.body, surface) };
}

// The stock against the robot, looking along the barrel (m): the smallest gap
// (− = inside the armour) and the mean gap over the butt plate.
const BEHIND = new Set<number>([B.spine, B.chest, B.clavicleL, B.clavicleR, B.upperArmR]);
const N = 80;
const STEP = 0.005; // gun units
export function seat(ch: Character, gun: THREE.Object3D, stock: Float32Array): { gap: number; plate: number } {
  ch.root.updateMatrixWorld(true);
  const toGun = gun.matrixWorld.clone().invert();
  const { position, skinIndex } = getBodyGeometry(ch.body).geometry.attributes;
  const at = ch.rig.bones.map((b, i) => toGun.clone().multiply(b.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(-REST_ABS[i][0], -REST_ABS[i][1], -REST_ABS[i][2])));
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  // Per line of sight: where it goes into a solid (+1) and out of it (−1).
  const lines: [z: number, step: number][][] = Array.from({ length: N * N }, () => []);
  for (let i = 0; i < position.count; i += 3) {
    const bone = skinIndex.getX(i);
    if (!BEHIND.has(bone)) continue;
    const [a, b, c] = v.map((p, k) => p.fromBufferAttribute(position, i + k).applyMatrix4(at[bone]).divide(CELL).add(MIDDLE));
    const area = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))); y <= Math.min(N - 1, Math.max(a.y, b.y, c.y)); y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))); x <= Math.min(N - 1, Math.max(a.x, b.x, c.x)); x++) {
        const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / area;
        const w = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / area;
        if (u >= 0 && w >= 0 && u + w <= 1) lines[y * N + x].push([u * a.z + w * b.z + (1 - u - w) * c.z, area < 0 ? 1 : -1]);
      }
    }
  }
  for (const l of lines) l.sort((p, q) => p[0] - q[0]);
  let end = -1;
  for (let i = 0; i < stock.length; i += 3) end = Math.max(end, stock[i + 2]);
  let gap = 9;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < stock.length; i += 3) {
    const line = lines[Math.round(stock[i + 1] / STEP + N / 2) * N + Math.round(stock[i] / STEP + N / 2)];
    const z = stock[i + 2];
    let deep = 0;
    let from = 0;
    let next = 9;
    for (const [at, step] of line) {
      if (at > z) {
        next = at;
        break;
      }
      if (deep <= 0 && step > 0) from = at;
      deep += step;
    }
    if (deep <= 0 && next > 8) continue;
    const g = (deep > 0 ? from - z : next - z) * GUN_SCALE;
    gap = Math.min(gap, g);
    if (z <= end - 0.012) continue;
    sum += g;
    n++;
  }
  return { gap, plate: n ? sum / n : 9 };
}
const CELL = new THREE.Vector3(STEP, STEP, 1);
const MIDDLE = new THREE.Vector3(N / 2, N / 2, 0);
