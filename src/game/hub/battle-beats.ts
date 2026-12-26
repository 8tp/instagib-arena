// The show of a case battle (docs/hub.md) as a function of the server's clock: what is to be
// seen at any moment. The screens, the cases in the lot and the sounds all go by it, so they
// fit together, and whoever comes later sees the same.
import { HUB_BATTLE } from './protocol';

// ms, from the moment a round is known: both reels have stopped, and both things are out
export const BEAT = {
  fall: 3_850, // before it: the case leaves the sky …
  land: 3_200, // … lies on the ground …
  rattle: 2_900,
  unlatch: 2_740, // … its latch springs open …
  spins: 2_600, // … it bursts, and what could have been in it turns around its owner (battle-reel.ts)
  counts: 260, // after it: the sum has the thing in it
  keeps: 1_300, // so long the thing floats before its owner. Then it goes over their head
  call: 1_500, // after the last one: who has won …
  takes: 1_900, // … everything flies to them …
  arrives: 2_600, // … and the first of it is there
} as const;

export const knownAt = (startAt: number, n: number): number => startAt + HUB_BATTLE.firstMs + n * HUB_BATTLE.roundMs;
// How many rounds have begun to turn: what is on their cards may be told.
export const spunAt = (startAt: number, rounds: number, clock: number): number =>
  Math.max(0, Math.min(rounds, Math.floor((clock - knownAt(startAt, 0) + BEAT.spins) / HUB_BATTLE.roundMs) + 1));

export type Beat = {
  round: number; // the one that is on, from 0: its reels turn, or its things are looked at
  t: number; // ms since it is known; less than 0: still to come
  falls: number; // the one whose cases have come last, -1: none yet. They fall while the things of the last one float
  known: number; // rounds that are
  counted: number; // … and are in the sums
  called: boolean; // who won is said
  takes: boolean; // everything goes to them
  arrives: boolean; // … and is there
  end: number; // ms since the last one is known
};
export function beatAt(startAt: number, rounds: number, clock: number): Beat {
  const since = clock - knownAt(startAt, 0);
  // Rounds that have come `off` ms past the moment they are known.
  const past = (off: number) => Math.max(0, Math.min(rounds, Math.floor((since - off) / HUB_BATTLE.roundMs) + 1));
  const round = Math.min(rounds - 1, past(BEAT.keeps));
  const end = clock - knownAt(startAt, rounds - 1);
  return { round, t: clock - knownAt(startAt, round), falls: past(-BEAT.fall) - 1, known: past(0), counted: past(BEAT.counts), called: end >= BEAT.call, takes: end >= BEAT.takes, arrives: end >= BEAT.arrives, end };
}

// The cards, and then the thing, are before the names over their heads.
export function coversNames(startAt: number, rounds: number, clock: number): boolean {
  const { t } = beatAt(startAt, rounds, clock);
  return t > -BEAT.spins && t < BEAT.keeps;
}

// The picture of your own: closer while the reels turn, back when it is known, and once more
// when everything arrives. What the angle of the lens is multiplied with.
const kick = (ms: number): number => (ms < 0 ? 0 : Math.min(1, ms / 60) * Math.exp(-ms / 170));
export function pushAt({ t, end, arrives }: Beat): number {
  const k = Math.max(0, Math.min(1, (t + BEAT.spins) / BEAT.spins));
  return 1 - 0.07 * (t < 0 ? k * k * (3 - 2 * k) : Math.exp(-t / 90)) + 0.035 * (arrives ? kick(end - BEAT.arrives) : kick(t));
}

// Every moment something happens at, in order.
export type Cue = { at: number; what: 'fall' | 'spin' | 'known' | 'count' | 'lift' | 'call' | 'take' | 'arrive'; round: number };
export function cuesOf(startAt: number, rounds: number): Cue[] {
  const out: Cue[] = [];
  for (let round = 0; round < rounds; round++) {
    const at = knownAt(startAt, round);
    out.push({ at: at - BEAT.fall, what: 'fall', round }, { at: at - BEAT.spins, what: 'spin', round }, { at, what: 'known', round }, { at: at + BEAT.counts, what: 'count', round });
    if (round < rounds - 1) out.push({ at: at + BEAT.keeps, what: 'lift', round });
  }
  const last = knownAt(startAt, rounds - 1);
  out.push({ at: last + BEAT.call, what: 'call', round: rounds - 1 }, { at: last + BEAT.takes, what: 'take', round: rounds - 1 }, { at: last + BEAT.arrives, what: 'arrive', round: rounds - 1 });
  return out.sort((a, b) => a.at - b.at);
}
