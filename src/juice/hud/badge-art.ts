// The match badges and the place badge, as drawn by the designer (v6-badges).
// Own shape per step, a metal body with a thick edge, an enamel field, one
// glyph. 240 x 240 with the centre at 120,120; spikes reach outside, so the
// picture is 300 x 300. Digits are not in here: an SVG picture can't use the
// page's fonts, so sprites.ts writes them on top in the kit's own.

type P2 = [number, number];
export type BadgeId = 'double' | 'triple' | 'quad' | 'penta' | 'overload' | 'meltdown' | 'blackout' | 'extinction' | 'spree' | 'rampage' | 'dominating' | 'unstoppable' | 'godlike' | 'first' | 'head' | 'air' | 'comeback';

const TAU = Math.PI * 2;
const C = 120;
export const ART = 300; // side of the picture, in the badge's own units
const MET = {
  bronze: ['#dd8a4c', '#f8c08c', '#99501f'],
  silver: ['#bccad6', '#f4f9fc', '#71839a'],
  gold: ['#ffcb1f', '#fff0a8', '#c67c00'],
  royal: ['#5d3d82', '#a986d0', '#271535'],
  volt: ['#4fb4f2', '#dff5ff', '#1a5a92'],
  molten: ['#ff8a1c', '#ffe27a', '#a92a12'],
  black: ['#2a2035', '#7d6b94', '#0a070e'],
} as const;
const FIELD = { multi: ['#e2432c', '#a32517'], streak: ['#4a2f63', '#2c1a3e'], special: ['#2f6fa8', '#1c4672'] } as const;
const YELLOW = '#ffcb1f';
const CREAM = '#fbf0dc';
const DARK_STEEL = '#2c3550';

const pol = (r: number, a: number): P2 => [C + r * Math.sin(a), C - r * Math.cos(a)];
const f1 = (p: P2): string => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;

// A polygon with rounded corners.
function round(p: P2[], r: number | number[]): string {
  const n = p.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const b = p[i];
    const k = Array.isArray(r) ? r[i % r.length] : r;
    const near = (q: P2): P2 => {
      const l = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1;
      const t = Math.min(k, l / 2) / l;
      return [b[0] + (q[0] - b[0]) * t, b[1] + (q[1] - b[1]) * t];
    };
    d += `${i ? 'L' : 'M'}${f1(near(p[(i + n - 1) % n]))}Q${f1(b)} ${f1(near(p[(i + 1) % n]))}`;
  }
  return `${d}Z`;
}
const star = (n: number, R: number, r: number): P2[] => Array.from({ length: n * 2 }, (_, i) => pol(i % 2 ? r : R, (i * TAU) / n / 2));
const ngon = (n: number, R: number, rot = 0): P2[] => Array.from({ length: n }, (_, i) => pol(R, rot + (i * TAU) / n));

type Outline = (k: number) => string;
const shape = (pts: P2[], r: number | number[]): Outline => (k) =>
  round(pts.map(([x, y]) => [C + (x - C) * k, C + (y - C) * k]), Array.isArray(r) ? r.map((q) => q * k) : r * k);
const disc = (R: number): Outline => (k) => {
  const r = R * k;
  return `M${C - r} ${C}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
};

// The logo's robot, out of order.
const dead = (s: number, y: number, eye = '#ffd95c', head = CREAM, jaw = '#cbb7a4', visor = '#241630'): string =>
  `<g transform="translate(${C} ${C + y}) scale(${s})"><path d="M-37 8C-37-27-21-42 0-42S37-27 37 8C37 27 32 37 20 40H-20C-32 37-37 27-37 8Z" fill="${head}"/><path d="M-37 8C-37 27-32 37-20 40H20C32 37 37 27 37 8L36 16C34 24 30 28 20 30H-20C-30 28-34 24-36 16Z" fill="${jaw}"/><rect x="-33" y="-17" width="66" height="30" rx="9" fill="${visor}"/><path d="M-24-10l14 15M-10-10l-14 15M10-10l14 15M24-10l-14 15" stroke="${eye}" stroke-width="6.5" stroke-linecap="round" fill="none"/></g>`;

const cut = (d: string, w: number, c: string): string => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x: number, y: number, r: number, c?: string): string => `<circle cx="${x}" cy="${y}" r="${r}"${c ? ` fill="${c}"` : ''}/>`;
// On a 24 x 24 grid; `c` is what shows through.
const GLYPH: Record<string, (c: string) => string> = {
  flame: (c) => `<path d="M12.6 1C13.4 5.6 19.8 8.4 19.8 15C19.8 19.8 16.4 23 12 23C7.6 23 4.2 19.8 4.2 15.2C4.2 11.8 6.2 9.8 7.2 7.2C8.6 8 9.4 9.2 9.6 10.8C11.8 8.4 12.8 5 12.6 1Z"/><path d="M12.2 12.6C12.8 15 15.6 15.6 15.6 18.4C15.6 20.4 14 21.6 12 21.6C10 21.6 8.4 20.4 8.4 18.4C8.4 16.2 11.4 15.4 12.2 12.6Z" fill="${c}"/>`,
  comet: (c) => `${dot(16.6, 16.6, 5.4)}<path d="M1.4 1.4L18.4 10.6L11.4 14ZM1.2 8.4L12.6 15L11 18ZM8.6 1.2L20.2 12L16 11Z"/>${cut('M13.8 16.2Q14 14 16 13.8', 1.4, c)}`,
  crown: (c) => `<path d="M2 7L7.2 11L12 3L16.8 11L22 7L20 18H4ZM4 19.4H20V22H4Z"/>${dot(2, 6, 1.6)}${dot(22, 6, 1.6)}${dot(12, 2.6, 1.7)}${dot(12, 14.4, 1.5, c)}${dot(7.6, 15, 1.1, c)}${dot(16.4, 15, 1.1, c)}`,
  rocket: (c) => `<path d="M12 1C16.4 4.4 17.2 9.6 15.8 16H8.2C6.8 9.6 7.6 4.4 12 1ZM7.4 11L3.6 15.6V19.6L8 16.6ZM16.6 11L20.4 15.6V19.6L16 16.6ZM9.6 17.4H14.4L12 23.4Z"/>${dot(12, 8.6, 2, c)}`,
  bolt: () => '<path d="M14.4 1L4 13.6H11L8.6 23L20 9.6H12.8Z"/>',
  wing: (c) => `<path d="M1.6 3C9.6 2.6 14 5 16 8.8L22.8 6.4C22.4 10.2 20.4 12.4 17.8 13.4L21.6 13.6C20.2 16.8 17.6 18 14.8 18L17.4 19.6C11 23 4.4 19.4 3.2 13C2.6 9.6 2.4 6.6 1.6 3Z"/>${cut('M5.4 7.6C9.4 7.4 13 9.6 16 8.8M6.2 11.6C10 12.2 14 14.2 17.8 13.4M8 15.4C10.4 16.8 12.4 18 14.8 18', 1.4, c)}`,
  heart: (c) => `<path d="M12 21.6C4 15.6 1.6 11.6 1.6 7.8C1.6 2.6 9 .8 12 6.2C15 .8 22.4 2.6 22.4 7.8C22.4 11.6 20 15.6 12 21.6Z"/>${cut('M5 8.4Q5 5.6 7.4 5.4', 1.5, c)}`,
};
const glyph = (id: string, s: number, y: number, col: string, through: string): string =>
  `<g transform="translate(${C - 12 * s} ${C - 12 * s + y}) scale(${s})" fill="${col}">${GLYPH[id](through)}</g>`;

const beams = (n: number, R: number, w: number, rot = 0, col = CREAM): string =>
  Array.from({ length: n }, (_, i) => {
    const a = rot + (i * TAU) / n;
    const p = pol(R, a);
    const q: P2 = [Math.cos(a) * w, Math.sin(a) * w];
    return `<path d="M${f1([C + q[0], C + q[1]])}L${f1([p[0] + q[0] * 0.3, p[1] + q[1] * 0.3])}L${f1([p[0] - q[0] * 0.3, p[1] - q[1] * 0.3])}L${f1([C - q[0], C - q[1]])}Z" fill="${col}"/>`;
  }).join('');
const rays = (n: number, R: number, r: number, col: string, rot = 0, w = 0.5): string =>
  `<path fill="${col}" d="${Array.from({ length: n }, (_, i) => {
    const a = rot + (i * TAU) / n;
    const h = ((TAU / n) * w) / 2;
    return `M${f1(pol(r, a - h))}L${f1(pol(R, a))}L${f1(pol(r, a + h))}Z`;
  }).join('')}"/>`;
const under = (y: number, s: string): string => `<g transform="translate(0 ${y})">${s}</g>`;
const wings = (m: readonly string[], y: number, s: number): string =>
  [1, -1]
    .map((k) => `<g transform="translate(${C} ${C + y}) scale(${k * s} ${s})">${[0, 1, 2]
      .map((i) => `<path d="M40 ${18 - i * 22}Q${92 - i * 6} ${16 - i * 26} ${116 - i * 9} ${-26 - i * 21}Q${70 - i * 6} ${-20 - i * 22} 38 ${-8 - i * 20}Z" fill="${m[i % 2]}" stroke="${m[2]}" stroke-width="4" stroke-linejoin="round"/>`)
      .join('')}</g>`)
    .join('');
const crown = (y: number, s: number): string => {
  const m = MET.gold;
  return `<g transform="translate(${C} ${y}) scale(${s})"><path d="M-34 22V-14L-17 4 0-24 17 4 34-14V22Z" fill="${m[0]}" stroke="${m[2]}" stroke-width="5" stroke-linejoin="round"/>${dot(-34, -17, 6, m[1])}${dot(34, -17, 6, m[1])}${dot(0, -28, 7, m[1])}</g>`;
};

// Overload: lightning out of every notch.
const arc = (a: number, r: number, R: number, w: number, col: string): string => {
  const at = (q: number, side: number): string => {
    const [x, y] = pol(q, a);
    return f1([x + Math.cos(a) * side, y + Math.sin(a) * side]);
  };
  const m = r + (R - r) * 0.52;
  return `<path fill="${col}" d="M${at(r, -w)}L${at(m + 6, -w * 0.9)}L${at(m - 4, w * 0.1)}L${at(R, w * 0.9)}L${at(m - 10, w * 1.5)}L${at(m - 2, w * 0.5)}L${at(r, w)}Z"/>`;
};
const arcs = (n: number, r: number, R: number, w: number, col: string, rot = 0): string => Array.from({ length: n }, (_, i) => arc(rot + (i * TAU) / n, r, R, w, col)).join('');
// Meltdown: flames that all lick upwards, and metal running off below.
const flames = (R: number, col: string, k = 1): string =>
  [[-1.95, 34], [-1.5, 58], [-1.02, 66], [-0.5, 52], [0, 47], [0.5, 54], [1.02, 70], [1.5, 54], [1.95, 36]]
    .map(([a, tall], i) => {
      const [x, y] = pol(R * 0.76, a);
      const [h, w] = [tall * k, 27 * k];
      const lean = Math.sin(a) * 14 + (i % 2 ? 6 : -6);
      return `<path fill="${col}" d="M${f1([x - w, y])}C${f1([x - w * 1.1, y - h * 0.5])} ${f1([x + lean * 0.2 - 4, y - h * 0.6])} ${f1([x + lean, y - h])}C${f1([x + lean + 5, y - h * 0.55])} ${f1([x + w * 1.2, y - h * 0.45])} ${f1([x + w, y])}C${f1([x + w * 0.9, y + w * 1.25])} ${f1([x - w * 0.9, y + w * 1.25])} ${f1([x - w, y])}Z"/>`;
    })
    .join('');
const drips = (m: readonly string[]): string =>
  [[76, 210, 10, 22], [106, 202, 8, 24], [139, 205, 11, 38], [170, 210, 8, 18]]
    .map(([x, y, w, h]) => `<path d="M${x - w - 7} ${y - 6}Q${x - w} ${y - 2} ${x - w} ${y + 6}V${y + h - w}a${w} ${w} 0 0 0 ${w * 2} 0V${y + 6}Q${x + w} ${y - 2} ${x + w + 7} ${y - 6}Z" fill="${m[0]}"/><path d="M${x - w * 0.35} ${y + 4}V${y + h - w - 2}" stroke="${m[1]}" stroke-width="${w * 0.5}" stroke-linecap="round"/>`)
    .join('');
// Extinction: a crack through the head.
const crack = (s: number, y: number, col: string): string => `<path transform="translate(${C} ${C + y}) scale(${s})" d="M4-44L-5-29 7-20-2-15H6L11-21 1-30 11-44ZM-3 11L6 20-6 28 2 41H9L2 29 13 20 5 11Z" fill="${col}"/>`;

type Extra = { back?: string; top?: string; inner?: number; field?: number };
function make(o: Outline, metal: keyof typeof MET, field: keyof typeof FIELD | string | readonly [string, string], mid: string, x: Extra = {}): string {
  const m = MET[metal];
  const f = typeof field === 'string' ? (FIELD[field as keyof typeof FIELD] ?? [field, 'rgba(0,0,0,.4)']) : field;
  const d = o(1);
  const i2 = o(x.field ?? 0.76);
  const s = ART;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="${C - s / 2} ${C - s / 2} ${s} ${s}"><defs><clipPath id="a"><path d="${d}"/></clipPath><clipPath id="b"><path d="${i2}"/></clipPath></defs>${x.back ?? ''}<path d="${d}" transform="translate(0 11)" fill="${m[2]}"/><path d="${d}" fill="${m[0]}"/><g clip-path="url(#a)"><path d="${d}" fill="none" stroke="${m[1]}" stroke-width="7" transform="translate(0 3)"/><path d="M-20 150L150-20h34L-20 184ZM-20 205L205-20h12L-20 217Z" fill="${m[1]}" opacity=".75"/></g><path d="${o(x.inner ?? 0.84)}" fill="${m[2]}"/><path d="${i2}" fill="${f[0]}"/><g clip-path="url(#b)"><path d="${i2}" fill="none" stroke="${f[1]}" stroke-width="13" transform="translate(0 4)" opacity=".75"/>${mid}</g>${x.top ?? ''}</svg>`;
}

const drop: Outline = (k) => {
  const q = (x: number, y: number): string => f1([C + (x - C) * k, 132 + (y - 132) * k]);
  return `M${q(120, 8)}C${q(150, 58)} ${q(206, 96)} ${q(206, 148)}C${q(206, 198)} ${q(168, 230)} ${q(120, 230)}C${q(72, 230)} ${q(34, 198)} ${q(34, 148)}C${q(34, 96)} ${q(90, 58)} ${q(120, 8)}Z`;
};
const G = MET.gold;
const SV = MET.silver;
const F = FIELD.streak[0];
const B = FIELD.special[0];

const BADGES: Record<BadgeId, () => string> = {
  double: () => make(shape([[4, 120], [58, 54], [182, 54], [236, 120], [182, 186], [58, 186]], [10, 16, 16]), 'bronze', 'multi', beams(2, 130, 9, Math.PI / 2) + dead(1.12, 2)),
  triple: () => make(shape([[120, 6], [226, 184], [198, 214], [42, 214], [14, 184]], [14, 20, 20, 20, 20]), 'silver', 'multi', under(22, beams(3, 130, 10) + dead(1.06, 4)), { back: under(22, rays(3, 122, 60, SV[2], Math.PI, 0.42)), inner: 0.85, field: 0.77 }),
  quad: () => make(shape(star(4, 116, 74), [14, 22]), 'gold', 'multi', beams(4, 130, 10) + dead(1.02, 1), { back: under(6, rays(4, 124, 40, G[2], Math.PI / 4, 1.1)) + rays(4, 118, 40, G[0], Math.PI / 4, 1) }),
  penta: () => make(shape(star(5, 116, 72), [10, 20]), 'royal', 'multi', beams(5, 130, 10) + dead(1, 3), { back: under(7, rays(10, 138, 60, G[2], Math.PI / 5, 0.62)) + rays(10, 138, 60, G[0], Math.PI / 5, 0.55), top: crown(20, 0.95) }),
  overload: () => make(shape(star(6, 115, 80), [8, 16]), 'volt', 'multi', beams(6, 130, 10) + dead(1.08, 1, '#8fdcff'), { back: under(6, arcs(6, 60, 148, 13, '#c67c00', TAU / 12)) + arcs(6, 60, 148, 13, '#ffe45c', TAU / 12), field: 0.77 }),
  meltdown: () => make(shape(star(7, 106, 82), [15, 17]), 'molten', ['#8e1a0e', '#4d0906'], beams(7, 130, 9) + dead(1.06, 0, '#fff3b0', '#ffd49a', '#e8792c', '#5a0f0a'), { back: flames(107, '#e2432c', 1.3) + flames(107, '#ffb01f', 0.96), top: drips(MET.molten) }),
  blackout: () => make(shape(star(8, 114, 92), 12), 'black', ['#0d0912', '#000'], beams(8, 130, 8, 0, '#241a30') + dead(1.24, 1, '#fff3c4', '#3a2d49', '#241a30', '#040206'), { back: rays(8, 149, 60, G[2], 0, 0.95) + rays(8, 149, 60, '#ffd95c', 0, 0.75) + rays(8, 137, 60, '#ffd95c', TAU / 16, 0.8) + dot(C, C, 124, G[2]) + dot(C, C, 121, '#ffd95c') + dot(C, C, 116, '#fffbec'), top: `<path d="M196 6L203 34 231 41 203 48 196 76 189 48 161 41 189 34Z" fill="#fffbec" stroke="${G[2]}" stroke-width="3" stroke-linejoin="round"/>`, inner: 0.87, field: 0.82 }),
  extinction: () => make(shape(star(9, 124, 92), [8, 14]), 'gold', ['#fff3c0', '#ff9a1f'], rays(18, 130, 40, '#ffb52e', TAU / 36, 1) + dead(1.42, 8, '#ff4d2e', '#33203f', '#1c1026', '#0a060e') + crack(1.42, 8, '#ff4d2e'), { back: under(7, rays(18, 149, 60, '#6d120a', TAU / 36, 1.25)) + rays(18, 149, 60, '#e2432c', TAU / 36, 1.15), top: crown(17, 1.3) }),
  spree: () => make(disc(92), 'bronze', 'streak', glyph('flame', 4.7, -2, YELLOW, F)),
  rampage: () => make(shape(ngon(6, 104), 16), 'silver', 'streak', glyph('comet', 4.8, 0, YELLOW, F), { back: rays(6, 128, 60, SV[2], TAU / 12, 0.7) }),
  dominating: () => make(shape([[120, 22], [212, 34], [212, 128], [120, 226], [28, 128], [28, 34]], [10, 22, 40, 22, 40, 22]), 'gold', 'streak', glyph('crown', 5, -8, YELLOW, F)),
  unstoppable: () => make(shape(ngon(8, 92, TAU / 16), 14), 'gold', 'streak', glyph('rocket', 4.6, 0, YELLOW, F), { back: wings(G, 6, 1.12) }),
  godlike: () => make(shape(star(12, 96, 80), 8), 'royal', 'streak', glyph('bolt', 5.4, 0, YELLOW, F), { back: under(7, rays(12, 142, 60, G[2], TAU / 24, 0.7)) + rays(12, 142, 60, G[0], TAU / 24, 0.62) }),
  first: () => make(drop, 'silver', 'multi', ''),
  head: () => make(disc(92), 'silver', 'special', dead(1.12, 2), { back: rays(4, 134, 60, SV[0], 0, 0.3), top: `<path d="M120 22v30M120 188v30M22 120h30M188 120h30" stroke="${DARK_STEEL}" stroke-width="11" stroke-linecap="round"/>` }),
  air: () => make(shape(ngon(4, 104), 26), 'silver', 'special', glyph('wing', 4.4, 0, CREAM, B)),
  comeback: () => make(shape(ngon(5, 106), 20), 'gold', 'special', glyph('heart', 4.4, 4, CREAM, B)),
};
export const badgeSvg = (id: BadgeId): string => BADGES[id]();

// Digits written on top: text, baseline y, size.
export type Digits = { text: string; tail?: string; y: number; size: number; x?: number; room?: number };
export const badgeDigits = (id: BadgeId): Digits | null => (id === 'first' ? { text: '1', y: 196, size: 140, x: 118 } : null);

// Your place: gold with a crown, a silver shield, a bronze round, plum for the rest,
// all around a middle in the panels' color.
export function placeSvg(n: number, mid: string): string {
  if (n === 1) return make(shape(star(10, 112, 94), 10), 'gold', mid, '', { inner: 0.8, field: 0.73, top: crown(26, 1) });
  if (n === 2) return make(shape([[120, 12], [218, 40], [208, 156], [120, 228], [32, 156], [22, 40]], [16, 26, 34, 20, 34, 26]), 'silver', mid, '', { field: 0.77 });
  if (n === 3) return make(disc(92), 'bronze', mid, '');
  return make(shape([[26, 34], [214, 34], [214, 206], [26, 206]], 30), 'royal', mid, '', { inner: 0.86, field: 0.8 });
}
const TAIL = ['th', 'st', 'nd', 'rd'];
export const tailOf = (n: number): string => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : (TAIL[n % 10] ?? 'th'));
export function placeDigits(n: number): Digits {
  const [y, size] = n === 1 ? [169, 130] : n === 2 ? [161, 122] : n === 3 ? [165, 117] : [165, 127];
  return { text: String(n), tail: tailOf(n), y, size: n > 9 ? size * 0.8 : size, room: n === 2 || n === 3 ? 108 : 122 };
}

// The head beside "+10" and the sight beside a headshot's.
export const headSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="90" viewBox="76 74 88 90">${dead(1, 0, '#ff4d2e')}</svg>`;
export const sightSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" color="${CREAM}">${cut('M12 1.8V7.4M12 16.6V22.2M1.8 12H7.4M16.6 12H22.2', 2.2, CREAM)}<circle cx="12" cy="12" r="7.2" fill="none" stroke="${CREAM}" stroke-width="2"/>${dot(12, 12, 1.7, CREAM)}</svg>`;
export const flameSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="${'#ffc71f'}">${GLYPH.flame('#241630')}</svg>`;

export const ALL_BADGES = Object.keys(BADGES) as BadgeId[];
