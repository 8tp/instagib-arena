// The achievements, as data (client + server, THREE-free). One line each: what
// is counted, how much of it, and what it gives. The server does the counting
// (server/achievements.ts) from results it already trusts; this file only says
// what the numbers mean, so the page and the server can never disagree.
//
// The four Unobtainables (items/catalog.ts) come only from here: one Black
// achievement each, in plain sight on the page.
//
// Rules for adding one: nothing that rewards throwing a match, farming one
// friend, spending money, or coming back every single day. Ids are permanent.

import type { GameId } from './casino/rules';
import { FEAT_CASES, FEAT_CREDITS } from './economy-numbers';
export { FEAT_CASES, FEAT_CREDITS };

// All of the hall, for the Grand Tour. By name: the menu doesn't load the rules (casino/rules.ts).
export const TOUR: readonly GameId[] = ['popcorn', 'double', 'overcharge', 'poker', 'mines', 'blackjack', 'drop'];

// Added up, or kept as a best, over a player's whole career.
export type StatKey =
  // added up
  | 'frags' | 'heads' | 'far' | 'doubles' | 'triples' | 'enders'
  | 'boosts' | 'boostKills' | 'wallJumps' | 'wallKills' | 'metres'
  | 'matches' | 'podiums' | 'wins' | 'winsFfa' | 'winsTdm' | 'winsDuel' | 'comebacks' | 'days' | 'fullHouse' | 'goals' | 'cases'
  // best so far
  | 'streak' | 'speed' | 'air' | 'accuracy'
  // read from the rest of the account
  | 'level' | 'owned' | 'worn' | 'modes' | 'mapsPlayed' | 'mapsWon' | 'regular' | 'regulars'
  // the odd ones
  | 'drought' | 'fell' | 'tauntKill' | 'gg' | 'byOne' | 'pointBlank' | 'even' | 'twins' | 'staff' | 'fresh' | 'divebomb' | 'nemesis' | 'dejaVu'
  // King of the Hill: seconds that were fought for, and goes of 10 in a row (hill/worth.ts)
  | 'hillSeconds' | 'hillsHeld'
  // the games hall (docs/casino.md, "Achievements"): what was bet, how many of its games, the rest once
  | 'hallBet' | 'hallGames' | 'hallNatural' | 'hallFour' | 'hallSteady' | 'hallJackpot' | 'hallAhead'
  // the Drive-in: different people traded with and beaten in a case battle, a sale from the car, the course
  | 'partners' | 'beaten' | 'carSales' | 'roofRuns' | 'roofGold'
  // kept for modes that are not built yet: nothing counts these today
  | 'weeklies' | 'rankedWins' | 'waterKills';
export type StatView = Partial<Record<StatKey, number>>;

// Categories, in page order. The last three are waiting for their modes: a
// category with no achievements is not shown.
export type FeatCat = 'aim' | 'streak' | 'move' | 'win' | 'map' | 'crew' | 'time' | 'kit' | 'odd' | 'hill' | 'lot' | 'hall' | 'weekly' | 'ranked' | 'water';
export const FEAT_CATS: readonly { id: FeatCat; label: string }[] = [
  { id: 'aim', label: 'Aim' },
  { id: 'streak', label: 'Streaks' },
  { id: 'move', label: 'Movement' },
  { id: 'win', label: 'Winning' },
  { id: 'map', label: 'Maps' },
  { id: 'crew', label: 'Company' },
  { id: 'time', label: 'Mileage' },
  { id: 'kit', label: 'Collection' },
  { id: 'odd', label: 'Odd jobs' },
  { id: 'hill', label: 'King of the Hill' },
  { id: 'lot', label: 'Drive-in' },
  { id: 'hall', label: 'Games hall' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'ranked', label: 'Ranked' },
  { id: 'water', label: 'Water' },
];

export type FeatTier = 1 | 2 | 3 | 4;
export const FEAT_TIER_LABEL: Record<FeatTier, string> = { 1: 'Bronze', 2: 'Silver', 3: 'Gold', 4: 'Black' };

export type Achievement = {
  id: string;
  cat: FeatCat;
  tier: FeatTier;
  name: string;
  how: string; // a few words; a hidden one shows them only once earned
  stat: StatKey;
  goal: number;
  unit?: 'm' | 'm/s' | 's' | '%'; // how the page writes the numbers
  hidden?: true;
  solo?: true; // may also be earned in a match against bots offline (client-reported)
  bots?: true; // a trick, done once: a frag on a server bot will do
  gives?: readonly string[]; // titles, card parts, items
  rank?: number; // which rank of a look that grows (earned-looks.ts)
};

const A = (cat: FeatCat, tier: FeatTier, id: string, name: string, how: string, stat: StatKey, goal: number, more: Partial<Achievement> = {}): Achievement =>
  ({ id, cat, tier, name, how, stat, goal, ...more });
const odd = (tier: FeatTier, id: string, name: string, how: string, stat: StatKey, more: Partial<Achievement> = {}): Achievement =>
  A('odd', tier, id, name, how, stat, 1, { hidden: true, ...more });

export const ACHIEVEMENTS: readonly Achievement[] = [
  // Aim
  A('aim', 1, 'first_frag', 'Contact', 'Kill someone', 'frags', 1, { solo: true, gives: ['emblem.reticle'] }),
  A('aim', 1, 'first_head', 'Clean Off', 'Land a headshot', 'heads', 1, { solo: true }),
  A('aim', 1, 'frags_10', 'Double Digits', '10 kills', 'frags', 10, { gives: ['hat.bottlecap', 'mark.coil'], rank: 1 }),
  A('aim', 1, 'frags_100', 'Three Figures', '100 kills', 'frags', 100, { gives: ['card.kiln', 'mark.coil'], rank: 2 }),
  A('aim', 2, 'frags_500', 'Paid in Slugs', '500 kills', 'frags', 500, { gives: ['border.rivet', 'mark.coil'], rank: 3 }),
  A('aim', 3, 'frags_2500', 'Worn Trigger', '2,500 kills', 'frags', 2500, { gives: ['card.slag', 'mark.coil'], rank: 4 }),
  A('aim', 4, 'frags_10000', 'Ten Thousand', '10,000 kills', 'frags', 10000, { gives: ['title.tenk'] }),
  A('aim', 2, 'heads_50', 'Above the Collar', '40 headshots', 'heads', 40, { gives: ['emblem.skull'] }),
  A('aim', 3, 'heads_500', 'Hat Remover', '400 headshots', 'heads', 400, { gives: ['border.rail'] }),
  A('aim', 1, 'far_1', 'Long Distance', 'Kill from 50 m', 'far', 1, { bots: true, gives: ['card.railshot', 'title.postcode'] }),
  A('aim', 4, 'far_200', 'Light Years', '200 kills from 50 m', 'far', 200, { gives: ['gun.celestial'] }),
  A('aim', 2, 'acc_35', 'Measured', '35% accuracy in a match', 'accuracy', 35, { unit: '%', gives: ['namefont.mono'] }),
  A('aim', 3, 'acc_50', 'Every Other One', '50% accuracy in a match', 'accuracy', 50, { unit: '%', gives: ['border.frost'] }),

  // Streaks
  A('streak', 1, 'double_1', 'Two Birds', '2 kills in 3 seconds', 'doubles', 1),
  A('streak', 2, 'triple_1', 'Clearance', '3 kills in 5 seconds', 'triples', 1, { gives: ['border.fuse'] }),
  A('streak', 1, 'streak_3', 'On a Roll', '3 kills without dying', 'streak', 3, { solo: true }),
  A('streak', 1, 'streak_5', 'Handful', '5 kills without dying', 'streak', 5, { gives: ['cardfx.embers'] }),
  A('streak', 2, 'streak_10', 'Untouched', '10 kills without dying', 'streak', 10, { gives: ['emblem.flame'] }),
  A('streak', 4, 'streak_20', 'Not a Scratch', '20 kills without dying', 'streak', 20, { gives: ['border.chain'] }),
  A('streak', 4, 'streak_25', 'Nothing Escapes', '25 kills without dying', 'streak', 25, { gives: ['gun.oblivion'] }),
  A('streak', 1, 'ender_1', 'Party’s Over', 'End a streak of 5', 'enders', 1, { gives: ['title.partysover'] }),
  A('streak', 4, 'ender_150', 'Off the Throne', 'End 150 streaks of 5', 'enders', 150, { gives: ['hat.void'] }),

  // Movement
  A('move', 1, 'boost_1', 'Lift-off', 'Shoot the floor and jump', 'boosts', 1, { solo: true, gives: ['emblem.rocket'] }),
  A('move', 1, 'boostkill_1', 'Air Mail', 'Kill someone mid-boost', 'boostKills', 1, { bots: true }),
  A('move', 3, 'boostkill_50', 'Frequent Flyer', '50 kills mid-boost', 'boostKills', 50, { gives: ['border.hazard'] }),
  A('move', 4, 'boostkill_300', 'Escape Velocity', '300 kills mid-boost', 'boostKills', 300, { gives: ['dye.horizon'] }),
  A('move', 1, 'wall_1', 'Off the Wall', 'Jump off a wall', 'wallJumps', 1),
  A('move', 1, 'wallkill_1', 'Ricochet', 'Kill someone off a wall-jump', 'wallKills', 1, { bots: true }),
  A('move', 3, 'wallkill_25', 'Wallflower', '25 kills off a wall-jump', 'wallKills', 25, { gives: ['card.grinder'] }),
  A('move', 1, 'speed_15', 'Picking Up', 'Strafe to 15 m/s', 'speed', 15, { unit: 'm/s', gives: ['namefont.wide', 'trail.afterburner'], rank: 1 }),
  A('move', 2, 'speed_20', 'Tailwind', 'Strafe to 20 m/s', 'speed', 20, { unit: 'm/s', gives: ['cardfx.streaks', 'trail.afterburner'], rank: 2 }),
  A('move', 3, 'speed_30', 'Slipstream', 'Strafe to 30 m/s', 'speed', 30, { unit: 'm/s', gives: ['title.slipstream', 'trail.afterburner'], rank: 3 }),
  A('move', 2, 'air_4', 'Hang Time', '4 seconds off the ground', 'air', 4, { unit: 's', gives: ['emblem.wing'] }),
  A('move', 3, 'marathon', 'Marathon', 'Run 42 km', 'metres', 42_195, { unit: 'm', gives: ['card.tide'] }),
  A('move', 4, 'metres_1000', 'Odometer', 'Run 1,000 km', 'metres', 1_000_000, { unit: 'm', gives: ['trail.afterburner'], rank: 4 }),

  // Winning
  A('win', 1, 'podium_1', 'Shiny', 'Finish in the top 3', 'podiums', 1, { gives: ['cardfx.motes'] }),
  A('win', 2, 'podium_10', 'Furniture', 'Top 3, 10 times', 'podiums', 10, { gives: ['border.bulbs'] }),
  A('win', 1, 'win_1', 'Paper Crown', 'Win a match', 'wins', 1, { gives: ['hat.crown.paper'] }),
  A('win', 2, 'win_10', 'Foil Crown', 'Win 10 matches', 'wins', 10, { gives: ['hat.crown.foil', 'card.glasswork'] }),
  A('win', 3, 'win_50', 'Brass Crown', 'Win 50 matches', 'wins', 50, { gives: ['hat.crown.brass', 'emblem.crown'] }),
  A('win', 4, 'win_150', 'Glass Crown', 'Win 150 matches', 'wins', 150, { gives: ['hat.crown.glass'] }),
  A('win', 2, 'modes_3', 'All-Rounder', 'Win in FFA, TDM and Duel', 'modes', 3, { gives: ['namefont.marker'] }),
  A('win', 2, 'comeback_1', 'Not Done Yet', 'Win after trailing by 5', 'comebacks', 1, { gives: ['emblem.anchor'] }),

  // Maps
  A('map', 1, 'maps_3', 'Look Around', 'Play 3 maps', 'mapsPlayed', 3, { gives: ['card.radar'] }),
  A('map', 2, 'maps_6', 'Surveyor', 'Play 6 maps', 'mapsPlayed', 6, { gives: ['card.blueprint'] }),
  A('map', 3, 'mapswon_5', 'Local Everywhere', 'Win on 5 maps', 'mapsWon', 5, { gives: ['title.local'] }),

  // Company
  A('crew', 1, 'regular_3', 'Again?', '3 matches with the same player', 'regular', 3, { gives: ['rail.sherbet'] }),
  A('crew', 2, 'regular_25', 'Old Rivals', '25 matches with the same player', 'regular', 25, { gives: ['card.koi', 'border.rope'] }),
  A('crew', 2, 'regulars_5', 'Usual Suspects', '5 matches each with 5 players', 'regulars', 5, { gives: ['emblem.table'] }),
  A('crew', 1, 'house_1', 'Full House', 'Finish a match with 8 players', 'fullHouse', 1),

  // Mileage: days are counted, never strung together
  A('time', 1, 'match_1', 'Clocked In', 'Finish a match', 'matches', 1, { solo: true }),
  A('time', 1, 'match_5', 'Settled In', 'Finish 5 matches', 'matches', 5, { gives: ['body.crumb'] }),
  A('time', 2, 'match_25', 'Broken In', '25 matches', 'matches', 25, { gives: ['border.film'] }),
  A('time', 3, 'match_200', 'Part of the Arena', '200 matches', 'matches', 200, { gives: ['card.cabinet'] }),
  A('time', 1, 'days_5', 'Night Bus', 'Play on 5 days', 'days', 5, { gives: ['rail.nightbus'] }),
  A('time', 2, 'days_20', 'Timetable', 'Play on 20 days', 'days', 20, { gives: ['card.splitflap'] }),
  A('time', 3, 'days_60', 'Evergreen', 'Play on 60 days', 'days', 60, { gives: ['border.vine'] }),
  A('time', 4, 'days_200', 'Lighthouse Keeper', 'Play on 200 days', 'days', 200, { gives: ['card.lighthouse', 'title.keeper'] }),
  A('time', 3, 'level_50', 'Top of the Road', 'Reach level 50', 'level', 50, { gives: ['title.summit', 'emblem.mountain'] }),

  // Collection
  A('kit', 1, 'case_1', 'Unboxing', 'Open a case', 'cases', 1),
  A('kit', 1, 'worn_3', 'Dressed Up', 'Wear a hat, face and back', 'worn', 3, { gives: ['cardfx.confetti'] }),
  A('kit', 1, 'owned_10', 'Shelf', 'Own 10 different items', 'owned', 10, { gives: ['back.aapack'] }),
  A('kit', 3, 'owned_40', 'Storage Unit', 'Own 40 different items', 'owned', 40, { gives: ['emblem.box'] }),
  A('kit', 2, 'goals_75', 'To-do List', 'Finish 75 goals', 'goals', 75, { gives: ['cardfx.petals'] }),

  // King of the Hill
  A('hill', 1, 'hill_1', 'Room with a View', 'Hold the hill 10 seconds in one go', 'hillsHeld', 1, { bots: true }),
  A('hill', 2, 'hill_600', 'Paying Rent', '10 minutes on the hill', 'hillSeconds', 600, { unit: 's' }),
  A('hill', 3, 'hill_50', 'Landlord', 'Hold the hill 10 seconds, 50 times', 'hillsHeld', 50, { gives: ['title.landlord'] }),

  // The Drive-in
  A('lot', 1, 'lot_trade', 'Handshake', 'Trade with somebody', 'partners', 1, { gives: ['title.handshake'] }),
  A('lot', 2, 'lot_trade5', 'Known Around Here', 'Trade with 5 people', 'partners', 5, { gives: ['title.known'] }),
  A('lot', 3, 'lot_trade25', 'Open All Hours', 'Trade with 25 people', 'partners', 25, { gives: ['title.allhours'] }),
  A('lot', 1, 'lot_battle', 'Case Closed', 'Win a case battle', 'beaten', 1, { gives: ['title.caseclosed'] }),
  A('lot', 1, 'lot_sale', 'Trunk Sale', 'Sell something from your car', 'carSales', 1, { gives: ['title.trunksale'] }),
  A('lot', 1, 'lot_run', 'Roof Run', 'Finish the course over the roofs', 'roofRuns', 1, { gives: ['title.roofrun'] }),
  A('lot', 3, 'lot_gold', 'Don’t Look Down', 'Finish the Roof Run in its gold time', 'roofGold', 1, { gives: ['title.lookdown'] }),

  // The games hall: a title each, never coins or cases (featCredits, featCases)
  A('hall', 1, 'hall_bet', 'Small Change', 'Place a bet', 'hallBet', 1, { gives: ['title.smallchange'] }),
  A('hall', 2, 'hall_10k', 'House Guest', 'Bet 10,000 in all', 'hallBet', 10_000, { gives: ['title.houseguest'] }),
  A('hall', 2, 'hall_tour', 'Grand Tour', 'Play every game in the hall', 'hallGames', TOUR.length, { gives: ['title.grandtour'] }),
  A('hall', 1, 'hall_natural', 'Natural', 'Get Blackjack from the deal', 'hallNatural', 1, { gives: ['title.natural'] }),
  A('hall', 2, 'hall_four', 'Four of a Kind', 'Get one at Jukebox Poker', 'hallFour', 1, { gives: ['title.four'] }),
  A('hall', 2, 'hall_steady', 'Steady Hands', 'Take 10 times your bet in The Minefield', 'hallSteady', 1, { gives: ['title.steady'] }),
  A('hall', 3, 'hall_jackpot', 'Jackpot', 'Win one', 'hallJackpot', 1, { gives: ['title.jackpot'] }),
  A('hall', 2, 'hall_ahead', 'Quit While Ahead', 'After 10 rounds, get up with double', 'hallAhead', 1, { gives: ['title.ahead'] }),

  // Odd jobs: hidden until they happen
  odd(1, 'odd_drought', 'Statistically Due', 'Miss 8 in a row, then get a kill', 'drought', { bots: true, gives: ['emblem.dice'] }),
  odd(1, 'odd_fell', 'Meant to Do That', 'Kill right after falling off', 'fell', { bots: true, gives: ['emblem.banana'] }),
  odd(1, 'odd_taunt', 'Worth It', 'Kill right after a taunt', 'tauntKill', { bots: true }),
  odd(1, 'odd_gg', 'Good Sport', 'Say gg after a match', 'gg', { gives: ['emblem.heart'] }),
  odd(2, 'odd_byone', 'Photo Finish', 'Win by one kill', 'byOne'),
  odd(1, 'odd_blank', 'Personal Space', 'Kill from arm’s length', 'pointBlank', { bots: true }),
  odd(1, 'odd_even', 'Balanced Books', 'As many kills as deaths, 10 or more', 'even', { gives: ['emblem.scales'] }),
  odd(1, 'odd_twins', 'Same Hat', 'Kill someone wearing your hat', 'twins'),
  odd(2, 'odd_staff', 'Overruled', 'Kill a staff member', 'staff'),
  odd(1, 'odd_fresh', 'Good Morning', 'Kill within 2 seconds of spawning', 'fresh', { bots: true, gives: ['cardfx.bubbles'] }),
  odd(1, 'odd_dive', 'Dive Bomb', 'Kill while falling fast', 'divebomb', { bots: true, gives: ['rail.kingfisher'] }),
  odd(2, 'odd_nemesis', 'Finally', 'Kill someone who got you 5 times', 'nemesis', { gives: ['title.finally'] }),
  odd(1, 'odd_deja', 'Déjà Vu', 'The same kills twice in a row', 'dejaVu', { gives: ['cardfx.static'] }),
];

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const achievementById = (id: string): Achievement | undefined => BY_ID.get(id);

// Which achievement gives a cosmetic (the first, for one that grows).
const GIVEN_BY = new Map<string, Achievement>();
for (const a of ACHIEVEMENTS) for (const g of a.gives ?? []) if (!GIVEN_BY.has(g)) GIVEN_BY.set(g, a);
export const achievementFor = (defId: string): Achievement | undefined => GIVEN_BY.get(defId);

export const BY_STAT: ReadonlyMap<StatKey, readonly Achievement[]> = (() => {
  const m = new Map<StatKey, Achievement[]>();
  for (const a of ACHIEVEMENTS) m.set(a.stat, [...(m.get(a.stat) ?? []), a]);
  return m;
})();

export const isMet = (a: Achievement, v: StatView): boolean => (v[a.stat] ?? 0) >= a.goal;

// May be earned on the server's own bots, within one match (server/bot-worth.ts).
export const onBots = (a: Achievement): boolean => !!(a.solo || a.bots);

// What it pays. The games hall gives titles alone, whatever the tier.
export const featCredits = (a: Achievement): number => (a.cat === 'hall' ? 0 : FEAT_CREDITS[a.tier]);
export const featCases = (a: Achievement): number => (a.cat === 'hall' ? 0 : FEAT_CASES[a.tier]);
// Not to be had, and not shown, where the hall and the case battles are closed (server/where-open.ts).
export const needsHall = (a: Achievement): boolean => a.cat === 'hall' || a.stat === 'beaten';

export const PIN_MAX = 3;
// Shares are shown only once this many accounts have played enough to count.
export const RARITY_MIN_PLAYERS = 50;

// What GET /api/achievements sends. A hidden one that isn't earned is only
// counted: its name and how never leave the server.
export type AchievementWire = { id: string; at?: number; have: number; share?: number };
export type AchievementsResp = {
  list: AchievementWire[];
  hiddenLeft: number;
  pins: string[];
};
// In a match reward reply: what this match earned.
export type AchievementEarned = { id: string; credits: number; cases?: number };

export function fmtStat(a: Achievement, n: number): string {
  if (a.unit === 'm') return `${(Math.floor(n / 100) / 10).toLocaleString('en-US')} km`;
  const v = a.unit ? Math.floor(n * 10) / 10 : Math.floor(n);
  return `${v.toLocaleString('en-US')}${a.unit ? (a.unit === '%' ? '%' : ` ${a.unit}`) : ''}`;
}
