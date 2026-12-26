// Menu-side views of the progression data: the Career Road track (level →
// rewards) and the challenge reset clocks. Pure, THREE-free.
//
// The road comes from CAREER_ROAD (src/game/progression.ts). While that is
// empty, the track still shows every level, filled with the cosmetics that
// already unlock at a level (catalog `source: { type: 'level' }`) and a
// "Rewards coming" placeholder elsewhere — so it degrades to something true.

import type { FirstStepView } from '../game/first-steps';
import { ALL_COSMETICS } from '../game/cosmetics';
import { CAREER_ROAD, MAX_LEVEL, type RoadReward, type RoadStep } from '../game/progression';
import type { InstagibProfile } from '../app-types';

export type RoadNode = { level: number; rewards: RoadReward[] };

let cachedRoad: RoadNode[] | null = null;
let cachedFrom: readonly unknown[] | null = null;

export function careerRoad(): RoadNode[] {
  if (cachedRoad && cachedFrom === CAREER_ROAD) return cachedRoad;
  const byLevel = new Map<number, RoadReward[]>();
  if (CAREER_ROAD.length > 0) {
    for (const step of CAREER_ROAD) {
      const list = byLevel.get(step.level) ?? [];
      list.push(...step.rewards);
      byLevel.set(step.level, list);
    }
  } else {
    for (const c of ALL_COSMETICS) {
      if (c.source.type !== 'level') continue;
      const list = byLevel.get(c.source.level) ?? [];
      list.push({ type: 'cosmetic', id: c.id });
      byLevel.set(c.source.level, list);
    }
  }
  const out: RoadNode[] = [];
  for (let level = 1; level <= MAX_LEVEL; level++) out.push({ level, rewards: byLevel.get(level) ?? [] });
  cachedRoad = out;
  cachedFrom = CAREER_ROAD;
  return out;
}

// Fields the progression track adds to /api/profile; optional so an older
// server (or a guest) still renders.
export type MenuProfile = InstagibProfile & {
  caseKeys?: number; // == freeRolls (back-compat alias)
  freeRolls?: number; // unspent free case rolls (v3)
  roadLevel?: number; // highest Career Road level granted
  catchUp?: RoadStep[]; // road steps granted by this fetch (e.g. after a curve change)
};

export function xpFraction(p: Pick<InstagibProfile, 'xpIntoLevel' | 'xpForNext'> | null): number {
  if (!p) return 0;
  if (p.xpForNext <= 0) return 1;
  return Math.max(0, Math.min(1, p.xpIntoLevel / p.xpForNext));
}

/* ── Challenges ─────────────────────────────────────────────────────────── */

export type ChallengeView = {
  id: string;
  title: string;
  metric?: string; // wins / kills / headshots / games / streak / accuracy (icon)
  period: 'daily' | 'weekly';
  goal: number;
  progress: number;
  claimed: boolean;
  complete: boolean;
  rewardXp: number;
  rewardCredits: number;
  resetsAt?: number; // optional per-row reset (ms epoch)
};

export type ChallengeLists = {
  daily: ChallengeView[];
  weekly: ChallengeView[];
  // The four First Steps, until they are all done.
  steps?: FirstStepView[];
  // Optional reset clock the progression track is adding (ms epoch).
  resetsAt?: { daily?: number; weekly?: number } | number;
};

const DAY_MS = 86_400_000;

// When a period's challenges roll over. Server-provided `resetsAt` wins; the
// fallback is next UTC midnight (daily) / next Monday 00:00 UTC (weekly).
export function resetTime(period: 'daily' | 'weekly', lists: ChallengeLists | null, now: number): number {
  const r = lists?.resetsAt;
  if (typeof r === 'number' && r > now && period === 'daily') return r;
  if (r && typeof r === 'object') {
    const v = r[period];
    if (typeof v === 'number' && v > now) return v;
  }
  const row = lists?.[period]?.find((c) => typeof c.resetsAt === 'number' && c.resetsAt > now);
  if (row?.resetsAt) return row.resetsAt;
  if (period === 'daily') return (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  // Epoch day 0 was a Thursday, so Mondays are days ≡ 4 (mod 7).
  const day = Math.floor(now / DAY_MS);
  const monday = Math.floor((day - 4) / 7) * 7 + 4;
  return (monday + 7) * DAY_MS;
}

// Road steps the server granted on this profile fetch, reported once per
// session (the menu toasts them).
const seenCatchUp = new Set<string>();
export function freshCatchUp(p: MenuProfile): RoadStep[] {
  const steps = Array.isArray(p.catchUp) ? p.catchUp : [];
  const key = steps.map((s) => s.level).join(',');
  if (!key || seenCatchUp.has(key)) return [];
  seenCatchUp.add(key);
  return steps;
}

// The next roll-over of either period (the lists are stale after it).
export function nextReset(lists: ChallengeLists | null, now: number): number {
  return Math.min(resetTime('daily', lists, now), resetTime('weekly', lists, now));
}

/* ── Last match XP (lobby banner) ───────────────────────────────────────── */

