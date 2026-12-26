// Helpers for the drawn card scenes. A scene is a stack of flat pictures; only
// whole pictures move, with transform and opacity, so the graphics chip slides
// textures around and nothing is ever repainted. Every picture is built once,
// the first time a card needs it.
export const W = 340;
export const H = 148;

export type Layer = {
  c: string; // class suffix: motion and place live in scenes.css
  svg?: string; // inner SVG; absent = a plain box styled in CSS
  box?: [number, number, number, number]; // x y w h in card units (default: the whole card)
  css?: string; // how far it moves, where that depends on the size
  kids?: Layer[]; // moves with its parent
};

// Small, repeatable random numbers, so a card looks the same everywhere.
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const n = (v: number): string => (Math.round(v * 10) / 10).toString();
export const times = (k: number, f: (i: number) => string): string => Array.from({ length: k }, (_, i) => f(i)).join('');
export const rect = (x: number, y: number, w: number, h: number, fill: string, more = ''): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" ${more}/>`;
export const circle = (x: number, y: number, r: number, fill: string, more = ''): string => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${more}/>`;
export const path = (d: string, fill = 'none', more = ''): string => `<path d="${d}" fill="${fill}" ${more}/>`;
export const poly = (pts: readonly (readonly [number, number])[], fill: string, more = ''): string =>
  `<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}" ${more}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 1, more = ''): string =>
  `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${w}" ${more}/>`;

// Each picture becomes an image of its own: nothing in the page's own tree but
// one <img>, and eight cards with the same background share it.
const urls = new Map<string, string>();
function picture(svg: string, w: number, h: number): string {
  const key = `${w}x${h}${svg}`;
  let url = urls.get(key);
  if (!url) {
    url = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" preserveAspectRatio="none">${svg}</svg>`], { type: 'image/svg+xml' }));
    urls.set(key, url);
  }
  return `<img src="${url}" alt="" draggable="false">`;
}
// A full-card picture with `pad` more on each side, for one that slides sideways.
export const wide = (c: string, svg: string, pad: number): Layer => ({ c, box: [-pad, 0, W + pad * 2, H], svg: `<g transform="translate(${pad} 0)">${svg}</g>` });

const pc = (v: number) => Math.round(v * 1e6) / 1e4;
// Places are percentages of the parent, so one drawing serves every size.
export function layerHtml(l: Layer, pw = W, ph = H): string {
  const [x, y, w, h] = l.box ?? [0, 0, pw, ph];
  const place = l.box ? ` style="left:${pc(x / pw)}%;top:${pc(y / ph)}%;width:${pc(w / pw)}%;height:${pc(h / ph)}%${l.css ? `;${l.css}` : ''}"` : '';
  return `<i class="cs ${l.c}"${place}>${l.svg ? picture(l.svg, w, h) : ''}${(l.kids ?? []).map((k) => layerHtml(k, w, h)).join('')}</i>`;
}
