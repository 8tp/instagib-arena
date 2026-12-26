import * as THREE from 'three';
import { gripOf } from '../gun/hands/grips';
import { handQuat } from '../gun/hands/fingers';
import { PALM_AT, WRIST } from '../gun/hands/geometry';
import type { Clip } from './clip';
import { SIDE_L, SIDE_R, type PoseSpec } from './pose';
import type { BodyId } from './robots/registry';
import { SOCKETS } from './rig';

// ── How a robot holds its gun ────────────────────────────────────────────────
//
// The same grips as in first person (gun/hands/grips.ts): the right hand closed
// round the pistol grip, the left palm under the fore-end. Those are written in
// gun space, so the gun is the fixed point here: the animator puts it on the aim
// line with its stock against the shoulder, and both wrists follow from it.

// World size of the third-person gun (~0.8 m in hand).
export const GUN_SCALE = 0.6;

// The stance. The chest turns to the right behind the gun, and the stock rests in
// the pocket between the chest and the right shoulder: a point of each robot's
// chest (from the chest bone, along the chest). Everything else hangs on that
// point, so the stock stays put when the robot leans, runs or looks up and down.
export const STANCE = {
  twist: (30 * Math.PI) / 180,
  // Looking straight down: how much further it turns, and how far the front
  // shoulder comes round and drops, so that arm still reaches.
  down: { twist: (30 * Math.PI) / 180, forward: 0.36, drop: 0.3 },
  pocket: {
    'body.classic': new THREE.Vector3(0.2274, 0.0976, -0.1086),
    'body.chunk': new THREE.Vector3(0.2246, 0.161, -0.115),
    'body.dart': new THREE.Vector3(0.2417, 0.0877, -0.0837),
    'body.crumb': new THREE.Vector3(0.2111, 0.1686, -0.1095),
  } as Record<BodyId, THREE.Vector3>,
  // Looking up or down tips the stock into the chest: the gun moves out along its
  // barrel (m), and a little aside when it points down.
  tip: {
    'body.classic': { up: 0.045, down: 0, aside: 0.012 },
    'body.chunk': { up: 0.028, down: 0.008, aside: 0 },
    'body.dart': { up: 0.08, down: 0, aside: 0.016 },
    'body.crumb': { up: 0.03, down: 0.02, aside: 0.01 },
  } as Record<BodyId, { up: number; down: number; aside: number }>,
};
// From a gun's trigger back to where its stock meets the pocket (gun space).
const SEAT: Record<string, number> = {
  standard: 0.4545, prism: 0.458, dragon: 0.47, tesla: 0.458, reaper: 0.4485, seraph: 0.4535,
  oblivion: 0.446, celestial: 0.517, sovereign: 0.46, popgun: 0.433, fork: 0.447, valve: 0.4315,
  rosewindow: 0.447, shipinabottle: 0.447, repeater: 0.447, pencil: 0.437,
  // A crown and a crescent that meet these shoulders first.
  'sovereign|body.dart': 0.481,
  'celestial|body.classic': 0.556,
  'celestial|body.dart': 0.533,
};
// The butt plate's middle is a little below the barrel's line.
const RISE = 0.015;

// How far a robot's palm is from the middle of its wrist, for the plain hands of
// a match (body.ts, robots/*). The hands with fingers have their own (palmX).
const MITTEN: Record<BodyId, number> = {
  'body.classic': 0.027,
  'body.chunk': 0.04,
  'body.dart': 0.033,
  'body.crumb': 0.037,
};

export type Hold = {
  readonly key: string;
  readonly model: string | null;
  // The gun in the right hand's socket.
  readonly gunP: THREE.Vector3;
  readonly gunQ: THREE.Quaternion;
  // The gun's origin from the pocket, along the gun (m).
  readonly gunAt: THREE.Vector3;
  // [left, right]: the wrist from the gun's origin (m) and the hand, along the gun.
  readonly wrist: readonly [THREE.Vector3, THREE.Vector3];
  readonly handQ: readonly [THREE.Quaternion, THREE.Quaternion];
};

const cache = new Map<string, Hold>();
export function holdFor(model: string | null, body: BodyId, palm = MITTEN[body]): Hold {
  const key = `${model ?? ''}|${body}|${palm.toFixed(4)}`;
  const have = cache.get(key);
  if (have) return have;
  const grip = gripOf(model);
  const wrist = [new THREE.Vector3(), new THREE.Vector3()] as const;
  const handQ = [new THREE.Quaternion(), new THREE.Quaternion()] as const;
  for (const [i, side, g] of [[0, -1, grip.left], [1, 1, grip.right]] as const) {
    handQuat(side, g.f, g.n, handQ[i]);
    const off = new THREE.Vector3(-palm * side, PALM_AT[0] - WRIST[1], PALM_AT[1] - WRIST[2]).applyQuaternion(handQ[i]);
    wrist[i].set(g.p[0], g.p[1], g.p[2]).multiplyScalar(GUN_SCALE).sub(off);
  }
  const gunQ = handQ[1].clone().invert();
  const s = SOCKETS.gun.pos;
  const gunP = wrist[1].clone().negate().applyQuaternion(gunQ).sub(new THREE.Vector3(s[0], s[1], s[2]));
  const seat = SEAT[`${model}|${body}`] ?? SEAT[model ?? ''] ?? SEAT.standard;
  const gunAt = new THREE.Vector3(0, RISE, -seat * GUN_SCALE);
  const hold: Hold = { key, model, gunP, gunQ, gunAt, wrist, handQ };
  cache.set(key, hold);
  return hold;
}

// ── A taunt with the gun in hand ─────────────────────────────────────────────
//
// Its clip says where the gun is: hR is a point just behind the trigger, oR turns
// the gun about it (0 = barrel forward, both along the chest). The right hand
// follows as it does on the aim line, and the front hand goes along with it.
const TRIGGER = new THREE.Vector3(0, 0.007, -0.066);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const part = (k: number, from: number, to: number): number => {
  const x = Math.min(1, Math.max(0, (k - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
// `front`: how far the front hand has come. Over to below the gun, up against it,
// and the fingers last (`closed`, `opened`), so it never goes through it.
export function carry(spec: PoseSpec, hold: Hold, front: number): void {
  const r = spec.handE[SIDE_R];
  _q.setFromEuler(_e.set(r.x, r.y, r.z, 'YXZ'));
  spec.hand[SIDE_R].add(_p.copy(TRIGGER).add(hold.wrist[SIDE_R]).applyQuaternion(_q));
  spec.handQ[SIDE_R].copy(_q).multiply(hold.handQ[SIDE_R]);
  spec.handQOn[SIDE_R] = true;
  spec.handEOn[SIDE_R] = false;
  spec.ride = part(front, 0, 0.65);
  _q.copy(hold.handQ[SIDE_R]).invert();
  spec.rideP.subVectors(hold.wrist[SIDE_L], hold.wrist[SIDE_R]);
  spec.rideP.y -= 0.13 * (1 - part(front, 0.5, 0.9));
  spec.rideP.applyQuaternion(_q);
  spec.rideQ.multiplyQuaternions(_q, hold.handQ[SIDE_L]);
}
export const opened = (front: number): number => part(front, 0.1, 0.5);
export const closed = (front: number): number => part(front, 0.75, 1);
// The front hand's way in the clip, and to and from the aim (`w`: the clip's weight).
export function frontHand(both: Clip['both'], t: number): number {
  if (!both || t <= both[0] || t >= both[3]) return 0;
  return Math.min(1, (t - both[0]) / (both[1] - both[0]), (both[3] - t) / (both[3] - both[2]));
}
export const frontLive = (w: number): number => 1 - part(w, 0.03, 0.28);
