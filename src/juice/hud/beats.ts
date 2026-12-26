// What a kill shows: which badges, in which order, and which XP rows. No DOM in
// here, so tests/juice.test.ts can hold it to the rules.
import type { Medal } from '../../game/types';
import type { BadgeId } from './badge-art';

// One reason a kill paid XP, as the server says it (KillXpPart in kill-xp.ts).
export type XpPart = { why: string; xp: number };

// multi and streak: only the highest of each shows. small: no words, sits beside.
export type BadgeKind = 'multi' | 'streak' | 'once' | 'small';
export type Badge = { art: BadgeId; words: string; kind: BadgeKind; rank: number };
const b = (art: BadgeId, words: string, kind: BadgeKind, rank = 0): Badge => ({ art, words, kind, rank });
const BADGES: Record<string, Badge> = {
  'double-kill': b('double', 'Double kill', 'multi', 2),
  'multi-kill': b('triple', 'Triple kill', 'multi', 3),
  'ultra-kill': b('quad', 'Quad kill', 'multi', 4),
  'monster-kill': b('penta', 'Penta kill', 'multi', 5),
  overload: b('overload', 'Overload', 'multi', 6),
  meltdown: b('meltdown', 'Meltdown', 'multi', 7),
  blackout: b('blackout', 'Blackout', 'multi', 8),
  extinction: b('extinction', 'Extinction', 'multi', 9),
  'killing-spree': b('spree', 'Killing spree', 'streak', 5),
  rampage: b('rampage', 'Rampage', 'streak', 10),
  dominating: b('dominating', 'Dominating', 'streak', 15),
  unstoppable: b('unstoppable', 'Unstoppable', 'streak', 20),
  godlike: b('godlike', 'Godlike', 'streak', 30),
  'first-blood': b('first', 'First blood', 'once', 1),
  comeback: b('comeback', 'Comeback', 'once', 0),
  headshot: b('head', '', 'small', 1),
  'mid-air': b('air', '', 'small', 0),
};
export const badgeOf = (m: Medal | string): Badge | null => BADGES[m] ?? null;

export type BadgePlan = {
  queue: Badge[]; // one after the other, each its full time
  sides: Badge[]; // small, beside the first
};
const ORDER: BadgeKind[] = ['multi', 'streak', 'once'];

// Several kills first, then the streak, then First blood or Comeback. Of two
// kills with one rail only the highest is left: Triple is skipped on the way to
// Quad. Headshot and Jump shot stand alone only when there is nothing else.
export function planBadges(medals: Iterable<string>): BadgePlan {
  const got = [...new Set(medals)].map(badgeOf).filter((x): x is Badge => !!x).sort((x, y) => y.rank - x.rank);
  const queue: Badge[] = [];
  for (const kind of ORDER) {
    const all = got.filter((x) => x.kind === kind);
    queue.push(...(kind === 'once' ? all : all.slice(0, 1)));
  }
  const small = got.filter((x) => x.kind === 'small');
  return queue.length ? { queue, sides: small } : { queue: small.slice(0, 1), sides: small.slice(1) };
}

export type RowIcon = 'head+' | 'sight+' | 'flame+' | `${'first' | 'double' | 'triple' | 'quad' | 'penta' | 'overload' | 'meltdown' | 'blackout' | 'extinction'}+`;
export type XpRow = { icon: RowIcon; xp: number };

// "+10", and under it what came on top, by reason. The rows always add up to
// what the server paid; a part that paid nothing has no row.
export function xpRows(parts: readonly XpPart[]): XpRow[] {
  const sum = { kill: 0, head: 0, multi: 0, streak: 0, first: 0 };
  let top: Badge | null = null;
  for (const { why, xp } of parts) {
    const at = badgeOf(why);
    if (at?.kind === 'multi' && xp > 0 && (!top || at.rank > top.rank)) top = at;
    sum[why === 'headshot' ? 'head' : at?.kind === 'multi' ? 'multi' : why === 'streak' || at?.kind === 'streak' ? 'streak' : why === 'first-blood' ? 'first' : 'kill'] += xp;
  }
  const rows: XpRow[] = [
    { icon: 'head+', xp: sum.kill },
    { icon: 'sight+', xp: sum.head },
    { icon: `${(top?.art ?? 'double') as 'double'}+`, xp: sum.multi },
    { icon: 'flame+', xp: sum.streak },
    { icon: 'first+', xp: sum.first },
  ];
  return rows.filter((r) => r.xp > 0);
}
export const MAX_ROWS = 5;
