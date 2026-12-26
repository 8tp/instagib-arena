// Can a name be read on the panel it stands on? Its color is the player's own and so
// is the panel's, so neither is changed: a name that can't gets a thin edge.
import { luminance } from '../screens/look';

type RGB = [number, number, number];
const READS = 4.5; // WCAG, small text

// "#rrggbb", or what getComputedStyle says: rgb(), rgba(), color(srgb …).
export function parseColor(css: string): { rgb: RGB; a: number } | null {
  const hex = /^#([\da-f]{6})$/i.exec(css.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = /^(rgba?|color)\(\s*(srgb\s)?([^)]+)\)$/i.exec(css.trim());
  if (!m || (m[1] === 'color' && !m[2])) return null;
  const v = m[3].split(/[\s,/]+/).filter(Boolean).map((s) => (s.endsWith('%') ? parseFloat(s) / 100 : Number(s)));
  if (v.length < 3 || v.some((x) => !Number.isFinite(x))) return null;
  const k = m[2] ? 255 : 1;
  return { rgb: [v[0] * k, v[1] * k, v[2] * k], a: v[3] ?? 1 };
}

export function contrast(a: RGB, b: RGB): number {
  const x = luminance(a) + 0.05;
  const y = luminance(b) + 0.05;
  return Math.max(x, y) / Math.min(x, y);
}

// The world shows through the panel, so it has to hold over a black wall and over a
// white one. The edge is the opposite of the letters: dark around light ones.
export function nameEdge(name: string, panel: string): 'dark' | 'light' | null {
  const n = parseColor(name);
  const p = parseColor(panel);
  if (!n) return null;
  const reads = p && [0, 255].every((wall) => contrast(n.rgb, p.rgb.map((c) => c * p.a + wall * (1 - p.a)) as RGB) >= READS);
  if (reads) return null;
  return contrast(n.rgb, [0, 0, 0]) >= contrast(n.rgb, [255, 255, 255]) ? 'dark' : 'light';
}
