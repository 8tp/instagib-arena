// What the Plaza remembers about an account (docs/hub.md, "What counts"): whom they have
// traded with, stalls and secrets, the course, and what the games hall counts. For the
// achievements (achievements.ts); nothing here pays anything. Guests: nothing is kept.
import { pluck, q } from './economy';
import { sqlite } from './sqlite';
import type { TradeSide } from './trades';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_hub_partners ( -- one row a pair and direction, however often they trade
  player_id  TEXT NOT NULL,
  partner_id TEXT NOT NULL, -- 'gone:…' once that account is deleted
  at         INTEGER NOT NULL,
  mixed      INTEGER NOT NULL DEFAULT 0, -- 1: things on both sides, and coins
  present    INTEGER NOT NULL DEFAULT 0, -- 1: gave them something for nothing
  PRIMARY KEY (player_id, partner_id)
);
CREATE INDEX IF NOT EXISTS idx_hub_partners ON instagib_hub_partners(partner_id);
CREATE TABLE IF NOT EXISTS instagib_hub_marks (
  player_id TEXT NOT NULL,
  what      TEXT NOT NULL, -- stall:N | secret:ID | course (best, ms) | medal (1..3) | sale (from the car) | hall:… (below)
  n         INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (player_id, what)
);
CREATE TABLE IF NOT EXISTS instagib_hub_runs ( -- today's best on the course, one a person
  day       INTEGER NOT NULL, -- days since 1970, UTC
  player_id TEXT NOT NULL,
  ms        INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (day, player_id)
);
`);

const mark = (id: string, what: string): number => (pluck('SELECT n FROM instagib_hub_marks WHERE player_id = ? AND what = ?').get(id, what) as number | undefined) ?? 0;
const setMark = (id: string, what: string, n: number, now: number): void => {
  q(`INSERT INTO instagib_hub_marks (player_id, what, n, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (player_id, what) DO UPDATE SET n = excluded.n, at = excluded.at`).run(id, what, n, now);
};

// ── Trades ──────────────────────────────────────────────────────────────────
// Called inside the swap's transaction, before the items' own history has this one. It
// counts once for each pair, and only with a thing in it that these two have not passed
// between them before.
const passed = (uid: string, a: string, b: string): boolean =>
  !!q(`SELECT 1 FROM instagib_item_events WHERE uid = ? AND kind = 'trade' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) LIMIT 1`).get(uid, a, b, b, a);
export function countTrade(a: TradeSide, b: TradeSide, now: number): void {
  const isNew = (s: TradeSide): boolean => s.items.some((uid) => !passed(uid, a.id, b.id));
  const [newA, newB] = [isNew(a), isNew(b)];
  if (!newA && !newB) return;
  const mixed = Number(newA && newB && a.credits + b.credits > 0);
  const present = (from: boolean, to: TradeSide): number => Number(from && to.items.length === 0 && to.credits === 0);
  const row = q(`INSERT INTO instagib_hub_partners (player_id, partner_id, at, mixed, present) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (player_id, partner_id) DO UPDATE SET mixed = max(mixed, excluded.mixed), present = max(present, excluded.present)`);
  row.run(a.id, b.id, now, mixed, present(newA, b));
  row.run(b.id, a.id, now, mixed, present(newB, a));
}
export type HubCounts = { partners: number; mixed: number; presents: number; seen: number[]; secrets: string[]; best: number; medal: number };
export function hubCounts(id: string): HubCounts {
  if (!id) return { partners: 0, mixed: 0, presents: 0, seen: [], secrets: [], best: 0, medal: 0 };
  const seen = pluck(`SELECT what FROM instagib_hub_marks WHERE player_id = ? AND (what LIKE 'stall:%' OR what LIKE 'secret:%')`).all(id) as string[];
  const met = q('SELECT COUNT(*) AS partners, COALESCE(SUM(mixed), 0) AS mixed, COALESCE(SUM(present), 0) AS presents FROM instagib_hub_partners WHERE player_id = ?').get(id) as Pick<HubCounts, 'partners' | 'mixed' | 'presents'>;
  return {
    ...met,
    seen: seen.filter((w) => w.startsWith('stall:')).map((w) => Number(w.slice(6))), // stalls
    secrets: seen.filter((w) => w.startsWith('secret:')).map((w) => w.slice(7)),
    best: mark(id, 'course'), medal: mark(id, 'medal'),
  };
}

// ── Stalls and secrets ──────────────────────────────────────────────────────
export const found = (id: string, what: 'stall' | 'secret', which: string, now: number): void => setMark(id, `${what}:${which}`, 1, now);

// ── A sale from the car, the games hall ─────────────────────────────────────
export const soldFromCar = (id: string, now: number): void => { if (!mark(id, 'sale')) setMark(id, 'sale', 1, now); };
export const carSales = (id: string): number => mark(id, 'sale');

// hall:bet, coins bet in all rounds that are over; the others 1 once it has happened, a game of its own under its name.
export type HallMark = 'bet' | 'natural' | 'four' | 'steady' | 'jackpot' | 'ahead' | `game:${string}`;
export type HallMarks = Partial<Record<HallMark, number>>;
export const hallMarks = (id: string): HallMarks =>
  Object.fromEntries((q(`SELECT substr(what, 6) AS k, n FROM instagib_hub_marks WHERE player_id = ? AND what > 'hall:' AND what < 'hall;'`).all(id) as { k: HallMark; n: number }[]).map((r) => [r.k, r.n]));
// Writes what is new in it.
export function saveHall(id: string, was: HallMarks, is: HallMarks, now: number): void {
  for (const [k, n] of Object.entries(is) as [HallMark, number][]) if (n !== was[k]) setMark(id, `hall:${k}`, n, now);
}

// ── The course ──────────────────────────────────────────────────────────────
const DAY = 86_400_000;
const today = (now: number): number => Math.floor(now / DAY);
const TIMES = `FROM instagib_hub_runs r JOIN instagib_users u ON u.id = r.player_id AND u.is_guest = 0 AND u.off_boards = 0 WHERE r.day = @day`;
export const timesToday = (now: number): { name: string; ms: number }[] =>
  q(`SELECT u.username AS name, r.ms ${TIMES} ORDER BY r.ms, r.at LIMIT 10`).all({ day: today(now) }) as { name: string; ms: number }[];

// `today`: this one is their best of the day.
export function saveRun(id: string, ms: number, medal: number, now: number): { best: boolean; today: boolean; place: number } {
  return sqlite.transaction(() => {
    const day = today(now);
    const was = pluck('SELECT ms FROM instagib_hub_runs WHERE day = ? AND player_id = ?').get(day, id) as number | undefined;
    const better = was === undefined || ms < was;
    if (better) {
      q('INSERT OR REPLACE INTO instagib_hub_runs (day, player_id, ms, at) VALUES (?, ?, ?, ?)').run(day, id, ms, now);
      q('DELETE FROM instagib_hub_runs WHERE day < ?').run(day - 1);
    }
    const old = mark(id, 'course');
    const best = !old || ms < old;
    if (best) setMark(id, 'course', ms, now);
    if (medal > mark(id, 'medal')) setMark(id, 'medal', medal, now);
    const ahead = pluck(`SELECT COUNT(*) ${TIMES} AND r.ms < @ms AND r.player_id <> @id`).get({ day, ms, id }) as number;
    return { best, today: better, place: ahead + 1 };
  })();
}

// The account is being deleted: the other side keeps that it traded with somebody.
export const forgetPartner = (id: string): number =>
  q(`UPDATE instagib_hub_partners SET partner_id = 'gone:' || hex(randomblob(8)) WHERE partner_id = ?`).run(id).changes;
