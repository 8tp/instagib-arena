// Is a week of the challenge fair? Simulated people (aim-player.ts) try it: a
// beginner should get bronze within ten tries, an average player should not get gold
// within twenty, and somebody good should.
import { Session } from '../../src/game/training/session';
import { MEDALS, medalOf, type Weekly } from '../../src/game/training/weekly';
import { PEOPLE, play } from './aim-player';

// Their best of so many tries. Stops early at `enough`; `people` = other ones of that kind.
export function bestOf(who: keyof typeof PEOPLE, w: Weekly, tries: number, enough = Infinity, people = 7000): number {
  // Where one miss is the end, everybody looks twice.
  const person = w.rule === 'nomiss' ? { ...PEOPLE[who], patience: 1 } : PEOPLE[who];
  let best = 0;
  for (let k = 0; k < tries && best < enough; k++) best = Math.max(best, play(new Session(w.drill, w.seed, w.level, undefined, w.rule), person, people + k * 31 + w.week, 260).score);
  return best;
}
// '' or what is wrong with it. The course is the same every time and has no robots.
export function unfair(w: Weekly): string {
  if (w.id === 'course') return '';
  const [bronze, , gold] = MEDALS[w.id];
  const fair = bestOf('fair', w, 20, gold);
  if (medalOf(w.id, fair) >= 3) return `an average player gets ${fair}, gold is ${gold}`;
  const beginner = bestOf('new', w, 10, bronze);
  if (beginner < bronze) return `a beginner gets ${beginner}, bronze is ${bronze}`;
  const good = bestOf('good', w, 20, gold);
  return good < gold ? `somebody good gets ${good}, gold is ${gold}` : '';
}
