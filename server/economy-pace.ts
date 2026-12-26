// How fast real players get things, per hour played, for the admin page: the
// same figures scripts/economy-sim.mts predicts, so the two can be compared.
// Read from the audit log; hours come from the match rows.
import { sqlite } from './sqlite';
import { EXPECTED } from '../src/game/economy-numbers';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A match row without a time on it (old practice matches) counts as six minutes.
const TIME = `COALESCE(json_extract(detail, '$.durationMs'), 360000)`;
const MAX_ACCOUNTS = 300; // the newest ones
const KEEP_MS = 5 * 60_000; // an answer is reused this long

export type PaceRate = { hours: number; opens: number; repeats: number; paid: number }; // opens and ⛁ per hour played; repeats = share of opens
export type PaceMark = { hours: number; players: number; opens: number; repeats: number; paid: number; expected: (typeof EXPECTED)[number] };
export type EconomyPace = {
  all: PaceRate; // every account in the range
  since: number; // new players: accounts made since then
  marks: PaceMark[]; // what they had got by this many hours played
};

const share = (a: number, b: number): number => (b > 0 ? a / b : 0);

function everyone(from: number): PaceRate {
  const sum = (event: string, expr: string) =>
    sqlite.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(${expr}), 0) AS v FROM instagib_audit WHERE event = ? AND ts >= ? AND actor_id <> ''`).get(event, from) as { n: number; v: number };
  const hours = sum('match', TIME).v / HOUR;
  const opens = sum('case.open', `json_extract(detail, '$.repeat') = 1`);
  const paid = sum('match', `json_extract(detail, '$.credits')`).v + sum('item.salvage', `json_extract(detail, '$.gained')`).v;
  return { hours, opens: share(opens.n, hours), repeats: share(opens.v, opens.n), paid: share(paid, hours) };
}

type Ev = { event: string; ms: number; credits: number; gained: number; repeat: number };

// One account at a time, so whoever asks can let the game go on in between. The plus
// signs keep SQLite on the index by player.
function* newPlayers(since: number): Generator<void, PaceMark[]> {
  const at = EXPECTED.map((expected) => ({ expected, players: 0, opens: 0, repeats: 0, paid: 0 }));
  const ids = (sqlite.prepare(`SELECT id FROM instagib_users WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?`).all(since, MAX_ACCOUNTS) as { id: string }[]).map((r) => r.id);
  const rowsOf = sqlite.prepare(
    `SELECT event, ${TIME} AS ms, COALESCE(json_extract(detail, '$.credits'), 0) AS credits,
            COALESCE(json_extract(detail, '$.gained'), 0) AS gained, COALESCE(json_extract(detail, '$.repeat'), 0) AS repeat
       FROM instagib_audit WHERE +event IN ('match','case.open','item.salvage') AND +ts >= ? AND actor_id = ? AND actor_id <> ''
      ORDER BY ts, instagib_audit.id`,
  );
  let me = { ms: 0, opens: 0, repeats: 0, paid: 0, next: 0 };
  // Count a mark once the player starts another match, or stops: what they
  // opened after the match that reached it still belongs to it.
  const settle = () => {
    for (; me.next < at.length && me.ms >= at[me.next].expected.hours * HOUR; me.next++) {
      const m = at[me.next];
      m.players += 1;
      m.opens += me.opens;
      m.repeats += me.repeats;
      m.paid += me.paid / (me.ms / HOUR);
    }
  };
  for (const id of ids) {
    me = { ms: 0, opens: 0, repeats: 0, paid: 0, next: 0 };
    for (const r of rowsOf.all(since, id) as Ev[]) {
      if (r.event === 'match') {
        settle();
        me.ms += r.ms;
        me.paid += r.credits;
      } else if (r.event === 'case.open') {
        me.opens += 1;
        me.repeats += r.repeat ? 1 : 0;
      } else me.paid += r.gained;
    }
    settle();
    yield;
  }
  return at.map((m) => ({ hours: m.expected.hours, players: m.players, opens: share(m.opens, m.players), repeats: share(m.repeats, m.opens), paid: share(m.paid, m.players), expected: m.expected }));
}

// Only accounts that have had these prices from their first match.
function pricesSince(now: number): number {
  const live = Number((sqlite.prepare(`SELECT v FROM instagib_meta WHERE k = 'achievements_at'`).get() as { v: string } | undefined)?.v ?? now);
  return Math.max(live, now - 90 * DAY);
}
// For the staff page: only the new players, and the game goes on between two of them.
export async function newPlayersPace(now = Date.now()): Promise<Pick<EconomyPace, 'since' | 'marks'>> {
  const since = pricesSince(now);
  const going = newPlayers(since);
  for (;;) {
    const step = going.next();
    if (step.done) return { since, marks: step.value };
    await new Promise((r) => setImmediate(r));
  }
}

let last: { days: number; at: number; pace: EconomyPace } | null = null;
export function economyPace(days: number, now = Date.now()): EconomyPace {
  if (last && last.days === days && now - last.at < KEEP_MS && now >= last.at) return last.pace;
  const since = pricesSince(now);
  const going = newPlayers(since);
  let step = going.next();
  while (!step.done) step = going.next();
  const pace = { all: everyone(now - days * DAY), since, marks: step.value };
  last = { days, at: now, pace };
  return pace;
}
