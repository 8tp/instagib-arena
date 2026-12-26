// The color on the sides of what you can climb, of a set of flat colors: the walls', a
// little lighter or darker as the edge on top is. For the map and for its small picture.
import type { FlatColors } from './flat-sets';

const LEAN = 0.24;
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0);

export function sidesOf(c: FlatColors): number {
  const [r, g, b] = parts(c.details);
  const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return parts(c.walls).reduce((sum, v) => (sum << 8) | Math.round(v + (grey - v) * LEAN), 0);
}
