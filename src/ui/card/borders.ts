// Card borders (card-parts.ts CARD_BORDERS). `under` is the frame the card face
// sits on (FRAME units show all round); `over` grows onto the face. Same rule
// as the scenes: whole pictures move, nothing repaints.
import { circle, H as CARD_H, line, n, path, poly, rect, rng, times, W as CARD_W, type Layer } from './draw';

export const FRAME = 8;
export type Border = { under: Layer[]; over?: Layer[] };
const F = FRAME;
// The size being drawn: a card's, or a whole window's (drawBorder).
let W = CARD_W;
let H = CARD_H;

const n4 = (v: number) => Math.round(v * 1e4) / 1e4;
// A pattern that runs round the card: four strips, each sliding one repeat.
// `cell(len)` draws `len` units of it along x, `F` tall.
function runner(name: string, repeat: number, cell: (len: number) => string): Layer[] {
  const strip = (c: string, box: [number, number, number, number], len: number, turn: string): Layer => {
    const long = len + repeat * 2;
    const inner: Layer['box'] = c.startsWith('pcb-x') ? [-repeat, 0, long, F] : [0, -repeat, F, long];
    const step = `${n4((repeat / long) * 100)}%`; // one repeat, as a share of the strip's own length
    return { c: 'pcb-strip', box, kids: [{ c: `pcb-run ${name} ${c}`, box: inner, css: `--px:${step};--py:${step}`, svg: `<g transform="${turn}">${cell(long)}</g>` }] };
  };
  return [
    strip('pcb-x', [0, 0, W, F], W, ''),
    strip('pcb-x pcb-back', [0, H - F, W, F], W, `rotate(180 ${W / 2 + repeat} ${F / 2})`),
    strip('pcb-y', [W - F, 0, F, H], H, `translate(${F} 0) rotate(90)`),
    strip('pcb-y pcb-back', [0, 0, F, H], H, `translate(0 ${H + repeat * 2}) rotate(-90)`),
  ];
}
// Points every `gap` round the middle of the frame, clockwise from the top left.
function around(gap: number, inset = F / 2): [number, number, number][] {
  const w = W - inset * 2;
  const h = H - inset * 2;
  const nx = Math.round(w / gap);
  const ny = Math.round(h / gap);
  const out: [number, number, number][] = [];
  for (let i = 0; i < nx; i++) out.push([inset + (i / nx) * w, inset, 0]);
  for (let i = 0; i < ny; i++) out.push([W - inset, inset + (i / ny) * h, 90]);
  for (let i = 0; i < nx; i++) out.push([W - inset - (i / nx) * w, H - inset, 180]);
  for (let i = 0; i < ny; i++) out.push([inset, H - inset - (i / ny) * h, 270]);
  return out;
}
const frame = (fill: string) => rect(0, 0, W, H, fill);
const lip = (light: string, dark: string) =>
  rect(0.6, 0.6, W - 1.2, H - 1.2, 'none', `stroke="${light}" stroke-width="1.2"`) + rect(F - 0.5, F - 0.5, W - F * 2 + 1, H - F * 2 + 1, 'none', `stroke="${dark}" stroke-width="1.4"`);

function stitch(): Border {
  const dash = `<rect x="${F / 2}" y="${F / 2}" width="${W - F}" height="${H - F}" rx="3" fill="none"`;
  return { under: [{ c: 'pcb', svg: frame('#6b4326') + times(60, (i) => circle((i * 97) % W, (i * 41) % H, 0.9, '#56331b')) + lip('#8c5f3b', '#3b2210') + `${dash} stroke="#3b2210" stroke-width="2.6" stroke-dasharray="7 5"/>` + `${dash} stroke="#f1dcae" stroke-width="1.7" stroke-dasharray="6 6" stroke-dashoffset="-.5" stroke-linecap="round"/>` }] };
}
function film(): Border {
  return { under: [{ c: 'pcb', svg: frame('#0e0d0f') }, ...runner('pcb-film', 14, (len) => rect(0, 0, len, F, '#17151a') + times(Math.ceil(len / 14), (i) => rect(i * 14 + 3, 1.9, 8, 4.4, '#efe9da', 'rx="1.2"')) + times(Math.ceil(len / 14), (i) => (i % 5 === 0 ? rect(i * 14 + 12.2, 6.6, 1, 1, '#e0a24a') : '')))] };
}
function fuse(): Border {
  const cord = around(5.5).map(([x, y, a]) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${a})"><path d="M-3 1.8 L1 -1.8 M0 2 L3.4 -1" stroke="#7b5533" stroke-width="1.5" stroke-linecap="round"/></g>`).join('');
  const star = poly(Array.from({ length: 16 }, (_, i): [number, number] => { const a = (i / 16) * Math.PI * 2; const r = i % 2 ? 4 : 12; return [13 + Math.cos(a) * r, 13 + Math.sin(a) * r]; }), '#ffd36b') + circle(13, 13, 5, '#fff8dc');
  return { under: [{ c: 'pcb', svg: frame('#1f1a18') + `<rect x="${F / 2}" y="${F / 2}" width="${W - F}" height="${H - F}" fill="none" stroke="#caa877" stroke-width="4.4"/>` + cord }], over: [{ c: 'pcb-spark', box: [F / 2 - 13, F / 2 - 13, 26, 26], css: `--x:${n4(((W - F) / 26) * 100)}%;--y:${n4(((H - F) / 26) * 100)}%`, kids: [{ c: 'pcb-spark-a', box: [0, 0, 26, 26], svg: star }] }] };
}
function ruler(): Border {
  const ticks = (len: number, side: 'top' | 'bottom' | 'left' | 'right') =>
    times(Math.floor(len / 3) + 1, (i) => {
      const t = i % 10 === 0 ? 6 : i % 5 === 0 ? 4.6 : 2.8;
      const p = i * 3 + 0.5;
      return side === 'top' ? line(p, 0, p, t, '#20262b', 0.8) : side === 'bottom' ? line(p, H, p, H - t, '#20262b', 0.8) : side === 'left' ? line(0, p, t, p, '#20262b', 0.8) : line(W, p, W - t, p, '#20262b', 0.8);
    });
  return { under: [{ c: 'pcb', svg: '<defs><linearGradient id="pr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9edef"/><stop offset=".5" stop-color="#aab4ba"/><stop offset="1" stop-color="#d7dde0"/></linearGradient></defs>' + frame('url(#pr)') + ticks(W, 'top') + ticks(W, 'bottom') + ticks(H, 'left') + ticks(H, 'right') + lip('#fff', '#626d74') }], over: [{ c: 'pcb-cursor', box: [40, 0, 9, 13], svg: path('M0 0H9V8L4.5 13L0 8Z', '#d8402f') + line(4.5, 1, 4.5, 11, '#fff', 0.9) }] };
}
function rivet(): Border {
  return {
    under: [
      { c: 'pcb', svg: frame('#5d5147') + times(40, (i) => path(`M${(i * 53) % W} ${(i * 29) % H} q8 3 15 -1`, 'none', 'stroke="#7a4a2c" stroke-width="1.6" opacity=".5"')) + lip('#8e8173', '#2c2520') },
      { c: 'pcb-sheen' },
      { c: 'pcb', svg: around(19).map(([x, y]) => circle(x + 0.5, y + 0.8, 2.7, '#2c2520') + circle(x, y, 2.5, '#988a7a') + circle(x - 0.7, y - 0.8, 1, '#d6cabb')).join('') },
    ],
  };
}
function rope(): Border {
  const strand = around(5).map(([x, y, a]) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${a})"><ellipse rx="4.5" ry="2.3" transform="rotate(-38)" fill="#d8bd8a" stroke="#8a6a3c" stroke-width=".8"/><path d="M-2.4 1.2 L2 -1.6" stroke="#f2deb2" stroke-width=".7"/></g>`).join('');
  const knot = `<g transform="translate(${W - 31} 13) scale(.86)"><g fill="none" stroke="#8a6a3c" stroke-width="7.4" stroke-linecap="round"><path d="M-13 2 C-8 -11 8 -11 8 0 C8 10 -9 9 -6 -1 C-3 -10 12 -7 13 3"/></g><g fill="none" stroke="#dcc291" stroke-width="5.4" stroke-linecap="round"><path d="M-13 2 C-8 -11 8 -11 8 0 C8 10 -9 9 -6 -1 C-3 -10 12 -7 13 3"/></g><path d="M12 3 l5 7 M12 3 l1 8 M12 3 l9 4" stroke="#dcc291" stroke-width="1.6" stroke-linecap="round"/></g>`;
  return { under: [{ c: 'pcb', svg: frame('#4a3820') + strand }], over: [{ c: 'pcb', svg: knot }] };
}
function bulbs(): Border {
  const at = around(14.6);
  const off = at.map(([x, y]) => circle(x, y, 2.9, '#5b2a14') + circle(x, y, 2.3, '#a9743a')).join('');
  const lit = (k: number) => at.map(([x, y], i) => (i % 3 === k && i !== 31 ? circle(x, y, 5.4, '#ffd98a', 'opacity=".28"') + circle(x, y, 2.6, '#fff3cf') : '')).join('');
  const [bx, by] = at[31];
  return { under: [{ c: 'pcb', svg: frame('#8c1f22') + lip('#c9484a', '#4a0d10') + off }, { c: 'pcb-bulb pcb-b0', svg: lit(0) }, { c: 'pcb-bulb pcb-b1', svg: lit(1) }, { c: 'pcb-bulb pcb-b2', svg: lit(2) }, { c: 'pcb-dying', box: [bx - 6, by - 6, 12, 12], svg: circle(6, 6, 5.4, '#ffd98a', 'opacity=".28"') + circle(6, 6, 2.6, '#fff3cf') }] };
}
function hazard(): Border {
  return { under: [{ c: 'pcb', svg: frame('#17150f') }, ...runner('pcb-hazard', 16, (len) => rect(0, 0, len, F, '#f2c118') + times(Math.ceil(len / 16) + 1, (i) => poly([[i * 16, 0], [i * 16 + 8, 0], [i * 16, F], [i * 16 - 8, F]], '#17150f')))] };
}
function rail(): Border {
  const dots = around(6).map(([x, y], i) => circle(x + Math.sin(i * 0.9) * 0.4, y + Math.cos(i * 0.9) * 2.2 * (i % 2 ? 1 : -1), 0.9, '#2c5878')).join('');
  const reach = Math.ceil(Math.hypot(W, H) / 2) + 4; // past the corners, whichever way it points
  return { under: [{ c: 'pcb', svg: frame('#0c131c') + dots }, { c: 'pcb-orbit', box: [W / 2 - reach, H / 2 - reach, reach * 2, reach * 2] }, { c: 'pcb', svg: rect(F / 2, F / 2, W - F, H - F, 'none', 'stroke="#0c131c" stroke-width=".7" opacity=".7"') }] };
}
function frost(): Border {
  const r = rng(77);
  const fern = (x: number, y: number, a: number, len: number): string => {
    let d = '';
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    d += `M${n(x)} ${n(y)}L${n(x + dx * len)} ${n(y + dy * len)}`;
    const barbs = Math.max(3, Math.min(9, Math.round(len / 4)));
    for (let i = 1; i < barbs; i++) {
      const t = i / barbs;
      const px = x + dx * len * t;
      const py = y + dy * len * t;
      const l = (1 - t) * len * 0.42 + 1.5;
      for (const s of [-1, 1]) d += `M${n(px)} ${n(py)}L${n(px + Math.cos(a + s * 0.95) * l)} ${n(py + Math.sin(a + s * 0.95) * l)}`;
    }
    return d;
  };
  const corner = (x: number, y: number, a0: number, size: number, k: number) => times(k, (i) => fern(x, y, a0 + ((i + 0.5) / k) * (Math.PI / 2) + (r() - 0.5) * 0.18, size * (0.6 + r() * 0.55)));
  const corners = (size: number, k: number) => corner(0, 0, 0, size, k) + corner(W, 0, Math.PI / 2, size, k) + corner(W, H, Math.PI, size * 0.8, k) + corner(0, H, -Math.PI / 2, size * 0.8, k);
  const k = Math.ceil(W / 15);
  const edge = times(k * 2, (i) => fern((i % k) * 15 + r() * 6, i < k ? 0 : H, i < k ? Math.PI / 2 : -Math.PI / 2, 5 + r() * 8));
  return { under: [{ c: 'pcb', svg: '<defs><linearGradient id="pf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eefaff"/><stop offset=".5" stop-color="#a8cfe0"/><stop offset="1" stop-color="#dff3fb"/></linearGradient></defs>' + frame('url(#pf)') + lip('#fff', '#7fb0c6') }], over: [{ c: 'pcb', svg: path(corners(34, 4) + edge, 'none', 'stroke="#eafaff" stroke-width="1" stroke-linecap="round" opacity=".95"') }, { c: 'pcb-frost', svg: path(corners(62, 5), 'none', 'stroke="#dff6ff" stroke-width=".9" stroke-linecap="round" opacity=".85"') }] };
}
function vine(): Border {
  const r = rng(52);
  const leaf = (x: number, y: number, a: number, s: number, c: string) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)}) scale(${n(s)})"><path d="M0 0 C3 -6 10 -7 14 -1 C10 4 4 5 0 0Z" fill="${c}"/><path d="M1 0 L12 -1" stroke="#dff0b8" stroke-width=".7" opacity=".6"/></g>`;
  const greens = ['#3f7d3a', '#5a9a41', '#2f6434', '#79b04b'];
  const pts = around(9.5, 5);
  const stem = `<path d="${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x + Math.sin(i * 1.7) * 2)} ${n(y + Math.cos(i * 1.3) * 2)}`).join('')}Z" fill="none" stroke="#4c3a22" stroke-width="2.6" stroke-linejoin="round"/>`;
  const still = pts.map(([x, y, a], i) => (r() < 0.86 ? leaf(x, y, a + 90 * (r() < 0.62 ? 1 : -1) + (r() - 0.5) * 80, 0.55 + r() * 0.55, greens[i % 4]) : '')).join('');
  const flower = (x: number, y: number) => `<g transform="translate(${x} ${y})">${times(5, (i) => `<ellipse cx="0" cy="-3.2" rx="2.1" ry="3" transform="rotate(${i * 72})" fill="#f7f0ff"/>`)}<circle r="1.7" fill="#f2b632"/></g>`;
  const sway = (x: number, y: number, c: string, flip: number): Layer => ({ c: `pcb-leaf ${c}`, box: [x, y, 34, 30], svg: `<g transform="translate(${flip < 0 ? 34 : 0} 0) scale(${flip} 1)"><path d="M0 2 Q12 4 20 16" fill="none" stroke="#4c3a22" stroke-width="1.5"/>${leaf(7, 3, 60, 0.9, '#5a9a41')}${leaf(14, 8, 10, 0.95, '#79b04b')}${leaf(20, 16, 50, 0.9, '#3f7d3a')}</g>` });
  return { under: [{ c: 'pcb', svg: frame('#253520') }], over: [{ c: 'pcb', svg: stem + still + flower(20, 9) + flower(W - 22, H - 12) + flower(W - 78, 7) }, sway(4, 6, 'pcb-l1', 1), sway(W - 40, 8, 'pcb-l2', -1), sway(Math.round(W * 0.44), 4, 'pcb-l3', 1)] };
}
function chain(): Border {
  return {
    under: [
      { c: 'pcb', svg: frame('#1b2026') + lip('#2f3740', '#0b0e11') },
      ...runner('pcb-chain', 17, (len) => times(Math.ceil(len / 17), (i) => `<g transform="translate(${i * 17} 0)"><rect x="8.6" y="2.7" width="9" height="2.6" rx="1.3" fill="#8996a1" stroke="#0b0e11" stroke-width=".7"/><rect x="0" y=".9" width="11" height="6.2" rx="3.1" fill="none" stroke="#0b0e11" stroke-width="3.2"/><rect x="0" y=".9" width="11" height="6.2" rx="3.1" fill="none" stroke="#b9c4cd" stroke-width="1.9"/><path d="M2.4 1 H8.4" stroke="#fff" stroke-width=".8"/></g>`)),
    ],
  };
}

const BORDERS: Record<string, () => Border> = {
  'border.stitch': stitch, 'border.film': film, 'border.fuse': fuse, 'border.ruler': ruler, 'border.rivet': rivet, 'border.rope': rope,
  'border.bulbs': bulbs, 'border.hazard': hazard, 'border.rail': rail, 'border.frost': frost, 'border.vine': vine, 'border.chain': chain,
};
// Around a card, or around anything else of w x h units: the frame stays FRAME thick
// and its pattern as it is.
export function drawBorder(id: string, w = CARD_W, h = CARD_H): Border | undefined {
  W = w;
  H = h;
  const b = BORDERS[id]?.();
  W = CARD_W;
  H = CARD_H;
  return b;
}
