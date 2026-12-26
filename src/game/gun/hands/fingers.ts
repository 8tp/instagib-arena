import * as THREE from 'three';
import { FINGER_COUNT, J, REST, THUMB_DIR } from './geometry';
import { SPREAD, THUMB, type HandPose } from './poses';

// One hand: which way it points, and where its thumb and fingers go in a pose.
// First person (rig.ts), the close-up hands of a robot (character/close-hands.ts)
// and the tests all bend the same fingers.

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

// Orientation of a hand whose fingers point along `f` and whose palm faces `n`
// (side +1 = right; identity = hanging down, palm to the body).
export function handQuat(side: 1 | -1, f: readonly number[], n: readonly number[], out: THREE.Quaternion): THREE.Quaternion {
  _a.set(f[0], f[1], f[2]).normalize();
  _b.set(n[0], n[1], n[2]).addScaledVector(_a, -(_a.x * n[0] + _a.y * n[1] + _a.z * n[2])).normalize();
  _m.makeBasis(_a, _b, _c.crossVectors(_a, _b));
  _a.set(0, -1, 0);
  _b.set(-side, 0, 0);
  _m2.makeBasis(_a, _b, _c.crossVectors(_a, _b)).transpose();
  return out.setFromRotationMatrix(_m.multiply(_m2));
}

const REST_L = REST.map((r) => new THREE.Vector3(-r[0], r[1], r[2]));
const REST_R = REST.map((r) => new THREE.Vector3(r[0], r[1], r[2]));
export const restOf = (side: 1 | -1): readonly THREE.Vector3[] => (side > 0 ? REST_R : REST_L);

// Bones of one hand in a flat list: the hand, thumb (2), three fingers (3 each).
export const HAND_BONES = 3 + FINGER_COUNT * 3;

// Fills in everything after `p[h]` / `q[h]`, where the hand itself already is.
export function poseFingers(side: 1 | -1, pose: HandPose, scale: number, p: THREE.Vector3[], q: THREE.Quaternion[], h: number): void {
  const rest = restOf(side);
  const child = (j: number, parent: number, local: THREE.Quaternion) => {
    p[h + j].subVectors(rest[J.hand + j], rest[J.hand + parent]).multiplyScalar(scale).applyQuaternion(q[h + parent]).add(p[h + parent]);
    q[h + j].multiplyQuaternions(q[h + parent], local);
  };
  const thumb = J.thumb - J.hand;
  const finger = J.finger - J.hand;
  for (let k = 0; k < FINGER_COUNT; k++) {
    let parent = 0;
    for (let i = 0; i < 3; i++) {
      const j = finger + k * 3 + i;
      _q.setFromAxisAngle(AZ, -side * pose[k * 3 + i]);
      if (i === 0) _q.premultiply(_q2.setFromAxisAngle(AX, (k - 1) * -pose[SPREAD]));
      child(j, parent, _q);
      parent = j;
    }
  }
  _q.setFromAxisAngle(AZ, -side * pose[THUMB])
    .multiply(_q2.setFromAxisAngle(AX, pose[THUMB + 1]))
    .multiply(_q2.setFromAxisAngle(AY, side * pose[THUMB + 2]));
  child(thumb, 0, _q);
  // The thumb's last joint folds across the palm.
  _a.set(THUMB_DIR.x * side, THUMB_DIR.y, THUMB_DIR.z);
  _b.set(-side, 0, 0).cross(_a).normalize();
  child(thumb + 1, thumb, _q.setFromAxisAngle(_b, -pose[THUMB + 3]));
}

// A shot: the first finger draws the trigger back, as far as the trigger goes.
export function squeeze(pose: HandPose, pull: number): void {
  pose[1] += 0.06 * pull;
  pose[2] += 0.1 * pull;
}
