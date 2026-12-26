// The lists the server checks against and the staff page draws. Here and not in
// src/admin, because the server's image holds src/game only.

// What staff can do about a player.
export const ACTION_KINDS = ['note', 'warn', 'name', 'mute', 'boards', 'rating', 'suspend'] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
const HOUR = 3_600_000;
export const LENGTHS = { hour: HOUR, day: 24 * HOUR, week: 7 * 24 * HOUR, good: 0 } as const; // 0 = until somebody takes it back
export type Length = keyof typeof LENGTHS;
// The lengths each one takes; the others have none.
export const LENGTHS_OF: Partial<Record<ActionKind, readonly Length[]>> = { mute: ['hour', 'day', 'week', 'good'], suspend: ['day', 'week', 'good'] };

// Days a page of numbers shows.
export const SPANS = [7, 30, 90] as const;

export const PLAYER_SORTS = ['seen', 'new', 'level', 'games', 'kd', 'accuracy', 'coins', 'rating', 'reports'] as const;
export type PlayerSort = (typeof PLAYER_SORTS)[number];
export const PLAYER_LISTS = ['all', 'new', 'reported', 'stopped', 'staff', 'guests'] as const;
export type PlayerList = (typeof PLAYER_LISTS)[number];
