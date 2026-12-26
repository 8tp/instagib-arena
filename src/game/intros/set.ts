// The box of parts an intro is built from: sky, lamps, floor, stone, sparks, smoke, light you
// can see, and what the robot itself can do (eyes, coils). Everything is made for one intro and
// goes with it. Things move by the intro's own clock (`rate` slows them down, the body keeps its
// time), and chance is always the same, so an intro looks the same every time it plays.

import * as THREE from 'three';
import { BONE_INDEX, type BoneName } from '../character/rig';
import type { Character } from '../character/character';
import type { AttachedRailgun } from '../character/gun';
import { canvasLike } from '../replay-solo';
import { large } from '../shine';
import type { V3 } from './types';

export type IntroActor = { root: THREE.Object3D; ch: Character; gun: AttachedRailgun | null };
type Col = string | THREE.Color;
export const col = (c: Col, k = 1): THREE.Color => new THREE.Color(c).multiplyScalar(k);
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smooth = (from: number, to: number, x: number): number => {
  const k = clamp01((x - from) / (to - from));
  return k * k * (3 - 2 * k);
};
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Soft hills, seamless: height, and which way it slopes. Smoke, puddles and marble use it.
let hills: THREE.DataTexture | null = null;
function noise(): THREE.DataTexture {
  if (hills) return hills;
  const N = 128;
  const h = new Float32Array(N * N);
  const r = random(5);
  for (let oct = 0, cells = 4, k = 0.5; oct < 5; oct++, cells *= 2, k *= 0.5) {
    const g = Float32Array.from({ length: cells * cells }, r);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [fx, fy] = [(x / N) * cells, (y / N) * cells];
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
        const [u, v] = [smooth(0, 1, fx - ix), smooth(0, 1, fy - iy)];
        const at = (a: number, b: number) => g[((iy + b) % cells) * cells + ((ix + a) % cells)];
        h[y * N + x] += k * mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
      }
  }
  const d = new Uint8Array(N * N * 4);
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      d[i] = clamp01(at(x, y) * 1.03) * 255;
      d[i + 1] = clamp01(0.5 + (at(x + 1, y) - at(x - 1, y)) * 4) * 255;
      d[i + 2] = clamp01(0.5 + (at(x, y + 1) - at(x, y - 1)) * 4) * 255;
      d[i + 3] = 255;
    }
  hills = new THREE.DataTexture(d, N, N);
  hills.wrapS = hills.wrapT = THREE.RepeatWrapping;
  hills.minFilter = THREE.LinearMipmapLinearFilter;
  hills.magFilter = THREE.LinearFilter;
  hills.generateMipmaps = true;
  hills.needsUpdate = true;
  return hills;
}

const QUAD = /* glsl */ `
attribute vec3 iAt; attribute vec4 iCol; attribute vec3 iSize; // width, height, turn
varying vec2 vQ; varying vec4 vC; varying float vI, vY;
void main() {
  vY = iAt.y + position.y * iSize.y;
  vQ = position.xy; vC = iCol; vI = float(gl_InstanceID);
  vec4 p = modelViewMatrix * vec4(iAt, 1.0);
  float c = cos(iSize.z), s = sin(iSize.z);
  p.xy += mat2(c, s, -s, c) * (position.xy * iSize.xy);
  gl_Position = projectionMatrix * p;
}`;
function quads(n: number, material: THREE.ShaderMaterial): { mesh: THREE.Mesh; put: (i: number, x: number, y: number, z: number, w: number, h: number, turn: number, r: number, g: number, b: number, a: number) => void; done: () => void } {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const [at, size, c] = [3, 3, 4].map((k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage)) as THREE.InstancedBufferAttribute[];
  g.setAttribute('iAt', at);
  g.setAttribute('iSize', size);
  g.setAttribute('iCol', c);
  g.instanceCount = n;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    put: (i, x, y, z, w, h, turn, r, gr, b, a) => {
      at.setXYZ(i, x, y, z);
      size.setXYZ(i, w, h, turn);
      c.setXYZW(i, r, gr, b, a);
    },
    done: () => {
      at.needsUpdate = size.needsUpdate = c.needsUpdate = true;
    },
  };
}

// Lights that are only light. `soft` a glow, `disc` a lamp out of focus, `star` one with rays.
const SHAPES = {
  soft: 'float r = length(vQ); float f = max(0.0, 1.0 - r); f = f * f * (0.35 + 0.65 * f);',
  disc: 'float r = length(vQ); float e = fwidth(r) * 1.5 + 0.02; float f = (1.0 - smoothstep(1.0 - e, 1.0, r)) * (0.72 + 0.28 * smoothstep(0.55, 0.97, r));',
  star: 'vec2 a = abs(vQ); float r = length(vQ); float f = pow(max(0.0, 1.0 - r), 6.0) + max(0.0, 1.0 - a.x) * exp(-a.y * 90.0) * pow(max(0.0, 1.0 - a.x), 2.0) + 0.5 * exp(-a.x * 90.0) * pow(max(0.0, 1.0 - a.y), 4.0);',
};
export type Dot = { at: [number, number, number]; size: number; tall?: number; turn?: number; color: THREE.Color; k: number };

export type Throw = {
  at: V3;
  n: number;
  colors: readonly Col[];
  room?: V3; // from anywhere in here
  dir?: V3; // m/s, all of them
  out?: number; // m/s, away from the middle
  spread?: number;
  size?: readonly [number, number];
  life?: readonly [number, number];
  k?: number; // brightness
};

// Small solid or glowing pieces that fly, fall and bounce.
export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly w: Float32Array; // turns, rad/s
  private readonly q: THREE.Quaternion[];
  private readonly s: THREE.Vector3[];
  private readonly life: Float32Array;
  private readonly full: Float32Array;
  private readonly tint: THREE.Color[];
  private next = 0;
  private readonly o = new THREE.Object3D();
  constructor(
    private readonly set: IntroSet,
    readonly n: number,
    geometry: THREE.BufferGeometry,
    private readonly material: THREE.Material,
    private readonly how: { gravity?: number; drag?: number; bounce?: number; streak?: number; floor?: number; flutter?: number; fade?: boolean } = {},
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    this.mesh.frustumCulled = false;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.w = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.full = new Float32Array(n).fill(1);
    this.q = Array.from({ length: n }, () => new THREE.Quaternion());
    this.s = Array.from({ length: n }, () => new THREE.Vector3(1, 1, 1));
    this.tint = Array.from({ length: n }, () => new THREE.Color());
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.o.matrix);
      this.mesh.setColorAt(i, this.tint[i]);
    }
    set.each((dt) => this.step(dt));
  }
  // One piece, exactly here. Gives back its number.
  one(at: V3, vel: V3, size: V3, turn: V3, life: number, color: Col, q?: THREE.Quaternion): number {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.p.set(at, i * 3);
    this.v.set(vel, i * 3);
    this.w.set(turn, i * 3);
    this.s[i].set(...size);
    this.life[i] = this.full[i] = life;
    this.tint[i].set(color);
    if (q) this.q[i].copy(q);
    else this.q[i].setFromEuler(E.set(this.set.rnd() * 6.28, this.set.rnd() * 6.28, 0));
    return i;
  }
  throw(o: Throw): void {
    const { rnd } = this.set;
    const [s0, s1] = o.size ?? [1, 1];
    const [l0, l1] = o.life ?? [0.4, 1];
    for (let k = 0; k < o.n; k++) {
      const a = rnd() * 6.283;
      const up = rnd() * 2 - 1;
      const flat = Math.sqrt(1 - up * up);
      const out = (o.out ?? 0) * (0.35 + rnd() * 0.65);
      const sp = o.spread ?? 0;
      const d = o.dir ?? [0, 0, 0];
      const j = 0.6 + rnd() * 0.6;
      const s = mix(s0, s1, rnd() ** 2);
      this.one(
        o.at.map((v, i) => v + (rnd() - 0.5) * (o.room?.[i] ?? 0)) as unknown as V3,
        [Math.cos(a) * flat * out + d[0] * j + (rnd() - 0.5) * sp, up * out + d[1] * j + (rnd() - 0.5) * sp, Math.sin(a) * flat * out + d[2] * j + (rnd() - 0.5) * sp],
        [s, s * (0.6 + rnd() * 0.8), s * (0.6 + rnd() * 0.8)],
        [(rnd() - 0.5) * 16, (rnd() - 0.5) * 16, (rnd() - 0.5) * 16],
        mix(l0, l1, rnd()),
        col(o.colors[(rnd() * o.colors.length) | 0], o.k ?? 1),
      );
    }
  }
  private step(dt: number): void {
    const { how, p, v, w, o } = this;
    const drag = Math.exp(-(how.drag ?? 0.4) * dt);
    const floor = how.floor ?? 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const a = i * 3;
      this.life[i] -= dt;
      v[a] *= drag;
      v[a + 1] = v[a + 1] * drag - (how.gravity ?? 9) * dt;
      v[a + 2] *= drag;
      if (how.flutter) {
        v[a] += Math.sin(this.life[i] * 5 + i) * how.flutter * dt;
        v[a + 2] += Math.cos(this.life[i] * 4 + i * 2) * how.flutter * dt;
      }
      for (let k = 0; k < 3; k++) p[a + k] += v[a + k] * dt;
      if (p[a + 1] < floor + 0.01 && v[a + 1] < 0) {
        p[a + 1] = floor + 0.01;
        v[a + 1] *= -(how.bounce ?? 0.3);
        for (const k of [0, 2]) v[a + k] *= 0.6;
        for (let k = 0; k < 3; k++) w[a + k] *= 0.5;
      }
      const f = clamp01(this.life[i] / this.full[i]);
      o.position.set(p[a], p[a + 1], p[a + 2]);
      if (how.streak) {
        D.set(v[a], v[a + 1], v[a + 2]);
        const sp = D.length();
        this.q[i].setFromUnitVectors(Z, D.divideScalar(sp || 1));
        const thin = this.s[i].x * Math.min(1, f * 3);
        o.scale.set(thin, thin, Math.max(thin, sp * how.streak));
      } else {
        const t = Math.hypot(w[a], w[a + 1], w[a + 2]);
        if (t > 1e-3) this.q[i].premultiply(Q.setFromAxisAngle(D.set(w[a] / t, w[a + 1] / t, w[a + 2] / t), t * dt));
        o.scale.copy(this.s[i]).multiplyScalar(Math.min(1, f * 5));
      }
      o.scale.multiplyScalar(smooth(0.5, 1.9, o.position.distanceTo(this.set.eye))); // nothing big flies into the lens
      o.quaternion.copy(this.q[i]);
      if (this.life[i] <= 0) o.scale.setScalar(0);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      this.mesh.setColorAt(i, how.fade ? C.copy(this.tint[i]).multiplyScalar(0.15 + 0.85 * f * f) : this.tint[i]);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    void this.material;
  }
}
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const D = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const C = new THREE.Color();

export type Puff = { at: V3; vel?: V3; size: readonly [number, number]; life: number; k?: number; wait?: number };
// Smoke as bodies with a lit and a dark side: two lights, each with its color and where it is.
export class Smoke {
  private readonly list: { at: number[]; v: number[]; s: readonly [number, number]; t: number; life: number; k: number; where: readonly [number, number] }[] = [];
  readonly uniforms;
  constructor(private readonly set: IntroSet, n: number, o: { dark: Col; a: Col; aFrom: V3; b: Col; bFrom: V3; thick?: number; soft?: number; tones?: number; low?: number }, where: THREE.Object3D) {
    this.uniforms = {
      hills: { value: noise() }, time: { value: 0 }, thick: { value: o.thick ?? 1 }, soft: { value: o.soft ?? 0.22 }, tones: { value: o.tones ?? 0.7 }, low: { value: o.low ?? 0 }, // the ground
      dark: { value: col(o.dark) }, ca: { value: col(o.a) }, cb: { value: col(o.b) }, la: { value: new THREE.Vector3(...o.aFrom).normalize() }, lb: { value: new THREE.Vector3(...o.bFrom).normalize() },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: QUAD, transparent: true, depthWrite: false, toneMapped: false,
      fragmentShader: `uniform sampler2D hills; uniform float time, thick, soft, tones, low; uniform vec3 dark, ca, cb, la, lb; varying vec2 vQ; varying vec4 vC; varying float vY;
      void main() {
        float r = length(vQ); if (r > 1.0) discard;
        vec2 at = vQ * 0.13 + vec2(vC.r, vC.g) + vec2(0.012, -0.02) * time;
        vec4 n = texture2D(hills, at, 1.5), m = texture2D(hills, at * 2.1 + 0.4, 1.0);
        vec2 e = smoothstep(-0.02, 0.02, vec2(n.r, m.r) - 0.5) * 2.0 - 1.0;
        float lumps = abs(n.r - 0.5) * 2.4 + abs(m.r - 0.5) * 1.1; // round on top, creased between
        float body = 1.0 - r * r, d = smoothstep(0.0, soft, body - 0.5 + lumps * 1.1) * smoothstep(0.0, 0.12, body);
        vec2 up = -(n.gb - 0.5) * e.x * 3.4 - (m.gb - 0.5) * e.y * 1.7;
        vec3 N = normalize(vec3(vQ * 0.95 + up, 0.25 + body * 0.7));
        float A = max(0.0, dot(N, la) * 0.62 + 0.38), B = max(0.0, dot(N, lb) * 0.62 + 0.38);
        A = mix(A * A, (smoothstep(0.30, 0.36, A) * 0.22 + smoothstep(0.52, 0.58, A) * 0.33 + smoothstep(0.74, 0.8, A) * 0.45), tones);
        B = mix(B * B, (smoothstep(0.34, 0.4, B) * 0.3 + smoothstep(0.62, 0.68, B) * 0.7), tones);
        gl_FragColor = vec4(dark + ca * A + cb * B, d * vC.a * thick * smoothstep(low, low + 0.34, vY));
      }`,
    });
    const q = quads(n, set.keep(m));
    q.mesh.renderOrder = 4;
    where.add(q.mesh);
    const view = new THREE.Vector3();
    set.each((dt) => {
      this.uniforms.time.value += dt;
      for (const p of this.list) {
        p.t += dt;
        if (p.t < 0) continue;
        const slow = Math.exp(-1.6 * dt);
        for (let i = 0; i < 3; i++) p.at[i] += (p.v[i] *= slow) * dt;
      }
      const eye = set.eye;
      const far = (p: { at: number[] }) => view.set(p.at[0], p.at[1], p.at[2]).distanceToSquared(eye);
      const shown = this.list.filter((p) => p.t >= 0 && p.t < p.life).sort((a, b) => far(b) - far(a));
      (q.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.min(n, shown.length);
      q.mesh.visible = shown.length > 0;
      shown.slice(0, n).forEach((p, i) => {
        const u = p.t / p.life;
        const s = mix(p.s[0], p.s[1], 1 - (1 - u) ** 3);
        q.put(i, p.at[0], p.at[1], p.at[2], s, s, 0, p.where[0], p.where[1], 1, p.k * smooth(0, 0.08, u) * (1 - smooth(0.45, 1, u)));
      });
      q.done();
    });
  }
  puff(p: Puff): void {
    const { rnd } = this.set;
    this.list.push({ at: [...p.at], v: [...(p.vel ?? [0, 0, 0])], s: p.size, t: -(p.wait ?? 0), life: p.life, k: p.k ?? 1, where: [rnd(), rnd()] });
  }
}

export class IntroSet {
  readonly front = new THREE.Scene();
  readonly back = new THREE.Scene();
  readonly rnd = random(7);
  readonly flash = new THREE.Color(0);
  readonly eye = new THREE.Vector3(0, 1, 5); // where the lens is
  readonly wind = new THREE.Vector3(); // in the robot's cape, m/s (world)
  fade = 1;
  rate = 1; // of everything but the body
  t = 0;
  shaking = 0;
  light!: { hemi: THREE.HemisphereLight; key: THREE.DirectionalLight; rim: THREE.DirectionalLight }; // changes while it plays, if the intro wants
  readonly mirror = { map: { value: null as THREE.Texture | null }, matrix: { value: new THREE.Matrix4() }, hide: [] as THREE.Object3D[] };
  private readonly movers: ((dt: number) => void)[] = [];
  private readonly beats: { t: number; fn: () => void }[] = [];
  private readonly kept: { dispose(): void }[] = [];
  private flashing = 0;

  // `actor`: the robot, looking at the lens from the middle of the stage (0, 0, 0). `color`: the
  // player's; `beam`: their beam's.
  constructor(readonly actor: IntroActor, readonly color: THREE.Color, readonly beam: THREE.Color, readonly calm: boolean, private readonly renderer: THREE.WebGLRenderer, private readonly low = false) {}

  keep<T extends { dispose(): void }>(x: T): T {
    this.kept.push(x);
    return x;
  }
  each(fn: (dt: number) => void): void {
    this.movers.push(fn);
  }
  // Once, when the clock gets there.
  at(t: number, fn: () => void): void {
    this.beats.push({ t, fn });
    this.beats.sort((a, b) => a.t - b.t);
  }
  step(t: number, dt: number): void {
    this.t = t;
    while (this.beats.length && this.beats[0].t <= t) this.beats.shift()!.fn();
    this.shaking *= Math.exp(-6.5 * dt);
    this.flashing *= Math.exp(-15 * dt);
    this.flash.copy(this.flashColor).multiplyScalar(this.flashing);
    for (const f of this.movers) f(dt * this.rate);
  }
  private readonly flashColor = new THREE.Color('#fff');
  bang(shake: number, light = 0, color: Col = '#ffffff'): void {
    this.shaking = Math.max(this.shaking, this.calm ? 0 : shake);
    if (this.calm || !light) return;
    this.flashing = light;
    this.flashColor.set(color);
  }

  // ── Around it ─────────────────────────────────────────────────────────────
  add<T extends THREE.Object3D>(o: T, where: THREE.Object3D = this.front): T {
    where.add(o);
    return o;
  }
  paint(draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = w): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = this.keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  solid(color: Col, o: { rough?: number; metal?: number; glow?: Col; glowK?: number; flat?: boolean; map?: THREE.Texture } = {}): THREE.MeshStandardMaterial {
    return this.keep(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, emissive: o.glow ?? '#000', emissiveIntensity: o.glowK ?? 1, flatShading: o.flat ?? false, map: o.map ?? null }));
  }
  // The same color from every side: for what is far away, or only light.
  flat(color: Col, k = 1, more: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
    return this.keep(new THREE.MeshBasicMaterial({ color: col(color, k), toneMapped: false, ...more }));
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, at: V3 = [0, 0, 0], where: THREE.Object3D = this.front): THREE.Mesh {
    const o = new THREE.Mesh(this.keep(g), m);
    o.position.set(...at);
    o.castShadow = o.receiveShadow = where === this.front;
    return this.add(o, where);
  }
  block(size: V3, at: V3, m: THREE.Material, where?: THREE.Object3D): THREE.Mesh {
    return this.mesh(new THREE.BoxGeometry(...size), m, [at[0], at[1] + size[1] / 2, at[2]], where);
  }
  // Something far away: a box in three tones, as the light there falls on it.
  far(size: V3, at: V3, front: Col, left: Col, right: Col, top: Col = front): THREE.Mesh {
    const [f, l, r, t] = [front, left, right, top].map((c) => this.flat(c));
    const m = new THREE.Mesh(this.keep(new THREE.BoxGeometry(...size)), [r, l, t, t, f, f]);
    m.position.set(at[0], at[1] + size[1] / 2, at[2]);
    return this.add(m, this.back);
  }
  sky(o: { top: Col; mid: Col; low: Col; bend?: number; sun?: { at: V3; size: number; color: Col; k: number; glow?: number; glowColor?: Col } }): void {
    const s = o.sun;
    const m = this.keep(
      new THREE.ShaderMaterial({
        uniforms: {
          top: { value: col(o.top) }, mid: { value: col(o.mid) }, low: { value: col(o.low) }, bend: { value: o.bend ?? 0.35 },
          sun: { value: s ? new THREE.Vector3(...s.at).normalize() : new THREE.Vector3(0, -1, 0) }, size: { value: s ? Math.cos(s.size) : 2 }, light: { value: col(s?.color ?? '#000', s?.k ?? 0) }, halo: { value: col(s?.glowColor ?? s?.color ?? '#000', s?.glow ?? 0) },
        },
        vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, sun, light, halo; uniform float bend, size; void main() { vec3 v = normalize(d); float y = max(0.0, v.y);
          vec3 c = mix(low, mid, smoothstep(0.0, bend, y)); c = mix(c, top, smoothstep(bend, 1.0, y)); float a = dot(v, sun); c += halo * pow(max(0.0, a), 14.0); c = mix(c, light, smoothstep(size - 0.0012, size + 0.0012, a)); gl_FragColor = vec4(c, 1.0); }`,
        side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
      }),
    );
    const o3 = this.mesh(new THREE.SphereGeometry(20, 32, 16), m, [0, 0, 0], this.back);
    o3.frustumCulled = false;
    o3.renderOrder = -10;
  }
  // Lights as pure light. Change what comes back, it is drawn as it stands.
  dots(shape: keyof typeof SHAPES, list: Dot[], where: THREE.Object3D = this.front): Dot[] {
    const m = this.keep(
      new THREE.ShaderMaterial({
        vertexShader: QUAD, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        fragmentShader: `varying vec2 vQ; varying vec4 vC; varying float vI; void main() { ${SHAPES[shape]} gl_FragColor = vec4(vC.rgb * vC.a * f, 1.0); }`,
      }),
    );
    const q = quads(list.length, m);
    q.mesh.renderOrder = 6;
    this.kept.push(q.mesh.geometry);
    this.add(q.mesh, where);
    this.each(() => {
      list.forEach((d, i) => q.put(i, d.at[0], d.at[1], d.at[2], d.size, d.tall ?? d.size, d.turn ?? 0, d.color.r, d.color.g, d.color.b, d.k));
      q.done();
    });
    return list;
  }
  dot(shape: keyof typeof SHAPES, at: V3, size: number, color: Col, k = 1, where?: THREE.Object3D): Dot {
    return this.dots(shape, [{ at: [...at], size, color: col(color), k }], where)[0];
  }
  // Light you can see: from where it comes to where it falls.
  shaft(o: { from: V3; to: V3; r0?: number; r1?: number; color?: Col; k?: number }, where: THREE.Object3D = this.front) {
    const a = new THREE.Vector3(...o.from);
    const b = new THREE.Vector3(...o.to);
    const L = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(o.r1 ?? 1.4, o.r0 ?? 0.12, L, 48, 1, true).translate(0, L / 2, 0);
    const u = { c: { value: col(o.color ?? '#ffe2b0') }, k: { value: o.k ?? 0.2 }, L: { value: L } };
    const m = this.mesh(
      g,
      this.keep(
        new THREE.ShaderMaterial({
          uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
          vertexShader: 'varying vec3 n, v; varying float h; uniform float L; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; v = -p.xyz; h = position.y / L; gl_Position = projectionMatrix * p; }',
          fragmentShader: 'varying vec3 n, v; varying float h; uniform vec3 c; uniform float k; void main() { float f = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(c * k * pow(f, 2.2) * pow(max(0.0, 1.0 - h), 1.3) * smoothstep(0.0, 0.03, h), 1.0); }',
        }),
      ),
      o.from,
      where,
    );
    m.castShadow = m.receiveShadow = false;
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    m.renderOrder = 5;
    return u;
  }
  // A ring of light that opens flat on the floor: 0 closed, 1 open and gone.
  ring(at: V3, size: number, color: Col) {
    const u = { c: { value: col(color) }, t: { value: 1 } };
    const m = this.mesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      this.keep(
        new THREE.ShaderMaterial({
          uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
          vertexShader: 'varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 q; uniform vec3 c; uniform float t; void main() { float r = length(q), e = 1.0 - pow(1.0 - t, 3.0), w = mix(0.3, 0.05, t); float f = smoothstep(e - w, e, r) * (1.0 - smoothstep(e, e + 0.015, r)) + 0.3 * (1.0 - smoothstep(0.0, e, r)) * (1.0 - t); gl_FragColor = vec4(c * max(0.0, f) * pow(max(0.0, 1.0 - t), 1.5), 1.0); }',
        }),
      ),
      at,
    );
    m.castShadow = m.receiveShadow = false;
    m.scale.setScalar(size);
    m.renderOrder = 3;
    return u.t;
  }
  // The floor. With `mirror` in the intro's light it is wet or polished: `puddles` 0..1 keeps
  // the water to patches.
  floor(o: { color: Col; size?: V3; rough?: number; map?: THREE.Texture; puddles?: number; at?: V3; wet?: number; blur?: number; fade?: readonly [number, number] }): THREE.Mesh {
    const m = this.solid(o.color, { rough: o.rough ?? 0.9, map: o.map });
    this.wet(m, o.wet ?? 0, o.puddles ?? 0, o.blur ?? 2, o.fade);
    const f = this.mesh(new THREE.PlaneGeometry(o.size?.[0] ?? 40, o.size?.[2] ?? 40).rotateX(-Math.PI / 2), m, o.at);
    f.castShadow = false;
    this.mirror.hide.push(f);
    return f;
  }
  wet(m: THREE.MeshStandardMaterial, k: number, puddles = 0, blur = 2, fade?: readonly [number, number]): void {
    if (!k) return;
    m.transparent = !!fade; // it ends in the distance, without an edge
    const { map, matrix } = this.mirror;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWet: map, uWetM: matrix, uHills: { value: noise() }, uWetK: { value: new THREE.Vector3(k, puddles, blur) }, uWetEnd: { value: new THREE.Vector2(...(fade ?? [1e4, 1e5])) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uWetM; varying vec4 vWet; varying vec3 vWetAt;').replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWetAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWetAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif\nvWet = uWetM * vec4(vWetAt.x, 0.0, vWetAt.z, 1.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uWet, uHills; uniform vec3 uWetK; uniform vec2 uWetEnd; varying vec4 vWet; varying vec3 vWetAt;')
        // It mirrors what is there, not the room
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.0; reflectedLight.directSpecular *= 0.15;')
        .replace(
          '#include <opaque_fragment>',
          `{ vec3 h = texture2D(uHills, vWetAt.xz * 0.11).rgb, h2 = texture2D(uHills, vWetAt.xz * 0.9).rgb;
            float pool = mix(1.0, smoothstep(0.44, 0.56, h.r * 0.85 + h2.r * 0.15), uWetK.y);
            float look = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
            vec2 at = vWet.xy / vWet.w + (h2.gb - 0.5) * 0.035 * (1.2 - pool);
            vec3 c = textureLod(uWet, at, uWetK.z * (1.6 - pool)).rgb;
            outgoingLight = mix(outgoingLight, outgoingLight * 0.55, pool * uWetK.y) + min(c, vec3(8.0)) * uWetK.x * (0.25 + 0.75 * look) * mix(0.16, 1.0, pool); diffuseColor.a *= 1.0 - smoothstep(uWetEnd.x, uWetEnd.y, length(vViewPosition)); }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'intro-wet';
  }
  bits(n: number, g: THREE.BufferGeometry, m: THREE.Material, how?: ConstructorParameters<typeof Bits>[4], where: THREE.Object3D = this.front): Bits {
    const b = new Bits(this, n, this.keep(g), m, how);
    b.mesh.castShadow = b.mesh.receiveShadow = !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    this.kept.push(b.mesh);
    return this.add(b.mesh, where) && b;
  }
  sparks(n = 300, how: ConstructorParameters<typeof Bits>[4] = {}, where?: THREE.Object3D): Bits {
    const b = this.bits(n, new THREE.OctahedronGeometry(1, 0), this.flat('#fff', 1, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), { gravity: 6, drag: 2.4, streak: 0.022, bounce: 0.35, fade: true, ...how }, where);
    b.mesh.renderOrder = 7;
    return b;
  }
  smoke(n: number, o: ConstructorParameters<typeof Smoke>[2], where: THREE.Object3D = this.front): Smoke {
    return new Smoke(this, n, o, where);
  }

  // A photo of the robot as it stands right now, on nothing. Everything but it and the light has
  // to be in `without`. Taken once, so it costs one picture, not one a frame.
  readonly tries: (() => void)[] = []; // one of each ahead of time: the first one stops the picture
  photo(w: number, h: number, without: THREE.Object3D): { map: THREE.Texture; take: (pos: V3, look: V3, fov: number, roll?: number) => void } {
    // (Without the lens the robot is drawn as it is onto the canvas: no other program for a photo.)
    const t = this.keep(this.low ? canvasLike(w / 2, h / 2, 4) : new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }));
    const c = new THREE.PerspectiveCamera(30, w / h, 0.02, 40);
    const photo = {
      map: t.texture,
      take: (pos: V3, look: V3, fov: number, roll = 0) => {
        const { renderer: r } = this;
        c.position.set(...pos);
        c.lookAt(...look);
        c.rotateZ((roll * Math.PI) / 180);
        c.fov = fov;
        c.updateProjectionMatrix();
        const was = [without.visible, this.actor.root.visible, r.getClearAlpha()] as const;
        without.visible = false;
        this.actor.root.visible = true;
        r.setClearAlpha(0);
        r.setRenderTarget(t);
        r.clear();
        large(() => r.render(this.front, c));
        r.setRenderTarget(null);
        r.setClearAlpha(was[2]);
        without.visible = was[0];
        this.actor.root.visible = was[1];
      },
    };
    this.tries.push(() => photo.take([0, 1.3, 3], [0, 1, 0], 40));
    return photo;
  }

  // ── The robot ─────────────────────────────────────────────────────────────
  private readonly was = new Map<THREE.Color | { value: number }, THREE.Color | number>();
  private base(u: { value: THREE.Color }): THREE.Color {
    let c = this.was.get(u.value) as THREE.Color | undefined;
    if (!c) this.was.set(u.value, (c = u.value.clone()));
    return c;
  }
  // 0 dark, 1 as in the match, more = blazing.
  eyes(k: number): void {
    const u = this.actor.ch.uniforms;
    u.uVisorCore.value.copy(this.base(u.uVisorCore)).multiplyScalar(k);
    u.uVisorEdge.value.copy(this.base(u.uVisorEdge)).multiplyScalar(k);
  }
  coils(k: number): void {
    this.actor.gun?.setCharge(clamp01(k));
  }
  // How much it shines by itself (1 = as in the match): in the dark, less is more.
  own(k: number): void {
    const { uLift, uRimStr } = this.actor.ch.uniforms;
    for (const u of [uLift, uRimStr]) {
      if (!this.was.has(u)) this.was.set(u, u.value);
      u.value = (this.was.get(u) as number) * k;
    }
  }
  // Everything it is and wears once more, in another material, over itself: stone, frost, ink.
  // on(false) takes it off; while it is on, what is under it isn't drawn.
  coat(m: THREE.Material): { on: (yes: boolean) => void } {
    const of: THREE.Mesh[] = [];
    const under: THREE.Object3D[] = [];
    this.actor.root.traverseVisible((o) => {
      const x = o as THREE.Mesh;
      if (x.isMesh || (o as THREE.Points).isPoints) under.push(o);
      const see = x.material as THREE.Material;
      if (x.isMesh && x.geometry.getAttribute('normal') && !Array.isArray(see) && !see.transparent && see.blending === THREE.NormalBlending) of.push(x);
    });
    const coats = of.map((x) => {
      const skin = x as THREE.SkinnedMesh;
      const c = skin.isSkinnedMesh ? new THREE.SkinnedMesh(x.geometry, m) : new THREE.Mesh(x.geometry, m);
      if (skin.isSkinnedMesh) (c as THREE.SkinnedMesh).bind(skin.skeleton, skin.bindMatrix);
      c.position.copy(x.position);
      c.quaternion.copy(x.quaternion);
      c.scale.copy(x.scale);
      c.frustumCulled = false;
      c.castShadow = c.receiveShadow = true;
      x.parent!.add(c);
      return c;
    });
    // Drawn by nobody, not hidden: hats and capes hang on some of them.
    const mask = under.map((o) => o.layers.mask);
    const on = (yes: boolean) => {
      for (const c of coats) c.visible = yes;
      under.forEach((o, i) => (o.layers.mask = yes ? 0 : mask[i]));
    };
    on(true);
    this.kept.push({
      dispose: () => {
        on(false);
        for (const c of coats) c.removeFromParent();
      },
    });
    return { on };
  }
  bone(name: BoneName, out = new THREE.Vector3()): THREE.Vector3 {
    this.actor.root.updateMatrixWorld(true);
    return this.actor.ch.rig.bones[BONE_INDEX[name]].getWorldPosition(out);
  }

  // What comes back is its paints, without their pictures. As long as somebody has them, the
  // programs they are drawn with stay on the graphics card.
  dispose(): THREE.Material[] {
    for (const [u, v] of this.was) {
      if (v instanceof THREE.Color) (u as THREE.Color).copy(v);
      else (u as { value: number }).value = v;
    }
    const paints = this.kept.filter((x): x is THREE.Material => (x as THREE.Material).isMaterial);
    for (const x of this.kept) if (!(x as THREE.Material).isMaterial) x.dispose();
    this.kept.length = this.movers.length = this.beats.length = 0;
    for (const m of paints) {
      const slots = m as unknown as Record<string, THREE.Texture | null>;
      for (const k of Object.keys(m)) if (slots[k]?.isTexture) slots[k] = null;
      for (const u of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) if (u.value?.isTexture) u.value = null;
    }
    return paints;
  }
}
