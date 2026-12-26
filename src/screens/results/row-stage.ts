// The results row in 3D: a block for everyone, their robot on it, on a flat spot
// of the map that was just played. It is a small scene of its own, drawn over
// the finished world with the world's depth kept, so blocks can come up out of
// the floor. Its lights are the killcam portrait's (replay-stage.ts), one for
// one: the robots' shaders are already there and the map's are never touched.
import * as THREE from 'three';
import type { EffectsManager } from '../../game/effects';
import { emoteById, railgunFinishById } from '../../game/cosmetics';
import { emoteClip, type AnyEmoteKind } from '../../game/emotes';
import { B } from '../../game/character/rig';
import { prepareGun } from '../../game/gun/custom/prepare';
import { getArenaLighting, type WorldOverlay } from '../../game/renderer';
import { large } from '../../game/shine';
import { Confetti } from '../../juice/stage/confetti';
import { lookColor, slabColor } from '../look';
import { Robot } from '../stage/robot';
import { EYE, FOOT, lensFov, LOOK_UP, project, riseTime, risen, type Row, type Spot } from './rules';
import type { RowSpot } from './spots';

// Whoever has a renderer lends it: the game after a match, or a lab.
export type RowHost = {
  readonly world: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly effects: EffectsManager;
  readonly low: boolean;
  readonly bloom: number; // share of the renderer's own: only a hint of it on the armor
  overlay(o: WorldOverlay | null): void; // drawn over the world from now on; null: as it was
  warm(o: THREE.Object3D): Promise<void>; // compile with the overlay's lights
  hold(on: boolean): void; // keep the last picture and stop drawing
};

const BLOCK = '#6d5a72';
const TONES = { plain: BLOCK, red: '#c25245', blue: '#4a78ac' } as const;
const INK = '#1b0f26';
// When an emote looks most like itself.
const BEST: Partial<Record<AnyEmoteKind, number>> = { cheer: 0.8, slowclap: 0.8, facepalm: 1, dance: 1.1, wave: 0.9, flex: 1, laugh: 0.8, gg: 0.7, salute: 0.9 };
const CLAP_STEP = 0.13;
const breath = () => new Promise<void>((r) => setTimeout(r, 0));

const REST_HEAD = 1.54; // the head joint of a standing robot
const HAND = 0.13;
const P = new THREE.Vector3();

// `hat`: from the head joint to the top of what they wear. `tall`: how high
// anything of them is now, above their feet; what the name keeps clear of.
type One = { spot: Spot; robot: Robot | null; block: THREE.Mesh; foot: THREE.Mesh | null; kind: AnyEmoteKind; wait: number; hat: number; tall: number; up: boolean };
export type Front = { x: number; top: number; foot: number }; // of a block, in shares of the window

export class RowStage implements WorldOverlay {
  readonly scene = new THREE.Scene();
  readonly bloom: number;
  exposure = 0.72;
  active = false;
  // True when everyone is dressed and nothing is left to compile.
  readonly ready: Promise<boolean>;
  private readonly base = new THREE.Group();
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 0.62);
  private readonly key = new THREE.DirectionalLight(0xfff4e2, 2);
  private readonly rim = new THREE.DirectionalLight(0xbcd6ff, 1.9);
  private readonly all: One[] = [];
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly mats: THREE.Material[] = [];
  private readonly ground: THREE.Mesh;
  private paper: Confetti | null = null;
  private time = -1;
  private gone = false;
  private held = false;

  constructor(
    private readonly host: RowHost,
    private spot: RowSpot,
    readonly row: Row,
  ) {
    const { scene, base } = this;
    this.bloom = host.bloom;
    scene.name = 'results-row';
    // Same kinds in the same order as the portrait's, or every robot compiles again.
    scene.add(this.hemi, this.key, this.key.target, this.rim, this.rim.target);
    scene.fog = new THREE.Fog(0x000000, 900, 1000);
    host.effects.warm(scene);
    this.copyWorld();
    scene.add(base);
    this.stand(spot);
    this.ground = this.key.castShadow ? this.shadowFloor() : this.softFloor();
    base.add(this.ground);
    for (const s of row.spots) this.all.push(this.block(s));
    this.ready = this.dress().then((ok) => ok && !this.gone, () => false);
  }

  // ── Setting up ───────────────────────────────────────────────────────────
  private copyWorld() {
    const w = this.host.world;
    this.scene.environment = w.environment;
    this.scene.environmentIntensity = Math.max(0.55, w.environmentIntensity);
    const sun = getArenaLighting(w)?.sun;
    if (!sun?.castShadow) return;
    const { shadow } = this.key;
    this.key.castShadow = true;
    const c = shadow.camera;
    c.left = -6.5;
    c.right = 6.5;
    c.top = 4.5;
    c.bottom = -4.5;
    c.near = 1;
    c.far = 26;
    c.updateProjectionMatrix();
    shadow.mapSize.set(2048, 2048);
    shadow.bias = sun.shadow.bias;
    shadow.normalBias = 0.02;
  }

  // Everything on this spot of the map.
  stand(spot: RowSpot) {
    this.spot = spot;
    this.exposure = spot.exposure ?? 0.72;
    this.base.position.set(...spot.at);
    this.base.rotation.y = spot.yaw;
    this.base.updateMatrixWorld(true);
    // The soft light turns with them, so every map lights the row the same.
    this.scene.environmentRotation.set(0, spot.yaw, 0);
    this.aimLights();
  }

  private at(x: number, y: number, d: number) {
    return this.base.localToWorld(new THREE.Vector3(x, y, -d));
  }

  private aimLights() {
    const [x, y, z] = this.spot.key ?? [-4.2, 7, 7.5];
    this.key.position.copy(this.at(x, y, 7.7 - z));
    this.key.target.position.copy(this.at(0, 1.2, 7.7));
    this.rim.position.copy(this.at(5, 5, 13));
    this.rim.target.position.copy(this.at(0, 1.2, 7.7));
  }

  private mat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  // Their shadow on the map's own floor.
  private shadowFloor() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), this.mat(new THREE.ShadowMaterial({ color: INK, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.01, -8.5);
    m.receiveShadow = true;
    m.renderOrder = -2;
    return m;
  }
  // Without shadows: one soft dark patch under the whole row.
  private softFloor() {
    const n = this.row.spots;
    const wide = n.length ? n[n.length - 1].x - n[0].x + n[0].w : 1;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(wide + 1.6, 2.6),
      this.mat(new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec2 vUv;void main(){vec2 e=smoothstep(vec2(0.0),vec2(${(0.8 / (wide + 1.6)).toFixed(3)},0.32),vUv)*smoothstep(vec2(0.0),vec2(${(0.8 / (wide + 1.6)).toFixed(3)},0.32),1.0-vUv);gl_FragColor=vec4(0.02,0.01,0.03,0.6*e.x*e.y);}`,
        transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2,
      })),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.01, -7.7);
    m.renderOrder = -2;
    return m;
  }

  private block(s: Spot): One {
    const color = s.tone === 'me' ? slabColor(lookColor(s.who.look)) : TONES[s.tone];
    // The key light is strong: on the picture this comes out as the colour it says.
    const block = new THREE.Mesh(this.box, this.mat(new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.66), roughness: 0.95, envMapIntensity: 0.55 })));
    block.scale.set(s.w - 0.012, s.h, 1);
    block.position.set(s.x, -s.h, -s.d);
    block.castShadow = block.receiveShadow = this.key.castShadow;
    this.base.add(block);
    let foot: THREE.Mesh | null = null;
    if (s.foot) {
      foot = new THREE.Mesh(this.box, this.mat(new THREE.MeshStandardMaterial({ color: new THREE.Color(TONES[s.foot]).multiplyScalar(0.66), roughness: 0.95, envMapIntensity: 0.55 })));
      foot.scale.set(s.w + 0.03, FOOT, 1.04);
      foot.position.set(s.x, -s.h, -s.d);
      foot.castShadow = foot.receiveShadow = this.key.castShadow;
      this.base.add(foot);
    }
    const own = s.who.look.items.emote?.d;
    const lost = this.row.kind === 'teams' ? this.row.won !== null && !s.won : this.row.kind === 'duel' && this.row.won !== null && !s.won;
    const kind: AnyEmoteKind = lost ? 'slowclap' : emoteById(own ?? 'emote.cheer').kind;
    const i = this.row.spots.filter((o) => o.won === s.won).indexOf(s);
    return { spot: s, robot: null, block, foot, kind, wait: lost ? i * CLAP_STEP : 0, hat: 0, tall: 0, up: false };
  }

  // One robot at a time, with the page free in between.
  private async dress(): Promise<boolean> {
    for (const [i, o] of this.all.entries()) {
      const { who, x, d } = o.spot;
      if (who.left) continue;
      await breath();
      if (this.gone) return false;
      // Empty hands, unless the taunt is one with the gun.
      const gun = !!emoteClip(o.kind).gun;
      const model = gun && railgunFinishById(who.look.items.finish?.d ?? 'gun.stock').data.model;
      if (model) await prepareGun(model, 'low'); // a special gun, a little per frame
      if (this.gone) return false;
      const r = (o.robot = new Robot(who.look, { gun, shadow: this.key.castShadow }));
      r.acts.live = false;
      r.group.position.set(x, -9, -d);
      r.group.rotation.y = Math.PI - 0.02 * (i - (this.all.length - 1) / 2);
      this.base.add(r.group);
      await r.dressed;
      await breath();
      if (this.gone) return false;
      r.settle(0.3);
      o.hat = Math.max(0.2, r.top - REST_HEAD);
      o.tall = this.tallNow(o);
    }
    this.paper = new Confetti(this.base, this.host.low ? 60 : 260, 0.02);
    this.host.overlay(this);
    this.scene.updateMatrixWorld(true);
    await this.host.warm(this.scene);
    return true;
  }

  // Hat or raised hands, whichever is higher.
  private tallNow(o: One): number {
    if (!o.robot) return 0;
    const { rig } = o.robot.ch;
    return Math.max(rig.modelPos(B.head, P).y + o.hat, rig.modelPos(B.handL, P).y + HAND, rig.modelPos(B.handR, P).y + HAND);
  }

  // ── Playing ──────────────────────────────────────────────────────────────
  // Takes over the picture. Nobody is up yet.
  open() {
    if (this.gone) return;
    this.active = true;
    this.host.overlay(this);
    this.aim();
    this.rise(0);
  }

  // `t` seconds after the blocks began to rise; Infinity: everyone is up.
  rise(t: number) {
    this.time = t;
    for (const o of this.all) {
      const { h } = o.spot;
      const y = t === Infinity ? h : risen(h, t);
      o.block.position.y = y - h / 2;
      if (o.foot) o.foot.position.y = y - h + FOOT / 2;
      if (o.robot) o.robot.group.position.y = y;
      if (!o.up && t >= riseTime(h) + o.wait) {
        o.up = true;
        o.robot?.anim.playEmote(o.kind, true);
      }
    }
  }

  // Paper in the winners' own dyes, gold and cream: a third each.
  celebrate() {
    const won = this.row.spots.filter((s) => s.won);
    if (!won.length || !this.paper) return;
    const colors = won.flatMap((s) => [slabColor(lookColor(s.who.look)), '#ffc71f', '#fbf0dc']);
    const from = won[0].x - won[0].w * 0.8;
    const to = won[won.length - 1].x + won[won.length - 1].w * 0.8;
    const n = this.host.low ? 24 : 100;
    const d = -won[0].d + 0.7;
    const wide = won.length > 1 ? 3.2 : 2;
    this.paper.throw(new THREE.Vector3(from, 0.3, d), new THREE.Vector3(1.1, 9.4, 0.3), n, colors, wide, 0.5);
    this.paper.throw(new THREE.Vector3(to, 0.3, d), new THREE.Vector3(-1.1, 9.4, 0.3), n, colors, wide, 0.5);
  }

  // One picture, everyone up and in the middle of what they do.
  still() {
    this.rise(Infinity);
    for (const o of this.all) {
      const r = o.robot;
      if (r) r.pose(o.kind, (BEST[o.kind] ?? emoteClip(o.kind).duration * 0.4) + o.wait);
      o.tall = this.tallNow(o);
    }
    this.hold();
  }
  private hold() {
    if (this.held) return;
    this.held = true;
    // Two frames: the shadow map and the post chain need the first.
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => !this.gone && this.held && this.host.hold(true))));
  }
  // The window changed: draw it once more.
  again() {
    this.aim();
    if (!this.held) return;
    this.held = false;
    this.host.hold(false);
    this.hold();
  }

  step(dt: number) {
    if (this.gone || !this.active || this.held) return;
    this.aim();
    for (const o of this.all) {
      o.robot?.update(dt);
      // Out of the way of a hand at once, back down slowly: a name never bobs.
      const now = this.tallNow(o);
      o.tall += (now - o.tall) * (1 - Math.exp(-(now > o.tall ? 26 : 1.6) * dt));
    }
    this.paper?.update(dt);
  }

  private aim() {
    const c = this.host.camera;
    c.position.copy(this.at(0, EYE, 0));
    c.rotation.set(LOOK_UP, this.spot.yaw, 0, 'YXZ');
    const fov = lensFov(c.aspect);
    if (Math.abs(c.fov - fov) > 1e-3) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  // The point right above their hat, or hands, at this moment.
  over(i: number, aspect: number): { x: number; y: number } {
    const { spot: s, tall } = this.all[i];
    const y = this.time === Infinity ? s.h : risen(s.h, this.time);
    return project(s.x, y + tall, s.d, aspect);
  }
  // Where the front of a block is once everyone is up.
  frontOf(i: number, aspect: number): Front {
    const { spot: s } = this.all[i];
    const top = project(s.x, s.h, s.d - 0.5, aspect);
    return { x: top.x, top: top.y, foot: project(s.x, s.foot ? FOOT : 0, s.d - 0.5, aspect).y };
  }

  // Always over the finished world, never instead of it.
  takeFrame() {
    return false;
  }

  render(renderer: THREE.WebGLRenderer) {
    if (!this.active) return;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    large(() => renderer.render(this.scene, this.host.camera));
    renderer.autoClear = auto;
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.active = false;
    if (this.held) this.host.hold(false);
    this.host.overlay(null);
    for (const o of this.all) o.robot?.dispose();
    this.paper?.dispose();
    this.host.effects.dispose(this.scene);
    this.box.dispose();
    this.ground.geometry.dispose();
    for (const m of this.mats) m.dispose();
    this.key.shadow.map?.dispose();
    this.scene.environment = null;
    this.scene.clear();
  }
}
