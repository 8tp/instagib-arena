// The colour behind the item: a cut-out star in the colour of its rarity. A
// small one for Common, two turning against each other for the rare ones. It
// grows and shrinks; it never flashes.
import * as THREE from 'three';
import { Spring } from '../../juice/spring';

function star(points: number, inner: number): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 ? inner : 1;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(r, 0);
  }
  return new THREE.ShapeGeometry(s);
}

export class ColourBurst {
  readonly group = new THREE.Group();
  private readonly back: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private readonly front: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private readonly size = new Spring(0, 2.6, 0.55);
  private t = 0;
  private two = 0;

  constructor(private readonly scene: THREE.Object3D) {
    const make = (g: THREE.ShapeGeometry, order: number) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false }));
      m.renderOrder = order;
      this.group.add(m);
      return m;
    };
    this.back = make(star(12, 0.62), 4);
    this.front = make(star(9, 0.74), 5);
    this.group.visible = false;
    scene.add(this.group);
  }

  show(color: string, rank: number): void {
    this.front.material.color.set(color).multiplyScalar(0.86);
    this.back.material.color.set(color).multiplyScalar(0.4);
    this.two = rank >= 2 ? 1 : 0;
    this.size.to = 0.5 + rank * 0.035;
    this.size.v = 2;
  }
  hide(): void {
    this.size.to = 0;
  }
  // Before everything that is there: the card the item has just come out of.
  before(on: boolean): void {
    this.front.material.depthTest = this.back.material.depthTest = !on;
  }

  update(dt: number, at: THREE.Vector3, cam: THREE.Camera): void {
    const s = this.size.step(dt);
    this.group.visible = s > 0.01;
    if (!this.group.visible) return;
    this.t += dt;
    this.group.position.copy(at);
    this.group.quaternion.copy(cam.quaternion);
    this.group.translateZ(-0.35);
    this.group.scale.setScalar(s);
    this.front.rotation.z = this.t * 0.35;
    this.back.rotation.z = -this.t * 0.24;
    this.back.scale.setScalar(Math.max(0.001, this.two * 1.32));
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const m of [this.back, this.front]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
