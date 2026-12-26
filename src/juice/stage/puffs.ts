// Dust as small solid balls that swell and shrink: what leaves the ground when
// something heavy comes down. Same material language as the street.
import * as THREE from 'three';

const N = 48;

export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private readonly d = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 1, dur: 1, r: 0.1, spin: 0 }));
  private readonly o = new THREE.Object3D();
  private next = 0;
  private live = 0;

  constructor(
    private readonly scene: THREE.Object3D,
    color = '#cbb4ad',
  ) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }), N);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, this.o.matrix);
    scene.add(this.mesh);
  }

  // A ring of `n` puffs along the ground, `w` metres across.
  ring(at: THREE.Vector3, n: number, w: number, power = 1): void {
    for (let k = 0; k < n; k++) {
      const p = this.d[this.next];
      this.next = (this.next + 1) % N;
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.5;
      const s = (0.9 + Math.random() * 0.9) * power;
      p.x = at.x + Math.cos(a) * w * 0.5;
      p.y = at.y + 0.04;
      p.z = at.z + Math.sin(a) * w * 0.5;
      p.vx = Math.cos(a) * s * 1.5;
      p.vz = Math.sin(a) * s * 1.5;
      p.vy = 0.35 + Math.random() * 0.7 * power;
      p.r = (0.035 + Math.random() * 0.045) * (0.6 + 0.4 * power);
      p.t = 0;
      p.dur = 0.45 + Math.random() * 0.3;
      p.spin = Math.random() * 6;
    }
    this.mesh.visible = true;
    this.live = 1;
  }

  update(dt: number): void {
    if (!this.live) return;
    this.live = 0;
    const f = Math.exp(-4.5 * dt);
    this.d.forEach((p, i) => {
      if (p.t >= p.dur) return;
      p.t += dt;
      p.vx *= f;
      p.vy *= f;
      p.vz *= f;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = Math.min(1, p.t / p.dur);
      this.o.position.set(p.x, p.y, p.z);
      this.o.rotation.set(p.spin + k, p.spin, 0);
      this.o.scale.setScalar(k >= 1 ? 0 : p.r * Math.min(1, k * 6) * (1 - k * k) * 1.6);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
      if (k < 1) this.live++;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!this.live) this.mesh.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
