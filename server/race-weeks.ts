// "First to 20" against seven bots was the weekly challenge until December 2026.
// Nobody can enter it any more; the finished weeks can still be read.
import { WEEK_MS, weekOf, weekStart, type RaceRow } from '../src/game/training/weekly';
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_weekly_challenge (
  player_id    TEXT NOT NULL,
  week_key     TEXT NOT NULL,
  user_name    TEXT NOT NULL,
  best_kills   INTEGER NOT NULL DEFAULT 0,
  best_time_ms INTEGER NOT NULL DEFAULT 0,  -- fastest winning run (0 = never won)
  runs         INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (player_id, week_key)
);
CREATE INDEX IF NOT EXISTS idx_weekly_challenge ON instagib_weekly_challenge(week_key, best_kills);
CREATE TABLE IF NOT EXISTS instagib_weekly_replay (
  player_id   TEXT NOT NULL,
  week_key    TEXT NOT NULL,
  data        BLOB NOT NULL,
  raw_bytes   INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  kills       INTEGER NOT NULL,
  won         INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (player_id, week_key)
);
CREATE INDEX IF NOT EXISTS idx_weekly_replay_week ON instagib_weekly_replay(week_key);
`);

// Its Monday, as the old game wrote it: s2:w:20261221.
const keyOf = (week: number): string => `s2:w:${new Date(weekStart(week)).toISOString().slice(0, 10).replaceAll('-', '')}`;

// Recordings were only ever kept for the week they were made in.
const drop = sqlite.prepare('DELETE FROM instagib_weekly_replay WHERE week_key <> ?');
export const dropRecordings = (now: number): void => void drop.run(keyOf(weekOf(now)));

// Whoever won first, the fastest first, then by kills.
const RANKED = `SELECT r.player_id AS id, r.user_name AS name, NULLIF(r.best_time_ms, 0) AS ms, r.best_kills AS kills,
    COALESCE(u.is_admin, 0) AS admin, COALESCE(u.is_verified, 0) AS verified,
    ROW_NUMBER() OVER (ORDER BY r.best_time_ms = 0, r.best_time_ms, r.best_kills DESC, r.updated_at) AS place
  FROM instagib_weekly_challenge r LEFT JOIN instagib_users u ON u.id = r.player_id WHERE r.week_key = ? AND COALESCE(u.off_boards, 0) = 0`;
const top = sqlite.prepare(`${RANKED} ORDER BY place LIMIT ?`);
const one = sqlite.prepare(`SELECT * FROM (${RANKED}) WHERE id = ?`);
const newest = sqlite.prepare(`SELECT MAX(week_key) FROM instagib_weekly_challenge WHERE week_key <= ? AND week_key LIKE 's2:%'`).pluck();

export const raceBoard = (week: number, limit: number): RaceRow[] => top.all(keyOf(week), limit) as RaceRow[];
export const raceOf = (week: number, id: string): RaceRow | null => (id ? ((one.get(keyOf(week), id) as RaceRow | undefined) ?? null) : null);
// The last week anybody entered it, `week` itself or before.
export function lastRace(week: number): number | null {
  const key = newest.get(keyOf(week)) as string | null;
  const day = /^s2:w:(\d{4})(\d\d)(\d\d)$/.exec(key ?? '');
  return day && Math.round((Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])) - weekStart(0)) / WEEK_MS);
}
