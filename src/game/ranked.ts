// What the server and a client tell each other between "Find a match" and the first
// frag of a ranked duel. Times are the server's clock.
import { rankedTierName } from './constants';
import type { AimKind } from './aim-kind';
import type { Loadout } from './items/types';

export const READY_SEC = 10;
export const REMATCH_SEC = 15;
// This many matches find out where somebody belongs. Until then there is no rating and no
// place to show, only how far along they are.
export const PLACEMENT_GAMES = 5;
export const placementText = (played: number): string => `${played} of ${PLACEMENT_GAMES}`;
export const placementTitle = (played: number): string => `Placement ${placementText(played)}`; // under a name

// Played this many in a season: a title for it, with the best rank they had.
export const SEASON_GAMES = 10;
export const seasonTitleId = (season: number, rating: number): string => `title.season${season}.${rankedTierName(rating).toLowerCase()}`;
// On the ranked page (GET /api/ranked/leaderboard).
export type RankedSeason = {
  id: number;
  name: string;
  endsAt?: string; // when the day is known
  games: number; // yours, this season
  titleAt: number; // from so many on there is a title at its end
  last?: { name: string; rating: number; tier: string; games: number; title: boolean }; // the one before, if you were placed in it. `rating`: your best
};

export type RankedCounts = 1 | 0.5 | 0.25 | 0; // 0: unrated, the same two for the fourth time today

export type RankedStatusMessage = {
  type: 'ranked-status';
  state: 'idle' | 'searching';
  since?: number;
  alone?: boolean; // nobody else has been looking for some minutes. Never how many are
  // Why you are not in the queue: no account, playing ranked in another tab, or an
  // opponent was there and you didn't press Ready.
  reason?: 'account' | 'in-match' | 'not-ready';
  again?: number; // not ready twice in a row: from when you can search again
};
// An opponent. Both have until `until` to press Ready, and may strike one map with it.
export type RankedFoundMessage = {
  type: 'ranked-found';
  id: string;
  until: number;
  opponent: { name: string; looks: Loadout; rating: number | null; aim?: AimKind }; // null: not placed yet
  maps: string[];
  counts: RankedCounts;
  placement?: { n: number; of: number }; // yours: this is the n-th match before you get a rating
  rematch?: true; // the one you have just played, once more? Ready is yes; nothing happens to who doesn't
};
export type RankedReadyMessage = { type: 'ranked-ready'; id: string; you: boolean; they: boolean };
// It isn't happening: you (cancelled, or not ready in time) or they. `searching`: you are
// still in the queue, in your old place.
export type RankedOffMessage = { type: 'ranked-off'; id: string; reason: 'you' | 'they'; searching: boolean };

export type RankedLineMessage = RankedStatusMessage | RankedFoundMessage | RankedReadyMessage | RankedOffMessage;

export type RankedAsk =
  | { type: 'ranked-queue'; ready?: boolean; aim?: AimKind } // ready: this client shows the question
  | { type: 'ranked-cancel' }
  | { type: 'ranked-ready'; id: string; strike?: string };
