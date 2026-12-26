import * as THREE from 'three';
import { FORE_ARM_LEN, UPPER_ARM_LEN } from '../../character/rig';
import { handQuat, poseFingers, restOf } from './fingers';
import { ARM_BONES, BONE_TOTAL, J, PALM_AT, WRIST, palmX } from './geometry';
import { POSES, POSE_LEN, type HandPose } from './poses';

// ─────────────────────────────────────────────────────────────────────────
// The skeleton of the first-person arms, in camera space (metres at the
// gun's scale). Give each hand a target (where its palm is, which way its
// fingers and its palm point, a finger pose) and it places the hand, reaches for it from a
// shoulder that sits behind the eye, and bends the elbow toward a pole.
// ─────────────────────────────────────────────────────────────────────────

// Arms are drawn at the size that fits the gun in first person: other players
// see a 0.6 gun in full-size hands, here the gun is 0.756.
export const ARM_SCALE = 1.28;
// …with the sleeves slimmer than that, so they never hide the hands.
const SLEEVE = 0.7;
// Below this slope (down over forward), less the thickness of a shoulder,
// nothing is on screen at any field of view up to 130.
const HIDDEN = 2.2;
const SHOULDER_R = 0.22;

export class HandTarget {
  readonly p = new THREE.Vector3(); // the point of the palm that touches
  readonly q = new THREE.Quaternion(); // hand orientation (identity = hanging down)
  readonly pose: HandPose = new Float32Array(POSE_LEN);
  copy(o: HandTarget): this {
    this.p.copy(o.p);
    this.q.copy(o.q);
    this.pose.set(o.pose);
    return this;
  }
  lerp(o: HandTarget, k: number): this {
    if (k <= 0) return this;
    this.p.lerp(o.p, k);
    this.q.slerp(o.q, k);
    for (let i = 0; i < POSE_LEN; i++) this.pose[i] += (o.pose[i] - this.pose[i]) * k;
    return this;
  }
}

const _m = new THREE.Matrix4();

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);

const _S = new THREE.Vector3();
const _T = new THREE.Vector3();
const _D = new THREE.Vector3();
const _N = new THREE.Vector3();
const _E = new THREE.Vector3();
const _U = new THREE.Vector3();
const _F = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _p = new THREE.Vector3();

export class ArmRig {
  readonly bones: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;
  palm = palmX(null); // where this robot's palm surface is
  private readonly q: THREE.Quaternion[] = [];
  private readonly p: THREE.Vector3[] = [];

  constructor(parent: THREE.Object3D) {
    const inv: THREE.Matrix4[] = [];
    for (let i = 0; i < BONE_TOTAL; i++) {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      b.userData.shared = true;
      parent.add(b);
      this.bones.push(b);
      const r = restOf(i < ARM_BONES ? -1 : 1)[i % ARM_BONES];
      inv.push(new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z));
      this.q.push(new THREE.Quaternion());
      this.p.push(new THREE.Vector3());
    }
    this.skeleton = new THREE.Skeleton(this.bones, inv);
  }

  // `shoulder` and `pole` in camera space; side +1 = right.
  solve(side: 1 | -1, t: HandTarget, shoulder: THREE.Vector3, pole: THREE.Vector3): void {
    const o = side > 0 ? ARM_BONES : 0;
    const K = ARM_SCALE;
    // Hand: the palm point lands on the target.
    const hq = this.q[o + J.hand].copy(t.q);
    const wrist = this.p[o + J.hand];
    _p.set((this.palm - WRIST[0]) * side, PALM_AT[0] - WRIST[1], PALM_AT[1] - WRIST[2]).multiplyScalar(K).applyQuaternion(hq);
    wrist.copy(t.p).sub(_p);

    // Two bones from the shoulder. Out of reach, the shoulder comes along as far
    // as it stays under the picture; what is left the arm stretches.
    const a = UPPER_ARM_LEN * K;
    const b = FORE_ARM_LEN * K;
    _S.copy(shoulder);
    _T.copy(wrist);
    _D.subVectors(_T, _S);
    let d = _D.length();
    const reach = (a + b) * 0.985;
    if (d > reach) _S.addScaledVector(_D, (d - reach) / d);
    _S.y = Math.min(_S.y, -0.3, _S.z * HIDDEN - SHOULDER_R);
    _D.subVectors(_T, _S);
    d = _D.length();
    const stretch = Math.max(1, d / reach);
    const la = a * stretch;
    const lb = b * stretch;
    _D.divideScalar(d);
    d = Math.max(Math.abs(la - lb) + 1e-3, d);
    const cos = Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d));
    _N.copy(pole).addScaledVector(_D, -pole.dot(_D)).normalize();
    _E.copy(_S).addScaledVector(_D, la * cos).addScaledVector(_N, la * Math.sqrt(Math.max(0, 1 - cos * cos)));
    _U.subVectors(_E, _S).normalize();
    _F.subVectors(_T, _E).normalize();
    // Hinge axis (the elbow folds toward −Z of the upper arm).
    _x.crossVectors(_U, _F);
    if (_x.lengthSq() < 1e-8) _x.crossVectors(_U, _N).negate();
    _x.normalize();
    this.p[o + J.upper].copy(_S);
    this.p[o + J.fore].copy(_E);
    this.aim(this.q[o + J.upper], _U, _x);
    // The forearm lies with its painted face up, where its owner sees it, and
    // rolls part of the way with the hand.
    _x.crossVectors(AY, _F);
    if (_x.lengthSq() < 0.01) _x.copy(AX);
    _x.normalize();
    _y.copy(AX).applyQuaternion(hq);
    _y.addScaledVector(_F, -_y.dot(_F));
    if (_y.lengthSq() > 0.05 && _y.dot(_x) > -0.5) _x.lerp(_y.normalize(), 0.3);
    this.aim(this.q[o + J.fore], _F, _x);

    poseFingers(side, t.pose, K, this.p, this.q, o + J.hand);

    for (let i = 0; i < ARM_BONES; i++) {
      if (i <= J.fore) _scale.set(K * SLEEVE, K * stretch, K * SLEEVE);
      else _scale.set(K, K, K);
      this.bones[o + i].matrix.compose(this.p[o + i], this.q[o + i], _scale);
      this.bones[o + i].matrixWorldNeedsUpdate = true;
    }
  }

  // Bone orientation: rest −Y along `dir`, X as near `x` as it can be.
  private aim(out: THREE.Quaternion, dir: THREE.Vector3, x: THREE.Vector3) {
    _y.copy(dir).negate();
    _p.copy(x).addScaledVector(_y, -x.dot(_y)).normalize();
    _z.crossVectors(_p, _y);
    out.setFromRotationMatrix(_m.makeBasis(_p, _y, _z));
  }

  wristPos(side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.p[(side > 0 ? ARM_BONES : 0) + J.hand]);
  }
}

export { POSES, handQuat };
