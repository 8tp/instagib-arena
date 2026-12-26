// The bolt coin, turning: drawn once into a strip of frames, then stamped.
export const COIN_FRAMES = 16;
let strip: HTMLCanvasElement | null = null;
let at = 0;

export const COIN = { face: '#ffc71f', pit: '#e59a00', edge: '#b86c00', bolt: '#fff3d6', shine: '#ffe48a' } as const;

// The bolt in a -1..1 box.
export const BOLT: readonly (readonly [number, number])[] = [
  [0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14],
];

export function coinSprite(dpr: number): HTMLCanvasElement | null {
  const px = Math.round(48 * Math.max(1, dpr));
  if (strip && at === px) return strip;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = px * COIN_FRAMES;
  c.height = px;
  const g = c.getContext('2d');
  if (!g) return null;
  const R = px * 0.42;
  const T = px * 0.13; // thickness
  const disc = (x: number, r: number, sx: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, 0, Math.max(0.6, r * sx), r, 0, 0, Math.PI * 2);
    g.fill();
  };
  for (let i = 0; i < COIN_FRAMES; i++) {
    const a = (i / COIN_FRAMES) * Math.PI * 2;
    const sx = Math.abs(Math.cos(a));
    const side = Math.sin(a) * Math.sign(Math.cos(a) || 1); // which side the edge shows on
    g.save();
    g.translate(px * (i + 0.5), px / 2);
    const off = side * T;
    // The rim: the back disc, the band between, then the face.
    disc(off, R, sx, COIN.edge);
    g.fillStyle = COIN.edge;
    g.fillRect(Math.min(0, off), -R, Math.abs(off), R * 2);
    disc(0, R, sx, COIN.face);
    if (sx > 0.16) {
      disc(0, R * 0.72, sx, COIN.pit);
      g.fillStyle = COIN.bolt;
      g.beginPath();
      BOLT.forEach(([x, y], k) => (k ? g.lineTo(x * R * 0.86 * sx, y * R * 0.86) : g.moveTo(x * R * 0.86 * sx, y * R * 0.86)));
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  strip = c;
  at = px;
  return c;
}
