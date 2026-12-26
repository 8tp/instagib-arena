// The limits for bronze, silver, gold and the fourth medal.
//
// Where they come from: nobody has played these drills yet, so there are no
// numbers about people. The drills were played by four simulated persons (see
// tests/helpers/aim-player.ts: slow and shaky, fair, good, better than anybody
// should expect), and the limits stand at about what each of them reaches in half
// of the runs. They are a first guess and meant to be moved once real runs are in.
//
// The course: people who know the way but press late and point a little wrong,
// starting every part from a standstill, need 34 s (clumsy, with a few falls),
// 26 s (fair) and 23 s (good). The fastest way found with one boost a second is
// 17 s. Bronze is the clumsy one with six falls more.
import type { DrillId } from './drills';
import type { Medal } from './hud';

// Hits; the course: seconds (less is better); the duel: the level you beat.
export const LIMITS: Record<DrillId, readonly [number, number, number, number]> = {
  warmup: [17, 25, 37, 42],
  flick: [16, 25, 29, 31],
  strafe: [16, 22, 30, 34],
  air: [8, 15, 24, 31],
  doors: [13, 21, 26, 29],
  behind: [6, 9, 12, 16],
  heads: [5, 12, 23, 32],
  duel: [2, 5, 8, 10],
  course: [48, 34, 26, 21],
};

export function medalFor(id: DrillId, score: number): Medal {
  const l = LIMITS[id];
  const ok = (limit: number) => (id === 'course' ? score <= limit : score >= limit);
  return (l.filter(ok).length as Medal);
}
