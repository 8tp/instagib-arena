// The groups things are counted in, so the server and the staff page agree: a change here
// changes what is counted from then on, not the days before.
export const CLOSE = 0.15; // of what it takes to win: 4 kills in a match to 25
export const NEAR = 0.4;
export const WAIT_STEPS = [10, 30, 60, 180] as const; // seconds
export const RATING_STEPS = [50, 100, 200, 400] as const;
export const SITS = [2, 4, 8] as const; // matches in one sitting: 1, 2 to 3, 4 to 7, 8 and more
export const AIM_LEVELS = [5, 15, 30] as const; // what people aim with: how much they have played
export const FPS_STEPS = [30, 55, 90, 140] as const;
export const LOAD_STEPS = [1000, 2000, 4000, 8000, 15_000] as const; // ms
export const LOOKS = ['full', 'own', 'fast'] as const; // graphics: everything on, some of it off, Fast mode
