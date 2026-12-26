import * as THREE from 'three';
import type { Character } from './character';

// The hat of a robot that was just railed: it comes off, turns over in the air, bounces
// and rolls away on its brim. It is the hat the robot wore, moved from its head to the
// ground it stands on until the robot is whole again.

const R = 0.17; // m: about how large a hat is
const G = 17;
const up = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();
const q = new THREE.Quaternion();
const part = new THREE.Quaternion();
const m = new THREE.Matrix4();
const s = new THREE.Vector3();
const y = new THREE.Vector3();

export class FlyingHat {
  private on = false;
  private home: THREE.Object3D | null = null;
  private readonly rest = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly turn = new THREE.Vector3();
  private floor: number | null = null;
  private hidden: THREE.Object3D[] = [];

  constructor(private readonly ch: Character) {}

  // Off with it. The bones are in the space of the robot's parent already (gibs.ts).
  start(floor: number | null, vx: number, vy: number, vz: number) {
    const socket = this.ch.sockets.headTop;
    if (!socket.visible || !socket.children.some((c) => c.name === 'gear.hat' && c.visible) || !socket.parent) {
      this.ch.showHat(false);
      return;
    }
    // An unusual's cloud stays behind (its points don't turn with the hat).
    this.hidden = socket.children.filter((c) => c.name !== 'gear.hat' && c.visible);
    for (const c of this.hidden) c.visible = false;
    this.home = socket.parent;
    this.ch.loseHat(true);
    this.rest.copy(socket.position);
    socket.updateMatrix();
    m.multiplyMatrices(this.home.matrix, socket.matrix).decompose(this.pos, q, s);
    this.ch.root.add(socket);
    socket.position.copy(this.pos);
    socket.quaternion.copy(q);
    this.vel.set(vx + (Math.random() - 0.5) * 1.4, vy, vz + (Math.random() - 0.5) * 1.4);
    // It turns over backwards, and a little like a plate.
    axis.set(vz, 0, -vx);
    if (axis.lengthSq() < 0.1) axis.set(1, 0, 0);
    this.turn.copy(axis.normalize().multiplyScalar(-(7 + Math.random() * 5))).addScaledVector(up, (Math.random() - 0.5) * 9);
    this.floor = floor;
    this.on = true;
  }

  step(dt: number, t: number, hold: number, end: number) {
    if (!this.on || dt <= 0 || t < hold) return;
    const socket = this.ch.sockets.headTop;
    const { pos, vel, turn } = this;
    vel.y -= G * dt;
    vel.multiplyScalar(Math.exp(-0.35 * dt));
    pos.addScaledVector(vel, dt);
    let lean = 0;
    if (this.floor !== null) {
      // On its brim it stands higher than lying flat.
      const flat = Math.abs(y.copy(up).applyQuaternion(socket.quaternion).y);
      const h = 0.02 + R * Math.sqrt(Math.max(0, 1 - flat * flat));
      if (pos.y < this.floor + h) {
        pos.y = this.floor + h;
        if (vel.y < 0) vel.y = vel.y < -1.2 ? -vel.y * 0.42 : 0;
        const sp = Math.hypot(vel.x, vel.z);
        const slow = Math.exp(-1.5 * dt);
        vel.x *= slow; vel.z *= slow;
        if (sp > 0.5) turn.set(vel.z, 0, -vel.x).multiplyScalar(1 / R); // rolling
        else {
          turn.multiplyScalar(Math.exp(-9 * dt));
          lean = 1 - Math.exp(-7 * dt); // and falls over onto its flat side
        }
      }
    }
    const w = turn.length();
    if (w > 1e-3) socket.quaternion.premultiply(q.setFromAxisAngle(axis.copy(turn).multiplyScalar(1 / w), w * dt));
    if (lean) {
      y.copy(up).applyQuaternion(socket.quaternion);
      q.setFromUnitVectors(y, y.y >= 0 ? up : axis.set(0, -1, 0));
      socket.quaternion.premultiply(part.identity().slerp(q, lean));
    }
    socket.position.copy(pos);
    socket.scale.setScalar(Math.max(0.001, Math.min(1, (end - t) / 0.22)));
  }

  stop() {
    if (!this.on || !this.home) return;
    this.on = false;
    const socket = this.ch.sockets.headTop;
    this.home.add(socket);
    socket.position.copy(this.rest);
    socket.quaternion.identity();
    socket.scale.setScalar(1);
    for (const c of this.hidden) c.visible = true;
    this.hidden.length = 0;
    this.home = null;
    this.ch.loseHat(false);
  }
}
