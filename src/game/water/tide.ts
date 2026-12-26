// The tide: how high the pool stands at a given moment of the match.
//
// One pure function of the match clock (ms since the match went live, on the
// SERVER's clock online), so every client, the server, the bots, a late joiner
// and a replay all get the same height for the same tick. No state, no
// randomness, no messages. THREE-free: the game server imports it.

export type TideSpec = {
  low: number; // surface height at low tide (m)
  high: number; // … and at high tide
  // One cycle, in order, in seconds. A match opens at high tide.
  highHold: number;
  drain: number;
  lowHold: number;
  rise: number;
  warn: number; // the last seconds of low tide, when the pumps spin up
};

export type TidePhase = 'high' | 'drain' | 'low' | 'warn' | 'rise';

export type Tide = {
  level: number; // surface height (m)
  phase: TidePhase;
  rate: number; // m/s, + rising
  t: number; // 0..1 through the phase
};

export const tideCycleSec = (s: TideSpec): number => s.highHold + s.drain + s.lowHold + s.rise;

// Slow start, steady middle, slow stop: the middle 70 % runs at one speed, so
// the water line is easy to judge while it moves.
const EASE = 0.15;
const PEAK = 1 / (1 - EASE);
function ease(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < EASE) return (PEAK * u * u) / (2 * EASE);
  if (u > 1 - EASE) return 1 - (PEAK * (1 - u) * (1 - u)) / (2 * EASE);
  return PEAK * (u - EASE / 2);
}
function easeRate(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return PEAK * Math.min(1, u / EASE, (1 - u) / EASE);
}

export function tideAt(s: TideSpec, matchMs: number): Tide {
  const cycle = tideCycleSec(s);
  let t = Number.isFinite(matchMs) ? Math.max(0, matchMs) / 1000 : 0;
  t %= cycle;
  const span = s.high - s.low;
  if (t < s.highHold) return { level: s.high, phase: 'high', rate: 0, t: t / s.highHold };
  t -= s.highHold;
  if (t < s.drain) {
    const u = t / s.drain;
    return { level: s.high - span * ease(u), phase: 'drain', rate: (-span * easeRate(u)) / s.drain, t: u };
  }
  t -= s.drain;
  if (t < s.lowHold) {
    const calm = s.lowHold - s.warn;
    if (t < calm) return { level: s.low, phase: 'low', rate: 0, t: t / calm };
    return { level: s.low, phase: 'warn', rate: 0, t: (t - calm) / s.warn };
  }
  t -= s.lowHold;
  const u = Math.min(1, t / s.rise);
  return { level: s.low + span * ease(u), phase: 'rise', rate: (span * easeRate(u)) / s.rise, t: u };
}

// Seconds since the surface last stood above height `y` (0 while it still
// does), looking back at most `max`. Drives the wet band the water leaves on
// the tiles: a pure function too, so a late joiner sees the same walls.
export function secondsSinceWet(s: TideSpec, matchMs: number, y: number, max = 60): number {
  const step = 250;
  for (let back = 0; back <= max * 1000; back += step) {
    const at = matchMs - back;
    if (at < 0) return s.high >= y ? back / 1000 : max;
    if (tideAt(s, at).level >= y) return back / 1000;
  }
  return max;
}
