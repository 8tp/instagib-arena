// How somebody sits at a machine in the Plaza, or stands before the board where the balls
// drop: waiting, playing, a small win and a large one. Clips as in emotes.ts, but nobody can
// wear them. Data only. The machine's front is 0.75 m before the hips.
import type { ClipDef, KeyDef } from '../character/clip';
import { bend, rest, SEAT, type Bent } from './bent';

export type SeatPose = 'seat' | 'seat-play' | 'seat-win' | 'seat-cheer' | 'board' | 'board-play' | 'board-win' | 'board-cheer';

const Y0 = 0.095; // a foot on the ground
const KNEES: KeyDef = { t: 0, hips: [...SEAT.hips], fL: [-0.15, Y0, -0.42], fR: [0.15, Y0, -0.36], kL: [-0.15, 0.2, -1], kR: [0.15, 0.2, -1] };
const LAP = { oL: [80, 0, 80], oR: [80, 0, -80], eL: [-1, -0.3, 0.6], eR: [1, -0.3, 0.6] } as const;
const on = (back: Bent, x: number, y: number, z: number) => rest(back, SEAT.hips, [x, y, z]);
const lapL = (b: Bent) => on(b, -0.17, 0.7, -0.3);
const lapR = (b: Bent) => on(b, 0.17, 0.7, -0.3);
const EASY: Bent = SEAT.back;
const KEEN: Bent = [-3, -8, -7]; // leaning at it
const UP: Bent = [6, 4, 5];
const PRESS = [62, 0, 0] as const; // fingers ahead, palm down

const DOWN_L = [-0.265, 0.9, -0.02] as const;
const HIP_R = { hR: [0.24, 1.0, 0.03], eR: [1, 0.1, 0.5], oR: [20, -60, -40] } as const;
const POLE_L = [-0.3, 0, 1] as const;
const FIST_L = [150, 40, 0] as const, FIST_R = [150, -40, 0] as const;

export const SEAT_POSES: Record<SeatPose, ClipDef> = {
  // Hands on the thighs, a look at the pictures, a look aside.
  seat: {
    duration: 9, loop: true, seat: true,
    keys: [
      { ...KNEES, hL: lapL(EASY), hR: lapR(EASY), ...LAP, r: { ...bend(EASY), neck: [0, 0, 0], head: [3, 0, 0] } },
      { t: 3.2, r: { head: [6, 0, 0] } },
      { t: 4, r: { head: [2, 26, 0], neck: [0, 9, 0] } },
      { t: 5.6, r: { head: [2, 24, 0], neck: [0, 8, 0] } },
      { t: 6.4, r: { head: [3, 0, 0], neck: [0, 0, 0] } },
      { t: 9, r: { head: [3, 0, 0], neck: [0, 0, 0] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 1.1, cycles: 3 }],
  },
  // One hand at the buttons: a tap, a wait, a tap.
  'seat-play': {
    duration: 3.2, loop: true, seat: true,
    keys: [
      { ...KNEES, hL: lapL(KEEN), ...LAP, hR: on(KEEN, 0.13, 1.02, -0.5), eR: [0.8, -1, 0.2], oR: [...PRESS], r: { ...bend(KEEN), neck: [4, 0, 0], head: [9, 0, 0] } },
      { t: 0.22, e: 'out', hR: on(KEEN, 0.12, 0.97, -0.55), r: { head: [6, 0, 0] } },
      { t: 0.5, hR: on(KEEN, 0.13, 1.02, -0.5), r: { head: [12, 0, 0] } },
      { t: 1.8, hR: on(KEEN, 0.15, 1.02, -0.49), r: { head: [13, -3, 2] } },
      { t: 3.2, hR: on(KEEN, 0.13, 1.02, -0.5), r: { head: [9, 0, 0] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 0.8, cycles: 2 }],
  },
  // A fist, close to the chest.
  'seat-win': {
    duration: 1.3, loop: false, seat: true,
    keys: [
      { ...KNEES, hL: lapL(EASY), ...LAP, hR: on(KEEN, 0.13, 1.02, -0.5), oR: [...PRESS], r: { ...bend(KEEN), head: [9, 0, 0] } },
      { t: 0.28, e: 'outBack', hR: on(EASY, 0.24, 1.32, -0.24), eR: [0.6, -1, 0.1], oR: [...FIST_R], r: { ...bend(EASY), head: [6, 0, 0] } },
      { t: 0.5, e: 'in', hR: on(EASY, 0.24, 1.14, -0.24), r: { head: [-6, 0, 0] } },
      { t: 0.75, e: 'outBack', hR: on(EASY, 0.24, 1.28, -0.24), oR: [...FIST_R], r: { head: [3, 0, 0] } },
      { t: 1.3, hR: lapR(EASY), eR: LAP.eR, oR: LAP.oR, r: { ...bend(EASY), head: [3, 0, 0] } },
    ],
  },
  // Both arms up, and the feet go along.
  'seat-cheer': {
    duration: 2.6, loop: false, seat: true,
    keys: [
      { ...KNEES, hL: lapL(KEEN), hR: on(KEEN, 0.13, 1.02, -0.5), ...LAP, oR: [...PRESS], r: { ...bend(KEEN), head: [9, 0, 0] } },
      { t: 0.35, e: 'outBack', hL: [-0.34, 1.86, -0.06], hR: [0.34, 1.86, -0.06], eL: [-1, 0, 0.1], eR: [1, 0, 0.1], oL: [...FIST_L], oR: [...FIST_R], fL: [-0.17, 0.16, -0.5], fR: [0.17, 0.14, -0.46], r: { ...bend(UP), head: [14, 0, 0] } },
      { t: 2, hL: [-0.36, 1.84, -0.06], hR: [0.36, 1.84, -0.06], oL: [...FIST_L], oR: [...FIST_R], fL: [-0.17, 0.14, -0.48], fR: [0.17, 0.16, -0.5], r: { ...bend(UP), head: [12, 0, 0] } },
      { t: 2.6, hL: lapL(EASY), hR: lapR(EASY), ...LAP, fL: KNEES.fL, fR: KNEES.fR, r: { ...bend(EASY), head: [3, 0, 0] } },
    ],
    osc: [{ ch: 'hL', i: 1, amp: 0.05, hz: 2.6, from: 0.4, to: 2, fade: 0.2 }, { ch: 'hR', i: 1, amp: 0.05, hz: 2.6, from: 0.4, to: 2, fade: 0.2 }, { ch: 'r.chest', i: 2, amp: 5, hz: 1.3, from: 0.4, to: 2, fade: 0.25 }],
  },
  // Before the large board: one hand on the hip, eyes on the pins.
  board: {
    duration: 6, loop: true, seat: true, legs: true,
    keys: [
      { t: 0, hips: [0.02, -0.03, 0], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], ...HIP_R, r: { spine: [0, 0, 0], chest: [2, 0, 0], neck: [4, 0, 0], head: [14, 0, 0] } },
      { t: 3, hips: [-0.02, -0.03, 0], r: { spine: [0, 0, 2], chest: [2, 0, -2], head: [16, 10, 0] } },
      { t: 6, hips: [0.02, -0.03, 0], r: { spine: [0, 0, 0], chest: [2, 0, 0], head: [14, 0, 0] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 0.9, cycles: 2 }],
  },
  // A ball falls: the head goes down with it, from side to side.
  'board-play': {
    duration: 2.4, loop: true, seat: true, legs: true,
    keys: [
      { t: 0, hips: [0, -0.04, -0.02], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], hR: [0.14, 1.2, -0.42], eR: [0.8, -1, 0.2], oR: [...PRESS], r: { spine: [-3, 0, 0], chest: [-3, 0, 0], neck: [6, 0, 0], head: [22, 6, 0] } },
      { t: 0.8, hR: [0.16, 1.16, -0.38], r: { head: [14, -9, 0] } },
      { t: 1.6, r: { head: [4, 8, 0] } },
      { t: 2.1, r: { neck: [2, 0, 0], head: [-6, 2, 0] } },
      { t: 2.4, hR: [0.14, 1.2, -0.42], r: { neck: [6, 0, 0], head: [22, 6, 0] } },
    ],
  },
  'board-win': {
    duration: 1.3, loop: false, seat: true, legs: true,
    keys: [
      { t: 0, hips: [0, -0.04, 0], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], hR: [0.14, 1.2, -0.42], eR: [0.8, -1, 0.2], oR: [...PRESS], r: { head: [0, 0, 0] } },
      { t: 0.28, e: 'outBack', hR: [0.25, 1.5, -0.24], eR: [0.6, -1, 0.1], oR: [...FIST_R], r: { head: [6, 0, 0] } },
      { t: 0.5, e: 'in', hips: [0, -0.07, 0], hR: [0.25, 1.3, -0.24], r: { head: [-6, 0, 0] } },
      { t: 0.75, e: 'outBack', hips: [0, -0.03, 0], hR: [0.25, 1.46, -0.24], oR: [...FIST_R], r: { head: [3, 0, 0] } },
      { t: 1.3, ...HIP_R, r: { head: [8, 0, 0] } },
    ],
  },
  'board-cheer': {
    duration: 2.6, loop: false, seat: true, legs: true,
    keys: [
      { t: 0, hips: [0, -0.06, 0], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], hR: [0.14, 1.2, -0.42], eR: [0.8, -1, 0.2], oR: [...PRESS], r: { spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] } },
      { t: 0.35, e: 'outBack', hips: [0, -0.02, 0], hL: [-0.34, 1.86, -0.06], hR: [0.34, 1.86, -0.06], eL: [-1, 0, 0.1], eR: [1, 0, 0.1], oL: [...FIST_L], oR: [...FIST_R], r: { spine: [3, 0, 0], chest: [5, 0, 0], head: [12, 0, 0] } },
      { t: 2, hL: [-0.36, 1.84, -0.06], hR: [0.36, 1.84, -0.06], oL: [...FIST_L], oR: [...FIST_R], r: { head: [10, 0, 0] } },
      { t: 2.6, hips: [0, -0.03, 0], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], ...HIP_R, r: { spine: [0, 0, 0], chest: [2, 0, 0], head: [10, 0, 0] } },
    ],
    osc: [{ ch: 'hL', i: 1, amp: 0.05, hz: 2.6, from: 0.4, to: 2, fade: 0.2 }, { ch: 'hR', i: 1, amp: 0.05, hz: 2.6, from: 0.4, to: 2, fade: 0.2 }, { ch: 'hips', i: 1, amp: 0.02, hz: 2.6, from: 0.4, to: 2, fade: 0.2 }],
  },
};
