// The menu's one 3D stage: the street behind home, the plain room behind the
// locker, your robot in both, and the renderer every small picture is drawn
// with.
//
// live:  the street runs, at 30 frames a second, at a resolution that follows
//        what the machine manages.
// still: (lowest graphics, reduced effects) the street is a shipped picture and
//        only your robot is drawn over it, once, again when it changes.

import * as THREE from 'three';
import { buildMapMesh, mapById } from '../../game/map';
import { prepareScenery } from '../../game/world/prebaked';
import { applyMapShadowFlags, applyWorldAtmosphere, createScene, getArenaLighting, PostFxPipeline, SHADOW_TUNING, smoothSamples } from '../../game/renderer';
import { themeForMapId } from '../../game/world/themes';
import { railColorById, spawnEffectById, type KillEffectStyle } from '../../game/cosmetics';
import { getFxContext } from '../../game/fx-pool';
import type { ItemSlot, Look } from '../../game/items/types';
import { large } from '../../game/shine';
import { Swallow } from '../../game/swallow';
import type { RobotLook } from '../look';
import { lendLive, lendPictures } from '../pictures';
import '../../game/fx-level';
import { ahead, aim, buildRoom, MAP_ID, onGround, PLACES, softShadow, type Place, type PlaceId } from './places';
import { Robot } from './robot';
import { StreetLife } from './street-life';
import { Studio } from './studio';
import type { FilmHear, StageIntro } from './intro';
import { PlaceMove, type MoveParts } from '../../juice/stage/place-move';

const FRAME_MS = 1000 / 30;
const UPRIGHT = 0.8; // narrower than this (a phone held upright) there is only you
const TAUNT_EVERY = [16, 26] as const;

export type StageOptions = {
  live: boolean;
  low?: boolean; // lowest graphics
  place: PlaceId;
  you: RobotLook | null;
  stand: Stand | null;
  taunt?: string;
  plain?: boolean; // first visit: everybody else gray
  onHead?: (x: number, y: number) => void; // top of the head, in window pixels
};
// Where your robot's feet go: a fraction of the window, from its top left.
// With `tall` (a fraction of the window's height) it stands that near instead of
// on the ground.
export type Stand = { u: number; v: number; tall?: number };

function atmosphereOf(id: string) {
  const t = themeForMapId(id);
  return {
    id: t.id, exposure: t.exposure, background: t.background, fog: t.fog, sky: t.sky,
    sun: { dir: t.sun.dir, color: t.sun.color, intensity: t.sun.intensity },
    hemi: { sky: t.hemi.sky, ground: t.hemi.ground, intensity: t.hemi.intensity },
    fill: { dir: t.fill.dir, color: t.fill.color, intensity: t.fill.intensity },
    envIntensity: t.env.intensity, shadowBox: t.shadowBox,
  };
}

// Before a Stage is made: the street's light is a download, what takes long about the rest
// is done in small pieces. Without it the page stands still while the light is worked out.
export const ready = (wanted: () => boolean): Promise<void> => prepareScenery(MAP_ID, wanted);

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 1000);
  private readonly post: PostFxPipeline;
  private readonly lamp = new THREE.SpotLight('#fff', 1, 40, 0.5, 0.7, 1.6);
  private readonly studio: Studio;
  private readonly unlend: () => void;
  private map: THREE.Group | null = null;
  private room: THREE.Group | null = null;
  private life: StreetLife | null = null;
  private shadow: THREE.Mesh | null = null;
  private robot: Robot | null = null;
  private exposure = 1;
  private place: PlaceId;
  private stand: Stand | null;
  private taunt: string;
  private turn = 0; // the player turning the robot
  private nextTaunt = 7;
  private over = 0; // seconds your robot stays shot (trying a finisher on)
  private active = true;
  private raf = 0;
  private last = 0;
  private owed = 0;
  private smooth = true; // more than one sample per pixel: the first thing a slow machine drops
  private scale = 1; // of the window's own resolution, when it still is
  private slow = 0;
  private frames = 0;
  private dead = false;
  private dirty = 0;
  private readonly watch: ResizeObserver;
  private readonly move = new PlaceMove(); // street <-> room
  private bloom = 0;
  private readonly eye = new THREE.Vector3();
  private intro: StageIntro | null = null;
  private filming = 0; // which film() is the last one
  private hear: FilmHear | null = null; // whoever asked for it
  private gulp: Swallow | null = null; // the Parting Shot "Swallowed"
  private gulped = Infinity; // seconds of it so far
  private jobs: (() => void)[] = []; // for the next frame, before it is drawn

  constructor(private readonly canvas: HTMLCanvasElement, private readonly o: StageOptions) {
    this.place = o.place;
    this.stand = o.stand;
    this.taunt = o.taunt ?? '';
    // Same renderer as the game's, but see-through where there is only a picture behind.
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !o.live, alpha: !o.live, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = createScene(r);
    this.post = new PostFxPipeline(r, this.scene, this.cam);
    this.post.setShadowMapSize(o.low ? 1024 : 2048);
    if (o.live) this.post.setOptions({ bloom: true, shadows: true, aa: true, vignette: false });
    else {
      this.scene.background = null;
      const sky = getArenaLighting(this.scene)?.sky;
      if (sky) sky.visible = false;
      r.setClearColor(0x000000, 0);
      this.shadow = softShadow();
      this.scene.add(this.shadow);
      applyWorldAtmosphere(this.scene, atmosphereOf(MAP_ID));
    }
    this.scene.add(this.lamp, this.lamp.target);
    this.studio = new Studio(r, this.scene.environment as THREE.Texture | null);
    if (o.live) this.build();
    this.exposure = r.toneMappingExposure;
    if (o.you) this.setYou(o.you);
    this.enter();
    this.size();
    this.watch = new ResizeObserver(() => {
      this.size();
      this.redraw();
    });
    this.watch.observe(canvas);
    const backs = [lendPictures(this.studio.make), lendLive({ renderer: r, turn: (draw) => {
      if (this.dead) return;
      const [size, exposure] = [r.getSize(new THREE.Vector2()), r.toneMappingExposure];
      try {
        draw();
      } finally {
        r.setViewport(0, 0, size.x, size.y);
        r.toneMappingExposure = exposure;
        this.draw();
      }
    } })];
    this.unlend = () => backs.forEach((back) => back());
    document.addEventListener('visibilitychange', this.sync);
  }

  // Compile first, so the page never stops for it; then the first frame.
  async start(): Promise<void> {
    const alive = () => !this.dead;
    await Promise.all([this.post.prewarm(this.scene, 'world', alive), this.post.warmPasses(alive)]);
    if (this.dead) return;
    // Begin at the very moment the shipped picture shows, so only your robot appears.
    if (this.place === 'street') this.life?.begin();
    this.step(0);
    this.draw();
    this.sync();
  }

  private build() {
    const map = mapById(MAP_ID);
    const mesh = buildMapMesh(map);
    applyMapShadowFlags(mesh, map);
    this.scene.add(mesh);
    this.map = mesh;
    this.room = buildRoom();
    this.scene.add(this.room);
    this.life = new StreetLife(this.scene, !!this.o.plain);
  }

  /* ── What the page sets ─────────────────────────────────────────────── */

  setPlace(p: PlaceId) {
    if (p === this.place) return;
    if (this.raf) this.move.begin(this.parts(), p === 'room');
    this.place = p;
    this.turn = 0;
    this.enter();
    this.size();
    this.redraw();
  }

  setYou(look: RobotLook | null) {
    if (!look) {
      this.robot?.dispose();
      this.robot = null;
    } else if (!this.robot) {
      this.robot = new Robot(look);
      this.robot.acts.live = this.o.live;
      this.scene.add(this.robot.group);
      this.robot.pitch = PLACES[this.place].pitch;
      this.robot.settle();
    } else {
      this.robot.setLook(look);
      if (!this.raf) this.robot.settle(0.2);
    }
    this.put();
    this.redraw();
    void this.robot?.dressed.then(() => this.redraw());
  }

  setStand(s: Stand | null) {
    this.stand = s;
    this.put();
    this.redraw();
  }

  setTaunt(id: string) {
    this.taunt = id;
  }

  // Play a taunt now (trying one on in the locker).
  playTaunt(id: string) {
    this.robot?.taunt(id);
    this.redraw();
  }

  // Show what a beam, a finisher or an arrival does, on your own robot.
  play(slot: ItemSlot, id: string, look?: Look) {
    const r = this.robot;
    const fx = this.life?.fx;
    if (!r || !fx || this.over > 0) return;
    if (slot === 'trail') return r.sprint(look ?? { d: id });
    const { scene } = this;
    const feet = r.group.position;
    const chest = feet.clone().setY(feet.y + 0.95);
    if (slot === 'beam' && r.gun) {
      const rail = railColorById(id);
      scene.updateMatrixWorld(true);
      const from = r.gun.muzzleWorld(new THREE.Vector3());
      const way = from.clone().sub(r.group.localToWorld(new THREE.Vector3(0, 1.35, 0))).setY(0).normalize();
      getFxContext(scene).beams.spawn(from, from.clone().addScaledVector(way, 14), rail.data.core, rail.data.helix, false, { mode: rail.mode });
      fx.spawnMuzzleFlash(scene, from, rail.data.helix, way, false);
      r.gun.notifyFire(rail.data.helix);
    } else if (slot === 'finisher') {
      fx.spawnKillBurst(scene, chest, false, id as KillEffectStyle, r.ch.getColor(new THREE.Color()));
      r.die(id as KillEffectStyle, feet.y);
      this.over = 1.5;
    } else if (slot === 'spawn') {
      r.ch.root.visible = false;
      this.over = 0.12;
      fx.spawnInBurst(scene, feet, spawnEffectById(id).style);
    }
  }

  // Something was equipped: the robot shows it, by kind.
  react(part: string) {
    this.robot?.acts.react(part);
    this.redraw();
  }

  // The pointer, as a fraction of the window: your robot glances at it.
  glance(u: number, v: number) {
    const r = this.robot;
    if (!r?.group.visible || !this.raf) return;
    const d = Math.max(0.6, r.group.position.distanceTo(this.cam.position) - 1.1);
    r.acts.watch(ahead(this.cam, u, v, d, this.eye));
  }

  // An intro on the whole picture, worn by a robot like this. What it needs is made while the
  // stage goes on. `hear.end` always comes, unless it is called off by the call that comes back.
  film(key: string, look: RobotLook, hear: FilmHear): () => void {
    this.cut();
    const turn = this.filming;
    const alive = () => !this.dead && this.filming === turn;
    this.hear = hear;
    void (async () => {
      const { StageIntro } = await import('./intro');
      if (!alive()) return;
      this.intro ??= new StageIntro(this.renderer, !!this.o.low, (draw) => new Promise((done) => {
        this.jobs.push(() => { draw(); done(); });
        this.redraw();
      }));
      const on = await this.intro.start(key, look, hear, alive);
      if (!alive()) return;
      if (on) this.sync();
      else this.cut(true);
    })().catch(() => alive() && this.cut(true));
    return () => { if (alive()) this.cut(); };
  }
  get live(): boolean {
    return this.o.live;
  }
  // The Parting Shot "Swallowed" on the whole picture, from its beginning.
  swallow(on: boolean) {
    this.gulp?.clear();
    if (on) this.gulp ??= new Swallow(this.scene);
    this.gulped = on ? 0 : Infinity;
    this.post.setSamples(this.samples());
  }
  // (A picture with smoothed edges can't be copied, and swallow.ts copies it: none for that second.)
  private samples(): number {
    return this.smooth && this.gulped === Infinity ? smoothSamples(this.canvas.clientHeight * this.renderer.getPixelRatio()) : 0;
  }
  // Back to the stage, whether it had begun or not.
  private cut(tell = false) {
    const { hear } = this;
    this.filming++;
    this.hear = null;
    if (this.intro?.active) {
      this.intro.end();
      this.sync();
      this.step(0);
      this.draw(); // at once: its last picture doesn't stay
    }
    if (tell) hear?.end();
  }

  setActive(on: boolean) {
    this.active = on;
    this.sync();
  }

  spin(by: number) {
    this.turn += by;
    this.put();
    this.redraw();
  }

  // The shipped pictures: a frozen moment of the street without your robot, or
  // (`still`) your robot without the street. The picture is wider than most
  // windows, so everybody in it stands where a 16:9 window has them.
  freeze(): string {
    if (this.o.live) this.setYou(null);
    if (this.place === 'street' && this.life) {
      const cam = this.cam.clone();
      cam.aspect = Math.min(cam.aspect, 16 / 9);
      cam.updateProjectionMatrix();
      this.life.layout(cam);
      this.life.begin();
    }
    this.draw();
    return this.canvas.toDataURL('image/png');
  }

  /* ── Inside ─────────────────────────────────────────────────────────── */

  private parts(): MoveParts {
    return { cam: this.cam, robot: this.robot?.group ?? null, room: this.room, lamp: this.lamp, exposure: this.renderer.toneMappingExposure, bloom: this.bloom };
  }

  // One frame of the way from one place to the other.
  private go(dt: number) {
    aim(this.cam, PLACES[this.place], this.cam.aspect);
    this.enter();
    this.put();
    const p = this.parts();
    const more = this.move.step(dt, p);
    this.renderer.toneMappingExposure = p.exposure;
    this.post.setBloomScale((this.bloom = p.bloom));
    const sky = getArenaLighting(this.scene)?.sky;
    if (sky) sky.visible = more || this.place === 'street';
    if (more) return;
    this.life?.show(this.place === 'street' && this.cam.aspect > UPRIGHT);
    this.robot?.acts.hit(0.7);
  }

  private enter() {
    const p = PLACES[this.place];
    const street = this.place === 'street';
    if (this.room) this.room.visible = !street;
    const sky = getArenaLighting(this.scene)?.sky;
    if (sky && this.o.live) sky.visible = street;
    this.lamp.position.set(...p.light.pos);
    this.lamp.target.position.set(...p.light.look);
    this.lamp.target.updateMatrixWorld();
    this.lamp.color.set(p.light.color);
    this.lamp.intensity = p.light.power;
    this.lamp.angle = p.light.angle;
    this.post.setBloomScale((this.bloom = p.bloom));
    this.renderer.toneMappingExposure = this.exposure * p.exposure;
    if (this.robot) this.robot.pitch = p.pitch;
    this.shadows(p);
  }

  // The street's sun covers the whole block. On one plain wall that leaves steps
  // in the shadow's edge, so the room gets all of it, and a softer edge.
  private shadows(p: Place) {
    const l = getArenaLighting(this.scene);
    if (!l || !this.o.live) return;
    const box = p.shadowBox ?? themeForMapId(MAP_ID).shadowBox ?? SHADOW_TUNING.boxSize;
    l.sun.shadow.radius = p.shadowSoft ?? 1;
    if (l.shadowBox === box) return;
    l.shadowBox = box;
    const c = l.sun.shadow.camera;
    [c.left, c.right, c.top, c.bottom] = [-box / 2, box / 2, box / 2, -box / 2];
    c.updateProjectionMatrix();
  }

  private size() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const most = this.o.low ? 1 : 1.5;
    const pr = Math.min(window.devicePixelRatio || 1, most) * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post.setPixelRatio(pr);
    this.post.setSamples(this.samples());
    this.post.setSize(w, h);
    aim(this.cam, PLACES[this.place], w / h);
    this.life?.layout(this.cam);
    this.life?.show((this.place === 'street' || this.move.on) && w / h > UPRIGHT);
    this.put();
  }

  private put() {
    const r = this.robot;
    if (this.shadow) this.shadow.visible = !!r && !!this.stand;
    if (!r) return;
    const p = PLACES[this.place];
    r.group.visible = !!this.stand;
    if (!this.stand) return;
    r.group.scale.setScalar(1);
    if (this.stand.tall) {
      // Small means far away, but not behind the wall: from there on, smaller.
      const far = 1.86 / (this.stand.tall * 2 * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)));
      const d = Math.min(far, p.deep);
      ahead(this.cam, this.stand.u, this.stand.v, d, r.group.position);
      r.group.scale.setScalar(d / far);
    } else onGround(this.cam, this.stand.u, this.stand.v, p.ground, r.group.position);
    r.group.rotation.y = p.yaw + this.turn;
    this.shadow?.position.copy(r.group.position).setY(p.ground + 0.004);
    if (this.o.onHead) {
      const v = r.group.position.clone();
      v.y += r.top;
      v.project(this.cam);
      this.o.onHead(((v.x + 1) / 2) * this.canvas.clientWidth, ((1 - v.y) / 2) * this.canvas.clientHeight);
    }
  }

  private step(dt: number) {
    if (this.gulped < Infinity) this.gulp?.set((this.gulped += dt));
    const r = this.robot;
    if (r && this.over > 0) {
      r.anim.updateStatic(dt);
      this.over -= dt;
      if (this.over <= 0) {
        r.back();
        r.ch.root.visible = true;
      }
    } else if (r) {
      r.update(dt);
      if (!r.taunting && this.taunt && this.place === 'street' && (this.nextTaunt -= dt) <= 0) {
        this.nextTaunt = TAUNT_EVERY[0] + Math.random() * (TAUNT_EVERY[1] - TAUNT_EVERY[0]);
        r.taunt(this.taunt);
      }
    }
    if (this.place === 'street') this.life?.update(dt);
    else this.life?.fx.step(dt, this.scene);
    if (this.move.on) this.go(dt);
  }

  private draw() {
    this.jobs.shift()?.();
    this.post.overlay = this.intro?.active ? this.intro : null;
    if (this.post.overlay) return this.post.render();
    large(() => this.post.render());
    this.move.saw(this.cam, this.robot?.group ?? null);
  }

  // Nothing is running: draw one frame soon, however many things changed.
  private redraw() {
    if (this.raf || this.dirty || this.dead) return;
    this.dirty = requestAnimationFrame(() => {
      this.dirty = 0;
      if (this.dead || this.raf) return;
      if (this.o.live) this.step(0);
      this.draw();
      if (this.jobs.length) this.redraw();
    });
  }

  private readonly sync = () => {
    const run = ((this.o.live && this.active) || !!this.intro?.active) && !document.hidden && !this.dead;
    if (run && !this.raf) {
      this.last = performance.now();
      this.owed = 0;
      this.raf = requestAnimationFrame(this.tick);
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  };

  private readonly tick = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.tick);
    const gap = now - this.last;
    this.last = now;
    if (this.intro?.active) {
      if (this.intro.step()) return this.draw();
      this.cut(true);
      if (!this.raf) return;
    }
    this.owed += Math.min(250, gap);
    if (this.owed < FRAME_MS - 2 && !this.move.on && !this.jobs.length) return;
    const dt = this.owed / 1000;
    this.owed = 0;
    this.step(Math.min(0.1, dt));
    this.draw();
    this.pace(dt);
  };

  // Too slow for a second or so: one sample per pixel, then fewer pixels. Never back
  // up, so it can't flicker.
  private pace(dt: number) {
    if (++this.frames < 20) return;
    this.slow = dt > 0.05 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow < 18 || this.scale <= 0.5) return;
    this.slow = 0;
    this.frames = 0;
    if (this.smooth) this.smooth = false;
    else this.scale = Math.max(0.5, this.scale * 0.75);
    this.size();
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.dirty);
    document.removeEventListener('visibilitychange', this.sync);
    this.watch.disconnect();
    this.unlend();
    this.hear = null;
    this.intro?.dispose();
    for (const job of this.jobs.splice(0)) job();
    this.studio.dispose();
    this.life?.dispose();
    this.robot?.dispose();
    this.gulp?.dispose();
    this.lamp.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.shared) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    (this.scene.environment as THREE.Texture | null)?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
