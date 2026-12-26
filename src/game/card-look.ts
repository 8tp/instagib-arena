// What a player's card looks like where the replays need it as a picture: on the
// board in the killcam and behind them full screen. The pictures are made once,
// from the drawn cards, by scripts/card-pictures.mjs, and are named after the
// card's id. A card without one (and every bot) is the player's colour instead.

import type { StackDone, StackJob } from './card-look.worker';
import type { CardPayload } from './types';

// (No vite, no pictures: the tests run the game in plain node.)
const FILES = (import.meta.env ? import.meta.glob('../assets/cards/**/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {}) as Record<string, string>;
const file = (dir: string, id: string | undefined): string | null => (id && FILES[`../assets/cards/${dir}${id.slice(id.indexOf('.') + 1)}.webp`]) || null;

// All as the script makes them: the card and what goes over it 1360x592, the border
// for a whole window 1440x810, both 4 px to a card unit. Null = there is none.
export const cardPicture = (id: string): string | null => file('', id);
export const effectPicture = (id: string | undefined): string | null => file('fx/', id);
export const borderPicture = (id: string | undefined, around: 'card' | 'window'): string | null => file(around === 'window' ? 'window/' : 'border/', id);

// For the board: what to draw on it, in page colours.
export type CardLook = { picture: ImageBitmap | null; plain: string; frame: string };

const INK = [36, 22, 48];
function toward(hex: string, to: readonly number[], k: number): string {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (to[i] - v) * k));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
// A player's colour as a picture: deep enough that a robot of that colour stands out.
export const plainColor = (hex: string): string => toward(hex, INK, 0.42);
export const frameColor = (hex: string): string => toward(hex, INK, 0.3);

// The cards of this match with everything on them (effect, border), made into one
// picture each ahead of time and off the main thread. The board has one texture;
// this keeps the copy it is filled from ready.
const KEEP = 8;
const RETRY_MS = 10_000;
const ready = new Map<string, ImageBitmap | null>(); // null = on its way
type Card = Pick<CardPayload, 'style' | 'fx' | 'border'>;
const layersOf = (c: Card) => [cardPicture(c.style), effectPicture(c.fx), borderPicture(c.border, 'card')];
const keyOf = (c: Card, color: string): string | null => {
  const [card, ...on] = layersOf(c);
  return card || on.some(Boolean) ? [card ?? color, ...on].join() : null;
};

export function wantCard(c: Card, color: string, small: boolean): void {
  const key = keyOf(c, color);
  if (!key || ready.has(key) || typeof createImageBitmap === 'undefined') return;
  ready.set(key, null);
  const [w, h] = small ? [680, 296] : [1360, 592];
  const [card, ...on] = layersOf(c);
  const made = on.some(Boolean) && typeof OffscreenCanvas !== 'undefined' ? stack([card, ...on], color, w, h) : card ? decode(card, small, w, h) : Promise.reject(new Error('none'));
  made
    .then((bmp) => {
      ready.delete(key);
      ready.set(key, bmp);
      for (const [old, was] of ready) {
        if (ready.size <= KEEP) break;
        if (was && old !== key) {
          ready.delete(old);
          was.close();
        }
      }
    })
    .catch(() => window.setTimeout(() => ready.delete(key), RETRY_MS)); // (then it is asked for again)
}

async function decode(url: string, small: boolean, w: number, h: number): Promise<ImageBitmap> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('card');
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', ...(small ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' as const } : {}) });
}

// The worker is there while there is something to do.
let worker: Worker | null = null;
let jobs = 0;
const open = new Map<number, (b: ImageBitmap | null) => void>();
function stack(urls: (string | null)[], color: string, w: number, h: number): Promise<ImageBitmap> {
  if (!worker) {
    worker = new Worker(new URL('./card-look.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<StackDone>) => open.get(e.data.id)?.(e.data.picture);
    worker.onerror = () => [...open.values()].forEach((f) => f(null));
  }
  const id = ++jobs;
  const plain = plainColor(color);
  const job: StackJob = { id, urls: urls.map((u) => u && new URL(u, location.href).href), light: [toward(plain, [255, 255, 255], 0.1), toward(plain, [0, 0, 0], 0.18)], w, h };
  worker.postMessage(job);
  return new Promise((done, fail) =>
    open.set(id, (b) => {
      open.delete(id);
      if (!open.size) {
        worker?.terminate();
        worker = null;
      }
      if (b) done(b);
      else fail(new Error('card'));
    }),
  );
}

// The page's own full-screen pictures, decoded before their moment (they come down
// in a fifth of a second).
const held: HTMLImageElement[] = [];
export function holdPictures(cards: readonly Card[]): void {
  const urls = new Set(cards.flatMap((c) => [cardPicture(c.style), effectPicture(c.fx), borderPicture(c.border, 'window')]));
  const now = [...urls].flatMap((url) => {
    if (!url) return [];
    const img = new Image();
    img.src = url;
    void img.decode().catch(() => {});
    return [img];
  });
  held.splice(0, held.length, ...now);
}

// The faces the plates are set in (kit/type.css): there before the first death.
export function wantFaces(): void {
  for (const f of ["400 24px 'Arena Big'", "800 24px 'Sofia Sans Condensed'"]) void document.fonts?.load(f).catch(() => {});
}

export function cardLook(c: Card, color: string): CardLook {
  const key = keyOf(c, color);
  const picture = (key && ready.get(key)) || null;
  if (key && picture) {
    ready.delete(key); // used now: move to the young end
    ready.set(key, picture);
  }
  return { picture, plain: plainColor(color), frame: frameColor(color) };
}
