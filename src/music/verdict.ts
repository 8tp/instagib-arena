// Which kind of tune a result gets. `bright`: second or third in a free-for-all.
export type Verdict = 'win' | 'bright' | 'lose';

const LONG_ENOUGH_S = 45;

/** null: none, the short sting says it. `place`: 1 = first, 0 = on no board; `people`: on the final board. */
export function tuneFor({ won, place, people, sides, seconds }: { won: boolean; place: number; people: number; sides: boolean; seconds: number }): Verdict | null {
  if (seconds < LONG_ENOUGH_S || people < 2) return null; // you had just come, or everybody left
  if (won) return 'win';
  return !sides && people > 2 && place > 0 && place <= 3 ? 'bright' : 'lose';
}
