// The colors of everything that lies over a match: panels, words, and the mark
// on what is yours. Black unless the player picks another theme or makes one.
// The world, the crosshair, names over players and outlines are not part of it.
//
// theme.css has the same variables with the default's values, and says which is
// for what. Whatever a player picks, words stay readable: `hudVars` moves a
// color just far enough (4.5:1), over a white map and over a black one.

export type HudTheme = {
  bg: string; // '#rrggbb'
  text: string;
  mark: string | null; // what is yours; null: your robot's color
  opacity: number; // of the panels, 0-100
};

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

function luminance(c: Rgb): number {
  const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const contrast = (a: string, b: string): number => ratio(luminance(rgb(a)), luminance(rgb(b)));

export const READS = 4.5;

// What words on the panel can have behind them: the panel over a white wall and
// over a black one.
export function behind(t: Pick<HudTheme, 'bg' | 'opacity'>): [onWhite: string, onBlack: string] {
  const a = t.opacity / 100;
  return [hex(mix(WHITE, rgb(t.bg), a)), hex(mix(BLACK, rgb(t.bg), a))];
}

// `color`, moved toward white or black until it reads on all of `backs`, by the
// shorter way. null: neither gets there, the backs lie too far apart. `lit`:
// only toward white.
export function readable(color: string, backs: readonly string[], lit = false): string | null {
  const c = rgb(color);
  const b = backs.map((x) => luminance(rgb(x)));
  const reads = (x: Rgb, up: boolean) => {
    const l = luminance(rgb(hex(x))); // as it will be drawn, rounded
    return b.every((y) => (up ? l > y : l < y) && ratio(l, y) >= READS);
  };
  for (let i = 0; i <= 50; i++) {
    for (const up of lit ? [true] : luminance(c) >= Math.max(...b) ? [true, false] : [false, true]) {
      const x = mix(c, up ? WHITE : BLACK, i / 50);
      if (reads(x, up)) return hex(x);
    }
  }
  return null;
}

// Colors that mean something, on dark and on light.
const MEANING = {
  dark: { gold: '#ffd95c', good: '#8cc3f5', bad: '#ff8f7d', red: '#ff8f7d', blue: '#8cc3f5' },
  light: { gold: '#8a5a00', good: '#1c62b5', bad: '#c22a18', red: '#c22a18', blue: '#1c62b5' },
} as const;

const ON = '#f5f1e8'; // words on the game itself, and their edge, as in theme.css
const EDGE = '#0c0c0e';

export type HudVars = Record<`--${'hud' | 'on'}-${string}`, string>;
export function hudVars(t: HudTheme, robot: string): HudVars {
  // Too little panel to read on: the words get a hard edge in the panel's color,
  // and have to read against that.
  const own = behind(t);
  const edged = readable(t.text, own) === null;
  const backs = edged ? [t.bg] : own;
  const on = (color: string) => readable(color, backs) ?? color;
  const text = on(t.text);
  const [r, g, b] = rgb(t.bg);
  const light = luminance(rgb(text)) < luminance([r, g, b]);
  const m = MEANING[light ? 'light' : 'dark'];
  const mark = t.mark ?? robot;
  return {
    '--hud-rgb': `${r}, ${g}, ${b}`,
    '--hud-bg': `rgba(${r}, ${g}, ${b}, ${t.opacity / 100})`,
    '--hud-text': text,
    '--hud-dim': on(hex(mix(rgb(text), rgb(t.bg), edged ? 0.07 : 0.34))),
    '--hud-mark': on(mark),
    '--hud-gold': on(m.gold),
    '--hud-good': on(m.good),
    '--hud-bad': on(m.bad),
    '--hud-red': on(m.red),
    '--hud-blue': on(m.blue),
    // A player's own name color is made for dark: on a light panel it is
    // darkened by this much.
    '--hud-tint': light ? '55%' : '0%',
    '--hud-edge': edged ? ['0 0.055em 0', ...Array<string>(4).fill('0 0 0.13em'), '0 0 0.34em', '0 0 0.6em'].map((e) => `${e} rgb(${r}, ${g}, ${b})`).join(', ') : 'none',
    '--hud-edge-pic': edged ? `drop-shadow(0 1px 0 rgb(${r}, ${g}, ${b})) drop-shadow(0 0 1px rgb(${r}, ${g}, ${b})) drop-shadow(0 0 1px rgb(${r}, ${g}, ${b})) drop-shadow(0 0 3px rgba(${r}, ${g}, ${b}, 0.8))` : 'none',
    '--hud-veil': edged ? '0.72' : '0.3',
    // On the game itself there is no panel, and maps are bright and dark: always
    // light with a dark edge (theme.css). Your score may be your robot's color.
    '--on-mark': t.mark === null ? readable(robot, [EDGE], true) ?? ON : ON,
  };
}

// ── Which one ───────────────────────────────────────────────────────────────
export type HudPick = 'black' | 'white' | 'plum' | 'clear' | 'robot';
export const HUD_READY: readonly (HudTheme & { id: HudPick; name: string })[] = [
  { id: 'black', name: 'Black', bg: '#0c0c0e', text: '#f5f1e8', mark: '#f5f1e8', opacity: 80 },
  { id: 'white', name: 'White', bg: '#f7f4ee', text: '#141416', mark: '#141416', opacity: 88 },
  { id: 'plum', name: 'Plum', bg: '#352146', text: '#fbf0dc', mark: '#ffc71f', opacity: 92 }, // the menu's
  { id: 'clear', name: 'Clear', bg: '#0c0c0e', text: '#ffffff', mark: '#ffffff', opacity: 0 },
  { id: 'robot', name: 'Robot', bg: '#0c0c0e', text: '#f5f1e8', mark: null, opacity: 80 },
];

// A player's own ones, in their settings.
export type OwnTheme = HudTheme & { id: string; name: string };
export type HudChoice = { hudTheme?: string; hudThemes?: OwnTheme[] }; // part of Settings; unset: black
export const OWN_MOST = 12;
export const NAME_MOST = 16; // UTF-16 units

export const themeOf = (s: HudChoice): HudTheme & { id: string; name: string } =>
  s.hudThemes?.find((t) => t.id === s.hudTheme) ?? HUD_READY.find((t) => t.id === s.hudTheme) ?? HUD_READY[0];

// ── From outside ────────────────────────────────────────────────────────────
// A name is plain text on one line: no control, direction or invisible
// characters, no half of a pair, no blanks at the ends or in a row.
export function cleanName(v: unknown): string {
  if (typeof v !== 'string') return '';
  let out = v.slice(0, 200).normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim();
  if (out.length > NAME_MOST) out = out.slice(0, NAME_MOST).replace(/[\ud800-\udbff]$/, '').trim();
  return out;
}
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
function cleanTheme(v: unknown): HudTheme | null {
  const t = v as Partial<HudTheme> | null;
  if (!t || typeof t !== 'object' || !isHex(t.bg) || !isHex(t.text) || !(t.mark === null || isHex(t.mark))) return null;
  if (typeof t.opacity !== 'number' || !Number.isInteger(t.opacity) || t.opacity < 0 || t.opacity > 100) return null;
  return { bg: t.bg.toLowerCase(), text: t.text.toLowerCase(), mark: t.mark && t.mark.toLowerCase(), opacity: t.opacity };
}
// What was saved, or came in with somebody's whole settings.
export function cleanChoice(s: { hudTheme?: unknown; hudThemes?: unknown }): HudChoice {
  const own: OwnTheme[] = [];
  for (const v of Array.isArray(s.hudThemes) ? s.hudThemes.slice(0, OWN_MOST) : []) {
    const t = cleanTheme(v);
    const id = (v as { id?: unknown } | null)?.id;
    if (t && typeof id === 'string' && /^own-[0-9a-z]{1,12}$/.test(id) && !own.some((o) => o.id === id)) own.push({ id, name: cleanName((v as { name?: unknown }).name) || 'Mine', ...t });
  }
  const pick = typeof s.hudTheme === 'string' && (own.some((t) => t.id === s.hudTheme) || HUD_READY.some((t) => t.id === s.hudTheme)) ? s.hudTheme : undefined;
  return { hudTheme: pick, hudThemes: own.length ? own : undefined };
}

// ── The code to share ───────────────────────────────────────────────────────
// IGT- and 56 letters, always: 42 bytes. Background, text, mark (3 each), then
// opacity with the top bit for "my robot's color", then 16 UTF-16 units of name
// with zeros after it. The settings' own code is JSON of any length, which is
// more than a stranger should be able to send.
const BYTES = 42;
const CODE = /^IGT-([A-Za-z0-9_-]{56})$/;

export function encodeTheme(t: HudTheme & { name: string }): string {
  const b = new Uint8Array(BYTES);
  b.set([...rgb(t.bg), ...rgb(t.text), ...rgb(t.mark ?? '#000000'), t.opacity | (t.mark === null ? 128 : 0)]);
  const name = cleanName(t.name);
  for (let i = 0; i < name.length; i++) b.set([name.charCodeAt(i) >> 8, name.charCodeAt(i) & 255], 10 + 2 * i);
  return `IGT-${btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_')}`;
}

// null unless it is exactly what encodeTheme writes.
export function decodeTheme(code: string): (HudTheme & { name: string }) | null {
  const m = CODE.exec(code.trim());
  if (!m) return null;
  const b = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let name = '';
  for (let i = 10; i < BYTES; i += 2) name += String.fromCharCode((b[i] << 8) | b[i + 1]);
  const t = {
    name: name.replace(/\0+$/, ''),
    bg: hex([b[0], b[1], b[2]]), text: hex([b[3], b[4], b[5]]),
    mark: b[9] & 128 ? null : hex([b[6], b[7], b[8]]), opacity: b[9] & 127,
  };
  return t.opacity <= 100 && encodeTheme(t) === code.trim() ? t : null;
}
