// The Jukebox (video poker), in a 1440x810 window.
export const ARCH = { x: 720, y: 304, rx: 512, ry: 292, foot: 690 } as const; // outer edge; y = where the arch begins
export const HANDS = { x: 414, y: 158, w: 612, h: 126 } as const; // the title strips
export const CARD = { w: 124, h: 172, gap: 14, y: 408 } as const; // y = middle
export const cardX = (i: number): number => 720 + (i - 2) * (CARD.w + CARD.gap);
export const KEY = { w: 110, h: 44, y: 536 } as const;
// The glass tubes, from the outside in: how far inside the outer edge.
export const TUBES = [24, 54] as const;
export const tubePoint = (inset: number, k: number): readonly [number, number] => {
  // k 0..1 from the left foot over the top to the right foot.
  const [rx, ry] = [ARCH.rx - inset, ARCH.ry - inset];
  const leg = ARCH.foot - 40 - ARCH.y;
  const bow = Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
  const all = leg * 2 + bow;
  const at = k * all;
  if (at < leg) return [ARCH.x - rx, ARCH.y + leg - at];
  if (at > leg + bow) return [ARCH.x + rx, ARCH.y + (at - leg - bow)];
  const a = Math.PI - ((at - leg) / bow) * Math.PI;
  return [ARCH.x + Math.cos(a) * rx, ARCH.y - Math.sin(a) * ry];
};
