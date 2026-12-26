// The case itself: boards, bands, a lid, a badge, a latch and metal corners, each
// on a bone of its own (crate-shape.ts), so it can rattle, spring open, or be shot
// to pieces. The pieces are thrown with simple physics (gravity, a bounce,
// friction) on whatever clock the caller runs, slow motion included.
import * as THREE from 'three';
import { level } from '../../juice/level';
import { Spring } from '../../juice/spring';
import type { CaseId } from '../../game/items/types';
import { CRATE, crateShape, PAINTS, type CrateShape, type Paint } from './crate-shape';

export { CRATE };
const CREAM = '#fbf0dc';
const GOLD = '#ffbf1f';
export const CRATE_COLOR: Record<CaseId, { body: string; trim: string }> = {
  hat: { body: '#5d3f74', trim: CREAM },
  weapon: { body: '#a34a33', trim: CREAM },
  accessory: { body: '#3f6d8c', trim: CREAM },
  taunt: { body: '#a8506a', trim: CREAM },
  vault: { body: '#33213f', trim: '#ffc71f' },
};
const FRONT: Record<Exclude<Paint, 'body' | 'trim'>, THREE.MeshStandardMaterialParameters> = {
  ink: { color: '#241630', roughness: 0.5, metalness: 0.1 },
  metal: { color: GOLD, roughness: 0.3, metalness: 0.55 },
  deep: { color: '#d98c00', roughness: 0.42, metalness: 0.45 },
  bolt: { color: CREAM, roughness: 0.45 },
};
const UP = 2.5; // the tongue of the latch, sprung open

type Piece = {
  bone: THREE.Bone;
  scale: THREE.Vector3; // as it came off
  v: THREE.Vector3;
  spin: THREE.Vector3;
  drag: number;
  size: number; // half height when it lies down
  rest: boolean;
};

// Rounding all those edges takes a while: made once per page, for every case on it.
export class CrateShapes {
  private made: CrateShape | null = null;
  whole(): CrateShape {
    return (this.made ??= crateShape());
  }
  dispose(): void {
    this.made?.geometry.dispose();
    this.made = null;
  }
}

export class Crate {
  readonly root = new THREE.Group();
  private readonly shell = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly mesh: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;
  private readonly tongue: THREE.Bone;
  private readonly pieces: Piece[] = [];
  private readonly squash = new Spring(1, 4.6, 0.34);
  private readonly tilt = new Spring(0, 7, 0.2);
  private readonly hinge = new Spring(0, 2.6, 0.36);
  private readonly latch = new Spring(0, 5.5, 0.3);
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private glowTo = 0;
  broken = false;
  private fade = 1;
  private fading = false;
  private y = 0;
  private vy = 0;
  private falling = false;
  private onLand: (() => void) | null = null;

  constructor(
    private readonly scene: THREE.Object3D,
    readonly id: CaseId,
    readonly at: THREE.Vector3,
    shapes: CrateShapes,
    o: { shadows?: boolean; scale?: number; yaw?: number } = {},
  ) {
    const { w, h, d } = CRATE;
    const { geometry, pieces } = shapes.whole();
    const paint = (p: Paint) => new THREE.MeshStandardMaterial(p === 'body' || p === 'trim' ? { color: CRATE_COLOR[id][p], roughness: 0.62 } : FRONT[p]);
    this.lid.position.set(0, h, -d / 2);
    this.shell.add(this.lid);
    const bones = pieces.map(({ name, lid, at: home }) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(...home);
      (lid ? this.lid : this.shell).add(bone);
      return bone;
    });
    this.tongue = bones[pieces.findIndex((p) => p.name === 'tongue')];
    this.mesh = new THREE.SkinnedMesh(geometry, PAINTS.map(paint));
    this.mesh.castShadow = this.mesh.receiveShadow = o.shadows ?? true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.7, 0), 1.4); // whole, lid up
    // Every piece's shape is around its own origin, so its bone says all there is.
    this.mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    // Light inside: seen as it opens, and through the gaps as it rattles.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, d - 0.14), new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = h * 0.55;
    this.shell.add(this.glow);
    this.root.add(this.shell, this.mesh);
    this.root.position.copy(at);
    this.root.rotation.y = o.yaw ?? 0;
    this.root.scale.setScalar(o.scale ?? 1);
    scene.add(this.root);
  }

  centre(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.root.position).setY(this.root.position.y + CRATE.h * 0.55 * this.root.scale.y);
  }

  // Falls in from above and lands with weight.
  drop(from: number, landed?: () => void): void {
    this.y = from;
    this.vy = 0;
    this.falling = true;
    this.onLand = landed ?? null;
    this.root.position.y = this.at.y + from;
  }

  // Something inside wants out.
  rattle(power = 1): void {
    this.tilt.v += (Math.random() < 0.5 ? -1 : 1) * 2.6 * power;
    this.squash.v += 1.7 * power;
    this.latch.v += 9 * power;
  }

  // The latch springs open. A moment before it bursts, or the lid goes up.
  unlatch(): void {
    if (level() === 'off') this.latch.snap(UP);
    else {
      this.latch.to = UP;
      this.latch.v += 30;
    }
  }

  open(k = 1): void {
    this.unlatch();
    this.hinge.to = 1.95 * k;
    this.squash.v -= 2.2;
    this.glowTo = 0.9;
  }

  // Shot: everything flies, away from where the beam came from.
  burst(dir: THREE.Vector3, power = 1): void {
    if (this.broken) return;
    this.broken = true;
    this.glow.visible = false;
    this.mesh.frustumCulled = false;
    this.root.updateMatrixWorld(true);
    const mid = this.centre();
    const [yawSin, yawCos] = [Math.sin(this.root.rotation.y), Math.cos(this.root.rotation.y)];
    for (const bone of this.mesh.skeleton.bones) {
      this.scene.attach(bone);
      const out = bone.position.clone().sub(mid);
      out.y += 0.12;
      const l = out.length() || 1;
      const s = (1.6 + Math.random() * 2.6) * power;
      const v = out.multiplyScalar(s / l).addScaledVector(dir, (1.2 + Math.random() * 1.8) * power);
      v.y += (1.8 + Math.random() * 2.4) * power;
      if (v.z > 0) v.z *= 0.25; // not into the camera
      const spin = new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 16);
      // The badge goes off like a coin, before everything else: up, to the side the
      // beam went and out of the way of the boards, where the air holds it.
      const coin = bone.name === 'badge' && level() !== 'off';
      if (coin) {
        const along = dir.x * yawCos - dir.z * yawSin;
        const side = Math.abs(along) > 0.3 ? Math.sign(along) : Math.random() < 0.5 ? -1 : 1;
        v.set(side * 4 * yawCos + 3 * yawSin, 12, 3 * yawCos - side * 4 * yawSin).multiplyScalar(power);
        spin.set(-13, side * 2, 0);
      }
      this.pieces.push({ bone, scale: bone.scale.clone(), v, spin, rest: false, drag: coin ? 5 : 0, size: bone.name === 'corner' || bone.name === 'badge' ? 0.07 : 0.04 });
    }
  }

  hide(): void {
    this.root.visible = false;
  }

  // The rubble shrinks away.
  clear(): void {
    this.fading = true;
  }
  get gone(): boolean {
    return this.fading && this.fade <= 0;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    if (this.falling) {
      this.vy -= 20 * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.falling = false;
        this.squash.v -= 6;
        this.tilt.v += 1.1;
        const f = this.onLand;
        this.onLand = null;
        f?.();
      }
      this.root.position.y = this.at.y + this.y;
    }
    if (this.fading) this.fade = Math.max(0, this.fade - dt * 3.2);
    if (!this.broken) {
      const s = Math.max(0.6, Math.min(1.4, this.squash.step(dt)));
      const w = 1 / Math.sqrt(s);
      const f = this.fading ? this.fade * this.fade * (3 - 2 * this.fade) : 1;
      this.shell.scale.set(w * f, s * f, w * f);
      const a = this.tilt.step(dt) * 0.1;
      this.shell.rotation.z = a;
      this.shell.position.y = Math.abs(Math.sin(a)) * CRATE.w * 0.5;
      this.lid.rotation.x = -Math.max(0, this.hinge.step(dt));
      this.tongue.rotation.x = -Math.min(2.9, Math.max(0, this.latch.step(dt)));
      const g = this.glow.material;
      g.opacity += (this.glowTo - g.opacity) * (1 - Math.exp(-9 * dt));
      return;
    }
    for (const p of this.pieces) {
      if (!p.rest) {
        p.v.y -= 12 * dt;
        if (p.drag) p.v.multiplyScalar(Math.exp(-p.drag * dt));
        p.bone.position.addScaledVector(p.v, dt);
        p.bone.rotation.x += p.spin.x * dt;
        p.bone.rotation.y += p.spin.y * dt;
        p.bone.rotation.z += p.spin.z * dt;
        if (p.bone.position.y < this.at.y + p.size && p.v.y < 0) {
          p.bone.position.y = this.at.y + p.size;
          if (p.v.y > -1.1) {
            p.rest = true;
          } else {
            p.v.y *= -0.34;
            p.v.x *= 0.6;
            p.v.z *= 0.6;
            p.spin.multiplyScalar(0.45);
          }
        }
      }
      if (this.fading) p.bone.scale.copy(p.scale).multiplyScalar(Math.max(0.0001, this.fade));
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const p of this.pieces) p.bone.removeFromParent();
    this.mesh.skeleton.dispose();
    for (const m of this.mesh.material) m.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
  }
}
