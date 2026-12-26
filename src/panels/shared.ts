// Shapes shared by the menu's Ranked and Leaderboard pages.
import type { Loadout } from '../game/items/types';

// Shared profile shape from GET /api/ranked/me (mirrors server db.ts RankedProfile).
export type RankedProfile = {
  id: string;
  userName: string;
  rating: number | null; // null: still placing
  peak: number;
  games: number;
  wins: number;
  losses: number;
  streak: number;
  rank: number;
  provisional: boolean;
  looks?: Loadout;
};
export type RankedLeaderEntry = {
  id: string;
  userName: string;
  rating: number | null; // null: still placing
  games: number;
  wins: number;
  losses: number;
  streak: number;
  admin: boolean;
  verified: boolean;
  looks?: Loadout;
};

