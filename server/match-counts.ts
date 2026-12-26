// How the matches go, counted while they are played: per day, map and mode, and nothing
// about anybody. Shown under Game on the staff page; what each count means to a reader
// is in src/admin/Game.tsx.
import { CLOSE, NEAR, RATING_STEPS, WAIT_STEPS } from '../src/game/count-groups';
import { count } from './day-totals';

const AT_ONCE = 2000; // ms after a player can be hit again

const both = (map: string, mode: string, key: string, n = 1): void => {
  count(`map.${map}.${key}`, n);
  count(`mode.${mode}.${key}`, n);
};

// A match was played to its end. `ahead`: by how much the winner led, as a part of what it
// takes to win. null: somebody left, so the score says nothing.
export function matchOver(map: string, mode: string, ms: number, ahead: number | null): void {
  both(map, mode, 'n');
  both(map, mode, 'ms', Math.max(0, ms));
  if (ahead !== null) both(map, mode, ahead <= CLOSE ? 'close' : ahead <= NEAR ? 'near' : 'far');
}
// One person's match, to the end or not.
export function satDown(map: string, mode: string, left: boolean): void {
  both(map, mode, 'seats');
  if (left) both(map, mode, 'left');
}
// A person was hit. `since`: ms after the spawn's protection was over.
export function died(map: string, mode: string, since: number): void {
  both(map, mode, 'deaths');
  if (since < AT_ONCE) both(map, mode, 'soon');
}
// A vote somebody took part in.
export function voted(votes: ReadonlyMap<string, number>): void {
  const all = [...votes.values()].reduce((a, b) => a + b, 0);
  if (all === 0) return;
  for (const [map, n] of votes) {
    count(`map.${map}.offered`, all); // so many could have picked it
    if (n) count(`map.${map}.picked`, n);
  }
}
const stepOf = (n: number, steps: readonly number[]): number => { const i = steps.findIndex((s) => n < s); return i < 0 ? steps.length : i; };
// Two who searched were put together.
export function rankedMet(waited: readonly number[], apart: number): void {
  for (const ms of waited) count(`ranked.wait.${stepOf(ms / 1000, WAIT_STEPS)}`);
  count(`ranked.apart.${stepOf(apart, RATING_STEPS)}`);
}
export const rankedGaveUp = (): void => count('ranked.gaveup');
