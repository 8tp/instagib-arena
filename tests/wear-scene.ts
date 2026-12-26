// A dressed robot as plain triangles, posed by the game's own animator and worn
// gear, without a browser. Shared by the fit tests (wear-fit.ts).
import * as THREE from 'three';
import { getBodyGeometry } from '../src/game/character/body';
import { attachRailgun } from '../src/game/character/gun';
import { Character } from '../src/game/character/character';
import type { BodyId } from '../src/game/character/robots/registry';
import { REST_ABS } from '../src/game/character/rig';
import { SCEN } from '../src/game/character/scenarios';
import { CharacterAnimator } from '../src/game/character-anim';
import { WornGear, type GearSlot } from '../src/game/wearables';
import { pressHead } from './robot-wear';

export type Dress = {
  body?: BodyId;
  hat?: string;
  face?: string;
  back?: string;
  color?: string;
  pose?: string; // a scenario name; none = the rest pose
  t?: number;
  pitch?: number;
  emote?: string;
  gun?: boolean;
};
export type Soup = {
  tag: 'body' | GearSlot | 'cape' | 'gun';
  pos: Float32Array; // world, relative to the feet
  nor: Float32Array;
  col: Float32Array; // linear rgb per vertex
  mat: Float32Array; // tint, roughness, metalness, emission per vertex
  bone: Uint8Array; // body only
  piece: Uint16Array; // gear only: which Kit part a vertex belongs to
};

// The animator and the gear add small random touches: give everybody the same.
function seeded<T>(f: () => T): T {
  const random = Math.random;
  let seed = 7;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  try {
    return f();
  } finally {
    Math.random = random;
  }
}

export function dressed(o: Dress): Soup[] {
  return seeded(() => dress(o));
}

function dress(o: Dress): Soup[] {
  const body = o.body ?? 'body.classic';
  const ch = new Character({ colorHex: o.color ?? '#27b8ff', body });
  const anim = o.pose || o.emote ? new CharacterAnimator(ch, { driveYaw: !!o.pose, holdGun: !!o.pose }) : null;
  if (o.gun) attachRailgun(ch);
  const gear = new WornGear(ch);
  for (const s of ['hat', 'face', 'back'] as const) if (o[s]) gear.setLook(s, { d: o[s] });
  const at = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const was = { x: 0, y: 0, z: 0 };
  const p = new THREE.Vector3();
  const dt = 1 / 120;
  const end = o.t ?? (o.pose ? 1.6 : 1);
  if (o.emote) anim!.playEmote(o.emote.replace(/^emote\./, '') as never);
  for (let t = dt; anim && t <= end + 1e-9; t += dt) {
    if (o.pose) {
      SCEN[o.pose].at(t, at);
      anim.update({ dt, yaw: 0, pitch: o.pitch ?? at.pitch, pos: p.set(at.x, at.y, at.z) });
      gear.update(dt, { vx: (at.x - was.x) / dt, vy: (at.y - was.y) / dt, vz: (at.z - was.z) / dt, camDist: 1 });
      was.x = at.x;
      was.y = at.y;
      was.z = at.z;
    } else {
      anim.updateStatic(dt);
      anim.setEmoteTime(t);
      gear.update(dt, { camDist: 1 });
    }
  }
  if (!anim && o.back) for (let k = 0; k < 90; k++) gear.update(1 / 60, { camDist: 1 }); // let a cape hang
  ch.root.updateMatrixWorld(true);
  const out: Soup[] = [bodySoup(ch, body)];
  const accent = ch.uniforms.uPlayer.value;
  for (const s of ['hat', 'face', 'back'] as const) {
    const m = meshes(ch.sockets[s === 'hat' ? 'headTop' : s]);
    for (const x of m) out.push(gearSoup(x, x.name === 'cape' ? 'cape' : s, accent));
  }
  if (o.gun) for (const x of meshes(ch.sockets.gun)) out.push(gearSoup(x, 'gun', accent));
  gear.dispose();
  ch.dispose();
  return out;
}

function meshes(o: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  o.traverse((x) => void ((x as THREE.Mesh).isMesh && x.visible && out.push(x as THREE.Mesh)));
  return out;
}

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const p = new THREE.Vector3();

function bodySoup(ch: Character, body: BodyId): Soup {
  const g = getBodyGeometry(body).geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  const mat = g.getAttribute('aMat');
  const skin = g.getAttribute('skinIndex');
  const player = ch.uniforms.uPlayer.value;
  const out = blank('body', pos.count);
  for (let i = 0; i < pos.count; i++) {
    const b = skin.getX(i);
    const r = REST_ABS[b];
    const m = ch.rig.bones[b].matrixWorld;
    pressHead(b, v.fromBufferAttribute(pos, i), ch.uniforms.uHat.value).sub(p.set(r[0], r[1], r[2])).applyMatrix4(m).toArray(out.pos, i * 3);
    n.set(nor.getX(i), nor.getY(i), nor.getZ(i)).transformDirection(m).toArray(out.nor, i * 3);
    const tint = mat.getX(i) > 0.5 || mat.getW(i) > 0.5;
    const lamp = mat.getW(i) > 0.5;
    out.col.set(lamp ? [player.r, player.g, player.b] : [col.getX(i) * (tint ? player.r : 1), col.getY(i) * (tint ? player.g : 1), col.getZ(i) * (tint ? player.b : 1)], i * 3);
    out.mat.set([tint ? 1 : 0, mat.getY(i), mat.getZ(i), lamp ? mat.getW(i) : 0], i * 4);
    out.bone[i] = b;
  }
  return out;
}

function blank(tag: Soup['tag'], count: number): Soup {
  return { tag, pos: new Float32Array(count * 3), nor: new Float32Array(count * 3), col: new Float32Array(count * 3), mat: new Float32Array(count * 4), bone: new Uint8Array(count), piece: new Uint16Array(count) };
}

function gearSoup(m: THREE.Mesh, tag: Soup['tag'], accent: THREE.Color): Soup {
  const g = m.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  const mat = g.getAttribute('aMat');
  const ix = g.index;
  const count = ix ? ix.count : pos.count;
  const out = blank(tag, count);
  const starts = g.userData.pieces as number[] | undefined;
  let piece = 0;
  for (let k = 0; k < count; k++) {
    const i = ix ? ix.getX(k) : k;
    v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).toArray(out.pos, k * 3);
    if (nor) n.fromBufferAttribute(nor, i).transformDirection(m.matrixWorld).toArray(out.nor, k * 3);
    const mode = mat ? mat.getX(i) % 4 : 0;
    const tint = Math.abs(mode - 1) < 0.5;
    if (col) out.col.set([col.getX(i) * (tint ? accent.r * 1.12 : 1), col.getY(i) * (tint ? accent.g * 1.12 : 1), col.getZ(i) * (tint ? accent.b * 1.12 : 1)], k * 3);
    else out.col.fill(0.05, k * 3, k * 3 + 3);
    if (mat) out.mat.set([mode, mat.getY(i), mat.getZ(i), mat.getW(i)], k * 4);
    else out.mat.set([0, 0.5, 0.5, 0], k * 4);
    while (starts && piece + 1 < starts.length && starts[piece + 1] <= i) piece++;
    out.piece[k] = piece;
  }
  if (!nor) flatNormals(out);
  return out;
}

function flatNormals(s: Soup): void {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < s.pos.length; t += 9) {
    a.fromArray(s.pos, t);
    b.fromArray(s.pos, t + 3).sub(a);
    c.fromArray(s.pos, t + 6).sub(a);
    b.cross(c).normalize();
    for (let k = 0; k < 9; k += 3) b.toArray(s.nor, t + k);
  }
}
