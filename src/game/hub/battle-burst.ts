// What a case of the battle gives off when it bursts, in the color of what was in it: light on
// the ground, and sparks. The light comes in a tenth of a second and goes slowly, so nothing
// flashes; the sparks are those of the scene's pool, so nothing is made or compiled for them.
import * as THREE from 'three';
import { across, rnd, some, thrown, UP, WHITE } from '../fx/cuts';
import { getFxContext, glowTexture } from '../fx-pool';

const PLANE = new THREE.PlaneGeometry(1, 1);
const FLOOR = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
PLANE.userData.shared = FLOOR.userData.shared = true;
const OVER = 0.07; // m: over the marks on the lot (ground.ts)
const COMES = 14; // per second
const GOES = 3.5;

// On the ground, and round the thing itself (not on the lowest graphics).
export class CaseLight {
  private readonly ground = this.glow(FLOOR);
  private readonly air = this.glow(PLANE);
  private readonly color = new THREE.Color();
  private k = 0;
  private to = 0;
  private size = 1;

  constructor(private readonly parent: THREE.Object3D, private readonly low: boolean) {
    parent.add(this.ground, this.air);
  }
  private glow(shape: THREE.PlaneGeometry): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.renderOrder = 3; // under the star
    m.visible = false;
    return m;
  }
  show(color: string, rank: number, more: number): void {
    this.color.set(color);
    this.to = (0.4 + rank * 0.1) * more;
    this.size = (2 + rank * 0.35) * Math.sqrt(more);
  }
  hide(): void {
    this.to = 0;
  }
  // `at`: on the ground; `up`: m over it.
  update(dt: number, at: THREE.Vector3, up: number, camera: THREE.Camera): void {
    this.k += (this.to - this.k) * (1 - Math.exp(-(this.to > this.k ? COMES : GOES) * dt));
    const { ground, air } = this;
    ground.visible = this.k > 0.01;
    air.visible = ground.visible && !this.low;
    if (!ground.visible) return;
    ground.position.copy(at).y += OVER;
    ground.scale.setScalar(this.size * 1.3);
    ground.material.color.copy(this.color).multiplyScalar(this.k * 1.3);
    air.position.copy(at).y += up;
    air.quaternion.copy(camera.quaternion);
    air.translateZ(-0.6);
    air.scale.setScalar(Math.min(this.size * 1.4, up * 2.6)); // it has faded out where it meets the ground
    air.material.color.copy(this.color).multiplyScalar(this.k * 0.8);
  }
  dispose(): void {
    for (const m of [this.ground, this.air]) {
      this.parent.remove(m);
      m.material.dispose();
    }
  }
}

const tint = new THREE.Color(), pale = new THREE.Color();
// Upwards and all round, more of them and faster for the rare ones.
export function throwSparks(scene: THREE.Scene, at: THREE.Vector3, floor: number, color: string, rank: number, more: number): void {
  const ctx = getFxContext(scene);
  tint.set(color);
  pale.copy(tint).lerp(WHITE, 0.6);
  across(UP);
  for (let i = some((9 + rank * 8) * more, 3); i > 0; i--) {
    const p = thrown(ctx, 'dart', at.x, at.y, at.z, UP, 0.85, (2.6 + rnd() * 4) * (1 + rank * 0.06));
    if (!p) return;
    p.align = true;
    p.setScale(0.06, 0.06, 0.32 * (0.6 + rnd() * 0.8));
    p.gravity = 7;
    p.drag = 1.4;
    p.floor = floor;
    p.life = 0.5 + rnd() * (0.4 + rank * 0.08);
    p.scaleFade = true;
    const c = i % 3 ? tint : pale;
    p.setRGB(c.r * 1.3, c.g * 1.3, c.b * 1.3);
  }
}
