// The Top Shelf: things one has to earn first and then buy with coins. They are bound
// (never traded, sold or salvaged) and in no case. The conditions are counted by the
// server; nothing here changes how the game plays. THREE-free: client and server.
import type { StatKey } from './achievements';
import type { ItemInstanceWire } from './items/types';

// What an account has done that no achievement counts.
// perfect: matches won with ten kills or more, at most half of them on bots, without
// being hit once, in a room open to everybody. rankedTier: the best ever, 1 Bronze …
// 7 Grandmaster. mapsWon3: maps won three times each. firstWave: played a match
// before version 2.0; whoever didn't is not shown the thing at all. rushHours: Rush hours
// in which they finished a match, each counted once. levelOrMaster: the level, or 100 for
// whoever has been Master in ranked.
export type ShelfStat = StatKey | 'perfect' | 'rankedTier' | 'mapsWon3' | 'firstWave' | 'rushHours' | 'levelOrMaster';

export type ShelfThing = {
  id: string; // items/catalog.ts
  price: number; // coins, once it is earned
  stat: ShelfStat;
  goal: number;
  how: string; // what it wants, in a few words
};

const T = (id: string, price: number, stat: ShelfStat, goal: number, how: string): ShelfThing => ({ id, price, stat, goal, how });

// Cheapest first.
export const TOP_SHELF: readonly ShelfThing[] = [
  T('hat.firstwave', 0, 'firstWave', 1, 'You were here first'),
  T('face.incognito', 200, 'matches', 10, 'Finish 10 matches'),
  T('hat.colander', 250, 'heads', 100, '100 headshots'),
  T('hat.nightcap', 300, 'enders', 5, 'End 5 streaks'),
  T('rail.tape', 300, 'far', 5, '5 kills from 50 m'),
  T('dye.kohaku', 300, 'mapsWon', 3, 'Win on 3 maps'),
  T('rail.stitch', 350, 'podiums', 20, 'Top 3, 20 times'),
  T('spawn.parcel', 350, 'days', 7, 'Play on 7 days'),
  T('strike', 400, 'doubles', 10, '10 double kills'),
  T('gun.pencil', 400, 'level', 10, 'Level 10'),
  T('back.windup', 600, 'matches', 100, '100 matches'),
  T('hat.beehive', 1200, 'hillSeconds', 3600, 'An hour on the hill'),
  T('dye.kintsugi', 1500, 'comebacks', 3, '3 comeback wins'),
  T('parting.curtains', 2000, 'enders', 25, 'End 25 streaks'),
  T('hat.laurels', 2500, 'rankedTier', 3, 'Reach Gold in ranked'),
  T('gun.rosewindow', 4000, 'perfect', 1, 'A perfect match'),
  T('gun.shipinabottle', 5000, 'mapsWon3', 8, '3 wins on each of 8 maps'),
  T('gun.repeater', 8000, 'level', 60, 'Level 60'),

  // Cars for the Drive-in (hub/cars.ts). The sixth is everybody's.
  T('car.monster', 0, 'rushHours', 10, 'Play in 10 Rush hours'),
  T('car.pickup', 300, 'level', 10, 'Level 10'),
  T('car.muscle', 1500, 'level', 40, 'Level 40'),
  T('car.sports', 3000, 'level', 60, 'Level 60'),
  T('car.super', 8000, 'levelOrMaster', 100, 'Level 100 or Master'),
];

// GET /api/shelf, and what buying answers.
export type ShelfResp = { credits: number; list: { id: string; have: number; own?: boolean; fresh?: boolean }[] };
export type ShelfBuy =
  | { ok: true; item: ItemInstanceWire; credits: number; price: number }
  | { ok: false; error: 'guest' | 'unknown_def' | 'not_earned' | 'already_owned' | 'insufficient' };

const BY_ID = new Map(TOP_SHELF.map((t) => [t.id, t]));
export const shelfThing = (id: string): ShelfThing | undefined => BY_ID.get(id);
export const ON_SHELF: ReadonlySet<string> = new Set(BY_ID.keys());
