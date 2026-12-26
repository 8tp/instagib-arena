// What this browser remembers of the range: your best per drill, the course
// ghost, the duel level, the last flicks. Nothing goes to the server and nothing
// pays anything; the weekly challenge is apart from this (tape.ts).

import { DRILLS, type DrillId } from './drills';
import type { Ghost } from './session';
import type { Flick } from './shots';

export type Best = { score: number; perHit: number | null; at: number }; // course: score = seconds
export type Store = {
  best: Partial<Record<DrillId, Best>>;
  ghost: Ghost | null;
  level: number; // the duel bot you meet next
  top: number; // the highest level you beat
  flicks: Flick[];
  sens: number | null; // the sensitivity those flicks were made with
  undo: number | null; // what it was before the last tip was taken
  first: boolean; // the first minute is done, or skipped
};

const KEY = 'instagib-training-v4';
// Runs on the old map and the old drills don't compare: gone, without a word.
const OLD = ['instagib-training-v1', 'instagib-training-v2', 'instagib-training-v3'];
const FRESH: Store = { best: {}, ghost: null, level: 3, top: 0, flicks: [], sens: null, undo: null, first: false };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (num(v) ? v : null);

// Anything malformed (edited by hand, from another build) is dropped, piece by piece.
export function load(): Store {
  const out: Store = { ...FRESH, best: {}, flicks: [] };
  try {
    for (const k of OLD) localStorage.removeItem(k);
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Store>;
    for (const id of DRILLS) {
      const b = s.best?.[id];
      if (b && num(b.score) && num(b.at)) out.best[id] = { score: b.score, perHit: numOrNull(b.perHit), at: b.at };
    }
    const g = s.ghost;
    if (g && num(g.step) && g.step > 0 && Array.isArray(g.xyz) && g.xyz.length % 3 === 0 && g.xyz.every(num) && Array.isArray(g.splits) && g.splits.every(num)) out.ghost = g;
    if (num(s.level)) out.level = Math.max(1, Math.min(10, Math.round(s.level)));
    if (num(s.top)) out.top = Math.max(0, Math.min(10, Math.round(s.top)));
    if (Array.isArray(s.flicks)) out.flicks = s.flicks.filter((f) => f && num(f.size) && num(f.got) && typeof f.hit === 'boolean');
    out.sens = numOrNull(s.sens);
    out.undo = numOrNull(s.undo);
    out.first = s.first === true;
  } catch {
    // Blocked or broken storage: start clean.
  }
  return out;
}

export function save(s: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, flicks: s.flicks.map((f) => ({ size: Math.round(f.size * 10) / 10, got: Math.round(f.got * 1000) / 1000, hit: f.hit })) }));
  } catch {
    // Full or private: this visit only.
  }
}

export const FASTER: readonly DrillId[] = ['course']; // less is better
export function better(id: DrillId, run: Best, old: Best | undefined): boolean {
  if (!old) return true;
  if (run.score !== old.score) return FASTER.includes(id) ? run.score < old.score : run.score > old.score;
  return run.perHit !== null && (old.perHit === null || run.perHit < old.perHit);
}
