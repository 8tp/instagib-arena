// Something is sold at the market, seen by everybody near: "Sold!" over the car, the thing flies
// to whoever bought it, coins fly to the seller. Each of the two only if they are here. Honk and
// stamp are a sound (`carSold`, sfx/case-at.ts). Fetched with the first sale.
import * as THREE from 'three';
import { Spring } from '../../juice/spring';
import { instLook } from '../../economy/display';
import type { RobotLook } from '../../screens/look';
import type { Vec3 } from '../types';
import { board, Flyer, GOLD, write } from './battle-show';
import { shaded } from './corner-fx';
import type { HubSpot } from './places';
import type { HubSold } from './protocol';

export type SoldHost = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  low: boolean;
  calm(): boolean; // reduced effects: nothing flies
  feet(id: string): Vec3 | null; // of somebody, as drawn; null: not here
  name(id: string): string;
  look(): RobotLook; // who wears it on the picture
};

const FAR = 40; // m
const MOST = 3; // at a time; one more, and the oldest is over
export const SOLD = { up: 0.6, fly: 0.9, coins: 0.45, each: 0.045, word: 2.5, got: 1.5, sec: 3.6 } as const; // s
const COINS = { default: 12, low: 6 };
const TRUNK = 1.6; // m from whoever looks at the car to the things in it
const [M, Q, S, P, E] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Euler()];

// Where coin `n` is on its way, 0 to 1; null: not yet, or there.
export function coinWay(n: number, t: number): number | null {
  const u = (t - SOLD.coins - n * SOLD.each) / SOLD.fly;
  return u > 0 && u < 1 ? u : null;
}

class Sale {
  readonly at: THREE.Vector3;
  t = 0;
  private readonly fly: Flyer;
  private readonly word = board(9);
  private readonly got = board(9);
  private readonly pop = new Spring(0.2, 3, 0.45, 1);
  private readonly to = new THREE.Vector3();

  constructor(private readonly host: SoldHost, group: THREE.Group, spot: HubSpot, private readonly m: HubSold, readonly seller: string | null) {
    const { x, z, yaw } = spot;
    this.at = new THREE.Vector3(x + Math.sin(yaw) * TRUNK, 1.35, z + Math.cos(yaw) * TRUNK);
    this.fly = new Flyer(group, { look: instLook(m.thing.item), quality: m.thing.item.quality, tier: m.thing.tier, value: m.thing.price }, m.to ? host.name(m.to) : 'Name', host.look());
    this.fly.put(this.at);
    this.fly.grow();
    this.word.material.map = write('Sold!', GOLD);
    if (m.got) this.got.material.map = write(`+${m.got.toLocaleString('en-US')}`, GOLD);
    this.got.material.depthTest = false;
    group.add(this.word, this.got);
  }
  // False: it is over.
  update(dt: number, calm: boolean): boolean {
    const { camera } = this.host, was = this.t;
    this.t += dt;
    const buyer = this.m.to ? this.host.feet(this.m.to) : null;
    if (was < SOLD.up && this.t >= SOLD.up) this.fly.go(SOLD.fly, buyer && !calm ? 1.3 : 0);
    const off = this.t >= SOLD.up;
    this.to.copy(this.at).y += 0.55;
    if (off && !calm) {
      if (buyer) this.to.set(buyer.x, buyer.y + 1, buyer.z);
      else this.to.y += 1.6; // the buyer is elsewhere: up and gone
    }
    this.fly.update(dt, this.to, off ? 0 : 1, camera, 1);
    this.sign(this.word, this.at.x, 3.25, this.at.z, 1.9 * (calm ? 1 : this.pop.step(dt)) * Math.min(1, Math.max(0, SOLD.word - this.t) * 6));
    if (this.m.got && this.t > SOLD.got) { // (only you know): before your eyes, wherever you look
      const { x, y, z } = P.set(0, -0.23, -1.6).applyQuaternion(camera.quaternion).add(camera.position);
      this.sign(this.got, x, y, z, 0.62 * Math.min(1, (this.t - SOLD.got) * 6, (SOLD.sec - this.t) * 6));
    }
    return this.t < SOLD.sec;
  }
  private sign(m: THREE.Mesh, x: number, y: number, z: number, w: number): void {
    m.visible = w > 0.01;
    m.position.set(x, y, z);
    m.scale.set(w, (w * 96) / 256, 1);
    m.quaternion.copy(this.host.camera.quaternion);
  }
  dispose(): void {
    this.fly.dispose();
    for (const m of [this.word, this.got]) {
      m.removeFromParent();
      m.material.map?.dispose();
      m.material.dispose();
    }
  }
}

export class SoldShow {
  readonly group = new THREE.Group();
  private readonly sales: Sale[] = [];
  private readonly coins: THREE.InstancedMesh;
  private readonly each: number;

  constructor(private readonly host: SoldHost) {
    this.each = host.low ? COINS.low : COINS.default;
    this.coins = new THREE.InstancedMesh(shaded(new THREE.CylinderGeometry(0.075, 0.075, 0.024, 10), 0.6), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0xffc02e).multiplyScalar(1.25) }), this.each * MOST);
    this.coins.count = 0;
    this.coins.frustumCulled = false;
    this.group.add(this.coins);
    host.scene.add(this.group);
  }
  // `seller`: whose car it is, if they are here.
  sold(m: HubSold, spot: HubSpot, seller: string | null): void {
    const eye = this.host.camera.position;
    if (Math.hypot(eye.x - spot.x, eye.y - 1.4, eye.z - spot.z) > FAR) return;
    // One word at a car, and not more than a few at all.
    const old = this.sales.findIndex((s) => s.at.distanceTo(new THREE.Vector3(spot.x, 1.35, spot.z)) < TRUNK + 0.1);
    if (old >= 0) this.sales.splice(old, 1)[0].dispose();
    else if (this.sales.length >= MOST) this.sales.shift()!.dispose();
    this.sales.push(new Sale(this.host, this.group, spot, m, seller));
  }
  update(dt: number): void {
    const calm = this.host.calm();
    let n = 0;
    for (const s of [...this.sales]) {
      if (!s.update(dt, calm)) {
        s.dispose();
        this.sales.splice(this.sales.indexOf(s), 1);
        continue;
      }
      const to = !calm && s.seller ? this.host.feet(s.seller) : null;
      if (to) for (let i = 0; i < this.each; i++) {
        const u = coinWay(i, s.t);
        if (u === null) continue;
        const side = ((i * 7) % 5) / 5 - 0.4;
        S.set(s.at.x + (to.x - s.at.x) * u + side * Math.sin(u * Math.PI) * 0.7, s.at.y + (to.y + 1 - s.at.y) * u + Math.sin(u * Math.PI) * (1.1 + side), s.at.z + (to.z - s.at.z) * u);
        Q.setFromEuler(E.set(i + s.t * 9, i * 2, s.t * 5));
        this.coins.setMatrixAt(n++, M.compose(S, Q, ONE));
      }
    }
    this.coins.count = n;
    this.coins.visible = n > 0;
    this.coins.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    for (const s of this.sales.splice(0)) s.dispose();
    this.coins.geometry.dispose();
    (this.coins.material as THREE.Material).dispose();
    this.coins.dispose();
    this.group.removeFromParent();
  }
}
const ONE = new THREE.Vector3(1.3, 1.3, 1.3);
