// First Steps: four one-time tasks that together pay exactly level 2, so a new
// player's first few minutes always end in a level and a case. Shared by the
// server (which decides and pays, server/first-steps.ts) and the menu.
import { xpForLevel } from './progression';

export type FirstStepId = 'frag' | 'boost' | 'frags10' | 'match';
export type FirstStep = { id: FirstStepId; bit: number; label: string; goal: number; xp: number };

export const FIRST_STEPS: readonly FirstStep[] = [
  { id: 'frag', bit: 1, label: 'Get a kill', goal: 1, xp: 50 },
  { id: 'boost', bit: 2, label: 'Boost jump', goal: 1, xp: 45 },
  { id: 'frags10', bit: 4, label: 'Get 10 kills', goal: 10, xp: 50 },
  { id: 'match', bit: 8, label: 'Finish a match', goal: 1, xp: 100 },
];
export const FIRST_STEPS_DONE = FIRST_STEPS.reduce((m, s) => m | s.bit, 0);

if (FIRST_STEPS.reduce((n, s) => n + s.xp, 0) !== xpForLevel(1)) {
  throw new Error('[first-steps] the four steps must add up to exactly level 2');
}

export type FirstStepView = { id: FirstStepId; label: string; goal: number; progress: number; done: boolean; xp: number };

export function firstStepViews(mask: number, frags: number): FirstStepView[] {
  return FIRST_STEPS.map((s) => {
    const done = (mask & s.bit) !== 0;
    const progress = done ? s.goal : s.id === 'frags10' ? Math.min(s.goal, frags) : 0;
    return { id: s.id, label: s.label, goal: s.goal, progress, done, xp: s.xp };
  });
}
