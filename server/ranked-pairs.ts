// Who met whom on the ladder, per day. A second ranked match against the same person
// on one day counts half, a third a quarter, and any more nothing until the next day:
// the match goes on as always, only the ratings stay. Nobody is kept from playing
// anybody, whatever address they share, but throwing matches to a friend gets nowhere.
//
// The day is the daily case's (UTC). What a match counts is settled when it is made,
// because both are told before they play.
import { utcDayKey } from '../src/game/items/types';
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_ranked_pairs (
  day       TEXT NOT NULL,
  player_id TEXT NOT NULL,          -- the one with the smaller id
  rival_id  TEXT NOT NULL,
  games     INTEGER NOT NULL DEFAULT 0,
  wins      INTEGER NOT NULL DEFAULT 0, -- of player_id
  PRIMARY KEY (day, player_id, rival_id)
);
`);

export type Counts = 1 | 0.5 | 0.25 | 0;
export type Worth = { counts: Counts; day: string };
const COUNTS: readonly Counts[] = [1, 0.5, 0.25, 0];
export const KEEP_DAYS = 30; // for the list below; the privacy page reads it

const gamesStmt = sqlite.prepare('SELECT games FROM instagib_ranked_pairs WHERE day = ? AND player_id = ? AND rival_id = ?').pluck();
const noteStmt = sqlite.prepare(
  `INSERT INTO instagib_ranked_pairs (day, player_id, rival_id, games, wins) VALUES (@day, @a, @b, 1, @win)
    ON CONFLICT (day, player_id, rival_id) DO UPDATE SET games = games + 1, wins = wins + @win`,
);
const inOrder = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);

// What a match between these two is worth if it is made now.
export function worthOf(x: string, y: string, now: number): Worth {
  const day = utcDayKey(now);
  const games = (gamesStmt.get(day, ...inOrder(x, y)) as number | undefined) ?? 0;
  return { counts: COUNTS[Math.min(games, COUNTS.length - 1)], day };
}

// It has a result: the next one between them counts less, on the day this one was made.
export function noteMeeting(winner: string, loser: string, day: string): void {
  const [a, b] = inOrder(winner, loser);
  noteStmt.run({ day, a, b, win: a === winner ? 1 : 0 });
}

export function dropOldMeetings(now: number): number {
  return sqlite.prepare('DELETE FROM instagib_ranked_pairs WHERE day < ?').run(utcDayKey(now - KEEP_DAYS * 86_400_000)).changes;
}

// For staff: pairs who met often in the last 30 days and where nearly always the same one won.
export type OneSided = { winner: string; winnerId: string; loser: string; loserId: string; games: number; wins: number; lastDay: string };
const OFTEN = 6;
const NEARLY_ALWAYS = 0.9;
export function oneSidedPairs(now: number, limit = 50): OneSided[] {
  const rows = sqlite.prepare(
    `SELECT p.player_id AS a, p.rival_id AS b, SUM(p.games) AS met, SUM(p.wins) AS aWon, MAX(p.day) AS lastDay, x.username AS an, y.username AS bn
      FROM instagib_ranked_pairs p LEFT JOIN instagib_users x ON x.id = p.player_id LEFT JOIN instagib_users y ON y.id = p.rival_id
      WHERE p.day >= @since GROUP BY p.player_id, p.rival_id
      HAVING met >= ${OFTEN} AND MAX(aWon, met - aWon) >= met * ${NEARLY_ALWAYS}
      ORDER BY met DESC, lastDay DESC LIMIT @limit`,
  ).all({ since: utcDayKey(now - KEEP_DAYS * 86_400_000), limit }) as { a: string; b: string; met: number; aWon: number; lastDay: string; an: string | null; bn: string | null }[];
  return rows.map((r) => {
    const aBetter = r.aWon * 2 > r.met;
    const a = { id: r.a, name: r.an ?? '' }, b = { id: r.b, name: r.bn ?? '' };
    const [w, l] = aBetter ? [a, b] : [b, a];
    return { winner: w.name, winnerId: w.id, loser: l.name, loserId: l.id, games: r.met, wins: aBetter ? r.aWon : r.met - r.aWon, lastDay: r.lastDay };
  });
}
