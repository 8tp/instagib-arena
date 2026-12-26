// Maps in flat colors: which ones. What a player picks (Settings, Video), the sets
// that are ready, and what is let in from outside. How it is drawn: flat.ts, a
// download of its own.
//
// Four colors, by what a surface is to somebody moving: floor = you stand on it,
// walls, ceiling = over you, and the sky, details = the edge of everything you can
// climb, and marks on the ground. They are screen colors: with "Light" at none a
// surface has exactly this color.

export type FlatColors = { walls: string; floor: string; ceiling: string; details: string }; // '#rrggbb'
export type FlatLook = FlatColors & { light: number }; // 0 (none) to 1: how much of the map's own light is left

export type FlatPick = 'ink' | 'paper' | 'clay' | 'frost' | 'chalk' | 'iris';
export const FLAT_READY: readonly (FlatColors & { id: FlatPick; name: string })[] = [
  { id: 'ink', name: 'Ink', walls: '#2f3b4d', floor: '#7f8fa3', ceiling: '#12161c', details: '#d6e2ee' }, // dark
  { id: 'paper', name: 'Paper', walls: '#cfc6b3', floor: '#8f8571', ceiling: '#dcd6c8', details: '#453e34' }, // light
  { id: 'clay', name: 'Clay', walls: '#b0604a', floor: '#dcae84', ceiling: '#5b2f2f', details: '#f6dcab' }, // warm
  { id: 'frost', name: 'Frost', walls: '#5d8aa8', floor: '#a6c4d2', ceiling: '#24435e', details: '#e2eef2' }, // cold
  { id: 'chalk', name: 'Chalk', walls: '#313137', floor: '#c4c0b7', ceiling: '#0c0c0e', details: '#ffc71f' }, // high contrast
  { id: 'iris', name: 'Iris', walls: '#365a92', floor: '#c0b480', ceiling: '#1a2a48', details: '#f1e8c6' }, // blue and yellow: the pair nearly everybody tells apart
];
export const FLAT_LIGHT = 0.7;

// Part of Settings; unset: painted, the first set, FLAT_LIGHT.
export type MapChoice = {
  mapStyle?: 'painted' | 'flat';
  mapColors?: FlatPick | 'own';
  mapOwn?: FlatColors;
  mapLight?: number; // 0-1
};

// Own colors, kept as fair as the sets. Three things would show a robot from further away than
// any painted map does, and are taken back as far as needed, never the hue: a color opposite to the one
// robots are drawn with (green against pink), walls and floor alike, and all black or white.
export type Seen = { enemyOutline?: boolean; enemyOutlineColor?: string; enemyBright?: boolean; enemyColor?: string };
const OPPOSITE = 19, APART = 57; // of 255; every set stays inside (tests/flat-maps.test.ts)
export const OWN_STRONG = 103; // the most between a color's strongest and weakest of red, green and blue
export const OWN_LIGHT = { walls: [46, 199], floor: [102, 199], ceiling: [0, 215], details: [0, 255] } as const; // darkest, lightest
export type Rgb = [number, number, number];
export const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0) as Rgb;
export const lumOf = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const tintOf = (c: Rgb) => c.map((v) => v - lumOf(c)) as Rgb;
export function fairOwn(own: FlatColors, seen: Seen = {}): FlatColors {
  const robots = [seen.enemyOutline !== false && (seen.enemyOutlineColor ?? '#ff2bd6'), seen.enemyBright && seen.enemyColor].filter((c) => !!c) as string[];
  const tone = (hex: string, light: number) => {
    let c = tintOf(rgbOf(hex));
    for (const robot of robots) {
      const d = tintOf(rgbOf(robot));
      const far = Math.hypot(...d);
      const along = far > 40 ? (c[0] * d[0] + c[1] * d[1] + c[2] * d[2]) / far : 0;
      if (along < -OPPOSITE) c = c.map((v) => (v * OPPOSITE) / -along) as Rgb;
    }
    const most = Math.max(...c);
    const least = Math.min(...c);
    const k = Math.min(1, (light > 150 ? OWN_STRONG - 14 : OWN_STRONG) / Math.max(1, most - least), (255 - light) / Math.max(1, most), light / Math.max(1, -least));
    return `#${c.map((v) => Math.round(light + v * k).toString(16).padStart(2, '0')).join('')}`;
  };
  const between = (part: keyof FlatColors) => Math.max(OWN_LIGHT[part][0], Math.min(OWN_LIGHT[part][1], lumOf(rgbOf(own[part]))));
  const walls = between('walls');
  let floor = between('floor');
  if (Math.abs(floor - walls) < APART) floor = walls + APART <= OWN_LIGHT.floor[1] ? Math.max(OWN_LIGHT.floor[0], walls + APART) : walls - APART;
  return { walls: tone(own.walls, walls), floor: tone(own.floor, floor), ceiling: tone(own.ceiling, between('ceiling')), details: own.details };
}

const setOf = (id: string | undefined) => FLAT_READY.find((s) => s.id === id) ?? FLAT_READY[0];
export function colorsOf(s: MapChoice & Seen): FlatColors {
  if (s.mapColors === 'own' && s.mapOwn) return fairOwn(s.mapOwn, s);
  const { walls, floor, ceiling, details } = setOf(s.mapColors);
  return { walls, floor, ceiling, details };
}
// null: painted.
export const flatOf = (s: MapChoice & Seen): FlatLook | null => (s.mapStyle === 'flat' ? { ...colorsOf(s), light: s.mapLight ?? FLAT_LIGHT } : null);

// How light it is behind most beams, 0 to 1: a light one needs a dark edge there. Whoever
// draws beams reads it (0 on painted maps, which are never this light all over).
export const behindBeams = { light: 0 };
export function noteBehindBeams(look: FlatLook | null): void {
  const light = (hex: string) => lumOf(rgbOf(hex)) / 255;
  const l = look ? (light(look.walls) + light(look.ceiling)) / 2 : 0;
  behindBeams.light = Math.max(0, Math.min(1, (l - 0.45) / 0.3));
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
// From saved settings and from a pasted code: anything else becomes "unset".
export function cleanMap(p: { [K in keyof MapChoice]?: unknown }): MapChoice {
  const own = p.mapOwn as Partial<FlatColors> | null | undefined;
  return {
    mapStyle: p.mapStyle === 'flat' ? 'flat' : undefined,
    mapColors: p.mapColors === 'own' || FLAT_READY.some((s) => s.id === p.mapColors) ? (p.mapColors as FlatPick | 'own') : undefined,
    mapOwn: own && typeof own === 'object' && isHex(own.walls) && isHex(own.floor) && isHex(own.ceiling) && isHex(own.details)
      ? { walls: own.walls, floor: own.floor, ceiling: own.ceiling, details: own.details } : undefined,
    mapLight: typeof p.mapLight === 'number' && Number.isFinite(p.mapLight) ? Math.max(0, Math.min(1, p.mapLight)) : undefined,
  };
}
