import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { finish, getPartGeometry, hardEdges, prepareBody, spread, type Surface } from '../../character/body';
import { B, REST_ABS } from '../../character/rig';
import type { BodyId } from '../../character/robots/registry';

// ─────────────────────────────────────────────────────────────────────────
// First-person arms. Upper arm and forearm are the robot's own
// (getPartGeometry); the hand is built here, because the third-person one is a
// mitten and up close it needs fingers. Same attributes and the same rest space
// as the body, so the character material, every dye and the team colours work
// unchanged. Both arms are one geometry: one skinned draw.
// ─────────────────────────────────────────────────────────────────────────

// Bones, one flat list: per side (left first) upper arm, forearm, hand, then
// thumb (2) and three fingers (3 each). Three thick ones: at the size they are
// on screen, that reads as a robot's hand where four thin ones are gravel.
export const FINGER_COUNT = 3;
export const ARM_BONES = 3 + 2 + FINGER_COUNT * 3;
export const BONE_TOTAL = ARM_BONES * 2;
export const J = { upper: 0, fore: 1, hand: 2, thumb: 3, finger: 5 } as const;

type P3 = readonly [number, number, number];

// Rest layout of the RIGHT hand, model space: it hangs down, palm toward −X,
// thumb toward −Z. The left one is its mirror image.
export const WRIST = REST_ABS[B.handR] as P3;
const X = WRIST[0];
const KNUCKLE_Y = 0.803;
const SEGS = [0.037, 0.029, 0.024] as const; // finger bone lengths
const FINGERS: readonly { z: number; y: number; k: number }[] = [
  { z: -0.0325, y: KNUCKLE_Y, k: 1 },
  { z: 0, y: KNUCKLE_Y - 0.002, k: 1.04 },
  { z: 0.0325, y: KNUCKLE_Y + 0.002, k: 0.94 },
];
export const THUMB_BASE: P3 = [X - 0.012, 0.858, -0.04];
export const THUMB_DIR = new THREE.Vector3(-0.26, -0.72, -0.64).normalize();
const THUMB_SEGS = [0.038, 0.034] as const;
// The point of the palm that sits on a handle, at rest: [y, z]; its x is the
// palm's surface, which depends on how thick the robot's hands are.
export const PALM_AT = [0.832, -0.004] as const;
export const palmX = (id: BodyId | null): number => X - 0.001 - 0.0262 * HANDS[id ?? 'body.classic'].t;
// How much this robot's fingers open round a gun, against Classic's (rad).
export const handEase = (id: BodyId | null): number => HANDS[id ?? 'body.classic'].ease;

// Rest position of every bone of the right arm.
export const REST: P3[] = (() => {
  const t = THUMB_DIR;
  const out: P3[] = [
    REST_ABS[B.upperArmR],
    REST_ABS[B.foreArmR],
    WRIST,
    THUMB_BASE,
    [THUMB_BASE[0] + t.x * THUMB_SEGS[0], THUMB_BASE[1] + t.y * THUMB_SEGS[0], THUMB_BASE[2] + t.z * THUMB_SEGS[0]],
  ];
  for (const f of FINGERS) {
    let y = f.y;
    for (const s of SEGS) {
      out.push([X - 0.003, y, f.z]);
      y -= s * f.k;
    }
  }
  return out;
})();

// Solid stuff: a dark shell with dyed plates on the back, nothing pale and
// nothing shiny. Only the plates get a machined edge; on parts this small an
// edge line on every facet turns the hand to glass.
const s = (color: number, tint: number, rough: number, metal: number): Surface => ({ color, tint, rough, metal, emit: 0, edges: tint > 0 });
type HandStyle = { shell: Surface; grip: Surface; w: number; t: number; ease: number };
const PAINT = s(0xffffff, 1, 0.42, 0.2);
const HANDS: Record<BodyId, HandStyle> = {
  'body.classic': { shell: s(0x3a424e, 0, 0.55, 0.3), grip: s(0x101317, 0, 0.8, 0), w: 1, t: 1, ease: 0 },
  'body.chunk': { shell: s(0x474b50, 0, 0.7, 0.1), grip: s(0x131416, 0, 0.85, 0), w: 1.08, t: 1.14, ease: 0.09 },
  'body.dart': { shell: s(0x323a47, 0, 0.45, 0.4), grip: s(0x0e1115, 0, 0.8, 0), w: 0.94, t: 0.93, ease: 0.04 },
  'body.crumb': { shell: s(0x4c463e, 0, 0.7, 0.1), grip: s(0x141210, 0, 0.85, 0), w: 1, t: 1.06, ease: 0.045 },
};

// A chamfered block along −Y from [y, half thickness (x), half width (z), cx, cz]
// rings, with softened ends.
type R5 = readonly [y: number, hx: number, hz: number, cx: number, cz: number];
function block(rings: readonly R5[], c: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const ring = (y: number, hx: number, hz: number, cx: number, cz: number) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      pts.push(new THREE.Vector3(cx + a * hx, y, cz + b * (hz - c)), new THREE.Vector3(cx + a * (hx - c), y, cz + b * hz));
    }
  };
  rings.forEach(([y, hx, hz, cx, cz], i) => {
    if (i > 0 && i < rings.length - 1) return ring(y, hx, hz, cx, cz);
    const dir = Math.sign(rings[i === 0 ? 1 : i - 1][0] - y);
    ring(y + dir * c, hx, hz, cx, cz);
    ring(y, hx - c * 0.9, hz - c * 0.9, cx, cz);
  });
  return new ConvexGeometry(pts);
}

// One convex block of the right hand (rest space) and the bone it hangs on.
// `left`: only the left hand has it.
type Bit = { bone: number; geo: THREE.BufferGeometry; s: Surface; left?: boolean };
export const handBlocks = (id: BodyId): Bit[] => finish(handBits(HANDS[id])) as Bit[];

function* handBits(st: HandStyle): Generator<void, Bit[]> {
  const out: Bit[] = [];
  const add = (bone: number, geo: THREE.BufferGeometry, surf: Surface, left?: boolean) => out.push({ bone, geo: geo.index ? geo.toNonIndexed() : geo, s: surf, left });
  const { w, t } = st;
  // Wrist: one tapered cuff from inside the sleeve into the heel of the hand.
  add(J.hand, new THREE.SphereGeometry(0.034 * t, 14, 10).translate(X, 0.893, 0), st.grip);
  add(J.hand, block([
    [0.906, 0.027 * t, 0.032 * w, X, 0],
    [0.866, 0.028 * t, 0.046 * w, X - 0.001, -0.001],
    [0.82, 0.0255 * t, 0.0515 * w, X - 0.001, 0],
    [0.79, 0.0205 * t, 0.0505 * w, X - 0.002, 0],
  ], 0.01), st.shell);
  // The back of the hand: one big plate in the player's dye.
  add(J.hand, block([
    [0.884, 0.007, 0.03 * w, X + 0.029 * t, 0],
    [0.862, 0.008, 0.041 * w, X + 0.0275 * t, 0],
    [0.806, 0.007, 0.045 * w, X + 0.0215 * t, 0],
  ], 0.005), PAINT);
  // The front hand lies palm up under the gun: its owner looks down on the inside
  // of the wrist and the edge of the hand, so those have a plate too.
  add(J.hand, block([
    [0.876, 0.017 * t, 0.005, X - 0.001, 0.0445 * w],
    [0.85, 0.0195 * t, 0.006, X - 0.001, 0.0505 * w],
    [0.806, 0.016 * t, 0.005, X - 0.002, 0.0525 * w],
  ], 0.004), PAINT);
  add(J.hand, block([
    [0.922, 0.006, 0.021 * w, X - 0.0275 * t, 0.006],
    [0.894, 0.007, 0.027 * w, X - 0.0335 * t, 0.007],
    [0.866, 0.005, 0.023 * w, X - 0.0285 * t, 0.012],
  ], 0.004), PAINT, true);
  // Heel of the thumb, sunk into the palm.
  add(J.hand, block([
    [0.888, 0.02 * t, 0.02, X - 0.004, -0.028],
    [0.838, 0.021 * t, 0.022, X - 0.014, -0.04],
  ], 0.008), st.shell);
  // Thumb: built hanging, turned onto its own line. Each piece starts inside the
  // one before it.
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), THUMB_DIR);
  THUMB_SEGS.forEach((len, i) => {
    const r = REST[J.thumb + i];
    const place = (g: THREE.BufferGeometry) => g.applyQuaternion(q).translate(r[0], r[1], r[2]);
    const h = (i ? 0.0155 : 0.017) * t;
    add(J.thumb + i, place(block([[0.01, h * 0.94, h * 0.94, 0, 0], [-len * 0.5, h, h, 0, 0], [-len - (i ? 0.008 : 0.006), h * (i ? 0.66 : 0.92), h * (i ? 0.66 : 0.92), 0, 0]], 0.006)), i ? st.grip : st.shell);
    if (i === 0) add(J.thumb, place(block([[0.002, h * 0.8, 0.005, 0, -h * 0.96], [-len * 0.92, h * 0.74, 0.005, 0, -h * 0.93]], 0.0035)), PAINT);
    // The side of it that lies uppermost along the gun.
    const n = i ? 0.84 : 1;
    add(J.thumb + i, place(block([[i ? -0.004 : 0.004, 0.0045, h * 0.8, -h * 0.97, 0], [-len * 0.9, 0.0045, h * 0.76 * n, -h * 0.95 * n, 0]], 0.0035)), PAINT, true);
  });
  yield;
  // Fingers: three overlapping blocks each, the first two under a dyed plate.
  for (const [k, f] of FINGERS.entries()) {
    for (let i = 0; i < 3; i++) {
      const bone = J.finger + k * 3 + i;
      const [bx, by, bz] = REST[bone];
      const z = bz * w;
      const len = SEGS[i] * f.k;
      const h = [0.0168, 0.0156, 0.0146][i] * t;
      const hz = [0.0154, 0.0148, 0.0142][i] * w;
      add(bone, block([[by + 0.008, h * 0.92, hz * 0.94, bx, z], [by - len * 0.5, h, hz, bx, z], [by - len - 0.006, h * (i === 2 ? 0.62 : 0.9), hz * (i === 2 ? 0.7 : 0.93), bx - (i === 2 ? 0.002 : 0), z]], 0.0055), i === 2 ? st.grip : st.shell);
      if (i < 2) add(bone, block([[by - (i ? 0.004 : -0.002), 0.005, hz * 0.84, bx + h * 0.95, z], [by - len * 0.86, 0.005, hz * 0.8, bx + h * 0.9, z]], 0.0035), PAINT);
      // The first finger has one on its side too: that is the side its owner sees.
      if (i < 2 && k === 0) add(bone, block([[by - (i ? 0.005 : -0.001), h * 0.72, 0.0045, bx, z - hz * 0.96], [by - len * 0.84, h * 0.68, 0.0045, bx, z - hz * 0.92]], 0.0032), PAINT);
      yield;
    }
  }
  return out;
}

const RIG_TO_ARM = new Map<number, number>([
  [B.upperArmL, J.upper], [B.foreArmL, J.fore],
  [B.upperArmR, ARM_BONES + J.upper], [B.foreArmR, ARM_BONES + J.fore],
]);

const cache = new Map<BodyId, THREE.BufferGeometry>();

// Both arms of a robot (it must be loaded, see robots/registry.ts). Shared:
// never dispose it.
export function armsGeometry(id: BodyId): THREE.BufferGeometry {
  return cache.get(id) ?? finish(builder(id));
}
// Arms under construction: whoever needs them now takes over where it is.
const building = new Map<BodyId, Generator<void, THREE.BufferGeometry>>();
function builder(id: BodyId): Generator<void, THREE.BufferGeometry> {
  let b = building.get(id);
  if (!b) {
    b = (function* () {
      try {
        return yield* build(id);
      } finally {
        building.delete(id);
      }
    })();
    building.set(id, b);
  }
  return b;
}

// The same, if somebody built it before.
export const armsReady = (id: BodyId): THREE.BufferGeometry | undefined => cache.get(id);

// The same, fetched and built a few milliseconds per frame. Null if the robot
// never loaded.
const preparing = new Map<BodyId, Promise<THREE.BufferGeometry | null>>();
export function prepareArms(id: BodyId): Promise<THREE.BufferGeometry | null> {
  let p = preparing.get(id);
  if (!p) {
    p = (async () => {
      if (cache.has(id)) return armsGeometry(id);
      if (!(await prepareBody(id))) return null;
      await spread(builder(id));
      return armsGeometry(id);
    })().finally(() => preparing.delete(id));
    preparing.set(id, p);
  }
  return p;
}

function* build(id: BodyId): Generator<void, THREE.BufferGeometry> {
  const arms = getPartGeometry(id, [B.upperArmL, B.foreArmL, B.upperArmR, B.foreArmR]);
  const bits = yield* handBits(HANDS[id]);
  yield;
  const nA = arms.attributes.position.count;
  const nH = bits.reduce((n, b) => n + b.geo.attributes.position.count * (b.left ? 1 : 2), 0);
  const n = nA + nH;
  const sizes = { position: 3, normal: 3, color: 3, aMat: 4, aEdge: 3 } as const;
  const g = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(sizes)) {
    const a = new Float32Array(n * size);
    a.set(arms.attributes[name].array as Float32Array, 0);
    g.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  const skin = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) weight[i * 4] = 1;
  const from = arms.attributes.skinIndex;
  for (let i = 0; i < nA; i++) skin[i * 4] = RIG_TO_ARM.get(from.getX(i)) ?? 0;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));

  const { position, normal, color, aMat, aEdge } = g.attributes as Record<string, THREE.BufferAttribute>;
  const c = new THREE.Color();
  let o = nA;
  for (const side of [1, -1]) {
    for (const b of bits) {
      if (b.left && side > 0) continue;
      const p = b.geo.attributes.position as THREE.BufferAttribute;
      const nor = b.geo.attributes.normal as THREE.BufferAttribute;
      const edges = new Float32Array(p.count * 3);
      if (b.s.edges) hardEdges(p, nor, edges, 0, false);
      c.setHex(b.s.color);
      for (let i = 0; i < p.count; i++, o++) {
        // The mirror image turns each triangle round to keep it facing out.
        const v = side > 0 ? i : i - (i % 3) + [0, 2, 1][i % 3];
        position.setXYZ(o, p.getX(v) * side, p.getY(v), p.getZ(v));
        normal.setXYZ(o, nor.getX(v) * side, nor.getY(v), nor.getZ(v));
        const e = i - (i % 3);
        const at = side > 0 ? [0, 1, 2] : [0, 2, 1];
        aEdge.setXYZ(o, edges[(e * 3) + at[0]], edges[(e * 3) + at[1]], edges[(e * 3) + at[2]]);
        color.setXYZ(o, c.r, c.g, c.b);
        aMat.setXYZW(o, b.s.tint, b.s.rough, b.s.metal, b.s.emit);
        skin[o * 4] = b.bone + (side > 0 ? ARM_BONES : 0);
      }
      yield;
    }
  }
  for (const b of bits) b.geo.dispose();
  g.name = `arms-${id}`;
  g.userData.shared = true;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4);
  cache.set(id, g);
  return g;
}
