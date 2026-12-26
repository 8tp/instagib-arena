// Moving card effects (card-parts.ts CARD_FX): two or three sheets of small
// shapes sliding over the background, under the words. Sheets repeat after half
// their length, so the loop has no seam.
import { circle, H, line, n, path, rect, rng, times, W, type Layer } from './draw';

const TALL = H * 2;
// Scatter on one card's worth and draw it twice, one below the other.
function sheet(seed: number, k: number, draw: (r: () => number, x: number, y: number) => string): string {
  const r = rng(seed);
  const once = times(k, () => draw(r, r() * W, r() * H));
  return `${once}<g transform="translate(0 ${H})">${once}</g>`;
}
const tall = (c: string, svg: string): Layer => ({ c: `pcfx ${c}`, box: [0, 0, W, TALL], svg });

export const FX: Record<string, () => Layer[]> = {
  'cardfx.motes': () => [
    tall('fx-up fx-slow', sheet(3, 26, (r, x, y) => circle(x, y, 0.8 + r() * 1.1, '#fff3d0', `opacity="${n(0.35 + r() * 0.5)}"`))),
    tall('fx-up fx-slower', sheet(4, 9, (r, x, y) => circle(x, y, 2.4 + r() * 2.6, '#fff3d0', 'opacity=".22"'))),
  ],
  'cardfx.embers': () => [
    tall('fx-up fx-mid', sheet(5, 22, (r, x, y) => path(`M${n(x)} ${n(y)} l${n(1 + r() * 2)} ${n(-2 - r() * 3)} l${n(1 + r())} ${n(2 + r() * 2)}z`, r() < 0.5 ? '#ff9a3c' : '#ffd77a'))),
    tall('fx-up fx-fast', sheet(6, 10, (r, x, y) => circle(x, y, 1 + r() * 1.2, '#ffedb0'))),
  ],
  'cardfx.snow': () => [
    tall('fx-down fx-slow', sheet(7, 40, (r, x, y) => circle(x, y, 0.9 + r() * 0.9, '#fff', 'opacity=".75"'))),
    tall('fx-down fx-mid', sheet(8, 16, (r, x, y) => circle(x, y, 1.8 + r() * 1.5, '#fff', 'opacity=".9"'))),
  ],
  'cardfx.confetti': () => {
    const c = ['#ff5a5f', '#ffd23f', '#3bceac', '#3f8efc', '#f7f7ff'];
    return [
      tall('fx-down fx-mid', sheet(9, 24, (r, x, y) => rect(x, y, 3 + r() * 2.5, 1.6 + r() * 1.6, c[Math.floor(r() * 5)], `transform="rotate(${n(r() * 180)} ${n(x)} ${n(y)})"`))),
      tall('fx-down fx-fast', sheet(10, 12, (r, x, y) => path(`M${n(x)} ${n(y)} q3 -3 5 0 t5 0`, 'none', `stroke="${c[Math.floor(r() * 5)]}" stroke-width="1.6" stroke-linecap="round"`))),
    ];
  },
  'cardfx.bubbles': () => [
    tall('fx-up fx-mid', sheet(11, 16, (r, x, y) => { const s = 2 + r() * 3.4; return circle(x, y, s, 'none', 'stroke="#fff" stroke-width=".9" opacity=".75"') + path(`M${n(x - s * 0.55)} ${n(y - s * 0.2)} a${n(s * 0.6)} ${n(s * 0.6)} 0 0 1 ${n(s * 0.5)} ${n(-s * 0.4)}`, 'none', 'stroke="#fff" stroke-width="1" stroke-linecap="round"'); })),
    tall('fx-up fx-slow', sheet(12, 6, (r, x, y) => circle(x, y, 6 + r() * 5, '#fff', 'opacity=".12"') + circle(x, y, 6, 'none', 'stroke="#fff" stroke-width=".8" opacity=".5"'))),
  ],
  'cardfx.streaks': () => [
    { c: 'pcfx fx-left fx-quick', box: [0, 0, W * 2, H], svg: (() => { const r = rng(13); const once = times(15, () => { const x = r() * W; const y = r() * H; return line(x, y, Math.min(W, x + 26 + r() * 60), y, '#fff', 0.8 + r(), `opacity="${n(0.25 + r() * 0.5)}" stroke-linecap="round"`); }); return `${once}<g transform="translate(${W} 0)">${once}</g>`; })() },
    { c: 'pcfx fx-left fx-brisk', box: [0, 0, W * 2, H], svg: (() => { const r = rng(14); const once = times(8, () => { const x = r() * W * 0.7; const y = r() * H; return line(x, y, x + 50 + r() * 50, y, '#fff', 2.2, 'opacity=".28" stroke-linecap="round"'); }); return `${once}<g transform="translate(${W} 0)">${once}</g>`; })() },
  ],
  'cardfx.petals': () => {
    const petal = (r: () => number, x: number, y: number, s: number) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(r() * 360)}) scale(${n(s)})"><path d="M0 0 C-4 -3 -4 -9 0 -11 C1 -10 1 -10 2 -11 C5 -8 4 -3 0 0Z" fill="#ffc4d4"/><path d="M0 0 L.6 -7" stroke="#f28fae" stroke-width=".7"/></g>`;
    return [tall('fx-fall fx-slow', sheet(15, 15, (r, x, y) => petal(r, x, y, 0.55 + r() * 0.3))), tall('fx-fall fx-mid', sheet(16, 7, (r, x, y) => petal(r, x, y, 0.95 + r() * 0.35)))];
  },
  'cardfx.static': () => {
    const noise = (seed: number) => { const r = rng(seed); return times(150, () => rect(r() * W, Math.floor(r() * 50) * 3, 2 + r() * 12, 1.5, r() < 0.7 ? '#fff' : '#000', `opacity="${n(0.12 + r() * 0.3)}"`)); };
    return [{ c: 'pcfx fx-noise fx-n1', svg: noise(17) }, { c: 'pcfx fx-noise fx-n2', svg: noise(18) }, { c: 'pcfx fx-roll', box: [0, -40, W, 34], svg: rect(0, 0, W, 34, '#fff', 'opacity=".09"') + rect(0, 31, W, 2, '#fff', 'opacity=".35"') }];
  },
};
