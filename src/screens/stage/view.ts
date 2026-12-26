// The small live picture on the settings page when no match runs: what you would see in
// one, on the street, with the settings as they are. Two robots, your gun and hands, and
// your shot when something about it changes. Drawn by the game's own parts, in a corner
// of the menu's renderer, and copied from there onto the page.
import * as THREE from 'three';
import type { Settings } from '../../app-types';
import { CharacterOutline, OutlineStyle } from '../../game/character/outline';
import { bodyOfLooks } from '../../game/character/robots/registry';
import { skinColorFor } from '../../game/character/skin';
import { EYE_HEIGHT, VIEWMODEL_BASE } from '../../game/constants';
import { DEFAULT_RAILGUN_FINISH, isRailgunFinish, railColorById, railgunFinishById } from '../../game/cosmetics';
import { EffectsManager } from '../../game/effects';
import { fxOnMap, fxStrength } from '../../game/fx/from-settings';
import { fxLevels } from '../../game/fx/fx-settings';
import { setFxWorld } from '../../game/fx/surfaces';
import { disposeFxContext, getFxContext, peekFxContext } from '../../game/fx-pool';
import { coilMarks } from '../../game/gun/coil-marks';
import { FirstPersonHands } from '../../game/gun/hands';
import { beamFrom, holdOf } from '../../game/gun/hold';
import { applyMapShadowFlags, applyWorldAtmosphere, createScene, PostFxPipeline } from '../../game/renderer';
import { buildMapMesh, groundwork, mapById, rayAabb, setMapBuildQuality } from '../../game/map';
import { ViewmodelMotion } from '../../game/viewmodel-motion';
import { inTurns } from '../../game/warm';
import { Railgun } from '../../game/weapon';
import { buildRailgun, type RailgunModel } from '../../game/weapon-model';
import { flatReady, loadFlat, repaintOf, skinOf } from '../../game/world/flat-load';
import { flatOf } from '../../game/world/flat-sets';
import { loadLightmap } from '../../game/world/prebaked';
import { styleWorld } from '../../game/world/style';
import { playOf } from '../../settings/play';
import type { Live } from '../pictures';
import { MAP_ID } from './places';
import { Robot } from './robot';

type Cast = { eye: { readonly x: number; readonly z: number; yaw: number; pitch: number }; robots: readonly { color: string; at: readonly [number, number, number]; turn: number }[]; run?: boolean };
const ROBOTS = [
  { color: '#5a86b0', at: [-38.9, 0, -11.6], turn: 0.6 },
  { color: '#e3bd80', at: [-38.02, 0, -3.68], turn: -0.5 },
] as const;
const STREET: Cast = { eye: { x: -42, z: -15, yaw: 3.5, pitch: -0.03 }, robots: ROBOTS };
const HIT = [0.3, 0.05] as const; // where in the picture that other shot ends, -1 to 1
const FRAME = 1 / 30;
const WALK = 7.5; // m/s

export type Act = 'shot' | 'other' | 'walk' | 'zoom' | 'kill';

export class View {
  protected readonly map = mapById(MAP_ID);
  protected readonly scene: THREE.Scene;
  protected readonly cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 1000);
  private readonly post: PostFxPipeline;
  protected readonly fx = new EffectsManager();
  protected readonly robots: Robot[];
  private readonly motion = new ViewmodelMotion();
  private readonly hands = new FirstPersonHands();
  private gun: RailgunModel | null = null;
  private finish = '';
  private outline: OutlineStyle | null = null;
  private outlines: CharacterOutline[] = [];
  protected mesh: THREE.Group | null = null;
  private built = ''; // what `mesh` was built for
  private building = false;
  private exposure = 1;
  private readonly rail = new Railgun();
  protected kick = 0; // the push of the view
  protected left: Record<Act, number> = { shot: 0, other: 0, walk: 0, zoom: 0, kill: 0 }; // seconds
  protected zoom = 0;
  private raf = 0;
  protected last = 0;
  private dead = false;

  constructor(private readonly host: Extract<Live, { renderer: THREE.WebGLRenderer }>, private readonly out: HTMLCanvasElement, protected s: Settings, private readonly shown: () => void, protected readonly cast = STREET) {
    const r = host.renderer;
    let scene!: THREE.Scene;
    host.turn(() => { scene = createScene(r); });
    this.scene = scene;
    this.scene.add(this.cam);
    this.post = new PostFxPipeline(r, scene, this.cam);
    const { eye, run } = cast;
    this.cam.position.set(eye.x, EYE_HEIGHT, eye.z);
    this.cam.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ');
    getFxContext(scene).managed = true;
    this.fx.warm(scene);
    setFxWorld(() => this.map);
    this.robots = cast.robots.map(({ color, at, turn }) => {
      const b = new Robot({ color, items: {} }, { hands: false, runs: run });
      b.group.position.set(at[0], at[1], at[2]);
      b.group.rotation.y = run ? 0 : eye.yaw + Math.PI + turn;
      b.settle();
      scene.add(b.group);
      return b;
    });
    this.post.viewmodel.camera.add(this.hands.group);
    this.set(s);
  }

  set(s: Settings) {
    this.s = s;
    this.wear();
    void this.build();
    this.redraw();
  }

  // Show what a setting does that a still picture doesn't: your shot, a few steps, the zoom.
  play(act: Act) {
    this.left[act] = { shot: 1.4, other: 1.4, walk: 1.8, zoom: 1.1, kill: 1.6 }[act];
    if (act === 'shot') this.shoot();
    if (act === 'other') this.shotAt();
    if (act === 'kill') {
      const [b] = this.robots;
      this.fx.spawnKillBurst(this.scene, b.group.position.clone().setY(0.95), false, this.s.killEffect, b.ch.getColor(new THREE.Color()));
      b.die(this.s.killEffect, 0);
    }
    this.redraw();
  }

  // Your shot, as the match fires it.
  protected shoot() {
    const { cam, scene, map, s } = this;
    cam.updateMatrixWorld();
    const [right, up] = beamFrom(holdOf(playOf(s).gunSize, playOf(s).gunSide), s.viewmodelOffset);
    const from = cam.localToWorld(new THREE.Vector3(right, up, -0.5));
    const way = cam.getWorldDirection(new THREE.Vector3());
    const rail = railColorById(s.railColor);
    this.rail.setBeamColors(rail.data.core, rail.data.helix, rail.mode);
    this.rail.cooldown = 0;
    this.rail.fire(cam.position.clone(), way, scene, map.boxes, [], from, map);
    this.fx.spawnMuzzleFlash(scene, from, rail.data.core, way, true);
    this.gun?.notifyFire();
    this.motion.onFire();
    this.kick = s.reducedEffects ? 0 : 0.032 * fxLevels.push;
  }

  // One robot's shot across the street, into the wall you look at.
  private shotAt() {
    const { cam, scene, map } = this;
    cam.updateMatrixWorld();
    const eye = cam.position;
    const way = new THREE.Vector3(...HIT, 0.5).unproject(cam).sub(eye).normalize();
    const far = Math.min(...map.boxes.map((b) => rayAabb(eye, way, b) ?? Infinity).filter((t) => t > 0.05), 80);
    const [x, , z] = ROBOTS[0].at;
    this.rail.spawnBeam(new THREE.Vector3(x, 1.35, z), eye.clone().addScaledVector(way, far), scene, undefined, undefined, map);
  }

  /* ── The settings, on everything that is there ──────────────────────── */

  private wear() {
    const { s } = this;
    const low = s.lowSpec;
    fxStrength(playOf(s));
    this.post.setWorldQuality(low);
    this.post.setBloomScale(s.bloomIntensity ?? 0.8);
    this.post.setOptions({ bloom: !low && s.bloom, shadows: !low && s.shadows, aa: !low && s.antialias, vignette: !low && s.vignette && s.mapStyle !== 'flat' });
    this.fx.setQuality(low ? 0.5 : 1);
    this.motion.setIntensity(s.viewmodelMotion);

    const finish = isRailgunFinish(s.railgunFinish) ? s.railgunFinish : DEFAULT_RAILGUN_FINISH;
    if (finish !== this.finish) {
      this.finish = finish;
      this.gun?.group.removeFromParent();
      this.gun?.dispose();
      this.gun = buildRailgun(railgunFinishById(finish).data);
      this.gun.setCharge(1);
      this.motion.setGun(this.gun.modelKey);
      this.hands.setGun(this.gun.modelKey);
      this.post.viewmodel.camera.add(this.gun.group);
    }
    this.gun?.setLowSpec(low);
    this.gun?.setMarks(coilMarks(s.looks?.mark));
    this.hands.setLook({ body: s.looks ? bodyOfLooks(s.looks) : null, dye: s.looks?.dye?.d ?? null, skin: skinColorFor(s.playerName), who: s.playerName });

    this.robots.forEach((b, i) => (s.enemyBright ? b.ch.setLook(s.enemyColor, 'highlight') : b.ch.wearDye(null, this.cast.robots[i].color)));
    if (s.enemyOutline) {
      const style = (this.outline ??= new OutlineStyle());
      if (!this.outlines.length) this.outlines = this.robots.map((b) => new CharacterOutline(b.ch, style));
      style.setColor(s.enemyOutlineColor);
      style.setWidth(s.enemyOutlineWidth);
    }
  }

  // The street, painted or flat. A color is only paint; from one look to the other it is
  // built aside and swapped in.
  private async build() {
    if (this.building) return;
    this.building = true;
    const alive = () => !this.dead;
    const wanted = () => `${this.s.mapStyle === 'flat'} ${this.s.lowSpec} ${this.s.plainWater}`;
    while (alive() && wanted() !== this.built) {
      const key = wanted();
      const flat = flatOf(this.s);
      await Promise.all([loadLightmap(MAP_ID), flat && loadFlat()]);
      if (!flat || !flatReady()) await inTurns(groundwork(this.map), alive);
      if (!alive()) return;
      setMapBuildQuality(this.s.lowSpec, this.s.plainWater);
      const next = buildMapMesh(this.map, skinOf(flat));
      setMapBuildQuality(false);
      applyMapShadowFlags(next, this.map);
      await this.post.prewarm(next, 'world').catch(() => undefined);
      if (this.gun && !this.mesh) await this.post.prewarm(this.gun.group, 'viewmodel').catch(() => undefined);
      if (!alive()) return free(next);
      const old = this.mesh;
      this.mesh = next;
      this.built = key;
      this.host.turn(() => {
        if (old) free(old);
        this.scene.add(next); // brings its sky, sun and exposure
        this.exposure = this.host.renderer.toneMappingExposure;
      });
      this.redraw();
    }
    this.building = false;
  }

  /* ── Drawing ────────────────────────────────────────────────────────── */

  protected redraw() {
    if (this.raf || this.dead) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (this.dead) return;
    const dt = this.last ? (now - this.last) / 1000 : 0;
    if (this.last && dt < FRAME - 0.002) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    this.last = now;
    this.step(Math.min(0.1, dt));
    if (this.mesh) this.draw();
    const moving = Object.values(this.left).some((t) => t > 0) || this.zoom > 0.001 || (this.hands.ready ? 0 : this.s.showHands && !this.s.hideViewmodel);
    if (moving) this.raf = requestAnimationFrame(this.tick);
  };

  protected step(dt: number) {
    const { s, left, motion, gun, hands, cam } = this;
    const play = playOf(s);
    const was = left.kill;
    for (const k of Object.keys(left) as Act[]) left[k] = Math.max(0, left[k] - dt);
    if (was > 0 && !left.kill) this.robots[0].back();
    this.zoom += ((this.zooms() ? 1 : 0) - this.zoom) * (1 - Math.exp(-16 * dt));
    if (this.zoom < 0.002) this.zoom = 0;
    cam.fov = s.fov + (s.zoomFov - s.fov) * this.zoom;
    cam.updateProjectionMatrix();
    this.kick *= Math.exp(-11.9 * dt);
    cam.rotation.x = this.cast.eye.pitch + this.kick;
    cam.rotation.y = this.cast.eye.yaw;
    this.rail.step(dt, this.scene);
    this.act(dt);
    this.fx.step(dt, this.scene);
    if (!gun) return;
    const shown = !s.hideViewmodel;
    const armed = shown && s.showHands && hands.ready;
    const pace = left.walk > 0 ? WALK * Math.min(1, left.walk / 0.4) : 0;
    const action = gun.sampleAction();
    const pose = motion.update({ dt, yaw: this.cast.eye.yaw, pitch: this.cast.eye.pitch, groundSpeed: pace, lateralSpeed: pace * 0.4 * Math.sin(left.walk * 3.5), grounded: true, zoom: this.zoom, reducedEffects: s.reducedEffects, hands: armed, idle: false, action });
    const { x, y, z } = s.viewmodelOffset;
    gun.group.visible = shown;
    hands.group.visible = armed;
    gun.group.position.set(VIEWMODEL_BASE.x + x + pose.x, VIEWMODEL_BASE.y + y + pose.y, VIEWMODEL_BASE.z + z + pose.z);
    gun.group.rotation.set(pose.rx, pose.ry, pose.rz);
    gun.group.scale.setScalar(pose.scale);
    if (armed) hands.update(dt, gun.group, action, motion, s.viewmodelOffset);
    const hold = holdOf(play.gunSize, play.gunSide) ?? new THREE.Matrix4();
    gun.group.applyMatrix4(hold);
    hold.decompose(hands.group.position, hands.group.quaternion, hands.group.scale);
    gun.muzzleFlash.visible = pose.muzzle > 0;
    gun.muzzleFlash.material.opacity = pose.muzzle;
  }

  protected zooms(): boolean {
    return this.left.zoom > 0.25;
  }
  protected isDown(i: number): boolean {
    return i === 0 && this.left.kill > 0;
  }
  protected act(dt: number): void {
    for (const b of this.robots) b.update(dt);
  }

  protected draw() {
    const { s, mesh, out, post } = this;
    const r = this.host.renderer;
    const page = r.domElement;
    if (!mesh || !out.width || !page.width) return;
    this.host.turn(() => {
      r.toneMappingExposure = this.exposure;
      const flat = flatOf(s);
      const repaint = repaintOf(mesh);
      fxOnMap(repaint ? flat : null);
      if (repaint && flat) {
        applyWorldAtmosphere(this.scene, repaint(flat));
        this.exposure = r.toneMappingExposure;
      } else if (!repaint) styleWorld(mesh, new THREE.Color(s.worldColor), s.worldBrightness);
      // As many pixels as the resolution asks for, as far as the page has them.
      const pr = r.getPixelRatio();
      const k = Math.min(page.width / out.width, page.height / out.height, s.resolutionScale);
      const w = Math.floor((out.width * k) / pr);
      const h = Math.floor((out.height * k) / pr);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
      r.setViewport(0, 0, w, h);
      post.setPixelRatio(pr);
      post.setSize(w, h);
      this.outline?.syncViewport(r);
      this.outlines.forEach((o, i) => o.setVisible(s.enemyOutline && !this.isDown(i)));
      post.render();
      const x = out.getContext('2d');
      if (!x) return;
      const [pw, ph] = [Math.floor(w * pr), Math.floor(h * pr)];
      x.globalCompositeOperation = 'copy';
      x.imageSmoothingQuality = 'high';
      x.drawImage(page, 0, page.height - ph, pw, ph, 0, 0, out.width, out.height);
    });
    this.shown();
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.outlines.forEach((o) => o.dispose());
    this.outline?.dispose();
    this.robots.forEach((b) => b.dispose());
    this.hands.dispose();
    this.gun?.dispose();
    this.rail.disposeAll(this.scene);
    setFxWorld(null);
    fxOnMap(null);
    this.fx.dispose(this.scene);
    if (peekFxContext(this.scene)) disposeFxContext(this.scene);
    if (this.mesh) free(this.mesh);
    (this.scene.environment as THREE.Texture | null)?.dispose();
    this.post.dispose();
  }
}

// Not its textures: the street behind the menu is made of the same ones.
function free(mesh: THREE.Group) {
  if (mesh.parent) mesh.removeFromParent(); // its water and doors go with that
  else mesh.dispatchEvent({ type: 'removed' });
  mesh.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.shared) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
}
