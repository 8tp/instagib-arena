// Do the misses agree on something? One word if they do, nothing if they don't:
// everybody misses to all sides, and a word for that would teach the wrong thing.
// Pure maths; tests/training-feedback.test.ts.

import { BOT_HEADSHOT_THRESHOLD, HIT_HEIGHT, HIT_RADIUS } from '../constants';
import type { DrillId } from './drills';
import type { ShotMark } from './session';

// Late and early: behind or ahead of a robot that runs. Short and far: a flick to
// one that stands, stopped before it or went past it.
export type Word = 'late' | 'early' | 'short' | 'far' | 'high' | 'low';
export type Pattern = { word: Word; x: number; y: number; r: number }; // where most of them lie: middle and half-width, metres

const CHANCE = 0.025; // how likely as many on one side may be by pure luck

// Chance of at least k heads in n throws of a coin.
export function luck(k: number, n: number): number {
  let sum = 0;
  let c = 1; // n over i
  for (let i = 0; i <= n; i++) {
    if (i >= k) sum += c;
    c = (c * (n - i)) / (i + 1);
  }
  return sum / 2 ** n;
}

export function pattern(id: DrillId, marks: readonly ShotMark[]): Pattern | null {
  const floor = id === 'heads' ? HIT_HEIGHT * BOT_HEADSHOT_THRESHOLD : 0;
  const stands = id === 'flick' || id === 'doors' || id === 'behind';
  const misses = marks.filter((m) => !m.hit && !m.wall);
  const by = new Map<Word, ShotMark[]>();
  for (const m of misses) {
    const side = Math.abs(m.x) - HIT_RADIUS;
    const up = m.y > HIT_HEIGHT ? m.y - HIT_HEIGHT : floor - m.y;
    const word: Word = up > side ? (m.y > HIT_HEIGHT ? 'high' : 'low') : m.x < 0 ? (stands ? 'short' : 'late') : stands ? 'far' : 'early';
    by.set(word, [...(by.get(word) ?? []), m]);
  }
  const [top] = [...by].sort((a, b) => b[1].length - a[1].length);
  if (!top || luck(top[1].length, misses.length) > CHANCE) return null;
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  const x = mid(top[1].map((m) => m.x));
  const y = mid(top[1].map((m) => m.y));
  return { word: top[0], x, y, r: Math.max(0.35, Math.min(1.1, 1.4 * mid(top[1].map((m) => Math.hypot(m.x - x, m.y - y))))) };
}
