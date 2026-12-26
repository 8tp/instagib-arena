// The charts of the README and docs/performance.md: docs/media/chart-*.svg, each once for a
// light and once for a dark page. The numbers stand here and nowhere else in the charts; where
// they come from is in docs/performance.md. After changing one:
//   node --import tsx scripts/readme-charts.ts
import { writeFileSync } from 'node:fs';

type Row = { name: string; note?: string; bar?: number; was?: number; dot?: number; text: string; wasText?: string };
type Chart = { file: string; title: string; sub: string; from: string; min?: number; max: number; ticks: number[]; unit: string; line?: { at: number; text: string }; key?: [string, 'bar' | 'was' | 'dot'][]; rows: Row[] };

const CHARTS: Chart[] = [
  {
    file: 'start', title: 'From the address to a Play button you can press', sub: 'Seconds, on two slow lines',
    from: 'Both versions in turns on the same Linux machine, December 25, 2026',
    max: 8, ticks: [0, 2, 4, 6, 8], unit: 's', key: [['Before 2.0', 'was'], ['2.0', 'bar']],
    rows: [
      { name: '3 Mbit/s', was: 4.6, wasText: '4.6', bar: 1.7, text: '1.7' },
      { name: '1.5 Mbit/s', was: 7.1, wasText: '7.1', bar: 2.8, text: '2.8' },
    ],
  },
  {
    file: 'tick', title: '40 players on one Node process', sub: 'Milliseconds of work for one tick, with a match of 8 and a full Drive-in of 32 at the same time',
    from: 'scripts/hub-load.mts, 40 seconds on a shared Linux machine, December 25, 2026',
    max: 16, ticks: [0, 4, 8, 12, 16], unit: 'ms', line: { at: 15.625, text: '15.6 ms: the next tick of the match' }, key: [['99 of 100 are shorter', 'bar'], ['The longest', 'dot']],
    rows: [
      { name: 'Match', note: '64 ticks a second', bar: 0.36, dot: 0.8, text: '0.8' },
      { name: 'Drive-in', note: '16 ticks a second', bar: 1.33, dot: 2.5, text: '2.5' },
      { name: 'Whole process', note: 'the longest pause', dot: 5.5, text: '5.5' },
    ],
  },
  {
    file: 'data', title: 'What the server sends to each player', sub: 'Kilobytes a second',
    from: 'scripts/hub-load.mts, 40 seconds on a shared Linux machine, December 25, 2026',
    max: 12, ticks: [0, 3, 6, 9, 12], unit: 'kB', rows: [
      { name: 'Match', note: '8 players', bar: 7.0, text: '7.0' },
      { name: 'Drive-in', note: '32 people, walking about', bar: 9.6, text: '9.6' },
      { name: 'Games hall', note: 'at a machine', bar: 11.1, text: '11.1' },
    ],
  },
  {
    file: 'hall', title: 'Of 100 coins bet, this many come back', sub: 'On average. Blackjack and Jukebox Poker: played the best way. The Minefield: at most',
    from: 'Calculated by scripts/casino-returns.mts, held by tests/casino-returns.test.ts',
    min: 94, max: 100, ticks: [94, 95, 96, 97, 98, 99, 100], unit: '', rows: [
      { name: 'Blackjack', dot: 99.4, text: '99.4' },
      { name: 'Jukebox Poker', dot: 98.3, text: '98.3' },
      { name: 'Drop', dot: 98.0, text: '98.0' },
      { name: 'The Minefield', dot: 98.0, text: '98.0' },
      { name: 'Popcorn', dot: 95.1, text: '95.1' },
      { name: 'The Late Show', dot: 95.0, text: '95.0' },
      { name: 'Overcharge', dot: 95.0, text: '95.0' },
    ],
  },
];

const LOOK = {
  light: { page: '#ffffff', ink: '#1f2328', soft: '#59636e', grid: '#d1d9e0', was: '#afb8c1', mark: '#7c4ab5' },
  dark: { page: '#0d1117', ink: '#f0f6fc', soft: '#9198a1', grid: '#30363d', was: '#59636e', mark: '#c98f00' },
};
const [W, LEFT, RIGHT] = [760, 190, 56];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const n1 = (v: number) => Number(v.toFixed(1));
// A bar from the axis: square there, round at its end.
const bar = (x: number, y: number, w: number, h: number, fill: string) => {
  const r = Math.min(4, w / 2);
  return `<path d="M${x} ${y}h${n1(w - r)}a${n1(r)} ${n1(r)} 0 0 1 ${n1(r)} ${n1(r)}v${n1(h - 2 * r)}a${n1(r)} ${n1(r)} 0 0 1 ${n1(-r)} ${n1(r)}h${n1(r - w)}z" fill="${fill}"/>`;
};

function draw(c: Chart, k: (typeof LOOK)['light']): string {
  const two = c.rows.some((r) => r.was !== undefined);
  const [band, top] = [two ? 62 : c.rows.length > 4 ? 32 : 46, c.key ? 96 : 72];
  const bottom = top + band * c.rows.length;
  const H = bottom + 62;
  const x = (v: number) => n1(LEFT + ((v - (c.min ?? 0)) / (c.max - (c.min ?? 0))) * (W - LEFT - RIGHT));
  const t = (s: string, tx: number, ty: number, size: number, fill: string, more = '') => `<text x="${tx}" y="${n1(ty)}" font-size="${size}" fill="${fill}"${more}>${esc(s)}</text>`;
  const out = [
    t(c.title, 0, 20, 18, k.ink, ' font-weight="600"'), t(c.sub, 0, 43, 14, k.soft),
    ...c.ticks.map((v) => `<path d="M${x(v)} ${top}V${bottom}" stroke="${k.grid}"/>` + t(`${v}${v === c.ticks.at(-1) && c.unit ? ` ${c.unit}` : ''}`, x(v), bottom + 20, 13, k.soft, ' text-anchor="middle"')),
  ];
  let kx = 0;
  for (const [name, kind] of c.key ?? []) {
    out.push(kind === 'dot' ? `<circle cx="${kx + 6}" cy="69" r="6" fill="${k.mark}"/>` : `<rect x="${kx}" y="63" width="12" height="12" rx="3" fill="${kind === 'was' ? k.was : k.mark}"/>`, t(name, kx + 19, 74, 13, k.ink));
    kx += 44 + name.length * 7;
  }
  c.rows.forEach((r, i) => {
    const mid = top + band * (i + 0.5);
    out.push(t(r.name, LEFT - 14, r.note && c.rows.length <= 4 ? mid - 2 : mid + 5, 14, k.ink, ' text-anchor="end"'));
    if (r.note && c.rows.length <= 4) out.push(t(r.note, LEFT - 14, mid + 15, 12, k.soft, ' text-anchor="end"'));
    if (r.was !== undefined) out.push(bar(LEFT, mid - 21, x(r.was) - LEFT, 20, k.was), t(r.wasText!, x(r.was) + 8, mid - 6, 14, k.soft));
    if (r.bar !== undefined) out.push(bar(LEFT, two ? mid + 1 : mid - 10, x(r.bar) - LEFT, 20, k.mark));
    if (r.dot !== undefined) out.push(`<circle cx="${x(r.dot)}" cy="${mid}" r="8" fill="${k.mark}" stroke="${k.page}" stroke-width="2"/>`);
    out.push(t(r.text, x(r.dot ?? r.bar!) + (r.dot !== undefined ? 14 : 8), (two ? mid + 11 : mid) + 5, 14, k.ink, ' font-weight="600"'));
  });
  if (c.line) out.push(`<path d="M${x(c.line.at)} ${top - 8}V${bottom}" stroke="${k.soft}" stroke-width="1.5" stroke-dasharray="6 4"/>`, t(c.line.text, x(c.line.at) + 4, top - 14, 13, k.soft, ' text-anchor="end"'));
  out.push(t(c.from, 0, H - 8, 12, k.soft));
  const said = c.rows.map((r) => `${r.name}: ${r.was !== undefined ? `${r.wasText} before, ` : ''}${r.text}`).join('; ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif"><title>${esc(`${c.title}. ${c.sub}. ${said}`)}</title>\n${out.join('\n')}\n</svg>\n`;
}

for (const c of CHARTS) for (const mode of ['light', 'dark'] as const) writeFileSync(`docs/media/chart-${c.file}-${mode}.svg`, draw(c, LOOK[mode]));
console.log(`${CHARTS.length} charts, light and dark`);
