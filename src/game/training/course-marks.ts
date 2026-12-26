// On the course: where it goes next, and the ghost of your best run. Drawn only.

import * as THREE from 'three';
import type { Vec3 } from '../types';
import { COURSE } from './layout';
import type { Ghost } from './session';

const COLOR = 0x1c8a50;

export class CourseMarks {
  private readonly arrow: THREE.Mesh;
  private readonly body: THREE.Group;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mat = new THREE.MeshBasicMaterial({ color: COLOR });
  private readonly pale = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
  private ghost: Ghost | null = null;
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {
    const cone = new THREE.ConeGeometry(0.7, 1.4, 4);
    cone.rotateX(Math.PI);
    this.arrow = new THREE.Mesh(cone, this.mat);
    this.body = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, y: number) => {
      const m = new THREE.Mesh(geo, this.pale);
      m.position.y = y;
      m.userData.shared = true;
      this.body.add(m);
      this.geos.push(geo);
    };
    part(new THREE.BoxGeometry(0.36, 0.34, 0.34), 1.62);
    part(new THREE.BoxGeometry(0.62, 0.62, 0.36), 1.08);
    part(new THREE.BoxGeometry(0.44, 0.74, 0.28), 0.38);
    this.geos.push(cone);
    this.arrow.visible = this.body.visible = false;
    scene.add(this.arrow, this.body);
  }

  start(ghost: Ghost | null) {
    this.stop();
    this.ghost = ghost;
  }
  stop() {
    this.ghost = null;
    this.arrow.visible = this.body.visible = false;
  }

  update(dt: number, gate: number, t: number, me: Vec3) {
    this.time += dt;
    const box = COURSE.gates[gate]?.box ?? COURSE.finish;
    this.arrow.visible = true;
    this.arrow.rotation.y = this.time * 1.6;
    this.arrow.position.set((box.min.x + box.max.x) / 2, box.min.y + 3.6 + Math.sin(this.time * 3) * 0.2, (box.min.z + box.max.z) / 2);
    const g = this.ghost;
    if (!g) return;
    const n = g.xyz.length / 3;
    const f = t / g.step;
    const i = Math.floor(f);
    if (i >= n - 1) {
      this.body.visible = false;
      return;
    }
    const k = f - i;
    const at = (o: number) => g.xyz[i * 3 + o] + (g.xyz[i * 3 + 3 + o] - g.xyz[i * 3 + o]) * k;
    const [x, y, z] = [at(0), at(1), at(2)];
    const dx = g.xyz[i * 3 + 3] - g.xyz[i * 3];
    const dz = g.xyz[i * 3 + 5] - g.xyz[i * 3 + 2];
    if (Math.hypot(dx, dz) > 0.05) this.body.rotation.y = Math.atan2(dx, dz);
    this.body.position.set(x, y, z);
    // Out of the way when it runs right beside you.
    const near = Math.min(1, Math.max(0, (Math.hypot(x - me.x, y - me.y, z - me.z) - 1.5) / 3));
    this.pale.opacity = 0.45 * near;
    this.body.visible = near > 0.02;
  }

  dispose() {
    this.scene.remove(this.arrow, this.body);
    for (const g of this.geos) g.dispose();
    this.mat.dispose();
    this.pale.dispose();
  }
}
