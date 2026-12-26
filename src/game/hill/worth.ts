// What time on the hill is worth away from the board: a little XP, and the
// "10 seconds in one go" that achievements count.
//
// The points on the board are for the match. A second pays only while it is
// fought over: somebody of another side stood on this hill, or killed or fell at
// it, moments ago. So one person on a hill in a quiet room earns nothing, and
// nobody earns more than HILL_XP_CAP a match. People meet more here: a fifth more
// kills a minute than in a free-for-all with the same people (scripts/hill-sim.ts),
// so each pays a fifth less, and a minute of either mode is worth the same.
export const HILL_KILL_XP = 8; // instead of XP_PER_KILL, and a headshot with it
export const HILL_XP = 0.5; // a second
export const HILL_XP_CAP = 30; // a match
export const FOUGHT_MS = 15_000;
export const LONG_HOLD = 10; // seconds in one go that make it a hill held

export const hillXp = (seconds: number): number => Math.min(HILL_XP_CAP, Math.floor(seconds * HILL_XP));
