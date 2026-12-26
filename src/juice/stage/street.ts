// The live street the menus stand on, as a stage other things are put on. It can
// make its own renderer (labs, a page without a menu behind it) or stand on one
// that already exists: anything that satisfies StageHost will do, so the case
// opening never needs a second WebGL context when the menu's is there.
import * as THREE from 'three';
import { applyMapShadowFlags, createRenderer, createScene, PostFxPipeline, smoothSamples, type WorldOverlay } from '../../game/renderer';
import { buildMapMesh, mapById, type MapSkin } from '../../game/map';
import { EffectsManager } from '../../game/effects';
import { disposeFxContext, getFxContext, peekFxContext } from '../../game/fx-pool';
import { large } from '../../game/shine';
import { distinctDrawables, inSlices, pause } from '../../game/warm';
import { Spring, FEEL, clamp01 } from '../spring';

// `tall`: the same moment in an upright window, where the sides are missing.
export type Shot = { pos: [number, number, number]; look: [number, number, number]; fov: number; tall?: Omit<Shot, 'tall'> };

export type StageHost = {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  readonly low: boolean;
  render(): void;
  // Compile an object's shaders before its first frame.
  warm(root: THREE.Object3D): Promise<void>;
};

export class Street implements StageHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 1000);
  private readonly post: PostFxPipeline;
  private readonly map: THREE.Group;
  private readonly observer: ResizeObserver | null = null;
  private passes: Promise<void> | null = null; // the post chain's shaders, once

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly low = false,
    mapId = 'nuketown', // its lightmap has to be there: loadLightmap first
    made?: { renderer: THREE.WebGLRenderer; scene: THREE.Scene },
    skin?: MapSkin, // flat colors (world/flat-load.ts)
  ) {
    this.renderer = made?.renderer ?? createRenderer(canvas);
    this.scene = made?.scene ?? createScene(this.renderer);
    this.post = new PostFxPipeline(this.renderer, this.scene, this.camera);
    this.post.setShadowMapSize(low ? 512 : 2048);
    this.post.setOptions({ bloom: !low, shadows: !low, aa: !low, vignette: false });
    this.post.setBloomScale(0.4);
    this.post.setBloomThreshold(2.4); // as the menu: only real light blooms, not armour
    const def = mapById(mapId);
    this.map = buildMapMesh(def, skin);
    applyMapShadowFlags(this.map, def);
    this.scene.add(this.map);
    this.renderer.toneMappingExposure *= 1.08;
    this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
    }
  }

  // The same, a piece at a time, so the page around it answers meanwhile.
  static async inPieces(canvas: HTMLCanvasElement, low: boolean, alive: () => boolean): Promise<Street | null> {
    const renderer = createRenderer(canvas);
    await pause();
    if (alive()) {
      const scene = createScene(renderer);
      await pause();
      if (alive()) return new Street(canvas, low, undefined, { renderer, scene });
      (scene.environment as THREE.Texture | null)?.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 1.5) * (this.low ? 0.6 : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post.setPixelRatio(pr);
    this.post.setSamples(this.low ? 0 : smoothSamples(h * pr));
    this.post.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    large(() => this.post.render());
  }

  async warm(root: THREE.Object3D): Promise<void> {
    this.passes ??= this.post.warmPasses();
    await Promise.all([this.post.prewarm(root, 'world'), this.passes]).catch(() => undefined);
  }
  // A small scene drawn over the street, as the game draws its killcam portrait.
  setOverlay(o: WorldOverlay | null): void {
    this.post.overlay = o;
  }
  async warmOverlay(root: THREE.Object3D): Promise<void> {
    await this.post.prewarm(root, 'overlay').catch(() => undefined);
  }

  dispose(): void {
    this.observer?.disconnect();
    if (peekFxContext(this.scene)) disposeFxContext(this.scene);
    this.scene.remove(this.map);
    this.map.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || o.userData.shared) return;
      m.geometry.dispose();
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
    });
    (this.scene.environment as THREE.Texture | null)?.dispose();
    this.scene.environment = null;
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

// ── Mood ────────────────────────────────────────────────────────────────────
// The light goes down around the subject and comes back in a colour. This is how
// a rarity is felt before it is read. One spotlight, one dark sheet behind the
// actors; both fade, neither flashes.
const INK = new THREE.Color('#1b0f26');

export class Mood {
  private readonly spot = new THREE.SpotLight(0xffffff, 0, 16, 0.62, 0.75, 1.3);
  private readonly key = new THREE.SpotLight(0xffe2bd, 0, 18, 0.5, 0.8, 1.4);
  readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly dark = new Spring(0, 2.4, 0.95);
  private readonly glow = new Spring(0, 3.2, 0.9);
  private readonly color = new THREE.Color('#ffffff');
  private keyPower = 0;

  constructor(
    private readonly scene: THREE.Scene,
    at: THREE.Vector3,
    o: { keyPower?: number; behind?: number } = {},
  ) {
    this.keyPower = o.keyPower ?? 26;
    this.key.position.set(at.x + 3.4, 6, at.z + 7);
    this.key.target.position.copy(at).setY(1);
    this.spot.position.set(at.x - 1.2, 6.4, at.z + 2.4);
    this.spot.target.position.copy(at).setY(0.9);
    // Up behind the subject, and along the ground toward the camera, where it
    // fades out instead of ending in a line.
    const long = 5.4;
    const rows = 7;
    const g = new THREE.PlaneGeometry(90, 1, 1, rows);
    const pos = g.attributes.position;
    const a = new Float32Array(pos.count * 4).fill(1);
    for (let i = 0; i < pos.count; i++) {
      const k = Math.max(0, (i >> 1) - 1) / (rows - 1); // 0 at the foot of the wall, 1 at its end
      pos.setY(i, i < 2 ? 26 : 0.045);
      pos.setZ(i, k * long);
      a[i * 4 + 3] = (1 - k) ** 1.6;
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 4));
    g.computeBoundingSphere();
    this.sheet = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: INK, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.sheet.position.set(at.x, 0, at.z - (o.behind ?? 3.4));
    this.sheet.renderOrder = 1;
    this.sheet.visible = false;
    scene.add(this.key, this.key.target, this.spot, this.spot.target, this.sheet);
  }

  aim(p: THREE.Vector3): void {
    this.spot.target.position.copy(p);
  }

  // 0 = the street as it is, 1 = only the subject is lit.
  dim(k: number, now = false): void {
    this.dark.to = k;
    if (now) this.dark.snap(k);
  }
  light(color: THREE.ColorRepresentation, k: number, now = false): void {
    this.color.set(color);
    this.glow.to = k;
    if (now) this.glow.snap(k);
  }

  update(dt: number): void {
    const d = clamp01(this.dark.step(dt));
    const g = Math.max(0, this.glow.step(dt));
    this.sheet.visible = d > 0.004;
    this.sheet.material.opacity = d * 0.82;
    this.key.intensity = this.keyPower * (1 - 0.45 * d);
    this.spot.color.copy(this.color);
    this.spot.intensity = 60 * g;
  }

  dispose(): void {
    this.scene.remove(this.key, this.key.target, this.spot, this.spot.target, this.sheet);
    this.key.dispose();
    this.spot.dispose();
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
  }
}

// ── Camera ──────────────────────────────────────────────────────────────────
// Eases between shots; `nudge` is a push that settles (never a shake).
export class Rig {
  private readonly s: Spring[];
  private readonly push = new Spring(0, 3.6, 0.5);
  private readonly target = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor(
    private readonly cam: THREE.PerspectiveCamera,
    private shot: Shot,
  ) {
    this.tall = cam.aspect < 1;
    const s = this.of(shot);
    this.s = [...s.pos, ...s.look, s.fov].map((x) => new Spring(x, FEEL.soft.hz, FEEL.soft.damp));
    this.update(0);
  }
  private tall: boolean;
  // As it is in this window.
  of(shot: Shot): Shot {
    return (this.cam.aspect < 1 && shot.tall) || shot;
  }
  to(want: Shot, o: { hz?: number; now?: boolean } = {}): void {
    this.shot = want;
    const shot = this.of(want);
    [...shot.pos, ...shot.look, shot.fov].forEach((x, i) => {
      this.s[i].hz = o.hz ?? FEEL.soft.hz * 0.4;
      this.s[i].to = x;
      if (o.now) this.s[i].snap(x);
    });
  }
  // Metres/second toward the subject.
  nudge(v: number): void {
    this.push.v += v;
  }
  update(dt: number): void {
    if (this.tall !== this.cam.aspect < 1) {
      this.tall = !this.tall; // the phone was turned
      this.to(this.shot, { now: true });
    }
    const v = this.s.map((s) => (dt > 0 ? s.step(dt) : s.x));
    const p = dt > 0 ? this.push.step(dt) : 0;
    this.target.set(v[3], v[4], v[5]);
    this.cam.position.set(v[0], v[1], v[2]);
    this.dir.subVectors(this.target, this.cam.position).normalize();
    this.cam.position.addScaledVector(this.dir, p);
    this.cam.lookAt(this.target);
    // Narrow windows: keep the width in frame instead of the height.
    const a = this.cam.aspect;
    this.cam.fov = a >= 1.6 ? v[6] : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v[6] / 2)) * Math.min(2.4, 1.6 / a)));
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
  }
}

// A handful of objects to build shaders for, wherever they hang. Their lights are
// already counted with the scene; counted twice they'd get the wrong shaders.
export class Bag extends THREE.Object3D {
  constructor(private readonly of: readonly (THREE.Object3D | null | undefined)[]) {
    super();
  }
  traverse(fn: (o: THREE.Object3D) => void): void {
    for (const o of this.of) o?.traverse(fn);
  }
  traverseVisible(): void {}
}
// A few objects without what hangs on them.
class Alone extends THREE.Object3D {
  constructor(private readonly of: readonly THREE.Object3D[]) {
    super();
  }
  traverse(fn: (o: THREE.Object3D) => void): void {
    this.of.forEach(fn);
  }
  traverseVisible(): void {}
}

// Every shader under `root`, a few per turn of the page. Drawn after this, the
// first frame waits for nothing.
export async function warmInPieces(warm: StageHost['warm'], root: THREE.Object3D, alive: () => boolean): Promise<void> {
  const all: Promise<void>[] = [];
  const list = distinctDrawables(root);
  const few = Array.from({ length: Math.ceil(list.length / 4) }, (_, i) => list.slice(i * 4, i * 4 + 4));
  await inSlices(few, (o) => all.push(warm(new Alone(o))), alive);
  await Promise.all(all);
}

// The game's own effects on a stage: beams, muzzle light, kill bursts.
export class StageFx {
  readonly fx = new EffectsManager();
  constructor(private readonly host: StageHost) {
    getFxContext(host.scene).managed = true;
    this.fx.setQuality(host.low ? 0.4 : 1);
    this.fx.warm(host.scene);
  }
  get context() {
    return getFxContext(this.host.scene);
  }
  // Every effect's shader, beams included, before the first one is seen.
  async warm(): Promise<void> {
    void this.context.beams; // built on first use
    await this.host.warm(new Bag([this.context.group])).catch(() => undefined);
  }
  update(dt: number): void {
    this.fx.step(dt, this.host.scene);
  }
}
