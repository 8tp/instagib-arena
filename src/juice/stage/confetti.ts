// Paper squares thrown into the scene once: up out of a point, tumbling down,
// gone when they reach the ground. One draw call, a fixed pool.
import * as THREE from 'three';

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly r: Float32Array;
  private readonly life: Float32Array; // < 0 waiting, > 0 seconds left
  private readonly m = new THREE.Object3D();
  private next = 0;
  private alive = 0;

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly n: number,
    private readonly floor = 0,
  ) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.075), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.r = new Float32Array(n * 4);
    this.life = new Float32Array(n);
    this.m.scale.setScalar(0);
    this.m.updateMatrix();
    const c = new THREE.Color('#fff');
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.m.matrix);
      this.mesh.setColorAt(i, c);
    }
    scene.add(this.mesh);
  }

  // `count` pieces from `at` (give or take `room` metres), mostly along `dir` (m/s).
  throw(at: THREE.Vector3, dir: THREE.Vector3, count: number, colors: readonly string[], spread = 1.6, room = 0): void {
    const c = new THREE.Color();
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const s = 0.55 + Math.random() * 0.75;
      const off = () => (room ? (Math.random() - 0.5) * room : 0);
      this.p.set([at.x + off(), at.y + off() * 1.6, at.z + off()], i * 3);
      this.v.set([dir.x * s + (Math.random() - 0.5) * spread, dir.y * s + (Math.random() - 0.3) * spread, dir.z * s + (Math.random() - 0.5) * spread], i * 3);
      this.r.set([Math.random() * 6, Math.random() * 6, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9], i * 4);
      if (this.life[i] <= 0) this.alive++;
      this.life[i] = 5 + Math.random() * 2;
      this.mesh.setColorAt(i, c.set(colors[(Math.random() * colors.length) | 0]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
  }

  get busy(): boolean {
    return this.alive > 0;
  }

  update(dt: number): void {
    if (!this.alive) return;
    const drag = Math.exp(-2.1 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const a = i * 3;
      const q = i * 4;
      this.life[i] -= dt;
      this.v[a] *= drag;
      this.v[a + 2] *= drag;
      this.v[a + 1] = this.v[a + 1] * drag - 3.1 * dt; // paper: falls slowly
      const t = this.life[i];
      this.p[a] += (this.v[a] + Math.sin(t * 3.1 + i) * 0.22) * dt;
      this.p[a + 1] += this.v[a + 1] * dt;
      this.p[a + 2] += this.v[a + 2] * dt;
      this.r[q] += this.r[q + 2] * dt;
      this.r[q + 1] += this.r[q + 3] * dt;
      const gone = this.p[a + 1] < this.floor || t <= 0;
      if (gone) {
        this.life[i] = 0;
        this.alive--;
      }
      this.m.position.set(this.p[a], this.p[a + 1], this.p[a + 2]);
      this.m.rotation.set(this.r[q], this.r[q + 1], 0);
      this.m.scale.setScalar(gone ? 0 : Math.min(1, t * 2));
      this.m.updateMatrix();
      this.mesh.setMatrixAt(i, this.m.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!this.alive) this.mesh.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
