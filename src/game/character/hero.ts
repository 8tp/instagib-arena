import { emoteStance } from '../emotes';
import { compileClip, evalClip } from './clip';
import { carry, type Hold } from './hold';
import { SIDE_L, SIDE_R, type PoseSpec } from './pose';

// ── The hero pose ────────────────────────────────────────────────────────────
//
// How a robot stands on the Winner and Play of the Game cards and in the small
// picture of one (replay-stage.ts): the gun up across the chest, past the front
// shoulder, both hands on it. Never in a match, a killcam or a menu. Written like a
// taunt with the gun (clip.ts, hold.ts), but it is the pose itself: a taunt starts
// from it and comes back to it.

export const HERO = {
  turn: 0.036, // the body, off the lens (radians)
  low: 0.2, // the lens, below about eye height (m)
  // Seconds: up, the gun has caught, the breath hasn't started. How it stands still.
  still: 0.9,
};
const Y0 = 0.095;

const CLIP = compileClip({
  duration: 60,
  loop: false,
  gun: true,
  keys: [
    // They come up aiming just past us...
    { t: 0, fL: [-0.17, Y0, -0.05], fR: [0.17, Y0, 0.05], hips: [0, -0.04, 0], hR: [0.1, 1.3, -0.33], oR: [9, 22, -6], eR: [1.5, -0.5, 0.2], eL: [-0.6, -1, 0.1], r: { spine: [-2, 0, 0], chest: [-1, 0, 0], neck: [0, -1, 0], head: [-3, -2, 0] } },
    { t: 0.24, hips: [0, -0.04, 0], hR: [0.1, 1.3, -0.33], oR: [9, 22, -6], eR: [1.5, -0.5, 0.2], eL: [-0.6, -1, 0.1], r: { spine: [-2, 0, 0], chest: [-1, 0, 0], neck: [0, -1, 0], head: [-3, -2, 0] } },
    // ...and the gun goes up, over to the shoulder, and catches.
    { t: 0.38, e: 'in', hR: [0.11, 1.28, -0.3], oR: [36, 34, 6] },
    { t: 0.76, e: 'outBack', hips: [0, -0.02, 0], hR: [0.13, 1.236, -0.221], oR: [46.9, 74.1, 24.8], eR: [0.6, 0.2, -0.6], eL: [-0.95, -0.89, 0.15], r: { spine: [1, 0, 0], chest: [3, 0, 0], neck: [0, -1, 0], head: [2, -1, -3] } },
  ],
  osc: [
    { ch: 'hR', i: 1, amp: 0.006, hz: 0.4, from: HERO.still, fade: 0.6 },
    { ch: 'r.chest', i: 0, amp: 0.8, hz: 0.4, from: HERO.still, fade: 0.6 },
  ],
});

// `t`: seconds since it began.
export function heroPose(spec: PoseSpec, hold: Hold, t: number): void {
  emoteStance(spec);
  evalClip(CLIP, t, spec);
  carry(spec, hold, 1);
  // Both hands hold it: the left one's place follows from the right one's.
  spec.hand[SIDE_L].copy(spec.rideP).applyQuaternion(spec.handQ[SIDE_R]).add(spec.hand[SIDE_R]);
  spec.handQ[SIDE_L].multiplyQuaternions(spec.handQ[SIDE_R], spec.rideQ);
  spec.handQOn[SIDE_L] = true;
}
