// Is the sensitivity off? Only when thirty flicks say the same: the shots stop
// short of the robot, or go past it. A person's scatter is large and a wrong tip
// is worse than none, so everything here has to agree before a word is said.
// tests/training-feedback.test.ts plays people with known errors through it.

import type { Flick } from './shots';

export const ENOUGH = 30;
const KEEP = 60; // flicks looked at, the newest
const LEAST = 0.03; // smaller than this is not worth changing
const MOST = 0.15; // one step at a time

export function keepFlicks(old: readonly Flick[], add: readonly Flick[]): Flick[] {
  return [...old, ...add].slice(-KEEP);
}

const median = (list: number[]): number => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// The change to offer: 0.08 = turn 8 % faster. Null = nothing to say.
export function sensitivityTip(flicks: readonly Flick[]): number | null {
  const n = flicks.length;
  if (n < ENOUGH) return null;
  const off = flicks.map((f) => f.got - 1);
  const mid = median(off);
  if (Math.abs(mid) < LEAST) return null;
  const side = Math.sign(mid);
  // The middle of them is surely off, not just by luck (median ± 3 standard errors).
  const spread = median(off.map((v) => Math.abs(v - mid))) * 1.4826;
  if (Math.abs(mid) - (3 * 1.2533 * spread) / Math.sqrt(n) < 0.005) return null;
  // Three in four lie on that side, and so do three in four of the misses: who
  // shoots early on purpose, at the near edge of the robot, still hits.
  if (off.filter((v) => v * side > 0).length < n * 0.75) return null;
  const missed = flicks.filter((f) => !f.hit).map((f) => f.got - 1);
  if (missed.length < 6 || missed.filter((v) => v * side > 0).length < missed.length * 0.75) return null;
  const change = 1 / (1 + mid) - 1;
  return Math.round(Math.max(-MOST, Math.min(MOST, change)) * 100) / 100;
}
