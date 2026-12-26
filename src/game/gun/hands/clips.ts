import type { V3 } from './grips';
import type { PoseName } from './poses';

// ─────────────────────────────────────────────────────────────────────────
// Short authored moves of the gun and the hands: inspect, spawn, a multi-kill,
// a won match, idle fidgets and the one touch each special gun has of its own.
//
// Data only. viewmodel-motion.ts runs the clock and adds the gun track to the
// pose; hands/index.ts plays the hand tracks. Any input stops a fidget, a shot
// stops everything, and the reload hand always wins (it leaves the clip and
// goes back to the gun in time).
// ─────────────────────────────────────────────────────────────────────────

// How a segment runs into its key: eased both ways (default), speeding up into
// it (a hit) or slowing down into it (a release).
export type Ease = 'hit' | 'out';
export type GunDelta = readonly [x: number, y: number, z: number, rx: number, ry: number, rz: number];
// Where a hand is: on its grip; at a point of the gun; on its flank (as far out as
// this gun is thick, grips.ts); or at a point of the view. `f` = where the fingers
// point, `n` = where the palm faces. A hand that leaves its grip, or comes back,
// goes round the gun by itself (hands/index.ts).
export type HandKey =
  | { on: 'grip' }
  | { on: 'gun' | 'flank' | 'view'; p: V3; f: V3; n: V3; pose: PoseName };
export type Track<T> = readonly (readonly [t: number, key: T, ease?: Ease])[];
export type Clip = {
  sec: number;
  gun: Track<GunDelta>;
  // The same beats held low, off the crosshair, for a player on the move.
  low?: Track<GunDelta>;
  left: Track<HandKey>;
  right?: Track<PoseName>;
  // Fidgets end at the first input; the rest only for a shot.
  idle?: boolean;
};

const REST: GunDelta = [0, 0, 0, 0, 0, 0];
const GRIP: HandKey = { on: 'grip' };
const gun = (p: V3, f: V3, n: V3, pose: PoseName): HandKey => ({ on: 'gun', p, f, n, pose });
const view = (p: V3, f: V3, n: V3, pose: PoseName): HandKey => ({ on: 'view', p, f, n, pose });
const flank = (y: number, z: number, out = 0): HandKey => ({ on: 'flank', p: [-out, y, z], f: UP_FWD, n: RIGHT, pose: 'flat' });
const UP_FWD: V3 = [0.1, 0.45, -0.88];
const RIGHT: V3 = [1, 0, 0.1];

// On the move the look-over stays down where the gun is carried: side-on, then
// the top, and nothing of it nearer to the crosshair than the gun at rest.
const INSPECT_LOW: Track<GunDelta> = [
  [0, REST],
  [0.25, [0.05, -0.085, -0.02, -0.06, 0.1, 0.0]],
  [0.6, [0.09, -0.13, -0.05, -0.04, 0.6, 0.0]],
  [1.1, [0.1, -0.12, -0.12, 0.0, 1.2, -0.08]],
  [1.6, [0.1, -0.115, -0.12, 0.01, 1.12, -0.12]],
  [2.05, [0.1, -0.135, -0.08, 0.0, 0.7, -0.45]],
  [2.35, [0.09, -0.13, -0.05, 0.0, 0.45, -0.7]],
  [2.65, [0.05, -0.085, -0.03, -0.02, 0.22, -0.36]],
  [3, REST],
];

// The look-over: raised and turned side-on so the flank (window, kill counter)
// faces the eye, still carried by both hands; rolled to show the top while the left
// palm runs along the flank; then back down into the hand.
export const INSPECT: Clip = {
  sec: 3,
  gun: [
    [0, REST],
    [0.5, [-0.19, 0.12, 0.05, 0.3, 0.2, 0.06]],
    [1.1, [-0.2, 0.2, 0.06, 0.12, 1.32, -0.1]],
    [1.6, [-0.19, 0.205, 0.065, 0.14, 1.25, -0.15]],
    [2.25, [-0.17, 0.1, 0.03, 0.5, 0.5, -0.8]],
    [2.6, [-0.12, 0.06, 0.02, 0.34, 0.3, -0.5]],
    [3, REST],
  ],
  low: INSPECT_LOW,
  left: [
    [1.55, GRIP],
    [2.1, flank(0.02, -0.06)],
    [2.45, flank(0, -0.14)],
    [3, GRIP],
  ],
  right: [[0, 'trigger'], [0.4, 'rest'], [2.6, 'rest'], [3, 'trigger']],
};

// The same with the hands off: today's inspect, unchanged.
export const INSPECT_BARE: Clip = {
  sec: 2.7,
  gun: [
    [0, REST],
    // raise + centre, tilt the muzzle up a touch
    [0.5, [-0.2, 0.15, 0.09, 0.3, 0.15, 0.06]],
    // side-on: the barrel across the view, the left flank lifted into the
    // middle of the frame and rolled a hair toward the eye…
    [1.1, [-0.215, 0.235, 0.135, 0.08, 1.36, -0.1]],
    // …held (a slow drift) long enough to read the counter
    [1.5, [-0.205, 0.24, 0.14, 0.1, 1.3, -0.14]],
    // show the top: roll the receiver up toward the camera
    [2.1, [-0.2, 0.12, 0.1, 0.5, 0.55, -0.85]],
    // lower it back to the carry
    [2.7, REST],
  ],
  low: INSPECT_LOW.map(([t, d, e]) => [t * 0.9, d, e] as const),
  left: [[0, GRIP]],
};

// Spawn, or any time the gun comes back into view: it swings up from below and
// drops into the left hand.
export const RAISE: Clip = {
  sec: 0.62,
  gun: [
    [0, [0.05, -0.24, 0.07, -0.5, 0.22, 0.5]],
    [0.4, [0, 0, -0.004, 0.008, 0, -0.03], 'out'],
    [0.62, REST],
  ],
  left: [
    [0, view([-0.12, -0.62, -0.5], [0.4, 0.5, -0.76], [0.6, 0.7, 0.2], 'loose')],
    [0.24, view([0.18, -0.54, -0.62], [0.5, 0.45, -0.74], [0.45, 0.85, 0.15], 'open')],
    [0.44, GRIP, 'hit'],
  ],
};

// Two or more frags in a row: a fist, pulled in low on the left. Over before
// the reload hand is wanted.
export const FLOURISH: Clip = {
  sec: 0.66,
  gun: [
    [0, REST],
    [0.2, [0.006, 0.0, 0.004, 0.05, 0, -0.1], 'out'],
    [0.32, [0.004, -0.01, 0.012, -0.02, 0, -0.04], 'hit'],
    [0.66, REST],
  ],
  left: [
    [0, GRIP],
    [0.2, view([-0.27, -0.42, -0.66], [0.25, 0.95, -0.2], [0.6, 0.1, 0.8], 'fist'), 'out'],
    [0.32, view([-0.25, -0.5, -0.56], [0.2, 0.96, -0.1], [0.6, 0.1, 0.8], 'fist'), 'hit'],
    [0.42, view([-0.25, -0.49, -0.56], [0.2, 0.96, -0.1], [0.6, 0.1, 0.8], 'fist')],
    [0.66, GRIP],
  ],
};

// ── Fidgets ───────────────────────────────────────────────────────────────

// The hand opens, closes, shakes out, and goes back.
const SHAKE_OUT: Clip = {
  sec: 2.3,
  idle: true,
  gun: [[0, REST], [0.5, [0.004, -0.008, 0.004, -0.03, 0, 0.05]], [1.8, [0.004, -0.01, 0.004, -0.035, 0, 0.055]], [2.3, REST]],
  left: [
    [0, GRIP],
    [0.5, view([-0.2, -0.45, -0.6], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'open')],
    [0.85, view([-0.2, -0.45, -0.6], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'fist')],
    [1.15, view([-0.2, -0.45, -0.6], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'open')],
    [1.32, view([-0.2, -0.46, -0.6], [0.5, 0.75, -0.42], [0.35, 0.35, 0.86], 'loose')],
    [1.45, view([-0.2, -0.46, -0.6], [0.1, 0.9, -0.42], [0.7, 0.2, 0.7], 'loose')],
    [1.58, view([-0.2, -0.46, -0.6], [0.5, 0.75, -0.42], [0.35, 0.35, 0.86], 'loose')],
    [1.72, view([-0.19, -0.46, -0.6], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'loose')],
    [2.3, GRIP],
  ],
};

// A look at the window: the gun rolls toward the eye, the hand wipes its flank.
const WIPE: Clip = {
  sec: 2.5,
  idle: true,
  gun: [
    [0, REST],
    [0.6, [0.0, -0.004, 0.02, 0.05, 0.16, -0.42]],
    [1.7, [0.0, -0.002, 0.02, 0.06, 0.18, -0.46]],
    [2.5, REST],
  ],
  left: [
    [0.1, GRIP],
    [0.6, flank(-0.01, -0.15)],
    [0.95, flank(0.02, -0.05)],
    [1.2, flank(0, -0.15)],
    [1.5, flank(0.02, -0.05)],
    [1.75, flank(0, -0.12)],
    [2.4, GRIP],
  ],
  right: [[0, 'trigger'], [0.5, 'rest'], [2, 'rest'], [2.5, 'trigger']],
};

// Two taps on the receiver.
const TAP: Clip = {
  sec: 1.7,
  idle: true,
  gun: [
    [0, REST],
    [0.45, [0, 0, 0.006, 0.02, 0.03, -0.14]],
    [0.66, [0.004, -0.004, 0.006, 0.01, 0.03, -0.1], 'hit'],
    [0.84, [0, 0, 0.006, 0.02, 0.03, -0.14]],
    [1.02, [0.004, -0.004, 0.006, 0.01, 0.03, -0.1], 'hit'],
    [1.7, REST],
  ],
  left: [
    [0, GRIP],
    [0.45, flank(0, -0.1, 0.05)],
    [0.64, flank(0, -0.1), 'hit'],
    [0.82, flank(0, -0.1, 0.045)],
    [1.0, flank(0, -0.1), 'hit'],
    [1.7, GRIP],
  ],
};

export const FIDGETS: readonly Clip[] = [WIPE, SHAKE_OUT, TAP];

// ── One touch per special gun ─────────────────────────────────────────────

const touch = (sec: number, gunTrack: Track<GunDelta>, left: Track<HandKey>): Clip => ({
  sec,
  idle: true,
  gun: gunTrack,
  left,
  right: [[0, 'trigger'], [0.5, 'rest'], [sec - 0.5, 'rest'], [sec, 'trigger']],
});

const TOUCHES: Record<string, Clip> = {
  // Prism: tipped one way and the other, to watch the colours run.
  prism: touch(
    3,
    [[0, REST], [0.7, [0, 0, 0.02, 0.05, 0.2, -0.6]], [1.5, [0.004, -0.004, 0.02, 0.02, 0.02, 0.32]], [2.2, [0, 0, 0.02, 0.05, 0.15, -0.5]], [3, REST]],
    [[0, GRIP], [3, GRIP]],
  ),
  // Wyrmfang: its back is stroked; it shivers and settles.
  dragon: touch(
    2.8,
    [
      [0, REST], [0.5, [0, -0.004, 0.01, 0.02, 0.08, -0.24]], [1.2, [0, -0.008, 0.01, -0.01, 0.08, -0.26]],
      [1.5, [0, -0.004, 0.01, 0.03, 0.08, -0.22]], [1.56, [0.004, -0.003, 0.01, 0.03, 0.09, -0.3]], [1.62, [-0.004, -0.003, 0.01, 0.03, 0.07, -0.16]],
      [1.68, [0.004, -0.003, 0.01, 0.03, 0.09, -0.29]], [1.74, [-0.003, -0.003, 0.01, 0.03, 0.07, -0.18]], [1.82, [0, -0.003, 0.01, 0.03, 0.08, -0.24]], [2.8, REST],
    ],
    [
      [0, GRIP], [0.5, gun([-0.09, 0.073, -0.205], [0.35, 0.55, -0.75], [0.85, -0.5, 0.1], 'flat')], [1.35, gun([-0.083, 0.075, 0.046], [0.35, 0.55, -0.75], [0.85, -0.5, 0.1], 'flat')],
      [1.6, gun([-0.124, 0.054, 0.017], [0.35, 0.55, -0.75], [0.85, -0.5, 0.1], 'open')], [2.1, gun([-0.1, 0.054, -0.085], [0.35, 0.55, -0.75], [0.85, -0.5, 0.1], 'flat')], [2.8, GRIP],
    ],
  ),
  // Tesla: a finger too close to the coil.
  tesla: touch(
    2.4,
    [[0, REST], [0.8, [0, 0, 0.006, 0.02, 0.05, -0.14]], [0.86, [0.01, 0.004, 0.012, 0.05, 0.03, -0.02], 'out'], [1.2, [0, -0.004, 0.006, 0, 0.02, -0.06]], [2.4, REST]],
    [
      [0, GRIP], [0.5, gun([-0.155, 0.029, -0.417], [0.75, 0.3, -0.6], [0.5, -0.1, 0.86], 'point')], [0.82, gun([-0.157, 0.038, -0.471], [0.8, 0.28, -0.55], [0.5, -0.1, 0.86], 'point')],
      [0.92, view([-0.12, -0.42, -0.62], [0.3, 0.85, -0.4], [0.6, 0.1, 0.8], 'open'), 'out'],
      [1.06, view([-0.1, -0.44, -0.62], [0.5, 0.75, -0.4], [0.4, 0.2, 0.86], 'loose')], [1.18, view([-0.13, -0.44, -0.62], [0.1, 0.9, -0.4], [0.7, 0.1, 0.7], 'loose')],
      [1.3, view([-0.1, -0.44, -0.62], [0.5, 0.75, -0.4], [0.4, 0.2, 0.86], 'loose')], [1.42, view([-0.13, -0.44, -0.62], [0.1, 0.9, -0.4], [0.7, 0.1, 0.7], 'loose')],
      [1.7, view([-0.1, -0.45, -0.62], [0.3, 0.85, -0.4], [0.6, 0.1, 0.8], 'fist')], [2.4, GRIP],
    ],
  ),
  // Reaper: a finger along the edge of the blade.
  reaper: touch(
    2.7,
    [[0, REST], [0.6, [0, 0.006, 0.016, 0.06, 0.1, -0.34]], [1.9, [0, 0.008, 0.016, 0.07, 0.12, -0.38]], [2.7, REST]],
    [
      [0, GRIP], [0.6, gun([-0.093, -0.183, -0.34], [0.35, 0.5, -0.8], [0.7, 0.7, 0], 'point')], [1.7, gun([-0.106, -0.206, -0.58], [0.35, 0.5, -0.8], [0.7, 0.7, 0], 'point')],
      [1.95, gun([-0.131, -0.221, -0.5], [0.35, 0.5, -0.8], [0.7, 0.7, 0], 'pinch')], [2.7, GRIP],
    ],
  ),
  // Seraph: the feathers are smoothed.
  seraph: touch(
    2.8,
    [[0, REST], [0.6, [0, 0, 0.012, 0.03, 0.1, -0.3]], [2, [0, -0.004, 0.012, 0.02, 0.1, -0.33]], [2.8, REST]],
    [
      [0, GRIP], [0.5, gun([-0.18, 0.058, -0.23], [0.3, 0.45, -0.84], [0.95, -0.2, 0.1], 'flat')], [0.65, gun([-0.122, 0.058, -0.244], [0.3, 0.45, -0.84], [0.95, -0.2, 0.1], 'flat')], [1.25, gun([-0.126, 0.048, -0.444], [0.3, 0.45, -0.84], [0.95, -0.2, 0.1], 'flat')],
      [1.6, gun([-0.156, 0.058, -0.284], [0.3, 0.45, -0.84], [0.95, -0.2, 0.1], 'open')], [2.15, gun([-0.135, 0.039, -0.425], [0.3, 0.45, -0.84], [0.95, -0.2, 0.1], 'flat')], [2.8, GRIP],
    ],
  ),
  // Oblivion: the hand is drawn in, and pulls itself free.
  oblivion: touch(
    2.9,
    [[0, REST], [0.6, [0, 0, 0.01, 0.02, 0.06, -0.2]], [1.5, [-0.004, 0.006, 0.01, 0.03, 0.06, -0.26]], [1.66, [0.01, -0.008, 0.012, 0, 0.04, -0.1], 'out'], [2.9, REST]],
    [
      [0, GRIP], [0.6, gun([-0.14, 0.07, 0.0], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'open')], [0.8, gun([-0.124, 0.075, -0.001], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'open')],
      [0.95, gun([-0.13, 0.07, 0.0], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'open')], [1.2, gun([-0.126, 0.077, -0.01], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'flat')],
      [1.32, gun([-0.122, 0.075, -0.006], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'open')], [1.5, gun([-0.122, 0.08, -0.016], [0.4, 0.6, -0.7], [0.9, 0.1, 0.3], 'flat'), 'hit'],
      [1.68, view([-0.08, -0.45, -0.62], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'fist'), 'out'], [2.1, view([-0.08, -0.46, -0.62], [0.3, 0.85, -0.42], [0.55, 0.3, 0.78], 'open')], [2.9, GRIP],
    ],
  ),
  // Celestial: one ring is flicked, and the whole thing turns a little.
  celestial: touch(
    2.6,
    [[0, REST], [0.7, [0, 0, 0.01, 0.02, 0.08, -0.26]], [0.8, [0.006, 0, 0.01, 0.01, 0.06, -0.12], 'out'], [1.6, [0, 0, 0.01, 0.02, 0.1, -0.34]], [2.6, REST]],
    [
      [0, GRIP], [0.55, gun([-0.187, 0.022, -0.443], [0.6, 0.45, -0.66], [0.6, -0.2, 0.75], 'pinch')], [0.7, gun([-0.161, 0.03, -0.446], [0.6, 0.45, -0.66], [0.6, -0.2, 0.75], 'pinch')],
      [0.78, gun([-0.196, 0.049, -0.487], [0.7, 0.5, -0.5], [0.6, -0.2, 0.75], 'open'), 'out'], [1.6, gun([-0.192, -0.062, -0.419], [0.6, 0.5, -0.6], [0.5, 0.4, 0.75], 'loose')], [2.6, GRIP],
    ],
  ),
  // Sovereign: polished, in circles, then admired.
  sovereign: touch(
    3,
    [[0, REST], [0.6, [0, 0, 0.018, 0.04, 0.14, -0.38]], [2, [0, 0, 0.018, 0.04, 0.16, -0.42]], [2.4, [0, 0.008, 0.02, 0.1, 0.18, -0.46]], [3, REST]],
    [
      [0, GRIP], [0.6, flank(0.03, -0.12)], [0.8, flank(0.045, -0.07)], [1.0, flank(0.02, -0.04)],
      [1.2, flank(0.0, -0.09)], [1.4, flank(0.03, -0.13)], [1.6, flank(0.045, -0.07)], [1.8, flank(0.01, -0.06)],
      [2.2, gun([-0.19, -0.02, -0.13], [0.2, 0.7, -0.68], [0.6, 0.3, 0.74], 'open')], [3, GRIP],
    ],
  ),
  // Popgun: two pats on the drum, and it hops at each.
  popgun: touch(
    2.5,
    [
      [0, REST], [0.5, [0, 0, 0.006, 0.01, 0.04, -0.14]], [0.7, [0, 0, 0.006, 0.01, 0.04, -0.14]], [0.76, [0.006, -0.007, 0.008, 0.02, 0.05, -0.04], 'out'],
      [1.0, [0, 0, 0.006, 0.01, 0.04, -0.14]], [1.06, [0.006, -0.007, 0.008, 0.02, 0.05, -0.04], 'out'], [1.4, [0, 0, 0.006, 0.01, 0.04, -0.12]], [2.5, REST],
    ],
    [
      [0, GRIP], [0.5, gun([-0.15, 0.05, -0.08], UP_FWD, RIGHT, 'flat')], [0.7, gun([-0.095, 0.035, -0.081], UP_FWD, RIGHT, 'flat'), 'hit'],
      [0.88, gun([-0.14, 0.05, -0.08], UP_FWD, RIGHT, 'flat')], [1.0, gun([-0.095, 0.035, -0.081], UP_FWD, RIGHT, 'flat'), 'hit'],
      [1.4, gun([-0.13, 0.0, -0.14], UP_FWD, RIGHT, 'open')], [2.5, GRIP],
    ],
  ),
  // Tuning Fork: the low tine is flicked, and held to the ear a while.
  fork: touch(
    3,
    [[0, REST], [0.62, [0, 0, 0.006, 0.01, 0.03, -0.1]], [0.68, [0.004, 0.003, 0.008, 0.03, 0.03, -0.06], 'out'], [1.5, [0.006, 0.0, 0.016, 0.03, 0.06, -0.3]], [2.2, [0.006, 0.0, 0.016, 0.03, 0.06, -0.31]], [3, REST]],
    [
      [0, GRIP], [0.45, gun([-0.149, -0.1, -0.461], [0.6, 0.5, -0.62], [0.6, 0.3, 0.74], 'pinch')], [0.6, gun([-0.148, -0.102, -0.488], [0.6, 0.5, -0.62], [0.6, 0.3, 0.74], 'pinch')],
      [0.68, gun([-0.184, -0.092, -0.524], [0.65, 0.6, -0.46], [0.6, 0.3, 0.74], 'open'), 'out'], [1.4, gun([-0.19, -0.1, -0.352], [0.5, 0.6, -0.6], [0.6, 0.4, 0.7], 'loose')], [3, GRIP],
    ],
  ),
  // Valve Amp: a finger on the last valve, the way you wake an old one up.
  valve: touch(
    2.6,
    [[0, REST], [0.6, [0, 0, 0.008, 0.02, 0.05, -0.16]], [0.72, [0.002, -0.003, 0.008, 0.015, 0.05, -0.14], 'hit'], [0.95, [0.002, -0.003, 0.008, 0.015, 0.05, -0.14]], [1.6, [0, 0, 0.012, 0.03, 0.08, -0.22]], [2.6, REST]],
    [
      [0, GRIP], [0.5, gun([-0.127, 0.063, -0.279], [0.75, 0.25, -0.6], [0.4, -0.75, 0.5], 'point')], [0.7, gun([-0.116, 0.105, -0.31], [0.78, 0.1, -0.6], [0.4, -0.75, 0.5], 'point'), 'hit'],
      [0.8, gun([-0.112, 0.085, -0.28], [0.75, 0.25, -0.6], [0.4, -0.75, 0.5], 'point')], [0.93, gun([-0.116, 0.105, -0.31], [0.78, 0.1, -0.6], [0.4, -0.75, 0.5], 'point'), 'hit'],
      [1.5, gun([-0.168, 0.027, -0.257], [0.4, 0.6, -0.68], [0.8, -0.2, 0.5], 'loose')], [2.6, GRIP],
    ],
  ),
};

export function touchOf(model: string | null | undefined): Clip | null {
  return (model && TOUCHES[model]) || null;
}

// The slapping reload hand (guns without a pump) through its window: 0 on the
// gun … 1 drawn back, home again on the last frame.
export function slapLift(work: number): number {
  if (work <= 0 || work >= 1) return 0;
  if (work < 0.5) return smoother(work / 0.5);
  if (work < 0.76) return 1;
  return 1 - ((work - 0.76) / 0.24) ** 2;
}

// ── Sampling ──────────────────────────────────────────────────────────────

const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

// The two keys round `t` and how far between them.
export type Sample<T> = { a: T; b: T; k: number };
export function sampleTrack<T>(track: Track<T>, t: number, out: Sample<T>): Sample<T> {
  let i = 0;
  while (i < track.length - 1 && track[i + 1][0] <= t) i++;
  out.a = track[i][1];
  if (t <= track[i][0] || i === track.length - 1) {
    out.b = out.a;
    out.k = 0;
    return out;
  }
  const next = track[i + 1];
  const x = (t - track[i][0]) / (next[0] - track[i][0]);
  out.b = next[1];
  out.k = next[2] === 'hit' ? x * x : next[2] === 'out' ? 1 - (1 - x) * (1 - x) : smoother(x);
  return out;
}
