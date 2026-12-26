// Every number that decides how fast players get things: prices, odds, promises,
// the case meter, what matches, goals, achievements and levels pay, and what a
// repeat gives back. Change them here, in one commit, and nowhere else. The
// server pays from this file, and every price, odd and counter on screen reads it.
//
// After a change: node --import tsx scripts/economy-sim.mts (30 s) shows what a
// player gets by hour 1, 5 and 20. Put its first table in EXPECTED below, and
// the admin page (Economy, "New players, hour by hour") compares it with real
// players. ⛁ = credits.
import type { FeatTier } from './achievements';
import type { Tier } from './items/types';
import type { Medal } from './types';

// ── Cases ────────────────────────────────────────────────────────────────────
export const CASE_COST = 100; // ⛁, any standard case
export const VAULT_COST = 400;
export const CASE_ODDS: Record<Tier, number> = {
  common: 0.5, uncommon: 0.27, rare: 0.125, epic: 0.065, legendary: 0.03, relic: 0.01, unobtainable: 0,
};
export const VAULT_ODDS: Record<Tier, number> = {
  common: 0.2, uncommon: 0.3, rare: 0.27, epic: 0.15, legendary: 0.06, relic: 0.02, unobtainable: 0,
};
// Promises on top of the fixed, published odds (shown next to them): the first
// opens never repeat an item you hold, and each of these tiers "or better"
// always comes by that open since your last one, across every case.
export const CASE_PROMISES = { noDupes: 6, epicWithin: 10, legendaryWithin: 40, relicWithin: 150 } as const;
// Quality chances per open (docs/economy.md §1).
export const QUALITY_ODDS = {
  unusualHat: 0.05,
  unusualHatLegendaryPlus: 0.12,
  unusualEmote: 0.05,
  strange: 0.2, // finishes, beams, finishers
  killstreak: 0.12, // finishes
  professional: 0.04, // finishes (subset of killstreak)
} as const;

// ── What an item is worth ────────────────────────────────────────────────────
// What a spare one gives back. Five spare Commons buy a standard case.
export const SALVAGE: Record<Tier, number> = {
  common: 20, uncommon: 26, rare: 40, epic: 100, legendary: 350, relic: 1500, unobtainable: 10000,
};
// Buying one chosen item outright, with earned credits (never money), so bad
// luck never keeps anyone from an item. Bought items roll no qualities: an
// Anomalous only ever comes from a case.
export const BUY_PRICE: Partial<Record<Tier, number>> = { common: 75, uncommon: 150, rare: 300, epic: 800, legendary: 2000, relic: 6000 };

// ── Free cases ───────────────────────────────────────────────────────────────
// Matches with nobody real in them (offline, or only server bots) that fill the
// meter in one UTC day, two cases' worth; past it those with server bots stop
// moving goals too (server/bot-worth.ts).
export const BOT_MATCHES_A_DAY = 6;
// The case meter: finished matches per case, and what makes a match count.
export const METER = {
  of: 3,
  minShare: 0.5, // of the match, spent in it
  minMs: 60_000,
  minShots: 10,
  minMetres: 100, // moved under your own steam (matches on the server)
  offlineGapMs: 60_000, // between two practice matches that count
} as const;
// For finishing the whole set of goals, once a day and once a week.
export const SET_CASES: Record<'daily' | 'weekly', number> = { daily: 1, weekly: 2 };
export const FEAT_CASES: Record<FeatTier, number> = { 1: 0, 2: 0, 3: 1, 4: 3 };
export const FIRST_MATCH_CASES = 1; // after a new account's first finished match
export const FIRST_CASE_LEVEL = 2; // one of a new player's three spread-out free cases
export const levelHasCase = (level: number): boolean => level === FIRST_CASE_LEVEL || level % (level <= 50 ? 3 : 5) === 0;

// ── XP for medals ────────────────────────────────────────────────────────────
// On top of a kill's own XP, online only, for what the server saw itself. A
// triple pays the double's and then its own. Scaled down like the kill when the
// victim is the same one again and again, and capped for a match.
export const MEDAL_XP: Partial<Record<Medal, number>> = {
  'double-kill': 5, 'multi-kill': 10, 'ultra-kill': 20, // two, three, four
  'monster-kill': 30, overload: 30, meltdown: 30, blackout: 30, extinction: 30, // five to nine
  'first-blood': 5,
  'killing-spree': 5, rampage: 10, dominating: 10, unstoppable: 15, godlike: 20, // 5, 10, 15, 20, 30 without dying
};
export const MEDAL_XP_CAP = 100;

// ── ⛁ paid out ───────────────────────────────────────────────────────────────
export const CREDITS_PER_XP = 0.1; // a match pays its XP / 10
export const GOAL_CREDITS: Record<string, number> = {
  'daily:headshots': 30, 'daily:wins': 40, 'daily:kills': 30, 'daily:streak': 35, 'daily:games': 25,
  'weekly:headshots': 150, 'weekly:wins': 200, 'weekly:kills': 160,
};
// The weekly challenge: for the best medal of the week (none, bronze, silver, gold,
// the fourth), once. A better one later pays what is missing.
export const WEEKLY_MEDAL_CREDITS = [0, 40, 80, 150, 150] as const;
export const FEAT_CREDITS: Record<FeatTier, number> = { 1: 10, 2: 25, 3: 50, 4: 100 };
// A level with no item pays credits: more the higher it is, twice as much on
// every 5th, and a bonus on every 25th on top of whatever else it holds.
export const ROAD_BONUS_EVERY = 25;
export function roadFillerCredits(level: number): number {
  const amt = Math.round((40 + 3 * level) / 10) * 10;
  return level % 5 === 0 ? amt * 2 : amt;
}
export function roadMilestoneCredits(level: number): number {
  return level % ROAD_BONUS_EVERY === 0 ? (level / ROAD_BONUS_EVERY) * 500 : 0;
}
// A new account starts with one case's worth and one free case; the next two
// come after its first finished match and at level 2. Above level 1: the
// one-time v3 reset grant.
export const ONBOARDING = {
  credits: (level: number) => (level <= 1 ? 100 : Math.min(3000, 300 + 25 * level)),
  rolls: (level: number) => (level >= 20 ? 12 : level >= 10 ? 8 : level >= 5 ? 5 : level >= 2 ? 3 : 1),
} as const;

// ── What the simulation says these numbers give ──────────────────────────────
// Half the matches with people, half alone with bots. `opens` is the total by
// that hour of play; `repeats` the share of them the player already held; `paid`
// ⛁ received per hour of play up to it, repeats salvaged.
export const EXPECTED: readonly { hours: number; opens: number; repeats: number; paid: number }[] = [
  { hours: 1, opens: 18, repeats: 0.05, paid: 680 },
  { hours: 5, opens: 63, repeats: 0.24, paid: 480 },
  { hours: 20, opens: 247, repeats: 0.58, paid: 580 },
];

// ── The games corner (docs/casino.md) ────────────────────────────────────────
// Coins only. What the games themselves pay is in src/game/casino/.
export const CASINO = {
  bets: [5, 10, 25, 50, 100, 250],
  mostWon: 10_000, // ⛁ from one round, a jackpot apart: it decides the largest bet of each game
  lossADay: 2_000, // ⛁, bets minus wins since midnight UTC; then it is good night
  waitMs: 10 * 60_000, // an open round nobody goes on with is closed after this
  // A jackpot each: what the house puts in to begin with, the part of every bet that goes in,
  // the chance for every coin bet, and the largest bet.
  pots: {
    popcorn: { base: 300, share: 0.02, oneIn: 12_500, most: 50 },
    double: { base: 600, share: 0.02, oneIn: 24_000, most: 50 },
    overcharge: { base: 1_250, share: 0.02, oneIn: 50_000, most: 25 },
  },
} as const;
