// The portrait stage: one robot, dressed in everything they own, lit the same on
// every map. Two kinds of shot:
//
//   killcam   where they stood when they fired, their card behind them as a board.
//             The robot is drawn after the world with the depth cleared, so it
//             can't end up inside a wall or a crate; the board hangs in the world.
//   full      the winner and the play of the game: the page shows a picture over
//             the whole window, the robot stands in front of it on a clear canvas.
//             The world isn't drawn at all meanwhile.
//
// It also makes the small pictures the overlays show: a head, a bust.
//
// The stage's lights match the world's in number and kind (hemisphere, two
// directional, the effects pool's two points; the sun's shadow state, fog, IBL),
// so every material reuses the program it already has: nothing compiles when a
// killcam or the winner comes up.

import * as THREE from 'three';
import { wearCloseHands } from './character/close-hands';
import { HERO } from './character/hero';
import type { EffectsManager } from './effects';
import { emoteClip } from './emotes';
import { emoteKindOfLook } from './look-runtime';
import { getArenaLighting } from './renderer';
import type { RemotePlayer } from './remote-player';
import type { Look } from './items/types';
import type { CardLook } from './card-look';
import { BOARD, boardAt, boardSpot, portraitSpot, room, type BoardSpot } from './replay-camera';
import { CardBoard } from './replay-board';
import { Solo } from './replay-solo';
import { large } from './shine';
import type { AABB, Vec3 } from './types';

export type PortraitShot = {
  actor: RemotePlayer;
  halo: boolean; // an effect floats over their head
  sec: number; // how long the shot lasts
  reduced: boolean; // calm: one still view, nothing drops, rises or swings
} & (
  | { kind: 'killcam'; at: Vec3; toward: Vec3; boxes: readonly AABB[]; card: () => CardLook }
  | { kind: 'full'; emote?: Look }
);

export type PictureKind = 'head' | 'bust';
const PICTURE: Record<PictureKind, [number, number]> = { head: [208, 208], bust: [420, 520] };

// What has to fit is measured (hats are up to a head tall), the lens follows.
const BARE_TOP = 1.86; // a helmet without a hat
const TALLEST = 2.75;
const HALO = 0.24; // room for the effect over a hat
const FEET_Y = -0.16;
const HEADROOM = 0.2;
const ROOM_TURN = (200 * Math.PI) / 180; // of the room they mirror, against the lens: small lights, a dark gun
const REACH = 1.5; // metres to each side: gun, wings, cape and effect

// The killcam's lens: as tall as this at the robot, however far it can stand.
const KILLCAM_HALF = 1.68;
const KILLCAM_TURN = 0.42; // the body turns this far from the lens
const PLAIN_FOV = 32; // without a board
const PLAIN_SIDE = 0.34; // ...they stand this far right of the middle

// Full screen: hat to belt fills the height; they stand right of the middle.
const FULL_FOV = 24;
const FULL_SPAN = 1.0;
const FULL_TALL = 1.3; // with a tall hat: less body, never a cut hat
const FULL_SIDE = 420; // of a 1440x810 window
const RISE_SEC = 0.24;
const SINK_SEC = 0.13;
const WAIT_SEC = 0.6; // the page has not said its picture is down: go on without
const HANDS_SEC = 0.9; // the robot or its fingers aren't there yet: finish them at once

const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

export class PortraitStage {
  readonly scene = new THREE.Scene();
  // A glowing dye fills far more of the picture here than in play: at a bright
  // map's exposure and full bloom the armour and the gun wash out. The same
  // picture on every map, so a colour always looks like itself.
  readonly bloom = 0.35;
  readonly exposure = 0.72;
  readonly board: CardBoard;
  private readonly solo_ = new Solo();
  private readonly cam = new THREE.PerspectiveCamera(FULL_FOV, 1, 0.05, 60); // full screen and small pictures
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 0.62);
  private readonly key = new THREE.DirectionalLight(0xfff4e2, 2);
  private readonly rim = new THREE.DirectionalLight(0xbcd6ff, 1.9);
  private readonly shade: THREE.Mesh;
  private readonly shadeMat: THREE.ShaderMaterial;
  private readonly blob: THREE.Mesh;
  private shot: PortraitShot | null = null;
  private t = 0;
  private feet: Vec3 = { x: 0, y: 0, z: 0 };
  private top = BARE_TOP; // of all they wear, above the feet
  private yaw = 0; // of the lens around the robot
  private dist = 4.5;
  private reach = 4.5;
  private spot: BoardSpot | null = null;
  private waited = 0; // full screen: for the page's picture to be down, and for their fingers
  private waiting = false;
  private down = false;
  private alone = false; // the canvas shows the robot only
  private wasAlone = false;
  private emoting = false;
  private readonly focus = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, visible: true };

  constructor(
    private readonly world: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly effects: EffectsManager,
  ) {
    this.scene.name = 'portrait-stage';
    this.board = new CardBoard(world);
    // Same order as createScene(): sun first, then fill.
    this.scene.add(this.hemi, this.key, this.key.target, this.rim, this.rim.target);
    this.scene.fog = new THREE.Fog(0x000000, 900, 1000);
    effects.warm(this.scene); // the two pooled point lights + the spawn effect's particles

    // Without a board the world behind goes a little darker, more on the plate's
    // side. In the opaque pass and first, so the robot is drawn over it.
    this.shadeMat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } },
      vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader:
        'uniform float uK;varying vec2 vP;void main(){' +
        'float side=smoothstep(0.55,-0.95,vP.x);float edge=smoothstep(0.35,1.25,length(vP*vec2(0.85,1.0)));' +
        'gl_FragColor=vec4(0.0,0.0,0.0,uK*clamp(0.12+0.22*side+0.16*edge,0.0,0.9));}',
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shadeMat);
    this.shade.frustumCulled = false;
    this.shade.renderOrder = -100;
    this.scene.add(this.shade);

    // A soft contact shadow, so the feet sit on the floor.
    const blobMat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'varying vec2 vUv;void main(){float d=length(vUv);gl_FragColor=vec4(0.0,0.0,0.0,0.62*pow(max(0.0,1.0-d),1.4));}',
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = -99;
    this.scene.add(this.blob);
  }

  warm(renderer: THREE.WebGLRenderer): Promise<void> {
    return this.solo_.warm(renderer);
  }

  // Seen by the renderer: draw only while a portrait is up.
  get active(): boolean {
    return this.shot !== null;
  }

  // The canvas holds a robot and nothing else: it belongs in front of the page's picture.
  get inFront(): boolean {
    return this.alone;
  }

  // This frame's canvas is drawn anew (not the one before left standing under the page's picture).
  get draws(): boolean {
    return this.shot?.kind !== 'full' || this.down || this.wasAlone;
  }

  // Full screen, and nothing but their breath moves.
  get still(): boolean {
    return this.shot?.kind === 'full' && !this.waiting && this.t > RISE_SEC + 0.2;
  }

  begin(shot: PortraitShot) {
    this.end();
    this.shot = shot;
    this.t = 0;
    this.waited = 0;
    this.waiting = true;
    this.down = false;
    this.emoting = false;
    this.spot = null;
    this.syncLights();
    const { actor } = shot;
    this.scene.add(actor.group);
    actor.setPlateSuppressed(true);
    if (actor.body) void wearCloseHands(actor.body);
    actor.setCloseUp(true);
    const halo = shot.halo && shot.kind === 'killcam' ? HALO : 0; // (full screen it may leave the picture)
    this.top = Math.min(TALLEST, Math.max(BARE_TOP, actor.headTopY()) + halo);
    if (shot.kind === 'killcam') this.stand(shot);
    else {
      this.feet = { x: 0, y: 0, z: 0 };
      this.yaw = 0;
      this.shade.visible = this.blob.visible = false;
    }
    this.scene.updateMatrixWorld(true);
    // Let the pose settle before the first frame: they come straight from a run.
    this.update(0);
    for (let i = 0; i < 24; i++) actor.snap(this.pose, 1 / 30);
    this.update(0);
  }

  // Where the killer stands and where the lens does.
  private stand(shot: PortraitShot & { kind: 'killcam' }) {
    const { at, toward, boxes } = shot;
    const wanted = Math.atan2(toward.x - at.x, toward.z - at.z);
    this.spot = boardSpot(boxes, at, wanted);
    this.shade.visible = !this.spot;
    this.blob.visible = true;
    if (this.spot) {
      this.feet = this.spot.feet;
      this.yaw = this.spot.yaw;
      this.board.show(this.spot, shot.card());
      return;
    }
    const half = (Math.max(this.top + HEADROOM, 0) - FEET_Y) / 2;
    this.dist = half / Math.tan((PLAIN_FOV * Math.PI) / 360);
    const spot = portraitSpot(boxes, [at], wanted, this.dist);
    this.feet = spot.feet;
    this.yaw = spot.yaw;
    this.focus.set(this.feet.x, this.feet.y + 1.1, this.feet.z);
    this.reach = Math.max(0.6, room(boxes, this.focus, this.dir(this.yaw, 0), this.dist));
  }

  // The robot goes back to whoever lent it.
  end(): RemotePlayer | null {
    const a = this.shot?.actor ?? null;
    a?.body?.fingers?.off();
    if (a) {
      if (this.emoting) a.endTaunt();
      a.setHero(null);
      a.setCloseUp(false);
      a.setPlateSuppressed(false);
      this.scene.remove(a.group);
      this.effects.clear(this.scene);
    }
    this.board.hide();
    this.shot = null;
    this.alone = false;
    return a;
  }

  // The page's picture covers the window: the robot may come.
  pictureDown() {
    this.down = true;
  }

  update(dt: number) {
    const s = this.shot;
    if (!s) return;
    this.t += dt;
    if (s.kind === 'full') this.full(s, dt);
    else this.killcam(s, dt);
    this.effects.step(dt, this.scene);
    this.aimLights(s.kind === 'full' ? this.cam : this.camera);
  }

  private killcam(s: PortraitShot & { kind: 'killcam' }, dt: number) {
    const p = this.pose;
    if (this.spot) {
      p.x = this.feet.x;
      p.y = this.feet.y;
      p.z = this.feet.z;
      this.boardLens(s);
    } else {
      this.shadeMat.uniforms.uK.value = s.reduced ? 1 : smooth(this.t / 0.18);
      // At the spot, or (against a wall) as far back as the lens needs.
      const lens = this.dir(this.yaw, 0);
      const push = Math.max(0, this.dist - this.reach);
      p.x = this.feet.x - lens.x * push;
      p.y = this.feet.y;
      p.z = this.feet.z - lens.z * push;
      this.plainLens(p, s);
    }
    // Facing the lens (forward is −z at yaw 0), turned a little off it.
    p.yaw = this.yaw + Math.PI + KILLCAM_TURN;
    s.actor.snap(p, Math.max(dt, 1e-4));
    this.blob.position.set(p.x, p.y + 0.012, p.z);
  }

  private full(s: PortraitShot & { kind: 'full' }, dt: number) {
    // They stay below the picture until that is down and they can hold a gun.
    if (this.waiting) {
      const { body } = s.actor;
      const late = this.waited >= HANDS_SEC;
      if (this.waited >= WAIT_SEC) this.down = true;
      if (body && late) void wearCloseHands(body, true);
      this.waiting = !this.down || (!!body && !body.closeUp && !late);
      if (this.waiting) {
        this.waited += dt;
        this.t = 0;
      }
    }
    const p = this.pose;
    p.x = p.y = p.z = 0;
    p.yaw = Math.PI + HERO.turn;
    s.actor.setHero(s.reduced ? HERO.still : this.t);
    if (s.emote && !this.emoting && this.t > HERO.still) {
      this.emoting = true;
      const kind = emoteKindOfLook(s.emote);
      s.actor.playTaunt(kind, s.emote, emoteClip(kind).duration);
    }
    s.actor.snap(p, Math.max(dt, 1e-4) * (this.emoting ? 1.2 : 1));
    // Up from below, a bit too far, then still; down again before the cut.
    let y = this.waiting ? 1.12 : 0;
    if (!s.reduced) {
      const u = this.t / RISE_SEC;
      if (u < 0.67) y = 1.12 - 1.15 * (u / 0.67) * (2 - u / 0.67);
      else if (u < 1) y = -0.03 * (1 - (u - 0.67) / 0.33);
      const left = s.sec - this.waited - this.t;
      if (left < SINK_SEC) y = 1.12 * (1 - Math.max(0, left) / SINK_SEC) ** 2;
    }
    this.fullLens(y, s.reduced ? 1 : 1.03 - 0.03 * Math.min(1, this.t / s.sec));
  }

  // Level, the board square to it, the killer a little right of the middle.
  private boardLens(s: PortraitShot) {
    const { dist } = this.spot!;
    const u = s.reduced ? 0.5 : Math.min(1, this.t / s.sec);
    const near = dist * (1.012 - 0.024 * u);
    const cam = this.camera;
    const at = boardAt(this.feet, this.yaw, -BOARD.off * Math.min(1, cam.aspect / 1.5), BOARD.eye, -near);
    this.setFov((Math.atan(KILLCAM_HALF / dist) * 360) / Math.PI);
    cam.position.set(at.x, at.y, at.z);
    cam.rotation.set(0, this.yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
  }

  // No room for the board: the whole robot, easing in a touch.
  private plainLens(p: { x: number; y: number; z: number }, s: PortraitShot) {
    const u = s.reduced ? 0.5 : Math.min(1, this.t / Math.max(0.1, s.sec));
    const e = 1 - (1 - u) * (1 - u);
    const y = p.y + (FEET_Y + this.top + HEADROOM) / 2;
    const d = this.dir(this.yaw + (0.5 - e) * 0.2, -0.06);
    const dist = this.dist * (1.06 - 0.06 * e);
    const cam = this.camera;
    this.setFov(PLAIN_FOV);
    this.tmp.set(p.x, y, p.z);
    cam.position.set(p.x + d.x * dist, y + d.y * dist, p.z + d.z * dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.tmp);
    const k = PLAIN_SIDE * Math.max(0, Math.min(1, (cam.aspect - 0.9) / 0.6));
    cam.rotateY(Math.atan(k * Math.tan((PLAIN_FOV * Math.PI) / 360) * cam.aspect));
    cam.updateMatrixWorld();
  }

  // Hat to belt, `y` window heights below where they belong, `k` a touch further back.
  private fullLens(y: number, k: number) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const unit = Math.min(h / 810, w / 1440); // as on the page (kit/tokens.css)
    const span = Math.min(FULL_TALL, Math.max(FULL_SPAN, (this.top - 0.9) * 1.03)) * (h / 810 / unit);
    const eye = this.top + 0.02 - (this.top - 1.62) * 0.35 - HERO.low;
    this.portraitLens(w / h, span * k, this.top + 0.03 * k, eye);
    const v = this.cam;
    v.setViewOffset(w, h, -FULL_SIDE * unit, (v.userData.shift as number) * h - y * h, w, h);
  }

  // The lens at `eye`, level; the picture is `span` metres tall and starts at `top`.
  private portraitLens(aspect: number, span: number, top: number, eye: number) {
    const cam = this.cam;
    cam.aspect = aspect;
    cam.position.set(0, eye, span / 2 / Math.tan((FULL_FOV * Math.PI) / 360));
    cam.rotation.set(0, 0, 0);
    cam.userData.shift = -(top - span / 2 - eye) / span; // the picture moves, the lens stays level
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private setFov(fov: number) {
    const cam = this.camera;
    if (Math.abs(cam.fov - fov) < 1e-3) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  private dir(yaw: number, y: number): Vec3 {
    return { x: Math.sin(yaw), y, z: Math.cos(yaw) };
  }

  // Key from over the lens's left shoulder, rim from behind on the right. The room
  // they mirror turns with the lens as well: which plate catches a lamp must not
  // depend on where on the map they stood.
  private aimLights(cam: THREE.Camera) {
    const m = cam.matrixWorld;
    const right = this.tmp.setFromMatrixColumn(m, 0).clone();
    const back = this.tmp.setFromMatrixColumn(m, 2).clone();
    this.scene.environmentRotation.set(0, Math.atan2(back.x, back.z) + ROOM_TURN, 0);
    const t = this.aim.set(this.pose.x, this.pose.y + 1, this.pose.z);
    this.key.target.position.copy(t);
    this.rim.target.position.copy(t);
    this.key.position.copy(t).addScaledVector(right, -3.2).addScaledVector(back, 5).add(this.tmp.set(0, 4.6, 0));
    this.rim.position.copy(t).addScaledVector(right, 4).addScaledVector(back, -4.5).add(this.tmp.set(0, 3.2, 0));
  }

  // Everything that decides a material's program is copied from the world.
  private syncLights() {
    const w = this.world;
    this.scene.environment = w.environment;
    this.scene.environmentIntensity = Math.max(0.55, w.environmentIntensity);
    const l = getArenaLighting(w);
    if (!l) return;
    const on = l.sun.castShadow;
    if (this.key.castShadow !== on) {
      this.key.castShadow = on;
      const c = this.key.shadow.camera;
      c.left = c.bottom = -2.2;
      c.right = c.top = 2.2;
      c.near = 1;
      c.far = 16;
      c.updateProjectionMatrix();
      this.key.shadow.mapSize.set(1024, 1024);
      this.key.shadow.bias = l.sun.shadow.bias;
      this.key.shadow.normalBias = 0.02;
    }
  }

  // Before the world is drawn. True = this frame is ours alone (see `full` above).
  takeFrame(renderer: THREE.WebGLRenderer, composed: boolean): boolean {
    const s = this.shot;
    if (s?.kind === 'killcam') {
      // (Its picture may land while the board is still coming up.)
      if (this.spot && this.t < 0.35 && !this.board.pictured) this.board.show(this.spot, s.card());
      if (this.spot) this.board.update(this.t, s.sec - this.t, composed, renderer.toneMappingExposure, s.reduced);
    } else if (s) {
      if (this.down) {
        this.alone = this.wasAlone = true;
        large(() => this.solo_.toCanvas(renderer, this.scene, this.cam, composed, 0.3));
      } else if (this.wasAlone) {
        // The next picture comes down over the one before: that one's robot is gone.
        this.alone = true;
        this.solo_.empty(renderer);
      } // else the canvas keeps its last picture until it is covered
      return true;
    }
    if (this.wasAlone) this.solo_.rest();
    this.wasAlone = false;
    return false;
  }

  render(renderer: THREE.WebGLRenderer) {
    if (!this.shot) return;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    large(() => {
      if (renderer.getRenderTarget()) this.solo_.intoPicture(renderer, this.scene, this.camera, ...this.columns());
      else {
        renderer.clearDepth();
        renderer.render(this.scene, this.camera);
      }
    });
    renderer.autoClear = auto;
  }

  // The part of the picture's width the robot can reach (without a board: all of
  // it, the shade behind them is drawn too).
  private columns(): [number, number] {
    if (this.shade.visible) return [0, 1];
    const { camera, pose } = this;
    let [a, b] = [1, 0];
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const u = (this.tmp.set(pose.x + x * REACH, pose.y + 1, pose.z + z * REACH).project(camera).x + 1) / 2;
      a = Math.min(a, u);
      b = Math.max(b, u);
    }
    return [Math.max(0, a), Math.min(1, b)];
  }

  // A small picture of somebody (not of who is on the stage right now). It borrows
  // the canvas: only right before that is drawn over.
  picture(renderer: THREE.WebGLRenderer, body: RemotePlayer, kind: PictureKind, composed: boolean): HTMLCanvasElement {
    const [w, h] = PICTURE[kind];
    const on = this.shot?.actor.group ?? null;
    const [shade, blob] = [this.shade.visible, this.blob.visible];
    if (on) this.scene.remove(on);
    this.shade.visible = this.blob.visible = false;
    this.syncLights();
    this.scene.add(body.group);
    body.setPlateSuppressed(true);
    if (kind === 'bust' && body.body) void wearCloseHands(body.body, true); // (made before: game.ts playerCard)
    body.setCloseUp(kind === 'bust');
    if (kind === 'bust') body.setHero(HERO.still);
    const at = { x: 0, y: 0, z: 0, yaw: Math.PI + (kind === 'head' ? 0.3 : HERO.turn), pitch: 0, visible: true };
    for (let i = 0; i < 24; i++) body.snap(at, 1 / 30);
    const was = { ...this.pose };
    this.pose.x = this.pose.y = this.pose.z = 0;
    const top = Math.min(TALLEST, Math.max(BARE_TOP, body.headTopY()));
    const span = kind === 'head' ? Math.min(1.1, Math.max(0.56, top - 1.36)) : Math.min(FULL_TALL, Math.max(FULL_SPAN * 1.04, top - 0.82));
    this.portraitLens(w / h, span, top + 0.02, kind === 'head' ? 1.66 : 1.66 - HERO.low);
    // (their front elbow reaches further out than the muzzle)
    this.cam.setViewOffset(w, h, kind === 'head' ? 0 : -16, (this.cam.userData.shift as number) * h, w, h);
    this.aimLights(this.cam);
    this.scene.updateMatrixWorld(true);
    const exposure = renderer.toneMappingExposure;
    renderer.toneMappingExposure = this.exposure;
    const made = large(() => this.solo_.toPicture(renderer, this.scene, this.cam, composed, w, h));
    renderer.toneMappingExposure = exposure;
    body.setPlateSuppressed(false);
    body.body?.fingers?.off();
    body.setCloseUp(false);
    body.setHero(null);
    this.scene.remove(body.group);
    if (on) this.scene.add(on);
    this.shade.visible = shade;
    this.blob.visible = blob;
    Object.assign(this.pose, was);
    return made;
  }

  dispose() {
    this.end();
    this.effects.dispose(this.scene);
    this.board.dispose();
    this.solo_.dispose();
    this.shade.geometry.dispose();
    this.shadeMat.dispose();
    this.blob.geometry.dispose();
    (this.blob.material as THREE.Material).dispose();
    this.key.shadow.map?.dispose();
    this.scene.environment = null;
    this.scene.clear();
  }
}
