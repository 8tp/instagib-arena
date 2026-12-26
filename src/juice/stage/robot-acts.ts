// What your robot does in the menu when something happens to it: a thing lands
// on it, it shows what it just put on, it looks at your pointer. Added on top of
// the game's own animation, so it works on every robot body.
// Call step() between the animator's update and the gear's.
import * as THREE from 'three';
import type { Character } from '../../game/character/character';
import { B } from '../../game/character/rig';
import type { LockerPart } from './parts';
import { level } from '../level';
import { sound } from '../sound';
import { clamp01, Spring } from '../spring';

type Host = { ch: Character; group: THREE.Object3D; taunt: (id: string) => void; readonly taunting: boolean };

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const V = new THREE.Vector3();
const FALL = 0.15; // s a thing takes to land
const GEAR = { hat: [0, 0.5, 0], face: [0, 0.05, -0.45], back: [0, 0.12, 0.5] } as const;
type Gear = keyof typeof GEAR;

export class RobotActs {
  private readonly body = new Spring(1, 4.4, 0.36); // height; the width makes up for it
  private readonly turn = new Spring(0, 2.6, 0.75); // on top of how it stands
  private readonly yaw = new Spring(0, 3, 0.85);
  private readonly pitch = new Spring(0, 3, 0.85);
  private readonly eyes = new THREE.Vector3(); // what it looks at, world
  private looking = 0; // s left
  private up = 0; // s left looking up at what is on its head
  private queue: { t: number; fn: () => void }[] = [];
  private falling: { part: Gear; t: number; on: THREE.Object3D; at: THREE.Vector3 } | null = null;

  // False where the robot is a still picture: things are simply on it.
  live = true;

  constructor(private readonly host: Host) {}

  private get calm(): boolean {
    return !this.live || level() === 'off';
  }

  private after(s: number, fn: () => void): void {
    this.queue.push({ t: s, fn });
  }
  // A push down; negative stretches.
  hit(v = 1): void {
    if (!this.calm) this.body.v -= 2.4 * v;
  }

  // Tried on: the thing comes down on it. Call after the new look is worn.
  land(part: LockerPart): void {
    if (this.calm) return;
    this.settle();
    if (part === 'hat' || part === 'face' || part === 'back') {
      let on: THREE.Object3D | undefined;
      this.host.ch.root.traverse((o) => {
        if (o.name === `gear.${part}`) on = o;
      });
      if (!on) return this.hit(-0.5); // taken off: a weight less
      this.falling = { part: part as Gear, t: 0, on, at: (on as THREE.Object3D).position.clone() };
      this.fall(0);
    } else if (part === 'body') {
      this.body.x = 0.55;
      this.body.v = 0;
    } else if (part === 'dye' || part === 'finish') this.hit(0.5);
  }

  // Equipped: it shows it. By kind, never longer than about a second, and the
  // next one may come any time.
  react(part: LockerPart): void {
    const off = this.calm;
    sound(part === 'hat' || part === 'face' || part === 'back' ? 'equipHat' : part === 'finish' || part === 'beam' ? 'equipGun' : 'equipName');
    if (off) return;
    this.queue.length = 0;
    this.turn.to = 0;
    switch (part) {
      case 'hat': // settles it with a nod, then tries to see it
        this.hit(1.2);
        this.pitch.v -= 7;
        this.after(0.22, () => (this.up = 0.7));
        break;
      case 'face': // shakes it straight
        this.yaw.v += 10;
        this.after(0.2, () => (this.yaw.v -= 17));
        break;
      case 'back': // turns to show it
        this.turn.to = 2.5;
        this.after(0.95, () => (this.turn.to = 0));
        break;
      case 'finish':
        this.host.taunt('emote.railspin');
        break;
      case 'dye':
      case 'body': // once around
        this.hit(-0.8);
        this.turn.x -= Math.PI * 2;
        this.turn.v = 9;
        break;
      case 'emote':
      case 'spawn':
      case 'finisher':
      case 'beam':
        break; // the stage plays the thing itself
      default: // name, title, card: over its head
        this.hit(0.4);
        this.up = 0.8;
    }
  }

  // Turned to one side for a moment.
  face(yaw: number, seconds: number): void {
    if (this.calm) return;
    this.queue.length = 0;
    this.turn.to = yaw;
    this.after(seconds, () => (this.turn.to = 0));
  }

  // Eyes on a point for a moment (world).
  watch(p: THREE.Vector3, seconds = 1.6): void {
    this.eyes.copy(p);
    this.looking = seconds;
  }

  private fall(dt: number): void {
    const f = this.falling;
    if (!f) return;
    f.t += dt;
    const k = clamp01(f.t / FALL);
    const left = 1 - k * k; // falls
    const [x, y, z] = GEAR[f.part];
    f.on.position.set(f.at.x + x * left, f.at.y + y * left, f.at.z + z * left);
    if (k < 1) return;
    this.falling = null;
    this.hit(f.part === 'hat' ? 1.5 : 0.8);
    sound('equipHat');
  }
  private settle(): void {
    if (this.falling) this.falling.on.position.copy(this.falling.at);
    this.falling = null;
  }

  // Something moves here, so a picture that isn't running should be drawn again.
  get busy(): boolean {
    return !!this.falling || this.queue.length > 0 || !this.body.still || !this.turn.still;
  }

  step(dt: number): void {
    if (this.queue.length) {
      const due = this.queue.filter((q) => (q.t -= dt) <= 0);
      if (due.length) this.queue = this.queue.filter((q) => q.t > 0);
      for (const q of due) q.fn();
    }
    this.fall(dt);
    const { ch, group } = this.host;
    const b = Math.max(0.5, Math.min(1.4, this.body.step(dt)));
    const w = 1 / Math.sqrt(b);
    ch.root.scale.set(w, b, w);
    ch.root.rotation.y = this.turn.step(dt);

    this.looking -= dt;
    this.up -= dt;
    if (this.up > 0) {
      this.yaw.to = 0;
      this.pitch.to = 0.6;
    } else if (this.looking > 0) {
      ch.rig.modelPos(B.head, V);
      ch.root.updateWorldMatrix(true, false);
      V.applyMatrix4(ch.root.matrixWorld);
      const dx = this.eyes.x - V.x;
      const dz = this.eyes.z - V.z;
      const yaw = wrap(Math.atan2(-dx, -dz) - group.rotation.y - ch.root.rotation.y);
      this.yaw.to = Math.max(-0.85, Math.min(0.85, yaw));
      this.pitch.to = Math.max(-0.4, Math.min(0.5, Math.atan2(this.eyes.y - V.y, Math.hypot(dx, dz))));
    } else this.yaw.to = this.pitch.to = 0;
    const y = this.yaw.step(dt);
    const p = this.pitch.step(dt);
    // A taunt moves the head itself.
    if (this.host.taunting || (Math.abs(y) < 0.004 && Math.abs(p) < 0.004)) return;
    const { rig } = ch;
    rig.pose.preEuler(B.neck, p * 0.3, y * 0.35, 0);
    rig.pose.preEuler(B.head, p * 0.7, y * 0.65, 0);
    rig.solveFK(B.neck);
    rig.writeBones();
  }
}
