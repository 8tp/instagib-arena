// What became of the people who came for the first time on one day: how many opened a
// case, played one match, two, made an account, came back. Only how many, added to that
// day's totals (day-totals.ts), never who. One question to the log for each of them, a
// few at a time, so the game goes on in between. The plus signs keep SQLite on the index
// by player: the one by event reads everybody's.
import type { Totals } from './day-totals';
import { pluck } from './economy';

const DAY = 86_400_000;
const AT_ONCE = 40;
export const WEEK_AFTER = 7; // days after the first one

// 'next': the first day and the one after it are over. 'week': the seven after it are.
export async function firstSteps(day: number, when: 'next' | 'week'): Promise<Totals> {
  const from = day * DAY, over = from + DAY;
  const ids = pluck('SELECT id FROM instagib_users WHERE created_at >= ? AND created_at < ?').all(from, over) as string[];
  const t: Totals = when === 'next' ? { 'first.n': ids.length, 'first.named': 0, 'first.case': 0, 'first.match': 0, 'first.second': 0, 'first.next': 0 } : { 'first.week': 0 };
  const any = pluck(`SELECT 1 FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND +event IN ('match', 'login', 'funnel') AND +ts >= ? AND +ts < ? LIMIT 1`);
  const cases = pluck(`SELECT 1 FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND +event = 'case.open' AND +ts < ? LIMIT 1`);
  const matches = pluck(`SELECT COUNT(*) FROM (SELECT 1 FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND +event = 'match' AND +ts < ? LIMIT 2)`);
  const named = pluck('SELECT is_guest = 0 FROM instagib_users WHERE id = ?');
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (when === 'week') t['first.week'] += any.get(id, over, over + WEEK_AFTER * DAY) ? 1 : 0;
    else {
      const played = matches.get(id, over + DAY) as number;
      t['first.named'] += named.get(id) ? 1 : 0;
      t['first.case'] += cases.get(id, over + DAY) ? 1 : 0;
      t['first.match'] += played >= 1 ? 1 : 0;
      t['first.second'] += played >= 2 ? 1 : 0;
      t['first.next'] += any.get(id, over, over + DAY) ? 1 : 0;
    }
    if (i % AT_ONCE === AT_ONCE - 1) await new Promise((r) => setImmediate(r));
  }
  return t;
}
