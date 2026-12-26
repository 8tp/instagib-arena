// Popcorn and Overcharge in a 1440x810 window: three reels at the same place, each machine
// with a front of its own around them (lab/casino-bake/trio.ts bakes it from these numbers).
export const REELS = 3;
export const ROWS = 3;
export const GAP = 8;
export const GLASS = { x: 423, y: 198, w: 594, h: 366 } as const;
export const CELL = { w: (GLASS.w - GAP * (REELS - 1)) / REELS, h: GLASS.h / ROWS } as const;
export const cellX = (reel: number): number => GLASS.x + reel * (CELL.w + GAP);
export const cellY = (row: number): number => GLASS.y + row * CELL.h;
export const BOARD = { x: 440, y: 114, w: 560, h: 44 } as const; // the letter board
export const SIGN = { x: 460, y: 21, w: 520, h: 76, size: 58 } as const;
export const SHELF = 668; // where the tubs or the lamps stand, one under each reel

// Popcorn: a glass case on both sides, the corn in it as high as HEAP.
export const CASES = [{ x: 246, y: 204, w: 138, h: 352 }, { x: 1056, y: 204, w: 138, h: 352 }] as const;
export const HEAP = 432;
export const WHEELS = [298, 1142] as const;
// Overcharge: two insulators with a ball on top, a glass tube, a dial.
export const BALLS = [{ x: 326, y: 34 }, { x: 1114, y: 34 }] as const;
export const TUBE = { x: 315, y: 380, w: 74, h: 262 } as const; // its middle
export const DIAL = { x: 1130, y: 310, r: 73 } as const;

// Where a point `z` in front of the machine is seen: the oven's camera stands 2400 away.
export const seen = (x: number, y: number, z: number): [number, number] => { const k = 2400 / (2400 - z); return [720 + (x - 720) * k, 405 + (y - 405) * k]; };
// Bulbs around the sign, in the order in which the light runs.
export const bulbs: readonly (readonly [number, number])[] = (() => {
  const { x, y, w, h } = SIGN;
  const out: [number, number][] = [];
  for (let i = 0; i < 4; i++) out.push([x + 9, y + h - 9 - (i * (h - 18)) / 4]);
  for (let i = 0; i <= 18; i++) out.push([x + 9 + (i * (w - 18)) / 18, y + 9]);
  for (let i = 1; i <= 4; i++) out.push([x + w - 9, y + 9 + (i * (h - 18)) / 4]);
  return out;
})();
