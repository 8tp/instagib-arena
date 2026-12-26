// The Lawn (mines), in a 1440x810 window: five by five pieces of turf in a wooden frame.
export const N = 5;
export const TILE = { w: 98, h: 82 } as const;
export const BED = { x: 262, y: 216 } as const; // left top of the first piece
export const tileX = (i: number): number => BED.x + (i % N) * TILE.w + TILE.w / 2;
export const tileY = (i: number): number => BED.y + Math.floor(i / N) * TILE.h + TILE.h / 2;
export const SIGN = { x: 1004, y: 330 } as const;
export const PEEK = { x: 1000, y: 124 } as const; // your robot behind the fence
