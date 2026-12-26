// Things you wear that grow with what you have done: one look, four ranks. Data
// only, client + server. Never items, like robots and card parts: you have them
// because of an achievement, and the rank you show is the best one reached
// (achievements.ts `rank`), worked out by the server each time it is asked. The
// look goes to everyone as { d, r } with r from 1 to 4.
import { ACHIEVEMENTS } from './achievements';
import { feat, type CardPart } from './card-parts';

export const TRAILS: readonly CardPart[] = [
  { id: 'trail.none', name: 'No Trail', blurb: '', rarity: 'common', source: { type: 'default' } },
  { id: 'trail.afterburner', name: 'Afterburner', blurb: 'Off the heels, faster than a run.', rarity: 'epic', source: feat('trail.afterburner') },
];
export const MARKS: readonly CardPart[] = [
  { id: 'mark.none', name: 'No Marks', blurb: '', rarity: 'common', source: { type: 'default' } },
  { id: 'mark.coil', name: 'Coil Marks', blurb: 'Burnt in, one coil at a time.', rarity: 'epic', source: feat('mark.coil') },
];

// What each rank is called, and its colour for a swatch.
export type EarnedRank = { name: string; color: string };
export const EARNED_RANKS: Readonly<Record<string, readonly EarnedRank[]>> = {
  'trail.afterburner': [
    { name: 'Bronze', color: '#c4552a' },
    { name: 'Silver', color: '#c4d4ea' },
    { name: 'Gold', color: '#ffbd1f' },
    { name: 'Author', color: '#8a52ff' },
  ],
  'mark.coil': [1, 2, 3, 4].map((n) => ({ name: `${n} of 4`, color: '#ff9a1a' })),
};
export const growsWithRank = (id: string): boolean => id in EARNED_RANKS;
export const earnedRank = (id: string, r: number | undefined): EarnedRank | undefined => EARNED_RANKS[id]?.[(r ?? 1) - 1];

const STEPS = new Map(Object.keys(EARNED_RANKS).map((id) => [id, ACHIEVEMENTS.filter((a) => a.rank && a.gives?.includes(id))]));
// The rank those achievements reach. 0 = not earned.
export const rankFrom = (id: string, earned: ReadonlySet<string>): number =>
  Math.max(0, ...(STEPS.get(id) ?? []).filter((a) => earned.has(a.id)).map((a) => a.rank ?? 0));
// The achievement behind one rank: how to get the next one.
export const rankStep = (id: string, r: number) => STEPS.get(id)?.find((a) => a.rank === r);
