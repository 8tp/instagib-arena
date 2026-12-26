// The show of a case battle (docs/hub.md) as a function of the server's clock: what is to be
// seen at any moment. The screens, the cases in the lot and the sounds all go by it, so they
// fit together, and whoever comes later sees the same.
import { HUB_BATTLE } from './protocol';

// ms, from the burst of a round
export const BEAT = {
  fall: 2_100, // before it: the case leaves the sky …
  land: 1_260, // … and lies on the ground
  rattles: [850, 380],
  unlatch: 140, // … the latch springs open
  counts: 260, // after it: the sum has the thing in it
  keeps: 2_300, // so long the thing floats over its case. Then it goes over its owner's head
  call: 1_500, // after the last one: who has won …
  takes: 1_900, // … everything flies to them …
  arrives: 2_600, // … and the first of it is there
} as const;

export const burstAt = (startAt: number, n: number): number => startAt + HUB_BATTLE.firstMs + n * HUB_BATTLE.roundMs;

export type Beat = {
  round: number; // the one that is on, from 0
  t: number; // ms since its burst; less than 0: still to come
  burst: number; // rounds that have burst
  counted: number; // … and are in the sums
  called: boolean; // who won is said
  takes: boolean; // everything goes to them
  arrives: boolean; // … and is there
  end: number; // ms since the last burst
};
export function beatAt(startAt: number, rounds: number, clock: number): Beat {
  const since = clock - burstAt(startAt, 0);
  const done = (off: number) => Math.max(0, Math.min(rounds, Math.floor((since - off) / HUB_BATTLE.roundMs) + 1));
  const round = Math.max(0, Math.min(rounds - 1, Math.floor((since + BEAT.fall) / HUB_BATTLE.roundMs)));
  const end = clock - burstAt(startAt, rounds - 1);
  return { round, t: clock - burstAt(startAt, round), burst: done(0), counted: done(BEAT.counts), called: end >= BEAT.call, takes: end >= BEAT.takes, arrives: end >= BEAT.arrives, end };
}

// The picture of your own: closer while the cases rattle, back with the burst, and once more
// when everything arrives. What the angle of the lens is multiplied with.
const kick = (ms: number): number => (ms < 0 ? 0 : Math.min(1, ms / 60) * Math.exp(-ms / 170));
export function pushAt({ t, end, arrives }: Beat): number {
  const k = Math.max(0, Math.min(1, (t + BEAT.land) / BEAT.land));
  return 1 - 0.07 * (t < 0 ? k * k * (3 - 2 * k) : Math.exp(-t / 90)) + 0.035 * (arrives ? kick(end - BEAT.arrives) : kick(t));
}

// Every moment something happens at, in order.
export type Cue = { at: number; what: 'land' | 'rattle' | 'burst' | 'count' | 'lift' | 'call' | 'take' | 'arrive'; round: number };
export function cuesOf(startAt: number, rounds: number): Cue[] {
  const out: Cue[] = [];
  for (let round = 0; round < rounds; round++) {
    const at = burstAt(startAt, round);
    out.push({ at: at - BEAT.land, what: 'land', round }, ...BEAT.rattles.map((ms) => ({ at: at - ms, what: 'rattle', round } as const)), { at, what: 'burst', round }, { at: at + BEAT.counts, what: 'count', round });
    if (round < rounds - 1) out.push({ at: at + BEAT.keeps, what: 'lift', round });
  }
  const last = burstAt(startAt, rounds - 1);
  return [...out, { at: last + BEAT.call, what: 'call', round: rounds - 1 }, { at: last + BEAT.takes, what: 'take', round: rounds - 1 }, { at: last + BEAT.arrives, what: 'arrive', round: rounds - 1 }];
}
