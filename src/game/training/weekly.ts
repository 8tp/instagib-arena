// The weekly challenge: the same drill on the same seed for everybody, from Monday
// to Monday (UTC). Which one it is follows from the week's number alone, so the
// server and every browser agree without asking. Client + server; the menu reads it
// too, so it stays small.

import type { Loadout } from '../items/types';
import type { DrillId, Medal, Rule, WeeklyId } from './hud';

export type { WeeklyId } from './hud';

const FIRST_MONDAY = Date.UTC(1970, 0, 5);
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const weekOf = (now: number): number => Math.floor((now - FIRST_MONDAY) / WEEK_MS);
export const weekStart = (week: number): number => FIRST_MONDAY + week * WEEK_MS;

// Up by one with every change after which an old tape ends differently: movement,
// robots, bots, drills, the range itself (tests/tape.test.ts turns red then).
export const TAPE_RULES = 1;

// The seven challenges: a drill, for three of them with another end.
const HOW: Record<WeeklyId, { drill: DrillId; rule: Rule | null }> = {
  flick: { drill: 'flick', rule: null },
  course: { drill: 'course', rule: null },
  nomiss: { drill: 'flick', rule: 'nomiss' },
  climb: { drill: 'duel', rule: 'climb' },
  doors: { drill: 'doors', rule: null },
  air: { drill: 'air', rule: null },
  strikes: { drill: 'strafe', rule: 'strikes' },
};
// Old weeks keep what they were: a longer turn starts at a week of its own.
export const FIRST = 2972; // 21 December 2026
export const TURN: readonly WeeklyId[] = ['flick', 'course', 'nomiss', 'climb', 'doors', 'air', 'strikes'];

// Bronze, silver, gold and the fourth medal: hits, bots, seconds on the course. Not
// the limits of the drills (medals.ts): here everybody has as many tries as they
// like at the same robots. A simulated beginner gets bronze within ten tries, and an
// average player does not get gold (tests/weekly-fair.test.ts, which says how).
// The course's come from runs by a program too, not from people: it knows the best
// way, presses late and points a little wrong. The star is just above its fastest
// run without a fall (18.02 s), gold above most of its runs with one (19 to 22 s).
// To be moved when real runs are in: a run keeps the medal it was given then, and
// what that paid stays paid (server/weekly.ts).
export const MEDALS: Record<WeeklyId, readonly [number, number, number, number]> = {
  flick: [16, 24, 31, 33],
  course: [48, 34, 22, 18.5],
  nomiss: [3, 10, 25, 40],
  climb: [8, 13, 23, 27],
  doors: [11, 20, 29, 32],
  air: [8, 15, 24, 31],
  strikes: [7, 15, 32, 42],
};
export const medalOf = (id: WeeklyId, score: number): Medal =>
  MEDALS[id].filter((l) => (id === 'course' ? score <= l : score >= l)).length as Medal;

// Not every seed is fair: how many are passed over, week by week from FIRST, one
// digit each. Made by scripts/weekly-seeds.ts; run it again when TAPE_RULES goes up.
export const PASSED = '002100000000000012001001210010100002001000004000000200004000100001010020101000000201002001000000001000010';

export type Weekly = { week: number; id: WeeklyId; drill: DrillId; rule: Rule | null; seed: number; level: number };
export function weeklyOf(week: number): Weekly {
  const id = TURN[(((week - FIRST) % TURN.length) + TURN.length) % TURN.length];
  return { week, id, ...HOW[id], seed: seedOf(week, Number(PASSED[week - FIRST] ?? 0)), level: 1 };
}
export const seedOf = (week: number, passed: number): number => Math.imul(week * 10 + passed + 1, 0x9e3779b1) >>> 0;

// One number to put runs in order, more is better: hits, then the time a hit took;
// bots beaten, then the time it took; on the course the time alone.
export function pointsFor(id: WeeklyId, run: { score: number; t: number; perHit: number | null }): number {
  if (id === 'course') return -Math.round(run.t * 1000);
  return run.score * 100_000 - Math.min(99_999, Math.round(id === 'climb' ? run.t * 100 : (run.perHit ?? 99) * 1000));
}

// ── what the server answers ─────────────────────────────────────────────────
export type WeeklyRow = { id: string; name: string; score: number; medal: number; admin: number; verified: number; looks?: Loadout };
// Your best of a week and the place it has; a guest's is the one it would have.
export type WeeklyPlace = { points: number; score: number; medal: number; tries: number; place: number; of: number; guest: boolean };
export type WeeklyBoard = {
  now: number; // the server's clock
  week: number;
  id: WeeklyId;
  rules: number;
  ends: number;
  board: WeeklyRow[];
  me: WeeklyPlace | null;
  before: number | null; // what you did when this challenge was last on
  last: { week: number; id: WeeklyId | 'race'; top: Pick<WeeklyRow, 'id' | 'name' | 'score' | 'looks'>[] } | null; // last week's best, until this week has three
  older: { week: number; race: boolean } | null; // the week before this one that anybody entered
};
// A finished week of "First to 20", the challenge until December 2026.
export type RaceRow = { id: string; name: string; ms: number | null; kills: number; admin: number; verified: number; place: number; looks?: Loadout }; // ms null: a bot was faster
export type RaceBoard = { week: number; board: RaceRow[]; me: RaceRow | null; older: number | null };
