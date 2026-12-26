// Where everything is on The Late Show, in a 1440x810 window. The model is baked from the
// same numbers (lab/casino-bake/late-show.ts), so what moves fits what stands still.
export const REELS = 5;
export const ROWS = 3;
export const GLASS = { x: 252, y: 202, w: 936, h: 366 } as const; // the screen's inside
export const GAP = 6; // between two strips of film
export const CELL = { w: (GLASS.w - GAP * (REELS - 1)) / REELS, h: GLASS.h / ROWS } as const;
export const EDGE = 17; // of a strip, with its holes
export const cellX = (reel: number): number => GLASS.x + reel * (CELL.w + GAP);
export const cellY = (row: number): number => GLASS.y + row * CELL.h;

export const BOARD = { x: 392, y: 102, w: 656, h: 44 } as const; // the letter board
export const SIGN = { y: 67, size: 60 } as const;

// Bulbs around the sign, in the order in which the light runs.
export const bulbs = (() => {
  const out: [number, number][] = [];
  const s = [[330, 19], [1110, 19], [1160, 105], [280, 105]] as const;
  const legs: [number, number, number, number, number][] = [
    [s[3][0], s[3][1], s[0][0], s[0][1], 4], [s[0][0], s[0][1], s[1][0], s[1][1], 26], [s[1][0], s[1][1], s[2][0], s[2][1], 4],
  ];
  for (const [ax, ay, bx, by, n] of legs) for (let i = 0; i < n; i++) out.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
  out.push([s[2][0], s[2][1]]);
  return out;
})();

export const ROAD = 664; // where the cars stand
export const CARS = [0, 1, 2, 3, 4].map((i) => ({ x: cellX(i) + CELL.w / 2, y: ROAD + 39 }));
export const DESK = { x: 196, y: 682, w: 1048, h: 112 } as const; // the controls stand on it
