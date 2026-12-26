// Our own robots who live in the Plaza, drawn by the browser alone (plan.ts, habits.ts). They
// know the time, who comes near them and where a case battle is (crowd.ts), nothing else: no gun, no name on any list.
import * as THREE from 'three';
import { BOT_PREFIX } from '../bot-name';
import { evalClip } from '../character/clip';
import { Character } from '../character/character';
import { PoseSpec, SIDE_L, SIDE_R, solvePose } from '../character/pose';
import { B } from '../character/rig';
import { dyeById } from '../dyes';
import { buildProp } from '../emote-props';
import { emoteStance } from '../emotes';
import { fxFlags } from '../fx/fx-settings';
import { Locomotion, type LocoInput } from '../locomotion';
import { BodyGear } from '../look-runtime';
import { NameTag } from '../name-tag';
import type { AABB, Vec3 } from '../types';
import { Crowd, type Show } from './crowd';
import { SunShadow } from './sun-shadow';
import type { Person } from './facing';
import { GREETING, GREETING_SEC, lookRound, type Motion, type Now } from './habits';
import type { Resident } from './plan';

const BLEND_SEC = 0.35; // from one motion to the next
const HEEDS = 4.5; // m: turns its head to whoever is this near …
const GREETS = 3.2; // … and greets them from here
const BORED_SEC = 7; // then it has seen enough of them
const AGAIN_SEC = 40;
const HEAD_YAW = 1.15;
const HEAD_UP = 0.45;
const BESIDE = 3; // m round one that is out of the picture: its shadow may still be in it
const PALM = new THREE.Vector3(0, -0.065, -0.012);
const UPRIGHT = new THREE.Vector3(0.1, 1, 0.12).normalize(); // the broom beside it
const Y = new THREE.Vector3(0, 1, 0);

const smooth = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
const round = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

const hand = new THREE.Vector3();
const other = new THREE.Vector3();
const stick = new THREE.Vector3();
const q = new THREE.Quaternion();

class Body {
  readonly id: string;
  readonly pos = new THREE.Vector3();
  private readonly group = new THREE.Group();
  private readonly ch: Character;
  private readonly gear: BodyGear;
  private readonly tag: NameTag;
  private readonly props: THREE.Object3D[] = [];
  private readonly broom: THREE.Object3D | null = null;
  private readonly loco = new Locomotion();
  private readonly legs = new PoseSpec();
  private readonly was = new PoseSpec();
  private readonly is = new PoseSpec();
  private readonly walk: LocoInput = { dt: 0, vx: 0, vz: 0, speed: 0, vy: 0, grounded: true, yawRate: 0, time: 0 };
  private yaw: number;
  // The motion it is in and the one before, and how far it is over.
  private motion: Motion | null = null;
  private before: Motion | null = null;
  private began = 0;
  private beganBefore = 0;
  private w = 1;
  private sweeps = 0;
  private headYaw = 0;
  private headUp = 0;
  private hello = -Infinity; // when it last greeted somebody
  private company = 0; // s that somebody has been near
  readonly shadow: SunShadow;
  late = 0; // s since it was last drawn anew
  shown = false;

  constructor(private readonly me: Resident, private readonly scene: THREE.Scene, i: number) {
    this.id = `resident-${i}`;
    this.yaw = me.yaw;
    const dye = dyeById(me.looks.dye?.d);
    this.ch = new Character();
    this.ch.wearDye(dye, dye?.a ?? '#c9ced6');
    this.gear = new BodyGear(this.ch.sockets.headTop);
    this.gear.setLooks(me.looks);
    this.tag = new NameTag({ name: BOT_PREFIX + me.name, pointer: dye?.a ?? '#c9ced6' });
    this.group.add(this.ch.root, this.tag.sprite);
    if (me.habit === 'sweep') this.ch.root.add((this.broom = buildProp('broom')));
    if (me.habit === 'tea') {
      const cup = buildProp('teacup');
      cup.position.set(-0.06, -0.06, 0.035);
      cup.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
      const saucer = buildProp('saucer');
      saucer.position.set(0.062, -0.09, -0.01);
      saucer.rotation.set(0, 0, -Math.PI / 2, 'YXZ');
      this.ch.rig.bones[B.handR].add(cup);
      this.ch.rig.bones[B.handL].add(saucer);
      this.props.push(cup, saucer);
    }
    if (this.broom) {
      this.broom.traverse((o) => (o.castShadow = true));
      this.props.push(this.broom);
    }
    this.shadow = new SunShadow(this.ch.root);
  }

  get name(): string {
    return this.me.name;
  }

  // Only where it is, for whoever asks who stands there.
  stand({ pos }: Now): void {
    this.pos.set(pos.x, pos.y, pos.z);
  }

  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    if (!on) return void this.group.removeFromParent(); // (hidden, it would still cost its bones' matrices)
    this.scene.add(this.group);
    this.loco.reset();
    this.motion = this.before = null;
    this.late = 0;
  }

  // `near`: the nearest person's feet; `show`: a battle it looks at. `now`: s, any clock that only goes forward.
  draw(day: Now, now: number, near: Vec3 | null, show: Vec3 | null): void {
    const dt = Math.min(0.25, this.late);
    this.late = 0;
    const first = this.motion === null;
    const dx = first ? 0 : day.pos.x - this.group.position.x;
    const dz = first ? 0 : day.pos.z - this.group.position.z;
    const turned = first ? 0 : round(day.yaw - this.yaw);
    this.group.position.set(day.pos.x, day.pos.y, day.pos.z);
    this.yaw = day.yaw;
    this.ch.root.rotation.y = day.yaw;

    const heed = show ? this.watch(show) : this.heed(day.motion, near, now, dt);
    let motion = day.motion;
    let began = now - day.since;
    if (now - this.hello < GREETING_SEC) {
      motion = GREETING[this.me.habit]();
      began = this.hello;
    }
    if (motion !== this.motion && (this.w >= 1 || first)) {
      this.before = this.motion;
      this.beganBefore = this.began;
      this.motion = motion;
      this.w = first ? 1 : 0;
      this.began = began;
    }
    this.w = Math.min(1, this.w + dt / BLEND_SEC);

    // The legs walk as far as it went.
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    const { walk } = this;
    walk.dt = dt;
    if (dt > 0) {
      walk.vx = (dx * cos - dz * sin) / dt;
      walk.vz = (dx * sin + dz * cos) / dt;
      walk.speed = smooth(walk.speed, Math.hypot(walk.vx, walk.vz), 10, dt);
      walk.yawRate = turned / dt;
    }
    walk.time = now;
    this.legs.reset();
    this.loco.update(walk, this.legs);
    // The arms swing against the legs.
    for (const [side, against] of [[SIDE_L, SIDE_R], [SIDE_R, SIDE_L]] as const) this.legs.hand[side].z += this.legs.foot[against].z * 0.45;

    const [ry, rx] = heed;
    this.headYaw = smooth(this.headYaw, ry, 6, dt);
    this.headUp = smooth(this.headUp, rx, 6, dt);
    this.pose(this.is, this.motion!, now, now - this.began);
    const w = this.w * this.w * (3 - 2 * this.w);
    if (w < 1 && this.before) {
      this.pose(this.was, this.before, now, now - this.beganBefore);
      solvePose(this.ch.rig, this.was, this.is, w);
    } else solvePose(this.ch.rig, this.is);
    this.ch.rig.writeBones();
    if (this.broom) this.sweep(this.broom, first ? 1 : dt);
    this.gear.update(dt);
  }

  private pose(spec: PoseSpec, m: Motion, now: number, since: number): void {
    if (m.legs) spec.copy(this.legs);
    else emoteStance(spec);
    for (const c of m.always) evalClip(c, now, spec);
    if (m.once) evalClip(m.once, since, spec);
    let yaw = this.headYaw;
    let up = this.headUp;
    if (m.look) {
      const [y, u] = lookRound(since);
      yaw += y;
      up += u;
    }
    spec.addR(B.neck, up * 0.35, yaw * 0.4, 0);
    spec.addR(B.head, up * 0.65, yaw * 0.6, 0);
  }

  // Where its head turns for whoever is near, and whether it greets them.
  private heed(m: Motion, near: Vec3 | null, now: number, dt: number): [yaw: number, up: number] {
    const { x, y, z } = this.group.position;
    const far = near ? Math.hypot(near.x - x, near.y - y, near.z - z) : Infinity;
    if (!near || far > HEEDS) {
      this.company = Math.max(0, this.company - dt);
      return [0, 0];
    }
    this.company = Math.min(BORED_SEC + 3, this.company + dt);
    const yaw = round(Math.atan2(x - near.x, z - near.z) - this.yaw);
    if (far < GREETS && now - this.hello > AGAIN_SEC && this.company > 0.3 && this.company < BORED_SEC && Math.abs(yaw) < 1.6 && !m.once) this.hello = now;
    if (this.company > BORED_SEC || Math.abs(yaw) > 2) return [0, 0];
    return [Math.max(-HEAD_YAW, Math.min(HEAD_YAW, yaw)), Math.max(-HEAD_UP, Math.min(HEAD_UP, Math.atan2(near.y - y, Math.max(0.5, far))))];
  }

  private watch(show: Vec3): [yaw: number, up: number] {
    const { x, y, z } = this.group.position;
    const yaw = round(Math.atan2(x - show.x, z - show.z) - this.yaw);
    if (Math.abs(yaw) > 2) return [0, 0];
    return [Math.max(-HEAD_YAW, Math.min(HEAD_YAW, yaw)), Math.max(-HEAD_UP, Math.min(HEAD_UP, Math.atan2(show.y + 1.2 - y - 1.6, Math.hypot(show.x - x, show.z - z))))];
  }

  // The broom runs through both hands while it sweeps, else it stands in the right one.
  // It always reaches the floor: the hands may slip along the stick a little.
  private sweep(broom: THREE.Object3D, dt: number): void {
    const { rig } = this.ch;
    const doing = this.motion?.broom === 'sweep';
    this.sweeps = smooth(this.sweeps, +doing, 9, dt);
    rig.modelPos(B.handR, hand).add(other.copy(PALM).applyQuaternion(rig.modelQuat(B.handR, q)));
    stick.copy(UPRIGHT);
    if (this.sweeps > 0.01) {
      rig.modelPos(B.handL, other).add(broom.position.copy(PALM).applyQuaternion(rig.modelQuat(B.handL, q)));
      other.sub(hand).normalize();
      if (other.y > 0.3) stick.lerp(other, this.sweeps).normalize();
    }
    const lift = 0.05 * (1 - this.sweeps);
    broom.position.copy(hand).addScaledVector(stick, (lift - hand.y) / stick.y);
    broom.quaternion.setFromUnitVectors(Y, stick);
  }

  dispose(): void {
    for (const p of this.props) p.removeFromParent();
    this.group.removeFromParent();
    this.gear.dispose();
    this.tag.dispose();
    this.ch.dispose();
  }
}

const sphere = new THREE.Sphere();
const frustum = new THREE.Frustum();
const seen = new THREE.Matrix4();

export class Residents {
  private readonly all: Body[];
  private readonly list: Person[];
  private readonly crowd: Crowd;
  private tick = 0;

  constructor(scene: THREE.Scene, residents: readonly Resident[]) {
    this.crowd = new Crowd(residents);
    this.all = residents.map((r, i) => new Body(r, scene, i));
    this.list = this.all.map((b) => ({ id: b.id, name: b.name, bot: true, pos: b.pos }));
  }

  // Once a frame, after the camera is placed. `sec`: the clock everybody shares; `now`: this
  // window's own; `people`: everybody's feet, yours too.
  // `aside`: who is left out of the picture, by where they are. `shows`: the case battles.
  update(dt: number, sec: number, now: number, camera: THREE.PerspectiveCamera, people: readonly Vec3[], boxes: readonly AABB[], shows: readonly Show[], aside?: (feet: Vec3) => boolean): void {
    this.tick++;
    this.crowd.step(dt, sec, shows, camera.position, people, boxes);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const [i, b] of this.all.entries()) {
      const day = this.crowd.at(i, sec);
      b.stand(day);
      sphere.center.copy(b.pos);
      sphere.center.y += 1;
      sphere.radius = b.shown ? BESIDE + 0.5 : BESIDE;
      b.show(frustum.intersectsSphere(sphere) && !aside?.(b.pos));
      if (!b.shown) continue;
      b.late += dt;
      // Farther away it moves in fewer, larger steps; on the low tier sooner.
      const away = b.pos.distanceTo(camera.position), far = away * (fxFlags.low ? 2 : 1);
      b.shadow.step(away, dt);
      const every = far < 14 ? 1 : far < 30 ? 2 : 3;
      if (b.late > dt && (this.tick + i) % every) continue;
      let near: Vec3 | null = null;
      let least = Infinity;
      for (const p of people) {
        const d = (p.x - b.pos.x) ** 2 + (p.y - b.pos.y) ** 2 + (p.z - b.pos.z) ** 2;
        if (d < least) {
          least = d;
          near = p;
        }
      }
      b.draw(day, now, near, this.crowd.sees(i, b.pos));
    }
  }

  // For "who am I looking at".
  get people(): readonly Person[] {
    return this.list;
  }

  dispose(): void {
    for (const b of this.all) b.dispose();
  }
}
