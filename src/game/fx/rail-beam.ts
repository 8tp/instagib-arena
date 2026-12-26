import * as THREE from 'three';
import { fxLevels } from './fx-settings';
import type { RailCut } from '../cosmetics';
import { behindBeams } from '../world/flat-sets';
import { cutNumber, railShaders } from './rail-looks';

// ─────────────────────────────────────────────────────────────────────────
// Pooled rail trails.
//
// Each trail is two draws, evaluated on the GPU from a handful of uniforms, so firing
// costs zero allocations and zero buffer uploads. The shaders are in rail-looks.ts:
//
//  • CORE — one camera-facing ribbon from muzzle to impact: a flat bar with hard edges,
//    white inside for the first blink, that gets thinner and tears instead of fading.
//  • STREAMER — one strip wound round it (a template; the vertex shader places vertex i
//    at s = s0 + i·step) that breaks into curls, turns over and shrinks away.
//
// Your own rail is bolder (uBold): it holds full brightness for 70 ms, starts wider and
// lasts longer. It covers what is behind it instead of only adding light, which can't be
// seen on a pale wall. Everyone else's rails, and your own under reduced effects, are
// thinner and a little see-through.
//
// Near the camera the core fades out within ~2 m and the streamer within 3 m, and it never
// draws a loop larger than ~12 px in radius, so a rail passing your head never fills the
// screen. Own beams also clear their first few metres almost at once, so the line from the
// gun to the crosshair never hangs in front of the aim.
//
// One pool per scene (owned by the scene's FxContext); the oldest trail is recycled when
// every slot is live. Low-spec (setQuality < 1) coarsens the streamer.
// ─────────────────────────────────────────────────────────────────────────

const SLOTS = 16;
const CORE_SEGS = 44;
const HELIX_SEGS = 3200; // strip segments per trail (full quality)
const SPIRAL_START = 0.3; // spiral begins this far past the muzzle

export const BEAM_LIFE = 0.85; // s — the spiral's life; core/glow fade sooner
const OWN_LIFE = 1.05; // s — your own
const OWN_LIFE_CALM = 0.68; // s — your own under reduced effects
const HOLD = 0.07; // s — your own at full brightness
const HALO_HALF_WIDTH = 0.045; // halo half-width (m), before the pixel clamps

export type RailBeamMode = RailCut;

export type RailBeamOptions = {
  // How it is cut: rail-looks.ts.
  mode?: RailBeamMode;
};

// Shared: drawing-buffer height for the pixel clamp, refreshed right before
// any beam draws (onBeforeRender), so every material reads the live value.
const viewH = { value: 900 };
// Reduced effects (accessibility), shared by every beam material: the white
// filament flash is muted and the helix glints stop twinkling.
const calm = { value: 0 };
// On light flat walls every rail gets a dark line down both sides, or it can't be seen there.
const rim = { value: 0 };
export function setRailBeamsReduced(on: boolean): void {
  calm.value = on ? 1 : 0;
}
const tmpSize = new THREE.Vector2();
function syncViewH(renderer: THREE.WebGLRenderer) {
  const rt = renderer.getRenderTarget();
  viewH.value = rt ? rt.height : renderer.getDrawingBufferSize(tmpSize).y;
}

const COMMON = /* glsl */ `
uniform vec3 uStart;
uniform vec3 uEnd;
uniform float uAge;
uniform float uLife;
uniform float uOwn;
uniform float uBold;
uniform float uViewH;
uniform float uCalm;
uniform float uRim;
// World size of one pixel at view depth d.
float pixelSize(float d) { return 2.0 * max(d, 0.05) / (projectionMatrix[1][1] * uViewH); }
// The core + halo fade out within ~2 m of the camera.
float camFade(vec3 p) { return smoothstep(0.9, 2.1, length(cameraPosition - p)); }
`;

const HUE = /* glsl */ `
// Fully saturated hue ramp (0…1 wraps).
vec3 railHue(float h) {
  return clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}
// Push a colour to full saturation at the same peak (pastels → neon).
vec3 railSat(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  if (hi - lo < 0.04) return c; // white/grey rails stay as they are
  return (c - lo) / (hi - lo) * hi;
}
`;

const NEAR_FADE = /* glsl */ `
uniform float uBold;
// Time since the bold rail's hold ended.
float held(float t) { return max(0.0, t - ${HOLD.toFixed(3)}); }
// Own beam: the first metres (gun → crosshair) clear almost immediately.
float nearFade(float s, float t) {
  float bold = mix(1.0, exp(-held(t) * 11.0), 1.0 - smoothstep(1.2, 4.5, s));
  return mix(mix(1.0, exp(-t * 16.0), uOwn * (1.0 - smoothstep(1.5, 6.0, s))), bold, uBold);
}
`;

const LOOK = railShaders({ common: COMMON, hue: HUE, near: NEAR_FADE });
const STEP = 0.055; // metres of rail per strip segment

type Uniforms = {
  uStart: { value: THREE.Vector3 };
  uEnd: { value: THREE.Vector3 };
  uAge: { value: number };
  uLife: { value: number };
  uOwn: { value: number };
  uBold: { value: number };
  uViewH: { value: number };
  uCalm: { value: number };
  uRim: { value: number };
  uMode: { value: number };
  uSeed: { value: number };
  uWide: { value: number };
  uGain: { value: number };
};

type Slot = {
  core: THREE.Mesh;
  spiral: THREE.Mesh;
  spiralGeo: THREE.BufferGeometry;
  coreMat: THREE.ShaderMaterial;
  spiralMat: THREE.ShaderMaterial;
  u: Uniforms;
  uU: { value: THREE.Vector3 };
  uV: { value: THREE.Vector3 };
  uStep: { value: number };
  uPhase: { value: number };
  uCore: { value: THREE.Color };
  uGlow: { value: THREE.Color };
  age: number;
  life: number;
  active: boolean;
};

// Ribbon: x = warped 0…1 along the beam (dense near the muzzle for the taper +
// own-beam fade), y = ±1 across.
function buildCoreGeometry(): THREE.BufferGeometry {
  const n = CORE_SEGS + 1;
  const pos = new Float32Array(n * 2 * 3);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = Math.pow(i / CORE_SEGS, 2.2);
    pos.set([f, -1, 0, f, 1, 0], i * 6);
    if (i < CORE_SEGS) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Helix strip template: x = segment index 0…HELIX_SEGS, y = ±1 across.
function buildHelixAttributes(): { pos: THREE.BufferAttribute; index: THREE.BufferAttribute } {
  const n = HELIX_SEGS + 1;
  const pos = new Float32Array(n * 2 * 3);
  const idx = new Uint16Array(HELIX_SEGS * 6); // 6402 verts < 65536
  for (let i = 0; i < n; i++) {
    pos.set([i, -1, 0, i, 1, 0], i * 6);
    if (i < HELIX_SEGS) {
      const a = i * 2;
      idx.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
    }
  }
  return { pos: new THREE.BufferAttribute(pos, 3), index: new THREE.BufferAttribute(idx, 1) };
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpAxis = new THREE.Vector3();

export class RailBeams {
  readonly group = new THREE.Group();
  private readonly slots: Slot[] = [];
  private readonly coreGeo = buildCoreGeometry();
  private readonly helix = buildHelixAttributes();
  private quality = 1;

  // `slots`: pool size (a 1-slot pool is enough to warm the shader cache).
  constructor(slots = SLOTS) {
    this.group.name = 'rail-beams';
    this.group.userData.shared = true;
    for (let i = 0; i < slots; i++) this.slots.push(this.buildSlot());
  }

  private buildSlot(): Slot {
    const u: Uniforms = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uAge: { value: 0 },
      uLife: { value: BEAM_LIFE },
      uOwn: { value: 0 },
      uBold: { value: 0 },
      uViewH: viewH,
      uCalm: calm,
      uRim: rim,
      uMode: { value: 0 },
      uSeed: { value: 0 },
      uWide: { value: 1 },
      uGain: { value: 1 },
    };
    const uCore = { value: new THREE.Color() };
    const uGlow = { value: new THREE.Color() };
    const uU = { value: new THREE.Vector3() };
    const uV = { value: new THREE.Vector3() };
    const uStep = { value: STEP };
    const uPhase = { value: 0 };
    // Covers what is behind it by its alpha, whatever its light.
    const covering = {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    } as const;
    const coreMat = new THREE.ShaderMaterial({
      ...covering,
      uniforms: { ...u, uWidth: { value: HALO_HALF_WIDTH }, uCore, uGlow },
      vertexShader: LOOK.coreVert,
      fragmentShader: LOOK.coreFrag,
    });
    const spiralMat = new THREE.ShaderMaterial({
      ...covering,
      uniforms: { ...u, uU, uV, uS0: { value: SPIRAL_START }, uStep, uPhase, uColor: uGlow },
      vertexShader: LOOK.spiralVert,
      fragmentShader: LOOK.spiralFrag,
    });
    // Per-slot geometry sharing the strip template; drawRange = trail length.
    const spiralGeo = new THREE.BufferGeometry();
    spiralGeo.setAttribute('position', this.helix.pos);
    spiralGeo.setIndex(this.helix.index);
    spiralGeo.setDrawRange(0, 0);

    const core = new THREE.Mesh(this.coreGeo, coreMat);
    const spiral = new THREE.Mesh(spiralGeo, spiralMat);
    for (const m of [core, spiral]) {
      m.frustumCulled = false;
      m.visible = false;
      m.matrixAutoUpdate = false;
      m.userData.shared = true;
      m.renderOrder = 3;
      m.onBeforeRender = (renderer) => syncViewH(renderer);
      this.group.add(m);
    }
    return {
      core, spiral, spiralGeo, coreMat, spiralMat, u, uU, uV, uStep, uPhase, uCore, uGlow,
      age: 0, life: BEAM_LIFE, active: false,
    };
  }

  // 1 = full; < 1 coarsens the spiral (low-spec).
  setQuality(q: number) {
    this.quality = q;
  }

  // Start a trail. `own` = the local shooter's beam (fast near-eye clear).
  spawn(origin: THREE.Vector3, end: THREE.Vector3, core: number, glow: number, own: boolean, opts: RailBeamOptions = {}) {
    let slot: Slot | null = null;
    for (const s of this.slots) {
      if (!s.active) { slot = s; break; }
      if (!slot || s.age / s.life > slot.age / slot.life) slot = s;
    }
    const s = slot!;
    const len = origin.distanceTo(end);
    s.active = true;
    s.age = 0;
    const bold = own && calm.value === 0;
    s.life = (bold ? OWN_LIFE : own ? OWN_LIFE_CALM : BEAM_LIFE) * (own ? fxLevels.beamTime : 1);
    s.u.uWide.value = fxLevels.beamWidth;
    s.u.uGain.value = fxLevels.beamGlow;
    rim.value = behindBeams.light;
    s.u.uStart.value.copy(origin);
    s.u.uEnd.value.copy(end);
    s.u.uAge.value = 0;
    s.u.uLife.value = s.life;
    s.u.uOwn.value = own ? 1 : 0;
    s.u.uBold.value = bold ? 1 : 0;
    s.u.uMode.value = cutNumber(opts.mode);
    s.u.uSeed.value = Math.random() * Math.PI * 2;
    s.uCore.value.setHex(core);
    s.uGlow.value.setHex(glow);
    // Perpendicular basis for the helix.
    tmpAxis.subVectors(end, origin);
    if (len > 1e-5) tmpAxis.multiplyScalar(1 / len);
    else tmpAxis.set(0, 0, -1);
    if (Math.abs(tmpAxis.y) < 0.99) s.uU.value.crossVectors(tmpAxis, UP).normalize();
    else s.uU.value.set(1, 0, 0);
    s.uV.value.crossVectors(tmpAxis, s.uU.value).normalize();
    s.uPhase.value = Math.random() * Math.PI * 2;
    const span = Math.max(0, len - SPIRAL_START);
    const step = Math.max(STEP / Math.max(0.35, this.quality), span / HELIX_SEGS);
    const segs = Math.min(HELIX_SEGS, Math.ceil(span / step));
    s.uStep.value = step;
    s.spiralGeo.setDrawRange(0, segs * 6);
    s.core.visible = len > 1e-3;
    s.spiral.visible = segs > 0;
  }

  step(dt: number) {
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.core.visible = false;
        s.spiral.visible = false;
        continue;
      }
      s.u.uAge.value = s.age;
    }
  }

  clear() {
    for (const s of this.slots) {
      s.active = false;
      s.core.visible = false;
      s.spiral.visible = false;
    }
  }

  dispose() {
    this.clear();
    for (const s of this.slots) {
      s.coreMat.dispose();
      s.spiralMat.dispose();
      s.spiralGeo.dispose();
    }
    this.coreGeo.dispose();
    this.group.removeFromParent();
    this.group.clear();
    this.slots.length = 0;
  }
}
