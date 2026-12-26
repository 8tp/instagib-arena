// How two people stand while they trade, and how they shake hands. Clips as in emotes.ts, but
// nobody can wear them. Data only.
import type { ClipDef } from '../character/clip';

// (won, claps: after a case battle. Those two are taunts everybody knows: emotes.ts.)
export type PairPose = 'trade' | 'handshake' | 'won' | 'lost' | 'claps' | 'even';
export const ARMS_UP = 240; // ms into "won": both arms are up

const DOWN_L = [-0.265, 0.9, -0.02] as const;
const DOWN_R = [0.265, 0.9, -0.02] as const;
const POLE_L = [-0.3, 0, 1] as const;
const POLE_R = [0.3, 0, 1] as const;
const HIP_L = { hL: [-0.24, 1.0, 0.03], eL: [-1, 0.1, 0.5], oL: [20, 60, 40] } as const;
const FORWARD = [90, 0, 0] as const; // fingers ahead, thumb up

// Two robots shake hands this far apart (between their middles): the palms meet in the middle.
export const SHAKE = { apart: 0.94, sec: 2.7, meet: 0.45 } as const;

// Palms up, as at the end of the facepalm.
const SHRUG = { hips: [0, -0.01, 0], hL: [-0.46, 1.16, -0.26], hR: [0.46, 1.16, -0.26], eL: [-1, -0.5, 0.3], eR: [1, -0.5, 0.3], oL: [0, 90, 90], oR: [0, -90, -90], r: { spine: [2, 0, 0], chest: [4, 0, 0], neck: [0, 0, 0], head: [6, 0, 12] } } as const;
const STANDS = { hips: [0, -0.03, 0], hL: DOWN_L, hR: DOWN_R, eL: POLE_L, eR: POLE_R, oL: [0, 0, 0], oR: [0, 0, 0], r: { spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0] } } as const;
const HANGS = { hips: [0, -0.075, 0.02], hL: [-0.2, 0.84, -0.16], hR: [0.2, 0.84, -0.16], eL: POLE_L, eR: POLE_R, r: { spine: [-13, 0, 0], chest: [-15, 0, 0], neck: [-14, 0, 0], head: [-26, 0, 0] } } as const;
export const LETS_GO = 2.9; // s: how long whoever has lost is sorry, before they clap
export const SHRUGS = 1.9; // s

export const PAIR_POSES: Record<'trade' | 'handshake' | 'lost' | 'even', ClipDef> = {
  // No gun. Weight from one leg to the other, a hand on the hip, a look at the things, a thought.
  trade: {
    duration: 14, loop: true, legs: true,
    keys: [
      { t: 0, hips: [0.02, -0.03, 0], hL: DOWN_L, hR: DOWN_R, eL: POLE_L, eR: POLE_R, oL: [0, 0, 0], oR: [0, 0, 0], r: { spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0] } },
      { t: 1.6, hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], r: { head: [0, 0, 0], chest: [0, 0, 0] } },
      { t: 2.3, hips: [-0.025, -0.035, 0], ...HIP_L, r: { spine: [0, 0, 2], chest: [0, 0, -3], head: [-13, -8, 0] } },
      { t: 5, hips: [-0.025, -0.035, 0], hR: DOWN_R, eR: POLE_R, oR: [0, 0, 0], r: { head: [-14, 5, 0] } },
      // A hand under the chin.
      { t: 5.8, hR: [0.06, 1.44, -0.23], eR: [0.5, -1, -0.2], oR: [165, 60, 0], r: { neck: [-3, 0, 0], head: [-6, 2, 6], chest: [-2, 0, -2] } },
      { t: 8.6, ...HIP_L, hR: [0.06, 1.44, -0.23], eR: [0.5, -1, -0.2], oR: [165, 60, 0], r: { neck: [-3, 0, 0], head: [2, -3, 7] } },
      { t: 9.6, hips: [0.025, -0.035, 0], hL: DOWN_L, eL: POLE_L, oL: [0, 0, 0], hR: DOWN_R, eR: POLE_R, oR: [0, 0, 0], r: { spine: [0, 0, -1], chest: [0, 0, 1], neck: [0, 0, 0], head: [0, 0, 0] } },
      { t: 14, hips: [0.02, -0.03, 0], hL: DOWN_L, hR: DOWN_R, r: { spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 0.9, cycles: 4 }, { ch: 'hips', i: 1, amp: 0.004, cycles: 4 }],
  },
  handshake: {
    duration: SHAKE.sec, loop: false, legs: true,
    keys: [
      { t: 0, hips: [0, -0.03, 0], hL: DOWN_L, eL: POLE_L, hR: DOWN_R, eR: POLE_R, oR: [0, 0, 0], r: { spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] } },
      { t: SHAKE.meet, e: 'out', hips: [0, -0.035, -0.03], hR: [0.035, 1.13, -0.37], eR: [0.6, -1, 0.3], oR: FORWARD, r: { head: [3, 0, 0] } },
      { t: 1.2, r: { head: [-9, 0, 0] } },
      { t: 1.6, r: { head: [2, 0, 0] } },
      { t: 2, hips: [0, -0.035, -0.03], hR: [0.035, 1.13, -0.37], eR: [0.6, -1, 0.3], oR: FORWARD },
      { t: SHAKE.sec, hips: [0, -0.03, 0], hR: DOWN_R, eR: POLE_R, oR: [0, 0, 0], r: { head: [0, 0, 0] } },
    ],
    osc: [{ ch: 'hR', i: 1, amp: 0.05, hz: 2.4, from: SHAKE.meet, to: 1.95, fade: 0.15 }],
  },
  // Head and shoulders drop, a slow no, and then: so be it.
  lost: {
    duration: LETS_GO, loop: false, legs: true,
    keys: [
      { t: 0, ...STANDS },
      { t: 0.14, r: { spine: [2, 0, 0], chest: [3, 0, 0], neck: [0, 0, 0], head: [7, 0, 0] } },
      { t: 0.5, e: 'in', ...HANGS },
      { t: 0.7, e: 'out', hips: [0, -0.06, 0.02], r: { spine: [-11, 0, 0], chest: [-13, 0, 0], neck: [-12, 0, 0], head: [-23, 0, 0] } },
      { t: 1.65, ...HANGS },
      { t: 1.95, e: 'outBack', ...SHRUG },
      { t: 2.5, ...SHRUG },
      { t: LETS_GO, ...STANDS },
    ],
    osc: [{ ch: 'r.head', i: 1, amp: 11, hz: 1.7, from: 0.65, to: 1.65, fade: 0.15 }],
  },
  even: {
    duration: SHRUGS, loop: false, legs: true,
    keys: [
      { t: 0, ...STANDS },
      { t: 0.35, e: 'outBack', ...SHRUG },
      { t: 1.35, ...SHRUG },
      { t: SHRUGS, ...STANDS },
    ],
  },
};
