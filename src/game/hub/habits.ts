// What our own robots do in the Plaza all day. Where one is and what it does follows from the
// clock alone: everybody sees the same, and nothing has to run while nobody looks.
import { compileClip, type Clip, type ClipDef } from '../character/clip';
import { emoteClip, type AnyEmoteKind } from '../emotes';
import type { Vec3 } from '../types';
import { bend, rest, SEAT } from './bent';
import type { Habit, Resident } from './plan';

// Layers from the bottom up: the ones above only change what they mention.
export type Motion = {
  legs?: true; // on top of walking and standing (locomotion.ts), else of an emote's stance
  always: Clip[]; // these go on and on …
  once?: Clip; // … and this one starts with the motion
  look?: true; // round the place, over all of that
  broom?: 'hold' | 'sweep'; // how the broom goes along (residents.ts)
};

// ── The movements ────────────────────────────────────────────────────────────
// As in emotes.ts: degrees and metres, forward is -z, right +x, y 0.095 is a foot on the ground.
const Y0 = 0.095;
const FIST: [number, number, number] = [90, 0, 0]; // round something that stands upright
const PALM_L: [number, number, number] = [0, 90, 90];
const OUT_R: [number, number, number] = [180, -90, 0]; // fingers up, palm to the others
const OUT_L: [number, number, number] = [180, 90, 0];

const RAIL = { back: [-6, -13, -13], hips: [0, -0.035, -0.05] } as const;
const onRail = (x: number, y: number, z: number) => rest(RAIL.back, RAIL.hips, [x, y, z]);
const onSeat = (x: number, y: number, z: number) => rest(SEAT.back, SEAT.hips, [x, y, z]);
const WALL = { back: [7, 1, -3], hips: [0, -0.045, 0.01] } as const;
const onWall = (x: number, y: number, z: number) => rest(WALL.back, WALL.hips, [x, y, z]);

const DEFS = {
  // Forearms on the railing, one foot behind the other.
  rail: {
    duration: 5, loop: true,
    keys: [
      { t: 0, hips: [...RAIL.hips], hL: onRail(-0.05, 1.12, -0.5), hR: onRail(0.07, 1.16, -0.47), eL: [-0.6, -1, 0.1], eR: [0.6, -1, 0.1], oL: [60, -70, 0], oR: [60, 70, 0], fL: [-0.1, Y0, 0.05], fR: [0.13, Y0 + 0.02, 0.2], r: { ...bend(RAIL.back), neck: [8, 0, 0], head: [14, 0, 0], 'foot.R': [-14, -10, 0] } },
      { t: 2.5, hips: [0.02, RAIL.hips[1], RAIL.hips[2]], r: { chest: [-14, 0, 1.5] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 0.9, cycles: 2 }],
  },
  chin: { // a hand under the chin
    duration: 6, loop: false,
    keys: [
      { t: 0, hR: onRail(0.07, 1.16, -0.47), oR: [60, 70, 0], r: { head: [14, 0, 0] } },
      { t: 0.8, hR: onRail(0.09, 1.3, -0.42), eR: [0.5, -1, -0.2], oR: [165, 60, 0], r: { neck: [4, 0, 0], head: [4, 8, 7] } },
      { t: 5.2, hR: onRail(0.09, 1.3, -0.42), eR: [0.5, -1, -0.2], oR: [165, 60, 0], r: { neck: [4, 0, 0], head: [5, 14, 8] } },
      { t: 6, hR: onRail(0.07, 1.16, -0.47), eR: [0.6, -1, 0.1], oR: [60, 70, 0], r: { neck: [8, 0, 0], head: [14, 0, 0] } },
    ],
  },
  // Back and one sole against the wall, arms folded.
  wall: {
    duration: 5, loop: true,
    keys: [{ t: 0, hips: [...WALL.hips], hL: onWall(0.13, 1.2, -0.2), hR: onWall(-0.12, 1.25, -0.24), eL: [-1, -0.7, -0.1], eR: [1, -0.7, -0.1], oL: [70, -80, 0], oR: [70, 80, 0], fL: [-0.12, Y0, -0.2], fR: [0.13, 0.4, 0.2], kR: [0.25, 0, -1], r: { ...bend(WALL.back), neck: [-4, 0, 0], head: [-4, 0, 0], 'foot.R': [-78, 0, 0] } }],
    osc: [{ ch: 'r.chest', i: 0, amp: 1, cycles: 2 }],
  },
  // Behind a counter 0.95 m high: the deck in the left hand, the right one deals.
  deal: {
    duration: 3.2, loop: true,
    keys: [
      { t: 0, hips: [0.01, -0.03, -0.02], hL: [-0.16, 1.12, -0.36], hR: [-0.02, 1.14, -0.38], eL: [-1, -0.5, 0.2], eR: [1, -0.5, 0.2], oL: PALM_L, oR: [70, 0, 0], r: { spine: [-4, 0, 0], chest: [-5, 4, 0], neck: [2, 0, 0], head: [-12, 0, 0] } },
      { t: 0.35, e: 'out', hR: [0.3, 1.05, -0.58], oR: [40, 0, 0], r: { chest: [-7, -5, 0], head: [-14, -8, 0] } },
      { t: 0.9, hR: [-0.02, 1.14, -0.38], oR: [70, 0, 0], r: { chest: [-5, 4, 0], head: [-12, 0, 0] } },
      { t: 1.3, e: 'out', hR: [0.04, 1.05, -0.62], oR: [40, 10, 0], r: { chest: [-7, 0, 0], head: [-14, 4, 0] } },
      { t: 1.9, hR: [-0.02, 1.14, -0.38], oR: [70, 0, 0], r: { chest: [-5, 4, 0], head: [-8, 0, 0] } },
      { t: 3.2, hR: [-0.02, 1.14, -0.38], oR: [70, 0, 0], r: { chest: [-5, 4, 0], head: [-12, 0, 0] } },
    ],
  },
  sit: {
    duration: 5, loop: true,
    keys: [{ t: 0, hips: [...SEAT.hips], hL: onSeat(-0.17, 0.7, -0.3), hR: onSeat(0.17, 0.7, -0.3), eL: [-1, -0.3, 0.6], eR: [1, -0.3, 0.6], oL: [80, 0, 80], oR: [80, 0, -80], fL: [-0.15, Y0, -0.44], fR: [0.15, Y0, -0.4], kL: [-0.15, 0.2, -1], kR: [0.15, 0.2, -1], r: { ...bend(SEAT.back), head: [4, 0, 0] } }],
    osc: [{ ch: 'r.chest', i: 0, amp: 1.1, cycles: 2 }],
  },
  dangle: { // the feet go to and fro
    duration: 4.8, loop: false,
    keys: [
      { t: 0, fL: [-0.15, Y0, -0.44], fR: [0.15, Y0, -0.4], r: { 'foot.L': [0, 0, 0], 'foot.R': [0, 0, 0] } },
      { t: 0.6, fL: [-0.14, 0.2, -0.62], fR: [0.14, 0.15, -0.34], r: { 'foot.L': [22, 0, 0], 'foot.R': [-16, 0, 0], head: [-10, 0, 0] } },
      { t: 1.2, fL: [-0.14, 0.15, -0.34], fR: [0.14, 0.2, -0.62], r: { 'foot.L': [-16, 0, 0], 'foot.R': [22, 0, 0] } },
      { t: 1.8, fL: [-0.14, 0.2, -0.62], fR: [0.14, 0.15, -0.34], r: { 'foot.L': [22, 0, 0], 'foot.R': [-16, 0, 0] } },
      { t: 2.4, fL: [-0.14, 0.15, -0.34], fR: [0.14, 0.2, -0.62], r: { 'foot.L': [-16, 0, 0], 'foot.R': [22, 0, 0], head: [-10, 0, 0] } },
      { t: 3.2, fL: [-0.15, Y0, -0.44], fR: [0.15, Y0, -0.4], r: { 'foot.L': [0, 0, 0], 'foot.R': [0, 0, 0], head: [4, 0, 0] } },
    ],
  },
  // A cup in the right hand, its saucer in the left.
  cup: {
    duration: 6, loop: true,
    keys: [
      { t: 0, hips: [0.02, -0.03, 0], hL: [-0.1, 1.12, -0.29], eL: [-1, -0.6, 0.2], oL: PALM_L, hR: [0.12, 1.18, -0.29], eR: [1, -0.6, 0.2], oR: FIST, r: { hips: [0, 0, -3], spine: [1, 0, 2] } },
      { t: 3, hips: [-0.02, -0.03, 0], r: { hips: [0, 0, 3], spine: [1, 0, -2] } },
    ],
    osc: [{ ch: 'r.chest', i: 0, amp: 1.1, cycles: 2 }],
  },
  sip: {
    duration: 3.4, loop: false,
    keys: [
      { t: 0, hR: [0.12, 1.18, -0.29], oR: FIST, r: { head: [0, 0, 0] } },
      { t: 0.5, hR: [0.07, 1.5, -0.3], oR: [100, 0, 0], r: { head: [0, 0, 0] } },
      { t: 0.85, hR: [0.05, 1.56, -0.26], oR: [132, 0, 0], r: { neck: [4, 0, 0], head: [14, 0, 0] } },
      { t: 1.8, hR: [0.05, 1.57, -0.25], oR: [138, 0, 0], r: { neck: [4, 0, 0], head: [17, 0, 0] } },
      { t: 2.6, hR: [0.12, 1.18, -0.29], oR: FIST, r: { neck: [0, 0, 0], head: [-3, 0, 0] } },
      { t: 3.4, hR: [0.12, 1.18, -0.29], oR: FIST, r: { head: [0, 0, 0] } },
    ],
  },
  cheers: { // to somebody who comes by
    duration: 2.2, loop: false,
    keys: [
      { t: 0, hR: [0.12, 1.18, -0.29], oR: FIST, r: { chest: [0, 0, 0] } },
      { t: 0.4, e: 'outBack', hR: [0.2, 1.5, -0.42], oR: [92, 0, 0], r: { chest: [2, 0, 0] } },
      { t: 1.5, hR: [0.2, 1.48, -0.42], oR: [92, 0, 0], r: { chest: [-3, 0, 0] } },
      { t: 2.2, hR: [0.12, 1.18, -0.29], oR: FIST, r: { chest: [0, 0, 0] } },
    ],
  },
  // The broom: the right hand low on the stick, the left one at its end. One stroke from right
  // to left, then it is lifted back.
  sweep: {
    duration: 1.7, loop: true,
    keys: [
      { t: 0, hips: [0.03, -0.06, 0], hR: [0.28, 0.93, -0.32], hL: [0.04, 1.27, -0.26], eR: [1, -0.4, 0.5], eL: [-1, -0.5, 0.1], oR: [80, -10, -20], oL: [80, 10, -20], fL: [-0.16, Y0, -0.1], fR: [0.15, Y0, 0.08], r: { spine: [-7, -9, 0], chest: [-7, -9, 0], neck: [2, 9, 0], head: [-10, 5, 0] } },
      { t: 0.8, e: 'inOut', hips: [-0.03, -0.075, 0], hR: [-0.02, 0.92, -0.42], hL: [0.03, 1.29, -0.3], oR: [80, 10, 10], oL: [80, 10, 10], r: { spine: [-8, 9, 0], chest: [-8, 9, 0], neck: [2, -8, 0], head: [-10, -5, 0] } },
      { t: 1.7, e: 'inOut', hips: [0.03, -0.06, 0], hR: [0.28, 0.93, -0.32], hL: [0.04, 1.27, -0.26], oR: [80, -10, -20], oL: [80, 10, -20], r: { spine: [-7, -9, 0], chest: [-7, -9, 0], neck: [2, 9, 0], head: [-10, 5, 0] } },
    ],
  },
  broom: { duration: 4, loop: true, keys: [{ t: 0, hR: [0.33, 1.08, -0.24], eR: [0.8, -0.8, 0.6], oR: FIST }] }, // upright beside it, brush down
  brow: { // wipes it
    duration: 3, loop: false,
    keys: [
      { t: 0, hL: [-0.27, 0.9, -0.03], eL: [-0.4, -0.2, 1], r: { head: [0, 0, 0], spine: [0, 0, 0] } },
      { t: 0.6, hL: [-0.17, 1.66, -0.25], eL: [-1, 0.1, -0.2], oL: [180, -80, 0], r: { head: [-8, 0, 0], spine: [3, 0, 0] } },
      { t: 1.2, hL: [0.08, 1.67, -0.26], eL: [-1, 0.1, -0.2], oL: [180, -70, 20], r: { head: [-6, -10, 0] } },
      { t: 1.8, hL: [-0.19, 1.65, -0.24], eL: [-1, 0.1, -0.2], oL: [180, -80, 0], r: { head: [4, 6, 0], spine: [5, 0, 0] } },
      { t: 3, hL: [-0.27, 0.9, -0.03], eL: [-0.4, -0.2, 1], r: { head: [0, 0, 0], spine: [0, 0, 0] } },
    ],
  },
  behind: { duration: 4, loop: true, keys: [{ t: 0, hL: [-0.03, 0.98, 0.24], hR: [0.04, 0.95, 0.27], eL: [-1, 0, 0.5], eR: [1, 0, 0.5], oL: [0, -60, 30], oR: [0, 60, -30], r: { chest: [4, 0, 0] } }] }, // hands behind the back
  waveR: {
    duration: 2.2, loop: false,
    keys: [{ t: 0, hR: [0.4, 1.62, -0.16], eR: [1, -0.8, 0.2], oR: OUT_R, r: { chest: [0, 0, 2] } }],
    osc: [{ ch: 'hR', i: 0, amp: 0.085, hz: 1.9, from: 0.2, to: 2, fade: 0.2 }, { ch: 'oR', i: 2, amp: 16, hz: 1.9, from: 0.2, to: 2, fade: 0.2 }],
  },
  waveL: {
    duration: 2.2, loop: false,
    keys: [{ t: 0, hL: [-0.4, 1.62, -0.16], eL: [-1, -0.8, 0.2], oL: OUT_L, r: { chest: [0, 0, -2] } }],
    osc: [{ ch: 'hL', i: 0, amp: 0.085, hz: 1.9, from: 0.2, to: 2, fade: 0.2 }, { ch: 'oL', i: 2, amp: 16, hz: 1.9, from: 0.2, to: 2, fade: 0.2 }],
  },
  carry: { duration: 4, loop: true, keys: [{ t: 0, hL: [-0.1, 1.12, -0.29], eL: [-1, -0.6, 0.2], oL: PALM_L, hR: [0.12, 1.18, -0.29], eR: [1, -0.6, 0.2], oR: FIST }] }, // the cup, on foot
  fistL: { // glad, with the broom in the other hand
    duration: 2.3, loop: false,
    keys: [
      { t: 0, hL: [-0.27, 0.9, -0.03], eL: [-0.4, -0.2, 1], r: { chest: [0, 0, 0], head: [0, 0, 0] } },
      { t: 0.25, e: 'outBack', hL: [-0.4, 2.06, -0.08], eL: [-1, 0.2, 0.3], r: { chest: [5, 0, -2], head: [10, 0, 0] } },
      ...[0.6, 1.1, 1.6].flatMap((t) => [{ t, e: 'in' as const, hL: [-0.32, 1.6, -0.16] as [number, number, number] }, { t: t + 0.25, e: 'outBack' as const, hL: [-0.4, 2.06, -0.08] as [number, number, number] }]),
      { t: 2.3, hL: [-0.27, 0.9, -0.03], eL: [-0.4, -0.2, 1], r: { chest: [0, 0, 0], head: [0, 0, 0] } },
    ],
  },
  clap: {
    duration: 0.44, loop: true,
    keys: [
      { t: 0, hL: [-0.15, 1.32, -0.33], hR: [0.15, 1.32, -0.33], eL: [-1, -1, 0.3], eR: [1, -1, 0.3], oL: [115, 0, 0], oR: [115, 0, 0], r: { chest: [2, 0, 0] } },
      { t: 0.18, e: 'in', hL: [-0.045, 1.34, -0.36], hR: [0.045, 1.34, -0.36] },
      { t: 0.44, e: 'out', hL: [-0.15, 1.32, -0.33], hR: [0.15, 1.32, -0.33] },
    ],
  },
} satisfies Record<string, ClipDef>;

// Looking round: how far the head turns at `t` seconds, and how far up (rad).
const LOOK_SEC = 5;
const LOOKS: readonly [t: number, yaw: number, up: number][] = [[0, 0, 0], [0.9, 0.75, 0.05], [2, 0.8, 0.1], [2.9, -0.75, 0.04], [4.1, -0.7, 0.08], [LOOK_SEC, 0, 0]];
export function lookRound(t: number): [yaw: number, up: number] {
  const i = LOOKS.findIndex(([at]) => at > t);
  if (i <= 0) return [0, 0];
  const [a, b] = [LOOKS[i - 1], LOOKS[i]];
  const u = (t - a[0]) / (b[0] - a[0]);
  const k = u * u * (3 - 2 * u);
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

const made = new Map<string, Clip>();
function clip(name: keyof typeof DEFS): Clip {
  let c = made.get(name);
  if (!c) made.set(name, (c = compileClip(DEFS[name])));
  return c;
}

const motions = new Map<string, Motion>();
const motion = (name: string, make: () => Motion): Motion => {
  let m = motions.get(name);
  if (!m) motions.set(name, (m = make()));
  return m;
};
type Aside = keyof typeof DEFS | 'look';
const plus = (aside?: Aside): Partial<Motion> => (!aside ? {} : aside === 'look' ? { look: true } : { once: clip(aside) });
const posed = (base: 'rail' | 'wall' | 'sit' | 'cup' | 'deal', aside?: Aside) => motion(`${base} ${aside}`, () => ({ always: [clip(base)], ...plus(aside) }));
const dances = (kind: AnyEmoteKind) => motion(kind, () => ({ always: [emoteClip(kind)] }));
const afoot = (aside?: Aside) => motion(`afoot ${aside}`, () => ({ legs: true, always: [clip('behind')], ...plus(aside) }));
const withBroom = (aside?: Aside) => motion(`broom ${aside}`, () => ({ legs: true, always: [clip('broom')], broom: 'hold', ...plus(aside) }));
const sweeping = () => motion('sweep', () => ({ always: [clip('sweep')], broom: 'sweep' }));

// What each one does when somebody comes near.
export const GREETING: Record<Habit, () => Motion> = {
  sweep: () => withBroom('waveL'),
  stroll: () => afoot('waveR'),
  dance: () => dances('beckon'),
  tea: () => posed('cup', 'cheers'),
  rail: () => posed('rail', 'waveR'),
  wall: () => posed('wall', 'waveR'),
  sit: () => posed('sit', 'waveR'),
  deal: () => posed('deal', 'waveR'),
};
export const GREETING_SEC = 2.2;

// While it watches a case battle (crowd.ts). Whoever has something in their hands keeps it.
export type Watching = { go: Motion; stand: Motion; glad: Motion; clap: Motion; sits?: true };
const freely = (): Motion => motion('freely', () => ({ legs: true, always: [] }));
const gladly = (): Motion => motion('gladly', () => ({ always: [], once: emoteClip('cheer') }));
const clapping = (): Motion => motion('clapping', () => ({ legs: true, always: [clip('clap')] }));
const byHand = (): Watching => ({ go: freely(), stand: freely(), glad: gladly(), clap: clapping() });
export const WATCHING: Record<Habit, () => Watching> = {
  sweep: () => ({ go: withBroom(), stand: withBroom(), glad: withBroom('fistL'), clap: withBroom('fistL') }),
  tea: () => ({ go: motion('carry', () => ({ legs: true, always: [clip('carry')] })), stand: posed('cup'), glad: posed('cup', 'cheers'), clap: posed('cup', 'cheers') }),
  stroll: () => ({ ...byHand(), stand: afoot() }),
  sit: byHand,
  dance: byHand,
  rail: byHand,
  wall: byHand,
  deal: byHand,
};

// ── The day ──────────────────────────────────────────────────────────────────

type Step = { from: Vec3; to: Vec3; yaw: number; turn: number; sec: number; motion: Motion };
export type Now = { pos: Vec3; yaw: number; motion: Motion; since: number }; // `since`: s into this motion

const PACE = 1.4; // m/s
const TURN_RATE = 3; // rad/s
const SOFT = 0.4; // s to set off and to stop
const PI2 = Math.PI * 2;
const round = (a: number) => a - Math.round(a / PI2) * PI2;

// The same robot has the same day for everybody.
function dice(name: string): () => number {
  let s = 7;
  for (const c of name) s = (s * 31 + c.charCodeAt(0)) % 2147483646;
  return () => (s = ((s + 1) * 16807) % 2147483647) / 2147483647;
}

export class Day {
  readonly sec: number; // then it starts again
  private readonly steps: Step[] = [];
  private readonly ends: number[] = [];

  constructor(r: Resident) {
    const rnd = dice(r.name);
    let pos = r.at;
    let yaw = r.yaw;
    const add = (sec: number, motion: Motion, to = pos, turnTo = yaw) => {
      this.steps.push({ from: pos, to, yaw, turn: round(turnTo - yaw), sec, motion });
      pos = to;
      yaw = turnTo;
    };
    const turnTo = (want: number, motion: Motion) => {
      const by = Math.abs(round(want - yaw));
      if (by > 0.02) add(0.25 + by / TURN_RATE, motion, pos, want);
    };
    const goTo = (to: Vec3, motion: Motion) => {
      const far = Math.hypot(to.x - pos.x, to.z - pos.z);
      if (far < 0.05) return;
      turnTo(Math.atan2(pos.x - to.x, pos.z - to.z), motion);
      add(far / PACE + SOFT, motion, to);
    };
    const pause = (from: number, to: number) => from + (to - from) * rnd();
    // Something else now and then, for as long as it takes.
    const asides = (base: Motion, others: Motion[], from: number, to: number) => {
      for (let i = 0; i < 6; i++) {
        add(pause(from, to), base);
        const m = others[i % others.length];
        add(m.once?.duration ?? LOOK_SEC, m);
      }
    };
    switch (r.habit) {
      case 'sweep':
        for (const p of r.path ?? [r.at]) {
          goTo(p, withBroom());
          const way = yaw;
          for (const off of [0.5, -0.6]) {
            turnTo(way + off * (0.6 + rnd() * 0.8), withBroom());
            add(1.7 * Math.round(pause(3, 6)), sweeping());
          }
          add(pause(0.8, 2), withBroom());
          if (rnd() < 0.5) add(3, withBroom('brow'));
        }
        break;
      case 'stroll':
        for (const p of r.path ?? [r.at]) {
          goTo(p, afoot());
          add(pause(0.3, 1.5), afoot());
          add(LOOK_SEC, afoot('look'));
          add(pause(0.5, 3), afoot());
        }
        break;
      case 'dance':
        for (const [kind, loops] of [['dance', 4], ['robot', 2], ['dance', 3], ['headbang', 3], ['crab', 3], ['cheer', 1]] as const) add(emoteClip(kind).duration * loops, dances(kind));
        break;
      case 'tea':
        asides(posed('cup'), [posed('cup', 'sip'), posed('cup', 'look'), posed('cup', 'sip')], 3, 8);
        break;
      case 'rail':
        asides(posed('rail'), [posed('rail', 'look'), posed('rail', 'chin')], 5, 12);
        break;
      case 'wall':
        asides(posed('wall'), [posed('wall', 'look')], 6, 14);
        break;
      case 'deal':
        asides(posed('deal'), [posed('deal', 'look'), posed('deal', 'waveR')], 8, 16);
        break;
      case 'sit':
        asides(posed('sit'), [posed('sit', 'look'), posed('sit', 'dangle')], 5, 12);
        break;
    }
    // Back to where the day began: a ring ends at its first point.
    if (r.path) {
      goTo(r.at, r.habit === 'sweep' ? withBroom() : afoot());
      turnTo(r.yaw, r.habit === 'sweep' ? withBroom() : afoot());
    }
    let t = 0;
    for (const s of this.steps) this.ends.push((t += s.sec));
    this.sec = t;
  }

  // `sec`: any clock that everybody shares.
  at(sec: number): Now {
    const t = ((sec % this.sec) + this.sec) % this.sec;
    let i = this.ends.findIndex((end) => t < end);
    if (i < 0) i = this.ends.length - 1;
    const s = this.steps[i];
    const into = t - (this.ends[i] - s.sec);
    const walks = s.from !== s.to;
    // Sets off and stops softly, at an even pace between.
    const far = (x: number) => (x < SOFT ? (x * x) / (2 * SOFT) : x > s.sec - SOFT ? s.sec - SOFT - (s.sec - x) ** 2 / (2 * SOFT) : x - SOFT / 2);
    const k = walks ? Math.min(1, far(into) / (s.sec - SOFT)) : 0;
    const u = s.turn ? into / s.sec : 0;
    let since = into;
    // The same motion over several steps (walking, turning) goes on.
    for (let j = i - 1; j >= 0 && this.steps[j].motion === s.motion; j--) since += this.steps[j].sec;
    return {
      pos: { x: s.from.x + (s.to.x - s.from.x) * k, y: s.from.y + (s.to.y - s.from.y) * k, z: s.from.z + (s.to.z - s.from.z) * k },
      yaw: s.yaw + s.turn * u * u * (3 - 2 * u),
      motion: s.motion,
      since,
    };
  }

  // Every way it walks, to check them against the map.
  *ways(): Generator<[Vec3, Vec3]> {
    for (const s of this.steps) if (s.from !== s.to) yield [s.from, s.to];
  }
}
