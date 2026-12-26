import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { FOV_DEG } from './constants';
import type { ArenaMap } from './map';
import { compiled, distinctDrawables, fullScreen, inSlices, programsReady } from './warm';
import { applySky, createSkyMesh, setSkyDetail, type SkyParams, type SkyUniforms } from './world/sky';
import { holdsFractions } from './fractions';

// ─────────────────────────────────────────────────────────────────────────
// Tuning. All bloom numbers are in LINEAR scene radiance (the composer's
// HalfFloat buffer, before ACES). Reference points estimated from the scene's
// materials + lights (peak channel):
//   lit arena walls/floor            0.3–0.8  (worst case ~1.3: brightest
//                                             platform texels, map brightness
//                                             maxed, glancing sun)
//   sky dome                         ≤ 0.4    (pre-inverted, see createSky)
//   railgun glow at rest (1.3×)      ~1.5
//   enemy-highlight emissive         ~1.6–1.8
//   rail beam core (double-sided
//     additive cylinder over a wall)  ~2.0–2.5
//   railgun glow on fire (4.5–5.5×)  ~4+
//   kill-burst / muzzle additive
//     stacks                          2–6
// So nothing static crosses 1.5, everything meant to glow does, and the knee
// ramps 1.5 → 2.5 so borderline pixels get a whisper rather than a switch.
// ─────────────────────────────────────────────────────────────────────────
export const BLOOM_TUNING = {
  threshold: 1.5,
  knee: 1.0, // smoothstep width above threshold
  strength: 0.5,
  radius: 0.35, // 0 = tight halo, 1 = wide wash
};

export const SHADOW_TUNING = {
  boxSize: 56, // metres; ortho shadow frustum edge, centred ahead of the camera
  mapSize: 2048, // normal tier (→ 2.7 cm texels)
  mapSizeLow: 1024, // resolutionScale < 0.75
  lightDistance: 80, // sun sits this far up its own direction from the box centre
  forwardBias: 10, // box centre pushed this far along the view so cover is ahead
  bias: -0.0003,
  normalBias: 0.04, // world units; kills acne on the box-built maps' flat faces
  // With shadows on, the sun needs presence (lit vs shade) and the hemisphere
  // lifts the shaded side. Off (low-spec / ReplayViewer) keeps today's look.
  sunIntensity: 1.8,
  hemiIntensity: 0.5,
  sunIntensityUnshadowed: 1.5,
  hemiIntensityUnshadowed: 0.7,
};

export const VIGNETTE_TUNING = {
  offset: 0.65, // ~21% darker at the extreme corners, ~10% at the edge midpoints
  darkness: 0.6,
};

export const SUN_DIRECTION = new THREE.Vector3(20, 40, 12).normalize();
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

// The post chain smooths edges itself (SMAA) and only draws flat pictures to
// the canvas, so a multisampled canvas would be paid for and never seen.
// `antialias` is for callers that draw a scene straight to it.
export function createRenderer(canvas: HTMLCanvasElement, antialias = false, alpha = false): THREE.WebGLRenderer {
  // powerPreference asks hybrid-graphics laptops for the discrete GPU instead of
  // the integrated one — a free win for a GPU-bound game on the machines a lot of
  // players are on.
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias,
    alpha,
    stencil: true, // replay-grade.ts
    powerPreference: 'high-performance',
  });
  // Reading a program's link log stalls until the driver has finished with it,
  // so only dev builds ask.
  renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
  // three asks for this at the first texture with it and remembers it. By then the answer
  // waits for everything the GPU still has to do, in the middle of the first frame.
  renderer.capabilities.getMaxAnisotropy();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Filmic tone mapping + a touch of exposure so the arena reads bright and
  // punchy instead of the old flat, murky look. With the post chain active the
  // same curve/exposure is applied once, by OutputPass, instead of per material.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  return renderer;
}

export function createCamera(canvas: HTMLCanvasElement): THREE.PerspectiveCamera {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  return holdsFractions(new THREE.PerspectiveCamera(FOV_DEG, w / h, 0.1, 1000), ['fov', 'zoom']); // (a shot pushes the view)
}

export type ArenaLighting = {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fill: THREE.DirectionalLight;
  sky: THREE.Mesh;
  // Unit vector toward the sun (the world theme sets it; the shadow rig and
  // the baked map shading both follow it). `version` bumps on every change.
  sunDir: THREE.Vector3;
  version: number;
  // Theme-owned light levels (null → the SHADOW_TUNING defaults, which lift
  // the sun and dim the hemisphere when realtime shadows turn on).
  tuning: { sun: number; hemi: number } | null;
  lowDetail: boolean;
  shadowBox: number; // current ortho shadow box edge (metres)
};
const lightingByScene = new WeakMap<THREE.Scene, ArenaLighting>();
const rendererByScene = new WeakMap<THREE.Scene, THREE.WebGLRenderer>();

export function getArenaLighting(scene: THREE.Scene): ArenaLighting | undefined {
  return lightingByScene.get(scene);
}

// Per-map atmosphere: everything about a world theme that lives on the scene
// rather than on the map's materials. Produced by map.ts buildMapMesh
// (group.userData.atmosphere) and applied automatically when that group is
// added to a scene built by createScene().
export type WorldAtmosphere = {
  id: string;
  exposure: number;
  background: number;
  fog: { color: number; near: number; far: number };
  sky: SkyParams;
  sun: { dir: [number, number, number]; color: number; intensity: number };
  hemi: { sky: number; ground: number; intensity: number };
  fill: { dir: [number, number, number]; color: number; intensity: number };
  envIntensity: number;
  shadowBox?: number; // sun shadow box edge; small arenas + low suns want a tighter box (sharper texels)
};

// The pre-theme look (also what a scene shows before any map is added).
const DEFAULT_ATMOSPHERE: WorldAtmosphere = {
  id: 'default',
  exposure: 0.95,
  background: 0x9fc0dd,
  fog: { color: 0xb6cadb, near: 90, far: 280 },
  sky: { mode: 'lab', top: 0x2f6fb8, horizon: 0xc8dcec },
  sun: {
    dir: [SUN_DIRECTION.x, SUN_DIRECTION.y, SUN_DIRECTION.z],
    color: 0xfff2d8,
    intensity: SHADOW_TUNING.sunIntensityUnshadowed,
  },
  hemi: { sky: 0xcfe2f2, ground: 0x7d8088, intensity: SHADOW_TUNING.hemiIntensityUnshadowed },
  fill: { dir: [-0.575, 0.69, -0.46], color: 0x88a6ff, intensity: 0.35 },
  envIntensity: 0.4,
};

export function createScene(renderer: THREE.WebGLRenderer): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DEFAULT_ATMOSPHERE.background);
  scene.fog = new THREE.Fog(DEFAULT_ATMOSPHERE.fog.color, DEFAULT_ATMOSPHERE.fog.near, DEFAULT_ATMOSPHERE.fog.far);

  const sky = createSkyMesh();
  scene.add(sky);

  // Image-based fill for the PBR surfaces + players. The world's own share of
  // it is scaled per theme inside the lightmapped map material.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = DEFAULT_ATMOSPHERE.envIntensity;
  pmrem.dispose();

  // Sky/ground hemisphere + a key "sun" + a fill. The map's static lighting
  // is baked (world/lightmap.ts); these light players, bots and the
  // viewmodel, and add normal-mapped direct light to the world at a
  // per-theme fraction. Order matters: the map material treats directional
  // light 0 as the sun and 1 as the fill (add sun before fill).
  const hemi = new THREE.HemisphereLight(0xcfe2f2, 0x7d8088, SHADOW_TUNING.hemiIntensityUnshadowed);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d8, SHADOW_TUNING.sunIntensityUnshadowed);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(SHADOW_TUNING.lightDistance);
  scene.add(sun);
  // Shadow rig is configured but inert (castShadow=false) until the pipeline
  // arms it — ReplayViewer shares this scene builder and stays shadow-free.
  const half = SHADOW_TUNING.boxSize / 2;
  const sc = sun.shadow.camera;
  sc.left = -half;
  sc.right = half;
  sc.top = half;
  sc.bottom = -half;
  sc.near = 1;
  sc.far = SHADOW_TUNING.lightDistance * 2;
  sc.updateProjectionMatrix();
  sun.shadow.mapSize.set(SHADOW_TUNING.mapSize, SHADOW_TUNING.mapSize);
  sun.shadow.bias = SHADOW_TUNING.bias;
  sun.shadow.normalBias = SHADOW_TUNING.normalBias;
  // The target must live in the graph so its world matrix updates when the
  // pipeline slides it under the camera each frame.
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x88a6ff, 0.35);
  fill.position.set(-15, 18, -12);
  scene.add(fill);

  lightingByScene.set(scene, {
    sun,
    hemi,
    fill,
    sky,
    sunDir: SUN_DIRECTION.clone(),
    version: 0,
    tuning: null,
    lowDetail: false,
    shadowBox: SHADOW_TUNING.boxSize,
  });
  rendererByScene.set(scene, renderer);
  applyWorldAtmosphere(scene, DEFAULT_ATMOSPHERE);
  return scene;
}

// Apply a world theme's atmosphere to a createScene() scene: fog, sky dome,
// dynamic light colours/intensities/direction, IBL level and exposure.
export function applyWorldAtmosphere(scene: THREE.Scene, atm: WorldAtmosphere): void {
  if (scene.background instanceof THREE.Color) scene.background.setHex(atm.background);
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.setHex(atm.fog.color);
    scene.fog.near = atm.fog.near;
    scene.fog.far = atm.fog.far;
  }
  scene.environmentIntensity = atm.envIntensity;
  const renderer = rendererByScene.get(scene);
  if (renderer) renderer.toneMappingExposure = atm.exposure;
  const l = lightingByScene.get(scene);
  if (!l) return;
  l.tuning = atm.id === DEFAULT_ATMOSPHERE.id ? null : { sun: atm.sun.intensity, hemi: atm.hemi.intensity };
  l.sunDir.set(atm.sun.dir[0], atm.sun.dir[1], atm.sun.dir[2]).normalize();
  l.version++;
  l.sun.color.setHex(atm.sun.color);
  l.hemi.color.setHex(atm.hemi.sky);
  l.hemi.groundColor.setHex(atm.hemi.ground);
  applyLightLevels(l);
  l.sun.position.copy(l.sun.target.position).addScaledVector(l.sunDir, SHADOW_TUNING.lightDistance);
  l.fill.color.setHex(atm.fill.color);
  l.fill.intensity = atm.fill.intensity;
  l.fill.position.set(atm.fill.dir[0], atm.fill.dir[1], atm.fill.dir[2]).multiplyScalar(30);
  const box = atm.shadowBox ?? SHADOW_TUNING.boxSize;
  if (box !== l.shadowBox) {
    l.shadowBox = box;
    const sc = l.sun.shadow.camera;
    sc.left = -box / 2;
    sc.right = box / 2;
    sc.top = box / 2;
    sc.bottom = -box / 2;
    sc.updateProjectionMatrix();
  }
  applySky(l.sky, atm.sky, l.sunDir);
  setSkyDetail(l.sky, !l.lowDetail);
}

// Sun + hemisphere levels for the current shadow state: theme-owned when a
// world theme is active (the bake already carries the map's shadows, so the
// level doesn't change with realtime shadows), else the SHADOW_TUNING pair.
function applyLightLevels(l: ArenaLighting) {
  const on = l.sun.castShadow;
  if (l.tuning) {
    l.sun.intensity = l.tuning.sun;
    l.hemi.intensity = l.tuning.hemi;
  } else {
    l.sun.intensity = on ? SHADOW_TUNING.sunIntensity : SHADOW_TUNING.sunIntensityUnshadowed;
    l.hemi.intensity = on ? SHADOW_TUNING.hemiIntensity : SHADOW_TUNING.hemiIntensityUnshadowed;
  }
}

// Shadow flags for a freshly built arena group: every solid surface casts and
// receives, except a drawn ceiling (it sits between the sun and the whole
// arena and would black it out), the floor (nothing is under it), and
// anything the build tagged noShadow (boundary walls the bake treats as not
// blocking the sun, trim, dressing, fixtures).
export function applyMapShadowFlags(group: THREE.Object3D, _map?: ArenaMap): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const surface = mesh.userData.surface;
    mesh.castShadow = surface !== 'ceiling' && surface !== 'floor' && mesh.userData.noShadow !== true;
    mesh.receiveShadow = mesh.name !== 'map:fixtures' && mesh.name !== 'map:trim';
  });
}

export type PostFxOptions = {
  bloom: boolean;
  shadows: boolean;
  aa: boolean;
  vignette: boolean;
};

// ─────────────────────────────────────────────────────────────────────────
// First-person viewmodel layer. The held railgun lives in its OWN scene and is
// drawn after the world into the same buffer with the depth cleared, so it can
// never clip into a wall, a door frame or a player you are hugging. It is drawn
// inside the composer (before bloom + AA), so its energy coils still bloom.
//
// Parent the gun to `camera` (a PerspectiveCamera, so the railgun's coil driver
// still sees "parented to a camera" and treats it as the viewmodel). Every
// frame `sync()` copies the world camera's pose + projection onto it (the same
// projection, so the gun's muzzle lines up on screen with the world-space beam
// that leaves from it) and mirrors the world's sun / hemisphere / fill + IBL,
// so the gun is lit by the map it is in. The near plane is much closer than
// the world camera's, so the stock can come right up to the lens.
//
// Nothing here changes what the player can see of the world: the gun covers
// exactly the pixels it covered before, it just no longer pokes into geometry.
// ─────────────────────────────────────────────────────────────────────────
const VIEWMODEL_NEAR = 0.01;
const VIEWMODEL_FAR = 20;
// A floor under the mirrored IBL: the RoomEnvironment reflection is what shows
// a metal gun's shape, and the darkest themes sit at 0.3. Kept below the lab
// look (0.4–0.5) so the gun never out-shines the world around it.
const VIEWMODEL_ENV_MIN = 0.42;
const VIEWMODEL_KEY = 0.55;
const WHITE = new THREE.Color(0xffffff);

export class ViewmodelLayer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV_DEG, 1, VIEWMODEL_NEAR, VIEWMODEL_FAR);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly fill = new THREE.DirectionalLight(0xffffff, 0.3);
  // A soft key riding with the view from the upper left — the flank of the gun
  // the player actually sees — so its shape reads whatever the map's sun does.
  // Tinted by the theme's sky light; weak enough to stay a fill.
  private readonly key = new THREE.DirectionalLight(0xffffff, VIEWMODEL_KEY);
  private readonly tmpScale = new THREE.Vector3();

  constructor(
    private readonly world: THREE.Scene,
    private readonly worldCamera: THREE.Camera,
  ) {
    this.scene.name = 'viewmodel-layer';
    this.camera.name = 'viewmodel-camera';
    this.scene.add(this.camera, this.hemi, this.sun, this.fill);
    // Directional lights aim at their target's WORLD position; park both at
    // the origin and steer by moving the light itself (see sync).
    this.scene.add(this.sun.target, this.fill.target);
    this.camera.add(this.key, this.key.target);
    this.key.position.set(-0.8, 1.0, 0.5);
    this.key.target.position.set(0.4, -0.4, -1.0);
  }

  // True when anything under the camera would draw (skip the pass otherwise).
  get active(): boolean {
    for (const c of this.camera.children) {
      if (c.visible && c !== this.key && c !== this.key.target) return true;
    }
    return false;
  }

  sync() {
    const src = this.worldCamera as THREE.PerspectiveCamera;
    src.updateWorldMatrix(true, false);
    src.matrixWorld.decompose(this.camera.position, this.camera.quaternion, this.tmpScale);
    const cam = this.camera;
    if (src.isPerspectiveCamera) {
      const v = src.view;
      const cv = cam.view;
      const viewChanged =
        !v !== !cv ||
        (!!v && !!cv &&
          (v.fullWidth !== cv.fullWidth || v.fullHeight !== cv.fullHeight || v.offsetX !== cv.offsetX ||
            v.offsetY !== cv.offsetY || v.width !== cv.width || v.height !== cv.height));
      if (
        cam.fov !== src.fov || cam.aspect !== src.aspect || cam.zoom !== src.zoom ||
        cam.filmOffset !== src.filmOffset || cam.filmGauge !== src.filmGauge || viewChanged
      ) {
        cam.fov = src.fov;
        cam.aspect = src.aspect;
        cam.zoom = src.zoom;
        cam.filmOffset = src.filmOffset;
        cam.filmGauge = src.filmGauge;
        if (v) cam.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
        else cam.clearViewOffset(); // both refresh the projection
        cam.updateProjectionMatrix();
      }
    }
    // Lights + IBL follow the world theme.
    const w = this.world;
    this.scene.environment = w.environment;
    this.scene.environmentIntensity = Math.max(VIEWMODEL_ENV_MIN, w.environmentIntensity);
    this.scene.environmentRotation.copy(w.environmentRotation);
    const l = getArenaLighting(w);
    if (l) {
      this.hemi.color.copy(l.hemi.color);
      this.hemi.groundColor.copy(l.hemi.groundColor);
      this.hemi.intensity = l.hemi.intensity;
      this.sun.color.copy(l.sun.color);
      this.sun.intensity = l.sun.intensity;
      this.sun.position.copy(l.sunDir).multiplyScalar(10);
      this.fill.color.copy(l.fill.color);
      this.fill.intensity = l.fill.intensity;
      this.fill.position.copy(l.fill.position).normalize().multiplyScalar(10);
      this.key.color.copy(WHITE).lerp(l.hemi.color, 0.5);
    }
  }

  // Draw the gun over whatever is in the currently bound target.
  render(renderer: THREE.WebGLRenderer) {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  dispose() {
    // The gun is the caller's (it disposes its own model); the IBL is the
    // world scene's. Only detach here.
    this.scene.environment = null;
    this.camera.clear();
  }
}

// Something else drawn over the finished world, with the depth cleared, before
// bloom: the replays' portrait stage (replay-stage.ts).
export type WorldOverlay = {
  readonly active: boolean;
  readonly scene: THREE.Scene;
  readonly bloom: number; // how much of the usual bloom while it is up
  readonly exposure: number; // the whole picture's, whatever the map's is
  render(renderer: THREE.WebGLRenderer): void;
  // Asked first, every frame. True = it drew this frame by itself (or left the
  // last one standing) and the world isn't drawn. `composed`: the post chain runs.
  takeFrame(renderer: THREE.WebGLRenderer, composed: boolean): boolean;
};

// Composer pass: the viewmodel over the world render, in the same HDR buffer
// (no swap), before bloom.
class ViewmodelPass extends Pass {
  constructor(
    private readonly layer: ViewmodelLayer,
    private readonly overlay: () => WorldOverlay | null,
  ) {
    super();
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const over = this.overlay();
    if (!this.layer.active && !over?.active) return;
    renderer.setRenderTarget(this.renderToScreen ? null : read);
    if (over?.active) over.render(renderer);
    if (this.layer.active) this.layer.render(renderer);
  }
}

// UnrealBloomPass with the high-pass keyed on the brightest channel instead of
// luminance. Luminance under-weights saturated reds/blues (a red rail core at
// linear 2.4 has luminance ~0.6 and would never glow while a cyan one does);
// the peak channel makes the glow colour-neutral. The knee is widened so the
// transition is a ramp rather than a hard switch.
export class ArenaBloomPass extends UnrealBloomPass {
  constructor(
    resolution: THREE.Vector2,
    strength: number,
    radius: number,
    threshold: number,
    knee: number,
  ) {
    super(resolution, strength, radius, threshold);
    const hp = this.materialHighPassFilter;
    const stock = 'float v = luminance( texel.xyz );';
    if (hp.fragmentShader.includes(stock)) {
      hp.fragmentShader = hp.fragmentShader.replace(
        stock,
        'float v = max( texel.r, max( texel.g, texel.b ) );',
      );
      hp.needsUpdate = true;
    }
    const uniforms = this.highPassUniforms as Record<string, { value: unknown }>;
    if (uniforms.smoothWidth) uniforms.smoothWidth.value = knee;
  }
}

// OutputPass chooses its tone curve on its first draw, which would build its
// program in the middle of a frame. Ours never changes, so set it up front.
class ArenaOutputPass extends OutputPass {
  constructor(renderer: THREE.WebGLRenderer) {
    super();
    const { outputColorSpace, toneMapping } = renderer;
    if (outputColorSpace !== THREE.SRGBColorSpace || toneMapping !== THREE.ACESFilmicToneMapping) return;
    this.material.defines = { SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' };
    Object.assign(this, { _outputColorSpace: outputColorSpace, _toneMapping: toneMapping });
  }
}

// The full-screen materials a pass draws with, in the order it draws them
// (three keeps them in its fields).
function passMaterials(pass: Pass): THREE.Material[] {
  return Object.values(pass)
    .flat()
    .filter((v): v is THREE.ShaderMaterial => (v as THREE.ShaderMaterial | null)?.isShaderMaterial === true);
}

// Post chain + shadow rig for the arena renderer.
//
//   RenderPass (HalfFloat, linear HDR) → bloom → OutputPass (ACES 1.15 + sRGB)
//   → vignette → SMAA → canvas
//
// Any pass off = pass disabled; all off = the composer is skipped entirely and
// the frame renders straight to the canvas exactly as before this existed. If
// the composer fails to build, the same direct path is used. Shadows are
// independent of the composer: shadowMap is armed once, and on/off is the sun's
// castShadow (which re-keys the lights hash, so materials recompile on their
// own — no needsUpdate sweep).
// How many samples a picture this high (in pixels) gets: big ones have small pixels.
export const smoothSamples = (height: number): number => (height > 1300 ? 2 : 4);

// Whose lights a thing is prepared with. A whole scene (the results row, before it is
// up) brings its own: together with another scene's they'd be counted twice, and what
// was prepared would fit nothing that is drawn.
export const lightsFor = (o: THREE.Object3D, drawnIn: THREE.Scene): THREE.Scene | null => ((o as THREE.Scene).isScene ? null : drawnIn);

type WarmJob = { o: THREE.Object3D; camera: THREE.Camera; scene: THREE.Scene; target: THREE.WebGLRenderTarget | null };

export class PostFxPipeline {
  // The first-person gun's own layer (see ViewmodelLayer): parent the gun to
  // `viewmodel.camera`; it draws after the world with the depth cleared.
  readonly viewmodel: ViewmodelLayer;
  overlay: WorldOverlay | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: ArenaBloomPass | null = null;
  // Multiplier on BLOOM_TUNING.strength (the "Bloom intensity" setting; the
  // menu backdrop also runs calmer than a match).
  private bloomScale = 1;
  private vignettePass: ShaderPass | null = null;
  private smaaPass: SMAAPass | null = null;
  private opts: PostFxOptions = { bloom: false, shadows: false, aa: false, vignette: false };
  private vignetteMuted = false;
  private readonly lighting: ArenaLighting | null;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private shadowMapSize = SHADOW_TUNING.mapSize;
  // Light-space basis (matches the shadow camera's lookAt) for texel snapping.
  private readonly lightU = new THREE.Vector3();
  private readonly lightV = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private sunVersion = -1;
  private lowDetailExplicit: boolean | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    this.lighting = getArenaLighting(scene) ?? null;
    this.viewmodel = new ViewmodelLayer(scene, camera);
    renderer.shadowMap.enabled = true; // inert until a light casts
    renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft is deprecated in r184 (it fell back to PCF anyway)
    this.syncSunBasis();
    const size = renderer.getSize(new THREE.Vector2());
    this.width = Math.max(1, size.x);
    this.height = Math.max(1, size.y);
    this.pixelRatio = renderer.getPixelRatio();
  }

  // The chain's full-size float buffers cost memory and time even when nothing
  // draws into them, so it exists only while an effect is on.
  private composerFailed = false;
  private syncComposer() {
    if (!this.wantsComposer) {
      this.disposeComposer();
    } else if (!this.composer && !this.composerFailed) {
      try {
        this.buildComposer();
      } catch (err) {
        console.warn('[postfx] composer init failed — rendering direct', err);
        this.composerFailed = true;
        this.disposeComposer();
      }
    }
  }

  // Raise the bloom cut-off (the menu uses a higher one so specular glints on
  // polished trims don't bloom into blobs). null = the default tuning.
  private bloomThreshold: number | null = null;
  setBloomThreshold(t: number | null) {
    this.bloomThreshold = t;
    if (this.bloomPass) this.bloomPass.threshold = t ?? BLOOM_TUNING.threshold;
  }

  // Samples per pixel, for a menu with a robot in front (0 = one). A face seen almost
  // edge-on is thinner than a pixel and at its brightest: with one sample it is a row
  // of white dots. In a match it stays one.
  private samples = 0;
  setSamples(n: number) {
    if (n === this.samples) return;
    this.samples = n;
    if (this.composer) this.sample(this.composer);
  }
  private sample(c: EffectComposer) {
    for (const t of [c.renderTarget1, c.renderTarget2]) {
      t.samples = this.samples;
      t.dispose(); // made anew at its next use
    }
  }

  setBloomScale(k: number) {
    this.bloomScale = Math.max(0, Math.min(1.5, k));
    if (this.bloomPass) this.bloomPass.strength = BLOOM_TUNING.strength * this.bloomScale;
  }

  private buildComposer() {
    const composer = new EffectComposer(this.renderer);
    for (const t of [composer.renderTarget1, composer.renderTarget2]) t.stencilBuffer = true; // replay-grade.ts
    if (this.samples) this.sample(composer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new ViewmodelPass(this.viewmodel, () => this.overlay));
    const bloom = new ArenaBloomPass(
      new THREE.Vector2(this.width * this.pixelRatio, this.height * this.pixelRatio),
      BLOOM_TUNING.strength * this.bloomScale,
      BLOOM_TUNING.radius,
      this.bloomThreshold ?? BLOOM_TUNING.threshold,
      BLOOM_TUNING.knee,
    );
    composer.addPass(bloom);
    composer.addPass(new ArenaOutputPass(this.renderer));
    const vignette = new ShaderPass(VignetteShader);
    vignette.uniforms.offset.value = VIGNETTE_TUNING.offset;
    vignette.uniforms.darkness.value = VIGNETTE_TUNING.darkness;
    composer.addPass(vignette);
    const smaa = new SMAAPass();
    composer.addPass(smaa);
    this.composer = composer;
    this.bloomPass = bloom;
    this.vignettePass = vignette;
    this.smaaPass = smaa;
  }

  get options(): Readonly<PostFxOptions> {
    return this.opts;
  }

  setOptions(opts: Partial<PostFxOptions>) {
    this.opts = { ...this.opts, ...opts };
    this.applyPassFlags();
    this.applyShadows();
    // Until the host says otherwise (setWorldQuality), "every post effect
    // off" is the low-spec tier: drop the sky's procedural detail.
    if (this.lowDetailExplicit === null) {
      const o = this.opts;
      this.applyWorldQuality(!o.bloom && !o.shadows && !o.aa && !o.vignette);
    }
  }

  // Low-spec world tier: the sky dome drops its fbm octaves (nebula, clouds).
  // Lightmaps stay (they cost nothing at runtime).
  setWorldQuality(low: boolean) {
    this.lowDetailExplicit = low;
    this.applyWorldQuality(low);
  }

  private applyWorldQuality(low: boolean) {
    const l = this.lighting;
    if (!l || l.lowDetail === low) return;
    l.lowDetail = low;
    setSkyDetail(l.sky, !low);
  }

  // Accessibility hook: reduced-effects drops the vignette (a static screen-edge
  // darkening some players find fatiguing) without touching the stored prefs.
  muteVignette(muted: boolean) {
    if (muted === this.vignetteMuted) return;
    this.vignetteMuted = muted;
    this.applyPassFlags();
  }

  setShadowMapSize(size: number) {
    if (size === this.shadowMapSize) return;
    this.shadowMapSize = size;
    const sun = this.lighting?.sun;
    if (!sun) return;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }

  // CSS-pixel size + device pixel ratio, mirrored from the renderer so the
  // composer's buffers track resolution scale / DPI / window exactly.
  setSize(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.composer?.setSize(w, h);
  }

  setPixelRatio(pr: number) {
    if (pr === this.pixelRatio) return;
    this.pixelRatio = pr;
    this.composer?.setPixelRatio(pr);
  }

  private get wantsComposer(): boolean {
    return this.opts.bloom || this.opts.aa || (this.opts.vignette && !this.vignetteMuted);
  }

  get composed(): boolean {
    return this.usingComposer;
  }

  private get usingComposer(): boolean {
    return this.composer !== null && this.wantsComposer;
  }

  render() {
    const over = this.overlay?.active ? this.overlay : null;
    const exposure = this.renderer.toneMappingExposure;
    if (over) this.renderer.toneMappingExposure = over.exposure;
    if (!this.overlay?.takeFrame(this.renderer, this.usingComposer)) this.draw(over?.bloom ?? 1);
    this.renderer.toneMappingExposure = exposure;
  }

  private draw(bloom: number) {
    this.updateShadowFollow();
    const sky = this.lighting?.sky;
    const composed = this.usingComposer;
    if (sky) {
      const u = (sky.material as THREE.ShaderMaterial).uniforms as SkyUniforms;
      u.uInvTonemap.value = composed ? 1 : 0;
      u.uExposure.value = this.renderer.toneMappingExposure;
    }
    const vm = this.viewmodel;
    const drawVm = vm.active;
    if (drawVm) vm.sync();
    if (composed && this.composer) {
      if (this.bloomPass) this.bloomPass.strength = BLOOM_TUNING.strength * this.bloomScale * bloom;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
      if (this.overlay?.active) this.overlay.render(this.renderer);
      if (drawVm) vm.render(this.renderer);
    }
  }

  // Start compiling everything the scene, the gun layer and the post chain
  // draw with, hidden objects included, a few at a time.
  async warm(alive: () => boolean): Promise<void> {
    const vm = this.viewmodel;
    vm.sync();
    const buffer = this.usingComposer && this.composer ? this.composer.readBuffer : null;
    const jobs: WarmJob[] = [];
    for (const o of distinctDrawables(this.scene)) jobs.push({ o, camera: this.camera, scene: this.scene, target: buffer });
    for (const o of distinctDrawables(vm.scene)) jobs.push({ o, camera: vm.camera, scene: vm.scene, target: buffer });
    await this.compileJobs(jobs.concat(this.passJobs()), alive);
  }

  // The post chain alone, and waits until it can be drawn: for a stage that
  // prepares its scene by itself.
  async warmPasses(alive: () => boolean = () => true): Promise<void> {
    await this.compileJobs(this.passJobs(), alive);
    await programsReady(this.renderer, alive);
  }

  private passJobs(): WarmJob[] {
    const buffer = this.usingComposer && this.composer ? this.composer.readBuffer : null;
    if (!buffer) return [];
    const jobs: WarmJob[] = [];
    const quads = new THREE.Scene();
    const quad = fullScreen();
    const on = this.composer?.passes.filter((p) => p.enabled) ?? [];
    const last = passMaterials(on[on.length - 1]).pop();
    for (const pass of on) {
      for (const m of passMaterials(pass)) {
        jobs.push({ o: new THREE.Mesh(quad, m), camera: this.camera, scene: quads, target: m === last ? null : buffer });
      }
    }
    return jobs;
  }

  private compileJobs(jobs: readonly WarmJob[], alive: () => boolean): Promise<void> {
    return inSlices(
      jobs,
      ({ o, camera, scene, target }) => {
        const prev = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(target); // the target picks the tone-mapping variant
        this.renderer.compile(o, camera, scene);
        this.renderer.setRenderTarget(prev);
      },
      alive,
    );
  }

  // Compile `objects`' materials ahead of their first draw, for the world or
  // the viewmodel layer — with that layer's lights + IBL AND the render target
  // the frame will actually use (composer buffer vs canvas changes the tone-
  // mapping key), so the programs match and nothing compiles mid-match.
  async prewarm(objects: THREE.Object3D, layer: 'world' | 'viewmodel' | 'overlay', alive?: () => boolean): Promise<void> {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.usingComposer && this.composer ? this.composer.readBuffer : null);
    let pending: Promise<void>;
    try {
      if (layer === 'viewmodel') {
        this.viewmodel.sync();
        pending = compiled(r, objects, this.viewmodel.camera, this.viewmodel.scene, alive);
      } else {
        pending = compiled(r, objects, this.camera, lightsFor(objects, layer === 'overlay' && this.overlay ? this.overlay.scene : this.scene), alive);
      }
    } finally {
      r.setRenderTarget(prev); // compile itself is synchronous; only the wait is async
    }
    await pending;
  }

  dispose() {
    this.disposeComposer();
    this.viewmodel.dispose();
    const sun = this.lighting?.sun;
    if (sun) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }

  private disposeComposer() {
    for (const p of this.composer?.passes ?? []) p.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.vignettePass = null;
    this.smaaPass = null;
  }

  private applyPassFlags() {
    this.syncComposer();
    if (this.bloomPass) this.bloomPass.enabled = this.opts.bloom;
    if (this.smaaPass) this.smaaPass.enabled = this.opts.aa;
    if (this.vignettePass) this.vignettePass.enabled = this.opts.vignette && !this.vignetteMuted;
  }

  private applyShadows() {
    const l = this.lighting;
    if (!l) return;
    const on = this.opts.shadows;
    if (l.sun.castShadow === on) return;
    l.sun.castShadow = on;
    applyLightLevels(l);
    if (!on) {
      l.sun.shadow.map?.dispose();
      l.sun.shadow.map = null;
    }
  }

  // Slide the sun's ortho shadow box with the camera (biased ahead along the
  // view), snapping the centre to whole shadow texels in light space so the
  // shadow edges don't shimmer as the player moves. Moving the light and its
  // target together keeps the sun DIRECTION fixed, so lighting is unchanged.
  private updateShadowFollow() {
    const l = this.lighting;
    if (!l || !l.sun.castShadow) return;
    if (l.version !== this.sunVersion) this.syncSunBasis();
    const cam = this.camera;
    cam.getWorldPosition(this.tmpCamPos);
    cam.getWorldDirection(this.tmpFwd);
    this.tmpFwd.y = 0;
    const fl = this.tmpFwd.length();
    const target = this.tmpTarget.copy(this.tmpCamPos);
    if (fl > 1e-4) target.addScaledVector(this.tmpFwd, SHADOW_TUNING.forwardBias / fl);
    const texel = l.shadowBox / this.shadowMapSize;
    const du = target.dot(this.lightU);
    const dv = target.dot(this.lightV);
    target.addScaledVector(this.lightU, Math.round(du / texel) * texel - du);
    target.addScaledVector(this.lightV, Math.round(dv / texel) * texel - dv);
    l.sun.target.position.copy(target);
    l.sun.position.copy(target).addScaledVector(l.sunDir, SHADOW_TUNING.lightDistance);
  }

  // Light-space basis for the texel snap; follows the theme's sun direction.
  private syncSunBasis() {
    const dir = this.lighting?.sunDir ?? SUN_DIRECTION;
    this.basis.lookAt(dir, ORIGIN, UP);
    this.basis.extractBasis(this.lightU, this.lightV, this.tmpFwd);
    this.sunVersion = this.lighting?.version ?? 0;
  }
}
