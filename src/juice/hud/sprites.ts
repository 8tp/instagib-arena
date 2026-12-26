// Badges as finished bitmaps, drawn once in spare moments while a match loads.
// During play a badge is only ever copied, so the first double kill costs the
// same as the tenth.
import { kitFont, kitFontReady } from '../kit-font';
import type { RowIcon } from './beats';
import { ALL_BADGES, ART, badgeDigits, badgeSvg, flameSvg, headSvg, placeDigits, placeSvg, sightSvg, type BadgeId, type Digits } from './badge-art';

// "double+" is that badge again, small, for a row of XP.
export type SpriteId = BadgeId | `place${number}` | 'ring' | RowIcon;

const made = new Map<string, HTMLCanvasElement>();
const making = new Map<string, Promise<void>>();
let px = 256; // side of a badge bitmap

// The place badges take the panels' color and the text's; a new theme draws them again.
let paint: readonly [mid: string, ink: string] = ['rgb(12, 12, 14)', '#f5f1e8'];
const repaint = new Set<() => void>();
export function paintPlaces(mid: string, ink: string): void {
  if (paint[0] === mid && paint[1] === ink) return;
  paint = [mid, ink];
  for (const m of [made, making]) for (const id of [...m.keys()]) if (id.startsWith('place')) m.delete(id);
  for (const f of repaint) f();
}
export function onPaint(f: () => void): () => void {
  repaint.add(f);
  return () => void repaint.delete(f);
}

const canvas = (w: number, h = w): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

async function picture(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

function write(g: CanvasRenderingContext2D, d: Digits, k: number, ink = '#fbf0dc'): void {
  const font = kitFont('big');
  const at = (v: number): number => (v - 120 + ART / 2) * k;
  g.fillStyle = ink;
  g.textBaseline = 'alphabetic';
  g.font = `400 ${d.size * k}px ${font}`;
  const w = g.measureText(d.text).width;
  const small = `400 ${d.size * 0.44 * k}px ${font}`;
  let t = 0;
  if (d.tail) {
    g.font = small;
    t = g.measureText(d.tail).width;
  }
  // Fits the field whatever the typeface is.
  const room = (d.room ?? 128) * k;
  const s = Math.min(1, room / (w + t));
  g.save();
  g.translate(at(d.x ?? 120), at(d.y - (1 - s) * d.size * 0.36));
  g.scale(s, s);
  g.font = `400 ${d.size * k}px ${font}`;
  g.fillText(d.text, -(w + t) / 2, 0);
  if (d.tail) {
    g.font = small;
    g.fillText(d.tail, -(w + t) / 2 + w, 0);
  }
  g.restore();
}

// The ring and its sparks, thrown off when a badge hits.
function ring(): HTMLCanvasElement {
  const c = canvas(px * 1.5);
  const g = c.getContext('2d')!;
  const r = c.width / 2;
  g.translate(r, r);
  g.strokeStyle = 'rgba(251,240,220,.85)';
  g.lineWidth = r * 0.036;
  g.beginPath();
  g.arc(0, 0, r * 0.74, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffd95c';
  for (let i = 0; i < 14; i++) {
    const k = i % 2 ? 0.82 : 1;
    const [a, b, w] = [r * 0.67 * k, r * 0.98 * k, r * 0.021];
    g.rotate((Math.PI * 2) / 14);
    g.beginPath();
    g.moveTo(0, -a);
    g.lineTo(w, -(a + b) / 2);
    g.lineTo(0, -b);
    g.lineTo(-w, -(a + b) / 2);
    g.fill();
  }
  return c;
}

async function draw(id: SpriteId): Promise<HTMLCanvasElement> {
  if (id === 'ring') return ring();
  if (id.endsWith('+')) {
    const own = { 'head+': headSvg, 'sight+': sightSvg, 'flame+': flameSvg }[id as string];
    const big = id.slice(0, -1) as BadgeId;
    if (!own) await need(big);
    const img = own ? await picture(own()) : made.get(big)!;
    const c = canvas(Math.round(px / 2.6));
    const s = Math.min(c.width / img.width, c.height / img.height) * (own ? 1 : 1.15);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
    return c;
  }
  const n = id.startsWith('place') ? Number(id.slice(5)) : 0;
  const [mid, ink] = paint;
  const img = await picture(n ? placeSvg(n, mid) : badgeSvg(id as BadgeId));
  const c = canvas(px);
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, px, px);
  const d = n ? placeDigits(n) : badgeDigits(id as BadgeId);
  if (d) await kitFontReady('big', d.text + (d.tail ?? '')); // or it is written in a thin fallback
  if (d) write(g, d, px / ART, n ? ink : undefined);
  return c;
}

export function sprite(id: SpriteId): HTMLCanvasElement | null {
  return made.get(id) ?? null;
}
export function need(id: SpriteId): Promise<void> {
  if (made.has(id)) return Promise.resolve();
  let p = making.get(id);
  if (!p) {
    const mine: Promise<void> = draw(id).then((c) => void (making.get(id) === mine && made.set(id, c))).catch(() => undefined).finally(() => making.get(id) === mine && making.delete(id));
    making.set(id, (p = mine));
  }
  return p;
}

const spare = (): Promise<void> =>
  new Promise((r) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => r(), { timeout: 400 });
    else setTimeout(r, 30);
  });

// Call as the match starts loading. One picture per spare moment; the ones
// seen first come first. Calling it again costs nothing.
let all: Promise<void> | null = null;
export function prepareMatchJuice(o: { low?: boolean } = {}): Promise<void> {
  return (all ??= (async () => {
    px = o.low || (window.devicePixelRatio || 1) <= 1 ? 224 : 320;
    await kitFontReady('big', '1234567890stndrh');
    const order: SpriteId[] = ['head+', 'sight+', 'flame+', 'ring', 'head', 'double', 'double+', 'first', 'first+', 'triple', 'triple+', 'spree', 'quad', 'quad+', 'penta', 'penta+', 'place1', 'place2', 'place3', 'place4'];
    // The long chains last: before a sixth kill there are five.
    const rare: SpriteId[] = ['overload', 'overload+', 'meltdown', 'meltdown+', 'blackout', 'blackout+', 'extinction', 'extinction+'];
    for (const id of [...order, ...ALL_BADGES.filter((b) => !order.includes(b) && !rare.includes(b)), ...rare]) {
      await spare();
      await need(id);
    }
  })());
}
