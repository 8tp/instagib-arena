// How worn items sit on each robot, compared with Classic, without a browser:
// how far they float off the body and how much of them the body swallows.
import * as THREE from 'three';
import { getBodyGeometry, HAT_PRESS } from '../src/game/character/body';
import { Character } from '../src/game/character/character';
import { B, REST_ABS } from '../src/game/character/rig';
import { SCEN } from '../src/game/character/scenarios';
import { CharacterAnimator } from '../src/game/character-anim';
import type { BodyId } from '../src/game/character/robots/registry';
import { WornGear, type GearSlot } from '../src/game/wearables';

export type Seat = {
  gap: number; // m between the item and the body where it is held (0 = touching)
  shown: number; // share of the item's own outline that is not buried in the body
  poke: number; // m² of head or trunk that shows through the front of the item
};

const HEAD = [B.head, B.crest];
const TRUNK = [B.chest, B.spine, B.neck, B.clavicleL, B.clavicleR];
const CELL = 0.006;
const N = 170;

type Tris = { p: Float32Array };

// Under a hat the head is pressed flat by a few lines of the body's shader. But for
// their types they read the same in JavaScript, so the tests run those very lines,
// with the numbers the worn hat gave the robot.
const GLSL = { int: Math.trunc, min: Math.min, max: Math.max, sqrt: Math.sqrt, mix: THREE.MathUtils.lerp, smoothstep: (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b) };
const press = new Function(...Object.keys(GLSL), 'skinIndex', 'transformed', 'uHat', HAT_PRESS.replace(/\bfloat /g, 'let ')) as (...a: unknown[]) => void;
export function pressHead(bone: number, v: THREE.Vector3, hat: THREE.Vector4): THREE.Vector3 {
  press(...Object.values(GLSL), { x: bone }, v, hat);
  return v;
}

function worn(ch: Character, slot: GearSlot, id: string): { item: Tris; crest: boolean; hat: THREE.Vector4 } {
  const gear = new WornGear(ch);
  gear.setLook(slot, { d: id });
  ch.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const out: number[] = [];
  const socket = ch.sockets[slot === 'hat' ? 'headTop' : slot];
  socket.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ix = m.geometry.index;
    const n = ix ? ix.count : pos.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  });
  const crest = ch.rig.boneScale[B.crest] > 0.5;
  const hat = ch.uniforms.uHat.value.clone();
  gear.dispose();
  return { item: { p: new Float32Array(out) }, crest, hat };
}

function bodyTris(id: BodyId, bones: readonly number[], hat: THREE.Vector4): Tris {
  const g = getBodyGeometry(id).geometry;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const out: number[] = [];
  for (let i = 0; i < skin.count; i++) if (bones.includes(skin.getX(i))) out.push(...pressHead(skin.getX(i), v.fromBufferAttribute(pos, i), hat).toArray());
  return { p: new Float32Array(out) };
}

// Nearest-surface depth map of a triangle soup from one side.
function depthMap(p: Float32Array, az: number, el: number, c: THREE.Vector3): Float32Array {
  const d = new Float32Array(N * N).fill(1e9);
  const m = new THREE.Matrix4().makeRotationX(-el).multiply(new THREE.Matrix4().makeRotationY(-az)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).elements;
  const X = (i: number) => (m[0] * p[i] + m[4] * p[i + 1] + m[8] * p[i + 2] + m[12]) / CELL + N / 2;
  const Y = (i: number) => (m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13]) / CELL + N / 2;
  const Z = (i: number) => m[2] * p[i] + m[6] * p[i + 1] + m[10] * p[i + 2] + m[14];
  for (let t = 0; t < p.length; t += 9) {
    const x0 = X(t), y0 = Y(t), z0 = Z(t), x1 = X(t + 3), y1 = Y(t + 3), z1 = Z(t + 3), x2 = X(t + 6), y2 = Y(t + 6), z2 = Z(t + 6);
    const q = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(q) < 1e-9) continue;
    const hx = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    const hy = Math.min(N - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)); y <= hy; y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)); x <= hx; x++) {
        const px = x + 0.5 - x0;
        const py = y + 0.5 - y0;
        const u = (px * (y2 - y0) - (x2 - x0) * py) / q;
        const v = ((x1 - x0) * py - px * (y1 - y0)) / q;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const z = -(z0 + u * (z1 - z0) + v * (z2 - z0));
        if (z < d[y * N + x]) d[y * N + x] = z;
      }
    }
  }
  return d;
}

const _t = new THREE.Triangle();
const _q = new THREE.Vector3();
const _n = new THREE.Vector3();
function dist(x: number, y: number, z: number, p: Float32Array): number {
  _q.set(x, y, z);
  let best = 1e9;
  for (let t = 0; t < p.length; t += 9) {
    // Cheap reject on the triangle's first corner (no part is wider than 0.45 m).
    const far = Math.abs(p[t] - x) - 0.45;
    if (far > best) continue;
    _t.a.set(p[t], p[t + 1], p[t + 2]);
    _t.b.set(p[t + 3], p[t + 4], p[t + 5]);
    _t.c.set(p[t + 6], p[t + 7], p[t + 8]);
    const d = _t.closestPointToPoint(_q, _n).distanceTo(_q);
    if (d < best) best = d;
  }
  return best;
}

// How much of the back shows through a cape while its wearer moves (cm²).
export function capePoke(body: BodyId, id: string, scen: string, seconds = 1.6): number {
  const ch = new Character({ body });
  const anim = new CharacterAnimator(ch, { driveYaw: true, holdGun: true });
  const gear = new WornGear(ch);
  gear.setLook('back', { d: id });
  const o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const at = new THREE.Vector3();
  const dt = 1 / 60;
  const g = getBodyGeometry(body).geometry;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const skin = g.getAttribute('skinIndex') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  let worst = 0;
  let prev = { x: 0, z: 0 };
  for (let k = 1; k * dt <= seconds; k++) {
    SCEN[scen].at(k * dt, o);
    anim.update({ dt, yaw: 0, pitch: o.pitch, pos: at.set(o.x, o.y, o.z) });
    ch.root.updateMatrixWorld(true);
    // "Drawn" every frame: cloth nobody sees stands still.
    (ch.cape!.onBeforeRender as unknown as () => void)();
    gear.update(dt, { vx: (o.x - prev.x) / dt, vy: 0, vz: (o.z - prev.z) / dt, camDist: 1 });
    prev = { x: o.x, z: o.z };
    if (k * dt < 0.6 || k % 12) continue;
    ch.root.updateMatrixWorld(true);
    const b: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const bone = skin.getX(i);
      if (bone !== B.chest && bone !== B.spine) continue;
      const r = REST_ABS[bone];
      v.fromBufferAttribute(pos, i).sub(new THREE.Vector3(r[0], r[1], r[2])).applyMatrix4(ch.rig.bones[bone].matrixWorld);
      b.push(v.x, v.y, v.z);
    }
    const cloth = ch.cape!;
    const cp = cloth.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ix = cloth.geometry.index!;
    const c: number[] = [];
    for (let i = 0; i < ix.count; i++) {
      v.fromBufferAttribute(cp, ix.getX(i)).applyMatrix4(cloth.matrixWorld);
      c.push(v.x, v.y, v.z);
    }
    // What lies over the seam (the collar) hides it.
    const m: number[] = [];
    cloth.parent!.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh === cloth) return;
      const mp = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < mp.count; i++) m.push(...v.fromBufferAttribute(mp, i).applyMatrix4(mesh.matrixWorld).toArray());
    });
    const mid = new THREE.Vector3(0, 1.25, 0.1).applyMatrix4(ch.root.matrixWorld);
    for (const az of [0, -0.65, 0.65]) { // from behind (0) and either side of it
      const dc = depthMap(new Float32Array(c), az, 0.1, mid);
      const db = depthMap(new Float32Array(b), az, 0.1, mid);
      const dm = depthMap(new Float32Array(m), az, 0.1, mid);
      let n = 0;
      for (let q = 0; q < dc.length; q++) if (dc[q] < 1e8 && db[q] < dc[q] && db[q] < dm[q] && dc[q] - db[q] < 0.05) n++;
      worst = Math.max(worst, n * CELL * CELL * 1e4);
    }
  }
  gear.dispose();
  ch.dispose();
  return worst;
}

const VIEWS: readonly (readonly [number, number])[] = [[0, 0], [0.8, 0.1], [Math.PI / 2, 0], [2.4, 0.1], [Math.PI, 0], [3.9, 0.1], [-Math.PI / 2, 0], [-0.8, 0.1], [0.4, 0.7], [Math.PI + 0.4, 0.7]];

export function seat(body: BodyId, slot: GearSlot, id: string, tweak?: (socket: THREE.Object3D) => void): Seat {
  const ch = new Character({ body });
  tweak?.(ch.sockets[slot === 'hat' ? 'headTop' : slot]);
  const { item, crest, hat } = worn(ch, slot, id);
  ch.dispose();
  const bones = slot === 'back' ? TRUNK : crest ? HEAD : [B.head];
  const b = bodyTris(body, bones, hat).p;
  const c = slot === 'back' ? new THREE.Vector3(0, 1.3, 0.1) : new THREE.Vector3(0, 1.68, 0);
  // Buried share: item pixels the body hides, that it hides from the other side
  // too, are inside it rather than behind it. A pixel counts as shown when the
  // item is in front of the body in at least one of the views.
  let all = 0;
  let front = 0;
  let poke = 0;
  for (const [az, el] of VIEWS) {
    const di = depthMap(item.p, az, el, c);
    const db = depthMap(b, az, el, c);
    for (let k = 0; k < di.length; k++) {
      if (di[k] > 1e8) continue;
      all++;
      if (di[k] <= db[k]) front++;
      else if (di[k] - db[k] < 0.03) poke++; // body less than 3 cm in front of it: it comes through
    }
  }
  // Where it is held: the item's 40 points nearest the body.
  const step = Math.max(9, Math.floor(item.p.length / 3 / 220) * 3);
  const ds: number[] = [];
  for (let i = 0; i + 2 < item.p.length; i += step) ds.push(dist(item.p[i], item.p[i + 1], item.p[i + 2], b));
  ds.sort((p, q) => p - q);
  return { gap: ds[Math.floor(ds.length * 0.08)] ?? 0, shown: front / Math.max(1, all), poke: (poke * CELL * CELL) / VIEWS.length };
}
