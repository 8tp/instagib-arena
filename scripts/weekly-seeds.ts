// npx tsx scripts/weekly-seeds.ts [weeks] : finds a fair seed for every week of the
// weekly challenge and prints PASSED for src/game/training/weekly.ts. Two minutes for
// two years. `--only=air` does one challenge and shows a dot for the others.
import { FIRST, seedOf, weeklyOf } from '../src/game/training/weekly';
import { unfair } from '../tests/helpers/fair-week';

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const weeks = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 105);
let out = '';
for (let week = FIRST; week < FIRST + weeks; week++) {
  const w = weeklyOf(week);
  if (only && !only.includes(w.id)) {
    out += '.';
    continue;
  }
  let n = 0;
  for (; n < 10; n++) {
    const why = unfair({ ...w, seed: seedOf(week, n) });
    if (!why) break;
    console.error(`${week} ${w.id} ${n}: ${why}`);
  }
  if (n === 10) throw new Error(`no fair seed for week ${week} (${w.id})`);
  out += n;
}
console.log(out);
