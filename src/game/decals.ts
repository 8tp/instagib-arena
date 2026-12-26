import * as THREE from 'three';
import type { AABB } from './types';

// ─────────────────────────────────────────────────────────────────────────
// What stays on the map: the hole a rail tears, and a robot's paint. A fixed ring buffer
// of surface quads in ONE InstancedMesh + one ShaderMaterial (one draw call for all).
//
// Each decal carries its birth time as an instanced attribute and the shader ages it from
// a `uTime` uniform, so placing a decal is the only CPU write; nothing is re-uploaded per
// frame. The texture holds distances to an edge, so every shape is cut sharp at any size.
//
// Each decal also carries the struck box's bounds and the fragment shader clips to them, so
// a mark near a corner or ledge never hangs off the face into the air. Quads sit a hair off
// the surface along its normal and use polygon offset, so they never z-fight with it.
// ─────────────────────────────────────────────────────────────────────────

const MAX_DECALS = 64;
const LOW_DECALS = 16;
const SURFACE_OFFSET = 0.012; // metres off the face along its normal
const CLIP_PAD = 0.03; // box-clip slack (covers the surface offset)
const NO_CLIP = 1e6;
const PAINT_HOLD = 4.5; // seconds paint stays…
const PAINT_FADE = 1.5; // …and takes to dry up
const HOLE_HOLD = 6; // seconds a hole stays…
const HOLE_FADE = 3; // …and takes to go

// hole: torn into the wall by a rail. splat: paint from a robot.
export type DecalKind = 'hole' | 'splat';
const KIND: Record<DecalKind, number> = { hole: 0, splat: 1 };

const VERT = /* glsl */ `
attribute float aBirth;
attribute float aKind;
attribute vec3 aTint;
attribute vec3 aBoxMin;
attribute vec3 aBoxMax;
uniform float uTime;
varying vec2 vUv;
varying float vAge;
varying float vKind;
varying float vSeed;
varying vec3 vTint;
varying vec3 vWorld;
varying vec3 vBoxMin;
varying vec3 vBoxMax;
void main() {
  vUv = uv;
  vKind = aKind;
  vSeed = fract(aBirth * 13.7) * 6.283;
  vAge = uTime - aBirth;
  vTint = aTint;
  vBoxMin = aBoxMin;
  vBoxMax = aBoxMax;
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uPaint;
varying vec2 vUv;
varying float vAge;
varying float vKind;
varying float vSeed;
varying vec3 vTint;
varying vec3 vWorld;
varying vec3 vBoxMin;
varying vec3 vBoxMax;
// How far out a tear goes that way, 0.6 … 1.4.
float torn(vec2 q, float s) {
  float a = atan(q.y, q.x);
  return 1.0 + 0.2 * sin(a * 2.0 + s) + 0.13 * sin(a * 3.0 + s * 2.3) + 0.09 * sin(a * 7.0 + s * 3.1) + 0.05 * sin(a * 12.0 + s);
}
void main() {
  if (vAge < 0.0 || any(lessThan(vWorld, vBoxMin)) || any(greaterThan(vWorld, vBoxMax))) discard;
  // Shapes with a hard edge: the picture holds the distance to it (0.5 = the edge).
  vec2 at = vUv;
  bool hole = vKind < 0.5;
  // (A wall mark: no two alike.)
  if (hole) at += 0.07 * vec2(sin(vUv.y * 9.0 + vSeed), sin(vUv.x * 8.0 + vSeed * 2.0));
  vec2 sd = texture2D(uPaint, at).rg;
  float d = hole ? sd.r : sd.g;
  // It lands from the middle out, and dries up the other way.
  if (hole) d = max(d, texture2D(uPaint, 0.5 + (at - 0.5) * 1.7).g);
  float dry = clamp((vAge - ${PAINT_HOLD.toFixed(1)}) / ${PAINT_FADE.toFixed(1)}, 0.0, 1.0);
  float edge = 0.5 + 0.34 * exp(-vAge * 32.0) + 0.3 * dry * dry;
  float soft = max(fwidth(d), 0.004) * 1.2;
  float a = smoothstep(edge - soft, edge + soft, d);
  vec3 c;
  if (hole) {
    // A torn hole in a splash of the rail's color: black, then the pale edge of the
    // tear, then the paint, dark where it is thin.
    float there = 1.0 - clamp((vAge - ${HOLE_HOLD.toFixed(1)}) / ${HOLE_FADE.toFixed(1)}, 0.0, 1.0);
    vec2 q = (vUv - 0.5) * 2.0;
    float r = length(q);
    float w = fwidth(r) + 0.004;
    float lip = length(q + vec2(0.035, -0.05)) / torn(q, vSeed + 0.4);
    float bare = smoothstep(0.262 + w, 0.262 - w, lip);
    float black = smoothstep(0.24 + w, 0.24 - w, r / torn(q, vSeed));
    c = mix(vTint, vec3(1.0), 0.6 * exp(-vAge * 9.0)) * mix(0.4, 1.0, exp(-vAge * 0.9)) * (0.6 + 0.4 * clamp((d - edge) * 4.0, 0.0, 1.0));
    c = mix(mix(c, vec3(0.78, 0.76, 0.71), bare), vec3(0.008), black);
    a = max(a, max(bare, black)) * there;
  } else {
    float up = texture2D(uPaint, vUv + vec2(0.012, 0.02)).g;
    c = vTint * (0.62 + 0.38 * clamp((d - edge) * 3.2, 0.0, 1.0));
    c += vec3(0.32) * smoothstep(0.012, 0.03, d - up) * (1.0 - dry);
    a *= 0.97;
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(c * a, a);
  #include <colorspace_fragment>
}
`;

// The same numbers every time.
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Two blots as distances to their edge: R thin spatter thrown along +x, G a thick splat.
const PAINT_SIZE = 128;
let paintTex: THREE.DataTexture | null = null;
function paintTexture(): THREE.DataTexture {
  while (!decalWork().next().done);
  return paintTex!;
}

// Drawing it, a few milliseconds at a time: for a page that has seen no match yet.
let drawing: Generator<void> | null = null;
export const decalWork = (): Generator<void> => (drawing ??= draw());
const ROWS = 16;

function* draw(): Generator<void> {
  const S = PAINT_SIZE;
  const h = (i: number, k: number) => hash2(i * 3.7 + 1.3, k * 9.1 + 0.4);
  // [x, y, radius, stretch along x]
  type Blob = readonly [number, number, number, number];
  const splat: Blob[] = [[0, 0, 0.4, 1]];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + h(i, 1) * 0.4;
    const r = 0.36 + h(i, 2) * 0.2;
    splat.push([Math.cos(a) * r, Math.sin(a) * r, 0.07 + h(i, 3) * 0.1, 1]);
    if (i % 2) splat.push([Math.cos(a) * (r + 0.24), Math.sin(a) * (r + 0.24), 0.03 + h(i, 4) * 0.045, 1]);
  }
  const spatter: Blob[] = [[-0.52, 0, 0.17, 1.5], [-0.3, 0.07, 0.12, 2], [-0.36, -0.1, 0.1, 1.8]];
  for (let i = 0; i < 34; i++) {
    const x = -0.45 + 1.3 * Math.pow(h(i, 5), 0.8);
    const y = (h(i, 6) - 0.5) * (0.35 + 0.85 * (x + 0.6) * 0.75);
    spatter.push([x, y, (0.02 + 0.075 * h(i, 7) ** 2) * (1.15 - 0.5 * (x + 0.5)), 1.4 + 2.2 * h(i, 8)]);
  }
  const far = (list: readonly Blob[], u: number, v: number, join: number) => {
    let sum = 0;
    for (const [x, y, r, k] of list) {
      const dx = (u - x) / k, dy = v - y;
      sum += Math.exp((r - Math.hypot(dx, dy)) * join);
    }
    return Math.log(sum + 1e-9) / join;
  };
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    if (y && y % ROWS === 0) yield;
    for (let x = 0; x < S; x++) {
      const u = ((x + 0.5) / S) * 2 - 1, v = ((y + 0.5) / S) * 2 - 1;
      const i = (y * S + x) * 4;
      data[i] = Math.max(0, Math.min(255, 127.5 + far(spatter, u, v, 46) * 340));
      data[i + 1] = Math.max(0, Math.min(255, 127.5 + far(splat, u, v, 26) * 300));
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  paintTex = t;
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const tmpX = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpRoll = new THREE.Quaternion();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpMat = new THREE.Matrix4();
const tmpColor = new THREE.Color();

export class DecalManager {
  readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly birth: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly kind: THREE.InstancedBufferAttribute;
  private readonly boxMin: THREE.InstancedBufferAttribute;
  private readonly boxMax: THREE.InstancedBufferAttribute;
  private head = 0;
  private used = 0;
  private capacity = MAX_DECALS;
  private time = 0;

  constructor() {
    this.geometry = new THREE.PlaneGeometry(1, 1);
    const inst = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.birth = inst(1);
    this.tint = inst(3);
    this.kind = inst(1);
    this.boxMin = inst(3);
    this.boxMax = inst(3);
    this.geometry.setAttribute('aBirth', this.birth);
    this.geometry.setAttribute('aTint', this.tint);
    this.geometry.setAttribute('aKind', this.kind);
    this.geometry.setAttribute('aBoxMin', this.boxMin);
    this.geometry.setAttribute('aBoxMax', this.boxMax);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPaint: { value: paintTexture() },
        uTime: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      premultipliedAlpha: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_DECALS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = -1; // under the additive FX, over the opaque map
    this.mesh.userData.shared = true;
  }

  get enabled(): boolean {
    return this.capacity > 0;
  }

  // Low-spec (≤ 0.5) keeps a few; in between scales the ring.
  setQuality(q: number) {
    const cap = q <= 0.5 ? LOW_DECALS : Math.max(1, Math.round(MAX_DECALS * Math.min(1, q)));
    if (cap === this.capacity) return;
    this.capacity = cap;
    this.clear();
  }

  setTime(t: number) {
    this.time = t;
    this.material.uniforms.uTime.value = t;
  }

  // Stamp a decal centred on `point`, facing along the surface `normal`
  // (unit length), tinted `hex`, `size` metres across. `clip` (the struck
  // box) keeps it on that box's faces. Overwrites the oldest slot once full. `along`: the
  // way it was thrown (otherwise turned at random); `delay`: seconds until it lands.
  place(point: THREE.Vector3, normal: THREE.Vector3, hex: number | THREE.Color, size: number, clip: AABB | undefined, kind: DecalKind, along?: THREE.Vector3, delay = 0) {
    if (this.capacity <= 0) return;
    const i = this.head;
    tmpQuat.setFromUnitVectors(Z_AXIS, normal);
    let roll = Math.random() * Math.PI * 2;
    if (along) {
      tmpX.copy(along).addScaledVector(normal, -along.dot(normal)).applyQuaternion(tmpRoll.copy(tmpQuat).invert());
      if (tmpX.lengthSq() > 0.02) roll = Math.atan2(tmpX.dot(tmpPos.set(0, 1, 0)), tmpX.dot(X_AXIS)) + (Math.random() - 0.5) * 0.3;
    }
    tmpRoll.setFromAxisAngle(normal, roll);
    tmpQuat.premultiply(tmpRoll);
    tmpPos.copy(point).addScaledVector(normal, SURFACE_OFFSET);
    tmpScale.set(size, size, 1);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    tmpMat.toArray(this.mesh.instanceMatrix.array as unknown as number[], i * 16);
    (this.birth.array as Float32Array)[i] = this.time + delay;
    (this.kind.array as Float32Array)[i] = KIND[kind];
    if (typeof hex === 'number') tmpColor.setHex(hex);
    else tmpColor.copy(hex);
    const ta = this.tint.array as Float32Array;
    ta[i * 3] = tmpColor.r;
    ta[i * 3 + 1] = tmpColor.g;
    ta[i * 3 + 2] = tmpColor.b;
    const lo = this.boxMin.array as Float32Array;
    const hi = this.boxMax.array as Float32Array;
    if (clip) {
      lo[i * 3] = clip.min.x - CLIP_PAD;
      lo[i * 3 + 1] = clip.min.y - CLIP_PAD;
      lo[i * 3 + 2] = clip.min.z - CLIP_PAD;
      hi[i * 3] = clip.max.x + CLIP_PAD;
      hi[i * 3 + 1] = clip.max.y + CLIP_PAD;
      hi[i * 3 + 2] = clip.max.z + CLIP_PAD;
    } else {
      lo[i * 3] = lo[i * 3 + 1] = lo[i * 3 + 2] = -NO_CLIP;
      hi[i * 3] = hi[i * 3 + 1] = hi[i * 3 + 2] = NO_CLIP;
    }
    this.head = (i + 1) % this.capacity;
    this.used = Math.min(this.used + 1, this.capacity);
    this.mesh.count = this.used;
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.birth.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.kind.needsUpdate = true;
    this.boxMin.needsUpdate = true;
    this.boxMax.needsUpdate = true;
  }

  clear() {
    this.head = 0;
    this.used = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.clear();
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
