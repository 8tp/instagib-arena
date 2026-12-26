// Where everything is in Drop, in a 1440x810 window: strings of lights hang from a mast, a
// robot's head falls through them, pickups wait below.
export const MID = 720;
export const TOP = 178; // y of the first string
export const FLOOR = 652; // where the pickups stand
export const PLANK = 134; // the robot stands here
export const PARK = 652 + 30; // the pickups' wheels
export const LAST = 556; // y of the last string
export const WIDE = 806; // from the first pocket to the last

export type Rows = 8 | 12 | 16;
export const gapX = (rows: Rows): number => WIDE / (rows + 1);
export const gapY = (rows: Rows): number => (LAST - TOP) / (rows - 1);
// String r has r + 3 lamps.
export const pinX = (rows: Rows, r: number, k: number): number => MID + (k - (r + 2) / 2) * gapX(rows);
export const pinY = (rows: Rows, r: number): number => TOP + r * gapY(rows);
export const pocketX = (rows: Rows, k: number): number => MID + (k - rows / 2) * gapX(rows);
export const DESK = { x: 196, y: 682, w: 1048, h: 112 } as const;
