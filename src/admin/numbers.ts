// What each number on the staff page means and how it is counted: one place, so a
// tile, a chart and its table say the same. The counting is in server/day-totals.ts.
import { compact, fmt } from './format';
import type { Totals } from './desk';

export type Num = {
  word: string;
  how: string; // one line, on hover
  of: (t: Totals) => number | null; // null: can't be said for this day
  show?: (n: number) => string;
  good?: 'up' | 'down';
  span?: 'most'; // of several days the highest one, not the sum
  part?: true; // a share or a length, not so many of something
};
const n = (t: Totals, key: string): number => t[key] ?? 0;
const hours = (h: number): string => `${h < 10 ? h.toFixed(1) : fmt(h)} h`;
export const share = (x: number): string => `${(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)}%`;
export const minutes = (ms: number): string => `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}`;

export const NUMBERS = {
  people: { word: 'People', how: 'Everybody who played, practice too, or signed in. Guests as well. Each one counts once a day.', of: (t) => (t.guests === undefined ? null : n(t, 'players') + t.guests), good: 'up' },
  players: { word: 'Players', how: 'With an account: everybody who played, practice too, or signed in. Each one counts once a day. Guests join in here once we have counted them long enough to compare.', of: (t) => n(t, 'players'), good: 'up' },
  accounts: { word: 'New accounts', how: 'Names made with a password. Guests who gave themselves a name don’t count.', of: (t) => n(t, 'accounts'), good: 'up' },
  played: { word: 'Matches', how: 'One for each person in each online match, so a duel counts as two.', of: (t) => n(t, 'played'), good: 'up' },
  time: { word: 'Time played', how: 'In online matches, everybody’s time added up.', of: (t) => n(t, 'ms') / 3_600_000, show: hours, good: 'up' },
  cases: { word: 'Cases opened', how: 'For coins, free ones too.', of: (t) => n(t, 'cases'), good: 'up' },
} satisfies Record<string, Num>;
export type NumId = keyof typeof NUMBERS;

export const showNum = (num: Num, v: number | null): string => (v === null ? '–' : (num.show ?? compact)(v));
