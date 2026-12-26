import { FINGER_COUNT } from './geometry';

// Finger poses. One flat array per hand: for each of the three fingers the bend of
// its three joints (rad, 0 = straight), then the spread between the fingers, then
// the thumb: how far it swings across the palm, how far it opens away from it,
// its roll, and the bend of its last joint.

export const SPREAD = FINGER_COUNT * 3;
export const THUMB = SPREAD + 1; // across, open, roll, bend
export const POSE_LEN = THUMB + 4;
export type HandPose = Float32Array;

const pose = (
  index: readonly number[],
  middle: readonly number[],
  outer: readonly number[],
  spread: number,
  thumb: readonly [across: number, open: number, roll: number, bend: number],
): HandPose => Float32Array.from([...index, ...middle, ...outer, spread, ...thumb]);

export const POSES = {
  // Right hand on the pistol grip, first finger on the trigger.
  trigger: pose([0.3, 0.6, 0.3], [0.95, 1.2, 0.75], [1.05, 1.25, 0.8], 0.04, [0.9, -0.1, 0, 0.35]),
  // The same with the finger lying along the frame.
  rest: pose([0.1, 0.14, 0.08], [0.95, 1.2, 0.75], [1.05, 1.25, 0.78], 0.05, [0.85, -0.05, 0, 0.3]),
  // Left hand over the pump, thumb across its back.
  cradle: pose([0.55, 0.85, 0.5], [0.6, 0.9, 0.55], [0.66, 0.95, 0.55], 0.06, [0.1, 0.25, 0, 0.25]),
  open: pose([0.12, 0.18, 0.12], [0.08, 0.14, 0.1], [0.2, 0.24, 0.15], 0.14, [-0.1, 0.4, 0, 0.1]),
  flat: pose([0.05, 0.06, 0.05], [0.04, 0.05, 0.05], [0.08, 0.08, 0.06], 0.03, [-0.55, 0.1, 0, 0.1]),
  loose: pose([0.35, 0.5, 0.3], [0.42, 0.6, 0.35], [0.58, 0.7, 0.4], 0.06, [0.1, 0.3, 0, 0.25]),
  fist: pose([1.35, 1.5, 0.9], [1.4, 1.52, 0.9], [1.45, 1.52, 0.9], 0, [1.0, -0.1, 0, 0.8]),
  thumb: pose([1.35, 1.5, 0.9], [1.4, 1.52, 0.9], [1.45, 1.52, 0.9], 0, [-0.35, 0.75, 0, -0.05]),
  point: pose([0.05, 0.08, 0.05], [1.3, 1.45, 0.9], [1.42, 1.5, 0.9], 0, [0.85, 0, 0, 0.7]),
  pinch: pose([0.75, 0.85, 0.4], [0.7, 0.85, 0.45], [0.9, 1.0, 0.5], 0.03, [0.75, 0.2, 0, 0.4]),
} as const satisfies Record<string, HandPose>;
export type PoseName = keyof typeof POSES;

export function mixPose(out: HandPose, a: HandPose, b: HandPose, k: number): HandPose {
  for (let i = 0; i < POSE_LEN; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}
