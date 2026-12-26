// The font of a player's name (card-parts.ts NAME_FONTS), wherever names show:
// 3D tag, scoreboard, kill feed, chat, card. A file is fetched the first time a
// name on screen needs it; until then, and for letters it lacks, the name is
// drawn in the font that place always used.
//
// No font may make a name bigger: `adj` brings each face to the usual height,
// and every name is then measured and scaled down if it came out wider than it
// would have been. Names never take more room, or stand out more, than before.
import { useEffect, useReducer } from 'react';
import { nameFontById } from '../game/card-parts';

// (Not `?url` imports: vite.config.ts bakes the maps, and what they reach has to load there too.)
const block = new URL('../assets/name-fonts/block.woff2', import.meta.url).href;
const grotesk = new URL('../assets/name-fonts/grotesk.woff2', import.meta.url).href;
const marker = new URL('../assets/name-fonts/marker.woff2', import.meta.url).href;
const mono = new URL('../assets/name-fonts/mono.woff2', import.meta.url).href;
const narrow = new URL('../assets/name-fonts/narrow.woff2', import.meta.url).href;
const pixel = new URL('../assets/name-fonts/pixel.woff2', import.meta.url).href;
const round = new URL('../assets/name-fonts/round.woff2', import.meta.url).href;
const script = new URL('../assets/name-fonts/script.woff2', import.meta.url).href;
const serif = new URL('../assets/name-fonts/serif.woff2', import.meta.url).href;
const wide = new URL('../assets/name-fonts/wide.woff2', import.meta.url).href;

const URLS: Record<string, string> = { block, grotesk, marker, mono, narrow, pixel, round, script, serif, wide };
type Face = { family: string; ready: boolean; adj: number };
const faces = new Map<string, Face>();
const subs = new Set<() => void>();
// The face behind a name font id, once its file is here. Asking starts the
// download. null = draw the usual font.
export function nameFace(fontId: string | undefined): Face | null {
  const key = nameFontById(fontId).face;
  const url = URLS[key];
  if (!url || typeof FontFace === 'undefined') return null;
  let f = faces.get(key);
  if (!f) {
    f = { family: `ig-name-${key}`, ready: false, adj: 1 };
    faces.set(key, f);
    const face = f;
    const file = new FontFace(face.family, `url(${url}) format('woff2')`, { weight: '100 900' });
    file.load().then(
      () => {
        document.fonts.add(file);
        face.adj = heightAdj(key, face.family);
        face.ready = true;
        for (const s of subs) s();
      },
      () => {}, // stays on the usual font
    );
  }
  return f.ready ? f : null;
}
export function onNameFace(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

let ctx: CanvasRenderingContext2D | null = null;
function measure(font: string, text: string): TextMetrics | null {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  ctx.font = font;
  return ctx.measureText(text);
}
const PX = 100;
const CAP = 0.71; // capital height of the usual fonts, in em
const REACH = 1; // a name's tallest letter to its lowest, in em, as in the usual fonts
const TALLER: Record<string, number> = { narrow: 1.1 }; // thin letters need a little more height to read alike
function heightAdj(key: string, family: string): number {
  const caps = measure(`${PX}px "${family}"`, 'HEXN');
  const all = measure(`${PX}px "${family}"`, 'Hgjpqybdlf');
  if (!caps || !all) return 1;
  const cap = caps.actualBoundingBoxAscent / PX;
  const reach = (all.actualBoundingBoxAscent + all.actualBoundingBoxDescent) / PX;
  return Math.min((CAP * (TALLER[key] ?? 1)) / Math.max(0.3, cap), REACH / Math.max(0.3, reach), 1.15);
}
const fits = new Map<string, number>();
// How big to draw `name` in that face, as a share of the usual size. `base` is
// the usual font, as a canvas would write it: "800", "Arial Narrow, sans-serif".
export function nameFit(face: Face, name: string, weight: number | string, base: string): number {
  const key = `${face.family}|${weight}|${base}|${name}`;
  let k = fits.get(key);
  if (k === undefined) {
    const usual = measure(`${weight} ${PX}px ${base}`, name)?.width ?? 0;
    const mine = measure(`${weight} ${PX}px "${face.family}", ${base}`, name)?.width ?? 0;
    k = Math.min(face.adj, usual > 0 && mine > 0 ? usual / mine : 1);
    k = Math.floor(k * 1000) / 1000;
    if (fits.size > 600) fits.clear();
    fits.set(key, k);
  }
  return k;
}
export function useNameFace(fontId: string | undefined): Face | null {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const face = nameFace(fontId);
  const waiting = !face && !!nameFontById(fontId).face;
  useEffect(() => (waiting ? onNameFace(bump) : undefined), [waiting]);
  return face;
}
