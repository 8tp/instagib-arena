// The baked pictures (lab/casino-bake) and what is made from them once: smears for things
// that rush past, lights, numbers. Fetched when somebody sits down, not before.
import ART from './art/art.json';

const FILES = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' });
export type ArtName = keyof typeof ART;
export type Sprite = { img: HTMLImageElement; x: number; y: number; w: number; h: number };

const got = new Map<string, Sprite>();
export const artUrl = (name: ArtName): string => FILES[`./art/${name}.webp`];
export const artBox = (name: ArtName): readonly number[] => ART[name];

export async function loadArt(names: readonly ArtName[]): Promise<void> {
  await Promise.all(names.filter((n) => !got.has(n)).map(async (n) => {
    const img = new Image();
    img.src = artUrl(n);
    await img.decode();
    const [x, y, w, h] = ART[n];
    got.set(n, { img, x, y, w, h });
  }));
}
export const art = (name: ArtName): Sprite => {
  const s = got.get(name);
  if (!s) throw new Error(`picture ${name} isn't loaded`);
  return s;
};
export const names = (start: string): ArtName[] => (Object.keys(ART) as ArtName[]).filter((n) => n.startsWith(start));

type G = CanvasRenderingContext2D;
// The same picture as one color, laid over it when the light goes.
const shapes = new Map<string, HTMLCanvasElement>();
function shape(name: ArtName, color: string): HTMLCanvasElement {
  const key = `${name}${color}`;
  let c = shapes.get(key);
  if (!c) {
    const { img } = art(name);
    shapes.set(key, (c = document.createElement('canvas')));
    [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
  }
  return c;
}
// Drawn around its own middle, as it was in the oven.
export function put(g: G, name: ArtName, x: number, y: number, o: { s?: number; sx?: number; sy?: number; rot?: number; a?: number; dark?: number; color?: string } = {}): void {
  const p = art(name);
  const { s = 1, sx = 1, sy = 1, rot = 0, a = 1, dark = 0, color = '#0c0620' } = o;
  if (a <= 0.003 || !s) return;
  const was = g.globalAlpha;
  g.globalAlpha = was * a;
  const over = dark > 0.01 ? shape(name, color) : null;
  if (rot || sx !== 1 || sy !== 1) {
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    g.scale(s * sx, s * sy);
    g.drawImage(p.img, p.x, p.y, p.w, p.h);
    if (over) { g.globalAlpha = was * a * dark; g.drawImage(over, p.x, p.y, p.w, p.h); }
    g.restore();
  } else {
    g.drawImage(p.img, x + p.x * s, y + p.y * s, p.w * s, p.h * s);
    if (over) { g.globalAlpha = was * a * dark; g.drawImage(over, x + p.x * s, y + p.y * s, p.w * s, p.h * s); }
  }
  g.globalAlpha = was;
}

// A soft round light, to be added to what is there.
const lights = new Map<string, HTMLCanvasElement>();
export function light(color: string): HTMLCanvasElement {
  const had = lights.get(color);
  if (had) return had;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.12, 0.62], [0.3, 0.25], [0.6, 0.06], [1, 0]] as const) r.addColorStop(at, `${color}${Math.round(a * 255).toString(16).padStart(2, '0')}`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  lights.set(color, c);
  return c;
}
export function shine(g: G, color: string, x: number, y: number, r: number, a = 1): void {
  if (a <= 0.004) return;
  const [was, op] = [g.globalAlpha, g.globalCompositeOperation];
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = was * Math.min(1, a);
  g.drawImage(light(color), x - r, y - r, r * 2, r * 2);
  g.globalAlpha = was;
  g.globalCompositeOperation = op;
}

export function canvasOf(w: number, h: number, k: number, draw: (g: G) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.ceil(w * k), Math.ceil(h * k)];
  const g = c.getContext('2d')!;
  g.scale(k, k);
  draw(g);
  return c;
}

// Numbers with a body. `size` is their height; every digit has its own bump.
const WIDE: Record<string, number> = { '1': 0.58, ',': 0.27, '.': 0.27 };
const FILE: Record<string, string> = { ',': 'comma', '+': 'plus', '.': 'dot' };
export const numberWidth = (text: string, size: number): number => [...text].reduce((w, c) => w + (WIDE[c] ?? 0.62) * size, 0);
export function bigNumber(g: G, text: string, x: number, y: number, size: number, o: { bump?: (i: number) => number; a?: number } = {}): void {
  const s = size / 70;
  let at = x - numberWidth(text, size) / 2;
  [...text].forEach((c, i) => {
    const w = (WIDE[c] ?? 0.62) * size;
    const b = o.bump?.(i) ?? 0;
    put(g, `num-${FILE[c] ?? c}` as ArtName, at + w / 2, y - b * size * 0.16, { s: s * (1 + b * 0.12), a: o.a });
    at += w;
  });
}
export const roundRect = (g: G, x: number, y: number, w: number, h: number, r: number): void => { g.beginPath(); g.roundRect(x, y, w, h, r); };
