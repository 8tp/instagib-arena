// SQLite-backed stats store. Self-contained: no ORM, just better-sqlite3 with
// prepared statements. The table is created on first import (CREATE TABLE IF
// NOT EXISTS), so there are no migrations to run.

import { guardTimer } from './guard-timer';
import { createHash } from 'node:crypto';
import { sqlite } from './sqlite';
import './ranked-pairs'; // makes its table, for whoever deletes a player
import { writeLater } from './write-buffer';
import {
  ACCURACY_MIN_SHOTS,
  creditsForXp,
  levelForXp,
  levelProgress,
  botFragLine,
  matchXpLines,
  type MatchXpInput,
  OFFLINE_DAILY_XP_CAP,
  roadStepsBetween,
  type ChallengeCompletion,
  type RewardExtras,
  type RoadStep,
  type XpLine,
} from '../src/game/progression';
import type { MeterView } from '../src/game/case-meter';
import type { Twice } from '../src/game/events';
import { CURRENT_SEASON, type ItemInstanceWire, type ItemSlot, type Loadout } from '../src/game/items/types';
import { PLACEMENT_GAMES } from '../src/game/ranked';
import { BOARD_FLOOR } from '../src/game/card-stats';
import {
  addStrangeKills,
  ensureEconomySchema,
  ensureOnboarded,
  ensureStaffItems,
  entitlementsFor,
  initEconomy,
  mintRoadRewards,
  ownedDefIds,
  resolveEquipped,
  revokeStaffItems,
  type EquippedMap,
} from './economy';
import { catchUpAchievements, ensureAchievementSchema, recordAchievements, settleDueItems, type MatchDeeds } from './achievements';
import { ensureFirstStepsSchema, firstStepsOf, payFirstSteps } from './first-steps';
import { achievementById } from '../src/game/achievements';
import { ensureMeterSchema, fillMeter, meterOf, practiceToday } from './case-meter';
import { movesGoal, practice, withBots } from './bot-worth';
import { sendReleaseLetter } from './letters';
import { catchUpShelf, ensureShelfSchema, reachShelf, firstWave } from './top-shelf';
import { settleMovedRoad } from './road-move';
import {
  activeChallenges,
  challengeById,
  DAILY_CHALLENGES,
  DAILY_COUNT,
  dailyPeriod,
  dailyResetsAt,
  WEEKLY_CHALLENGES,
  WEEKLY_COUNT,
  weeklyPeriod,
  weeklyResetsAt,
  podiumPoints,
  SET_CASES,
  type ChallengeDef,
  type ChallengeMetric,
} from '../src/game/challenges';

// The SQLite connection lives in ./sqlite (shared with the economy modules).

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_stats (
  player_id TEXT PRIMARY KEY,
  user_name TEXT NOT NULL,
  total_kills INTEGER NOT NULL DEFAULT 0,
  total_deaths INTEGER NOT NULL DEFAULT 0,
  total_games INTEGER NOT NULL DEFAULT 0,
  total_wins INTEGER NOT NULL DEFAULT 0,
  best_kill_streak INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  shots_fired INTEGER NOT NULL DEFAULT 0,
  shots_hit INTEGER NOT NULL DEFAULT 0,
  best_accuracy REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_instagib_stats_kills ON instagib_stats(total_kills);

-- Per-window (daily/weekly) leaderboard buckets. Same shape as instagib_stats but
-- keyed by a period string ("d:YYYYMMDD" / "w:YYYYMMDD" of the week's Monday, UTC),
-- upserted alongside the all-time row on every recorded match.
CREATE TABLE IF NOT EXISTS instagib_period_stats (
  player_id        TEXT NOT NULL,
  period_key       TEXT NOT NULL,
  user_name        TEXT NOT NULL,
  total_kills      INTEGER NOT NULL DEFAULT 0,
  total_deaths     INTEGER NOT NULL DEFAULT 0,
  total_games      INTEGER NOT NULL DEFAULT 0,
  total_wins       INTEGER NOT NULL DEFAULT 0,
  best_kill_streak INTEGER NOT NULL DEFAULT 0,
  headshots        INTEGER NOT NULL DEFAULT 0,
  best_accuracy    REAL NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (player_id, period_key)
);
CREATE INDEX IF NOT EXISTS idx_period_kills ON instagib_period_stats(period_key, total_kills);

-- Registered accounts. Progression keys off the account id (= instagib_stats
-- player_id), so guests (no account) accrue nothing. Passwords are scrypt-hashed
-- with a per-user salt (see server/auth.ts). Email is optional, recovery-only.
CREATE TABLE IF NOT EXISTS instagib_users (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  pw_hash        TEXT NOT NULL,
  pw_salt        TEXT NOT NULL,
  email          TEXT,
  created_at     INTEGER NOT NULL
);
-- Opaque session tokens (httpOnly cookie) → account id. Revocable; reaped on logout.
CREATE TABLE IF NOT EXISTS instagib_sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON instagib_sessions(user_id);
`);

// Additive progression columns. SQLite has no `ADD COLUMN IF NOT EXISTS`, and we
// run no migration framework, so guard each add against the live schema
// (docs/progression.md §2). Safe to run on every boot.
function ensureColumns() {
  const cols = new Set(
    (sqlite.prepare(`PRAGMA table_info(instagib_stats)`).all() as { name: string }[]).map(
      (r) => r.name,
    ),
  );
  const add = (name: string, ddl: string) => {
    if (!cols.has(name)) sqlite.exec(`ALTER TABLE instagib_stats ADD COLUMN ${ddl}`);
  };
  add('total_xp', 'total_xp INTEGER NOT NULL DEFAULT 0');
  add('level', 'level INTEGER NOT NULL DEFAULT 1');
  add('credits', 'credits INTEGER NOT NULL DEFAULT 0');
  add('unlocked', `unlocked TEXT NOT NULL DEFAULT '[]'`); // JSON array of cosmetic IDs
  add('equipped', `equipped TEXT NOT NULL DEFAULT '{}'`); // JSON map slot -> cosmetic ID
  add('first_win_day', 'first_win_day INTEGER NOT NULL DEFAULT 0'); // YYYYMMDD (UTC)
  // Progression 2.0. road_level = highest Career Road level already paid out
  // (rows start at 1, so existing players get a one-time catch-up of every step
  // up to their XP-derived level). case_keys = unspent free hat-case opens.
  // offline_day/offline_xp = the per-UTC-day offline XP cap ledger.
  add('road_level', 'road_level INTEGER NOT NULL DEFAULT 1');
  add('case_keys', 'case_keys INTEGER NOT NULL DEFAULT 0');
  add('offline_day', 'offline_day INTEGER NOT NULL DEFAULT 0'); // YYYYMMDD (UTC)
  add('offline_xp', 'offline_xp INTEGER NOT NULL DEFAULT 0');
}
ensureColumns();
ensureEconomySchema();
ensureFirstStepsSchema();
ensureMeterSchema();
ensureAchievementSchema();
ensureShelfSchema();

// The stored `level` column is a denormalized cache of levelForXp(total_xp)
// (the admin players table sorts on it) — never an input to grants. Re-derive
// it on boot so a curve change is reflected everywhere at once.
function syncStoredLevels() {
  const rows = sqlite
    .prepare(`SELECT player_id, total_xp, level FROM instagib_stats`)
    .all() as { player_id: string; total_xp: number; level: number }[];
  const upd = sqlite.prepare(`UPDATE instagib_stats SET level = ? WHERE player_id = ?`);
  sqlite.transaction(() => {
    for (const r of rows) {
      const l = levelForXp(r.total_xp);
      if (l !== r.level) upd.run(l, r.player_id);
    }
  })();
}
syncStoredLevels();

// Additive account-moderation columns on instagib_users (same no-migration
// pattern): is_admin gates the /api/admin actions + grants all cosmetics;
// is_verified drives the blue "verified player" check. Both default off.
export const UNLISTED = 'is_guest = 1 OR off_boards = 1'; // word for word as in its index
function ensureUserColumns() {
  const cols = new Set(
    (sqlite.prepare(`PRAGMA table_info(instagib_users)`).all() as { name: string }[]).map(
      (r) => r.name,
    ),
  );
  if (!cols.has('is_admin'))
    sqlite.exec(`ALTER TABLE instagib_users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('is_verified'))
    sqlite.exec(`ALTER TABLE instagib_users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0`);
  // Not signed up yet, but owns something (see guests.ts).
  if (!cols.has('is_guest'))
    sqlite.exec(`ALTER TABLE instagib_users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_users_guest ON instagib_users(id) WHERE is_guest = 1`);
  // Taken off every leaderboard by staff (see moderation.ts).
  if (!cols.has('off_boards'))
    sqlite.exec(`ALTER TABLE instagib_users ADD COLUMN off_boards INTEGER NOT NULL DEFAULT 0`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_users_unlisted ON instagib_users(id) WHERE ${UNLISTED}`);
}
ensureUserColumns();

// Append-only audit log: account registrations, logins, recorded matches, and
// admin actions. Powers auditing now and a metrics dashboard later. `detail` is
// a small JSON blob; `ip` is best-effort (proxy-forwarded) for abuse triage.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,
  event      TEXT NOT NULL,
  actor_id   TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  target_id  TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT '',
  ip         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON instagib_audit(ts);
CREATE INDEX IF NOT EXISTS idx_audit_event ON instagib_audit(event, ts);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON instagib_audit(actor_id) WHERE actor_id <> '';
CREATE INDEX IF NOT EXISTS idx_audit_target ON instagib_audit(target_id) WHERE target_id <> '';
`);

const insertAuditStmt = sqlite.prepare(`
  INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip)
  VALUES (@ts, @event, @actorId, @actorName, @targetId, @detail, @ip)`);

export type AuditInput = {
  event: string;
  actorId?: string;
  actorName?: string;
  targetId?: string;
  detail?: unknown;
  ip?: string;
  now?: number;
};

const auditRow = (e: AuditInput) => ({
  ts: e.now ?? Date.now(),
  event: e.event,
  actorId: e.actorId ?? '',
  actorName: e.actorName ?? '',
  targetId: e.targetId ?? '',
  detail:
    e.detail == null
      ? ''
      : typeof e.detail === 'string'
        ? e.detail.slice(0, 2000)
        : JSON.stringify(e.detail).slice(0, 2000),
  ip: (e.ip ?? '').slice(0, 64),
});

// Record an audit event. Never throws into the request path — a logging failure
// must not break a match submission or a login.
export function logEvent(e: AuditInput): void {
  try {
    insertAuditStmt.run(auditRow(e));
  } catch (err) {
    console.error('[audit] log failed', err);
  }
}

// The same for telemetry nobody waits for: stamped now, written when no match is
// being played (see write-buffer.ts). Not for anything about accounts or items.
export function logEventLater(e: AuditInput): void {
  const row = auditRow(e);
  writeLater(() => insertAuditStmt.run(row));
}

export type AuditRow = {
  id: number;
  ts: number;
  event: string;
  actor_id: string;
  actor_name: string;
  target_id: string;
  detail: string;
  ip: string;
};
const auditAllStmt = sqlite.prepare(
  `SELECT * FROM instagib_audit ORDER BY ts DESC, id DESC LIMIT ?`,
);
const auditByEventStmt = sqlite.prepare(
  `SELECT * FROM instagib_audit WHERE event = ? ORDER BY ts DESC, id DESC LIMIT ?`,
);
export function getAuditLog(limit: number, event?: string): AuditRow[] {
  const n = Math.max(1, Math.min(500, Math.floor(limit)));
  return (event ? auditByEventStmt.all(event, n) : auditAllStmt.all(n)) as AuditRow[];
}

// ── Feedback / bug reports ───────────────────────────────────────────────────
// Player-submitted feedback (the in-game form → POST /api/feedback). Its own
// table — not the audit log — because it has a moderation status workflow. `ip`
// and `user_agent` are best-effort, for spam triage only. Surfaced in the /admin
// "Feedback" tab; never shown to other players.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          INTEGER NOT NULL,
  player_id   TEXT NOT NULL DEFAULT '',
  player_name TEXT NOT NULL DEFAULT '',
  type        TEXT NOT NULL DEFAULT 'general',
  title       TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open',
  ip          TEXT NOT NULL DEFAULT '',
  user_agent  TEXT NOT NULL DEFAULT '',
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_ts ON instagib_feedback(ts);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON instagib_feedback(status, id);
`);

export type FeedbackType = 'bug' | 'feature' | 'general';
export type FeedbackStatus = 'open' | 'ack' | 'resolved' | 'spam';
export const FEEDBACK_TYPES: readonly FeedbackType[] = ['bug', 'feature', 'general'];
export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = ['open', 'ack', 'resolved', 'spam'];

export type FeedbackRow = {
  id: number;
  ts: number;
  playerId: string;
  playerName: string;
  type: FeedbackType;
  title: string;
  body: string;
  status: FeedbackStatus;
  ip: string;
  userAgent: string;
  updatedAt: number;
};

type FeedbackDbRow = {
  id: number;
  ts: number;
  player_id: string;
  player_name: string;
  type: string;
  title: string;
  body: string;
  status: string;
  ip: string;
  user_agent: string;
  updated_at: number;
};

const insertFeedbackStmt = sqlite.prepare(`
  INSERT INTO instagib_feedback (ts, player_id, player_name, type, title, body, status, ip, user_agent, updated_at)
  VALUES (@ts, @playerId, @playerName, @type, @title, @body, 'open', @ip, @userAgent, @ts)`);

export type FeedbackInput = {
  playerId?: string;
  playerName?: string;
  type: FeedbackType;
  title: string;
  body: string;
  ip?: string;
  userAgent?: string;
  now?: number;
};

// Global table-growth backstop. The per-identity rate limit (6/10min) bounds
// honest traffic; this bounds a distributed/scripted flood so the table can't
// grow without limit. Oldest rows fall off first — at human feedback volumes
// 20k is years of headroom.
const FEEDBACK_MAX_ROWS = 20_000;
const trimFeedbackStmt = sqlite.prepare(
  `DELETE FROM instagib_feedback
   WHERE id NOT IN (SELECT id FROM instagib_feedback ORDER BY id DESC LIMIT ?)`,
);

// Store a player feedback/bug report. Returns the new row id (0 on failure —
// never throws into the request path).
export function submitFeedback(f: FeedbackInput): number {
  try {
    const now = f.now ?? Date.now();
    const r = insertFeedbackStmt.run({
      ts: now,
      playerId: (f.playerId ?? '').slice(0, 64),
      playerName: (f.playerName ?? '').slice(0, 32) || 'Guest',
      type: f.type,
      title: f.title.slice(0, 200),
      body: f.body.slice(0, 5000),
      ip: (f.ip ?? '').slice(0, 64),
      userAgent: (f.userAgent ?? '').slice(0, 256),
    });
    trimFeedbackStmt.run(FEEDBACK_MAX_ROWS);
    return Number(r.lastInsertRowid) || 0;
  } catch (err) {
    console.error('[feedback] submit failed', err);
    return 0;
  }
}

function mapFeedbackRow(r: FeedbackDbRow): FeedbackRow {
  return {
    id: r.id,
    ts: r.ts,
    playerId: findUserById(r.player_id)?.isGuest ? '' : r.player_id, // '' = no account, for the admin page
    playerName: r.player_name || 'Guest',
    type: r.type as FeedbackType,
    title: r.title,
    body: r.body,
    status: r.status as FeedbackStatus,
    ip: r.ip,
    userAgent: r.user_agent,
    updatedAt: r.updated_at,
  };
}

// The feedback list is a small filter matrix (status? × type? × before?), so
// statements are built on demand and cached by shape — every variant is still
// a prepared, fully parameterized statement (filters arrive as bind values).
const feedbackListStmts = new Map<string, ReturnType<typeof sqlite.prepare>>();
function feedbackListStmt(hasStatus: boolean, hasType: boolean, hasBefore: boolean) {
  const key = `${hasStatus}|${hasType}|${hasBefore}`;
  let stmt = feedbackListStmts.get(key);
  if (!stmt) {
    const where: string[] = [];
    if (hasStatus) where.push('status = @status');
    if (hasType) where.push('type = @type');
    if (hasBefore) where.push('id < @before');
    stmt = sqlite.prepare(
      `SELECT * FROM instagib_feedback${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT @limit`,
    );
    feedbackListStmts.set(key, stmt);
  }
  return stmt;
}

// Recent feedback, newest first, keyset-paginated by id (pass the last id you saw
// as `beforeId`). Optional status / type filters ('all'/'' = unfiltered).
export function listFeedback(opts: {
  limit?: number;
  beforeId?: number;
  status?: string;
  type?: string;
}): FeedbackRow[] {
  const n = Math.max(1, Math.min(200, Math.floor(opts.limit ?? 50)));
  const before = opts.beforeId && opts.beforeId > 0 ? opts.beforeId : 0;
  const status = opts.status && opts.status !== 'all' ? opts.status : '';
  const type = opts.type && opts.type !== 'all' ? opts.type : '';
  const rows = feedbackListStmt(!!status, !!type, !!before).all({
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(before ? { before } : {}),
    limit: n,
  });
  return (rows as FeedbackDbRow[]).map(mapFeedbackRow);
}

const mSetFeedbackStatus = sqlite.prepare(
  `UPDATE instagib_feedback SET status = @status, updated_at = @now WHERE id = @id`,
);
// Update a feedback row's moderation status. Returns true if a row changed.
export function setFeedbackStatus(id: number, status: FeedbackStatus, now?: number): boolean {
  return mSetFeedbackStatus.run({ id, status, now: now ?? Date.now() }).changes > 0;
}

// Feedback row counts by status — for the admin tab badge + filter chips.
const mFeedbackCounts = sqlite.prepare(
  `SELECT status, COUNT(*) AS n FROM instagib_feedback GROUP BY status`,
);
export function feedbackCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of mFeedbackCounts.all() as { status: string; n: number }[]) out[r.status] = r.n;
  return out;
}

// …and by type (bug / feature / general) — the admin tab's second chip row.
const mFeedbackTypeCounts = sqlite.prepare(
  `SELECT type, COUNT(*) AS n FROM instagib_feedback GROUP BY type`,
);
export function feedbackTypeCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of mFeedbackTypeCounts.all() as { type: string; n: number }[]) out[r.type] = r.n;
  return out;
}

// Per-player challenge progress (Phase 2). Definitions live in code
// (src/game/challenges.ts); this only stores progress + claim state, keyed by
// (player, challenge, period) so each daily/weekly instance is independent.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_challenges (
  player_id  TEXT NOT NULL,
  challenge  TEXT NOT NULL,
  period     TEXT NOT NULL,
  progress   INTEGER NOT NULL DEFAULT 0,
  goal       INTEGER NOT NULL,
  claimed    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, challenge, period)
);
`);

export type PublicStats = {
  totalKills: number;
  totalDeaths: number;
  totalGames: number;
  totalWins: number;
  bestKillStreak: number;
  headshots: number;
  bestAccuracy: number;
};

export const ZERO_STATS: PublicStats = {
  totalKills: 0,
  totalDeaths: 0,
  totalGames: 0,
  totalWins: 0,
  bestKillStreak: 0,
  headshots: 0,
  bestAccuracy: 0,
};

type Row = {
  total_kills: number;
  total_deaths: number;
  total_games: number;
  total_wins: number;
  best_kill_streak: number;
  headshots: number;
  best_accuracy: number;
};

const toPublic = (row: Row | undefined): PublicStats =>
  row
    ? {
        totalKills: row.total_kills,
        totalDeaths: row.total_deaths,
        totalGames: row.total_games,
        totalWins: row.total_wins,
        bestKillStreak: row.best_kill_streak,
        headshots: row.headshots,
        bestAccuracy: row.best_accuracy,
      }
    : { ...ZERO_STATS };

const selectStmt = sqlite.prepare(
  `SELECT total_kills, total_deaths, total_games, total_wins,
          best_kill_streak, headshots, best_accuracy
     FROM instagib_stats WHERE player_id = ?`,
);

// Atomic upsert: increments are applied in SQL (column + delta), not
// read-modify-write in JS, so two near-simultaneous POSTs for the same player
// can't clobber each other's deltas. RETURNING hands back the final row.
const upsertStmt = sqlite.prepare(`
INSERT INTO instagib_stats (
  player_id, user_name, total_kills, total_deaths, total_games, total_wins,
  best_kill_streak, headshots, shots_fired, shots_hit, best_accuracy,
  created_at, updated_at
) VALUES (
  @playerId, @userName, @kills, @deaths, @games, @wins,
  @bestStreak, @headshots, @shotsFired, @shotsHit, @bestAccuracy,
  @now, @now
)
ON CONFLICT(player_id) DO UPDATE SET
  user_name        = excluded.user_name,
  total_kills      = total_kills + excluded.total_kills,
  total_deaths     = total_deaths + excluded.total_deaths,
  total_games      = total_games + excluded.total_games,
  total_wins       = total_wins + excluded.total_wins,
  best_kill_streak = max(best_kill_streak, excluded.best_kill_streak),
  headshots        = headshots + excluded.headshots,
  shots_fired      = shots_fired + excluded.shots_fired,
  shots_hit        = shots_hit + excluded.shots_hit,
  best_accuracy    = max(best_accuracy, excluded.best_accuracy),
  updated_at       = excluded.updated_at
RETURNING total_kills, total_deaths, total_games, total_wins,
          best_kill_streak, headshots, best_accuracy
`);

// Per-period bucket upsert — same accumulation as the all-time row, keyed by period.
const periodUpsertStmt = sqlite.prepare(`
INSERT INTO instagib_period_stats (
  player_id, period_key, user_name, total_kills, total_deaths, total_games,
  total_wins, best_kill_streak, headshots, best_accuracy, updated_at
) VALUES (
  @playerId, @periodKey, @userName, @kills, @deaths, @games,
  @wins, @bestStreak, @headshots, @bestAccuracy, @now
)
ON CONFLICT(player_id, period_key) DO UPDATE SET
  user_name        = excluded.user_name,
  total_kills      = total_kills + excluded.total_kills,
  total_deaths     = total_deaths + excluded.total_deaths,
  total_games      = total_games + excluded.total_games,
  total_wins       = total_wins + excluded.total_wins,
  best_kill_streak = max(best_kill_streak, excluded.best_kill_streak),
  headshots        = headshots + excluded.headshots,
  best_accuracy    = max(best_accuracy, excluded.best_accuracy),
  updated_at       = excluded.updated_at
`);

// Period keys for a timestamp (UTC): "d:YYYYMMDD" (today) and "w:YYYYMMDD" of the
// current week's Monday. Both are the buckets a match contributes to.
function dayKey(now: number): string {
  return `d:${ymd(now)}`;
}
function weekKey(now: number): string {
  const d = new Date(now);
  // UTC Monday-of-week: getUTCDay() is 0=Sun..6=Sat; shift to Monday-based.
  const dow = (d.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
  return `w:${ymd(monday.getTime())}`;
}

export type MatchDelta = {
  playerId: string;
  userName: string;
  kills: number;
  deaths: number;
  wins: number;
  bestStreak: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  offline: boolean; // bot/practice match (the POST): scaled + daily-capped, no first win, only `bots` challenges
  now: number;
  // 0..1 share of the flat base XP (online: time present in the match / a full
  // match). Omitted = 1.
  presence?: number;
  earned?: MatchXpInput['earned']; // online: what each kill paid as it happened (kill-xp.ts)
  hill?: number; // seconds on the hill that were fought for (hill/worth.ts)
  // What happened against server bots (online). `only` = nobody real to play
  // against: the match is practice and stays off the career record.
  // `mixed` = they shot at bots as well as people, and `accuracy` is only the latter.
  // `fired` and `streak` are the whole match's, people and bots together.
  bots?: { only: boolean; kills: number; headshots: number; won: boolean; mixed?: boolean; fired?: number; streak?: number };
  // Final placing (1 = first) on the scoreboard of `players`, bots included; set
  // only when the match was played to its end. Drives the podium daily.
  place?: number;
  players?: number;
  finished?: boolean; // played to the final whistle (not a mid-match leave)
  called?: boolean; // left for a ranked match: everything is kept, but it isn't a match lost
  boosts?: number; // boost jumps made (First Steps)
  presentMs?: number; // online: time in the match, and how long it ran (case meter)
  matchMs?: number;
  deeds?: MatchDeeds; // what achievements count (online matches)
  twice?: Twice; // online: the events that were on (events.ts)
  rush?: string; // online: the Rush hour among them
};

// The itemized XP of one match. Bots pay the practice rate, out of the daily
// practice allowance: `practiceLeft` is what remains of it, `practiceXp` what
// this match used.
function matchXp(d: MatchDelta, firstWin: boolean, practiceLeft: number | undefined) {
  const alone = practice(d);
  const { xp, lines } = matchXpLines(
    {
      kills: d.bots?.only ? d.bots.kills : d.kills,
      headshots: d.bots?.only ? d.bots.headshots : d.headshots,
      bestStreak: d.bestStreak,
      won: d.bots?.only ? d.bots.won : d.wins > 0,
      accuracy: d.accuracy,
      shotsFired: d.shotsFired,
      presence: d.presence,
      earned: d.bots?.only ? undefined : d.earned,
      hill: d.hill,
    },
    { offline: alone, firstWin, offlineXpLeft: alone ? practiceLeft : undefined },
  );
  if (alone || !d.bots) return { xp, lines, practiceXp: alone ? xp : 0 };
  // The scoreboard's accuracy has the bots in it, so say what this one is about.
  if (d.bots.mixed) for (const l of lines) if (l.key === 'accuracy') l.detail += ' on players';
  const line = botFragLine(d.bots.kills, d.bots.headshots, practiceLeft ?? OFFLINE_DAILY_XP_CAP);
  if (line) lines.push(line);
  return { xp: xp + (line?.xp ?? 0), lines, practiceXp: line?.xp ?? 0 };
}

// The match itself, and once more what an event doubles of it: goals, levels and
// achievements pay what they always do. Double XP is no double coins.
function pay(l: Ledger, d: MatchDelta, xp: number, lines: XpLine[]): RewardExtras['twice'] {
  const more = { xp: d.twice?.xp ? xp : 0, coins: d.twice?.coins ? creditsForXp(xp) : 0 };
  if (more.xp > 0) lines.push({ key: 'event', label: 'Double XP', xp });
  l.totalXp += xp + more.xp;
  l.credits += creditsForXp(xp) + more.coins;
  return more.xp || more.coins ? more : undefined;
}

export function getStats(playerId: string): PublicStats {
  return toPublic(selectStmt.get(playerId) as Row | undefined);
}

// --- Progression (XP / level / credits / cosmetics) -------------------------
//
// Level is ALWAYS levelForXp(total_xp); the `level` column is only a cache for
// the admin table. Level cosmetics are owned live from the XP level (so a newly
// added one is owned at once by everyone past it) AND persisted when their
// Career Road step pays out. `road_level` tracks which road steps (credits,
// case keys, cosmetics) have been paid, so every step is paid exactly once —
// including a catch-up for players whose XP level ran ahead of it.

type ProgRow = {
  total_xp: number;
  level: number;
  credits: number;
  first_win_day: number;
  road_level: number;
  free_rolls: number;
  offline_day: number;
  offline_xp: number;
};

const progSelectStmt = sqlite.prepare(
  `SELECT total_xp, level, credits, first_win_day,
          road_level, free_rolls, offline_day, offline_xp
     FROM instagib_stats WHERE player_id = ?`,
);

// Everything progression owns (equipment lives in economy.ts: equipped_items).
const progWriteStmt = sqlite.prepare(`
  UPDATE instagib_stats
     SET total_xp = @totalXp, level = @level, credits = @credits,
         first_win_day = @firstWinDay, road_level = @roadLevel, free_rolls = @freeRolls,
         offline_day = @offlineDay, offline_xp = @offlineXp
   WHERE player_id = @playerId`);
// Offline matches don't touch career totals; just keep the row's name/last-seen fresh.
const touchRowStmt = sqlite.prepare(
  `UPDATE instagib_stats SET user_name = @userName, updated_at = @now WHERE player_id = @playerId`,
);

// Create a bare row for a player who is equipping/opening before ever recording a
// match, so the UPDATEs above have a row to touch.
const ensureRowStmt = sqlite.prepare(
  `INSERT OR IGNORE INTO instagib_stats (player_id, user_name, created_at, updated_at)
   VALUES (?, 'Player', ?, ?)`,
);

// Is this account id an admin? Cheap point lookup; cached statement.
const adminCheckStmt = sqlite.prepare(`SELECT is_admin FROM instagib_users WHERE id = ?`);
export function isAdminId(playerId: string): boolean {
  if (!playerId) return false;
  const r = adminCheckStmt.get(playerId) as { is_admin: number } | undefined;
  return !!r?.is_admin;
}

// The def ids an account may equip / owns: defaults, level & achievement
// entitlements (cards, titles, announcers), and every item instance it holds
// (economy.ts). Guests → defaults only.
export function unlockedSetFor(playerId: string): Set<string> {
  return ownedDefIds(playerId);
}

// The account's real level (XP-derived) — the game server stamps it on the
// killcam playercard instead of trusting the client. Guests are level 1.
const xpOnlyStmt = sqlite.prepare(`SELECT total_xp FROM instagib_stats WHERE player_id = ?`);
export function levelFor(playerId: string): number {
  if (!playerId) return 1;
  const r = xpOnlyStmt.get(playerId) as { total_xp: number } | undefined;
  return levelForXp(r?.total_xp ?? 0);
}

// YYYYMMDD in UTC — a stable, timezone-independent "today" for the first-win bonus.
function ymd(now: number): number {
  const d = new Date(now);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

// Legacy per-slot names the pre-v3 client used in `equipped` maps.
const LEGACY_SLOT_KEY: Record<ItemSlot, string> = {
  finish: 'railgunFinish',
  beam: 'railColor',
  finisher: 'killEffect',
  spawn: 'spawnEffect',
  hat: 'hat',
  face: 'face',
  back: 'back',
  dye: 'dye',
  emote: 'emote',
  card: 'card',
  nameColor: 'nameColor',
  title: 'title',
  cardBorder: 'cardBorder',
  cardFx: 'cardFx',
  emblem: 'emblem',
  nameFont: 'nameFont',
  body: 'body',
  trail: 'trail',
  mark: 'mark',
  intro: 'intro',
  parting: 'parting',
  car: 'car',
};
function legacyEquipped(looks: Loadout): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [slot, look] of Object.entries(looks)) out[LEGACY_SLOT_KEY[slot as ItemSlot]] = look.d;
  return out;
}

export type Progression = {
  totalXp: number;
  level: number;
  credits: number;
  unlocked: string[]; // def ids owned / entitled (back-compat; v3 clients read the inventory)
  equipped: Record<string, string>; // legacy slot key → def id (from the equipped Looks)
  caseKeys: number; // == freeRolls (back-compat alias)
  freeRolls: number; // unspent free case rolls
  roadLevel: number; // highest Career Road level paid out
};

// The end-of-match reward payload: the legacy fields plus the itemized extras
// (progression.ts RewardExtras). Same shape for the offline POST /api/stats
// reply and the online WS `progression` push.
export type RewardReply = RewardExtras & {
  xpGained: number; // total XP added (match + challenges)
  creditsGained: number; // total credits added (match + challenges + road)
  leveledUp: boolean;
  newUnlocks: string[]; // def ids newly owned / entitled by this call
  newItems: ItemInstanceWire[]; // instances minted by this call (bound road rewards)
  progression: Progression;
};

export type MatchRecordResult = RewardReply & { stats: PublicStats };

// In-memory working copy of a player's progression while a reward is computed,
// written back once (saveLedger) inside the caller's transaction.
type Ledger = {
  playerId: string; // '' = guest preview (never saved)
  totalXp: number;
  credits: number;
  freeRolls: number;
  roadLevel: number;
  firstWinDay: number;
  offlineDay: number;
  offlineXp: number;
  newItems: ItemInstanceWire[];
};

function loadLedger(playerId: string, prog: ProgRow | undefined): Ledger {
  return {
    playerId,
    totalXp: prog?.total_xp ?? 0,
    credits: prog?.credits ?? 0,
    freeRolls: prog?.free_rolls ?? 0,
    roadLevel: Math.max(1, prog?.road_level ?? 1),
    firstWinDay: prog?.first_win_day ?? 0,
    offlineDay: prog?.offline_day ?? 0,
    offlineXp: prog?.offline_xp ?? 0,
    newItems: [],
  };
}

function saveLedger(l: Ledger): void {
  if (!l.playerId) return;
  progWriteStmt.run({
    playerId: l.playerId,
    totalXp: l.totalXp,
    level: levelForXp(l.totalXp),
    credits: l.credits,
    firstWinDay: l.firstWinDay,
    roadLevel: l.roadLevel,
    freeRolls: l.freeRolls,
    offlineDay: l.offlineDay,
    offlineXp: l.offlineXp,
  });
}

// Pay out every Career Road step in (roadLevel, level(totalXp)] onto the ledger:
// credits, free rolls, and cosmetics (minted as bound instances — economy.ts).
// Returns the steps paid, ascending.
function grantRoad(l: Ledger): RoadStep[] {
  const level = levelForXp(l.totalXp);
  if (level <= l.roadLevel) return [];
  const steps = roadStepsBetween(l.roadLevel, level);
  for (const step of steps) {
    for (const r of step.rewards) {
      if (r.type === 'credits') l.credits += r.amount;
      else if (r.type === 'case') l.freeRolls += r.count ?? 1;
    }
  }
  if (l.playerId) l.newItems.push(...mintRoadRewards(l.playerId, steps));
  l.roadLevel = level;
  return steps;
}

type ExtraCase = { label: string; n: number };
type Before = { totalXp: number; credits: number; ents: Set<string> };

function buildReply(
  l: Ledger,
  before: Before,
  extras: Omit<RewardExtras, 'levelBefore' | 'totalXpBefore'>,
): RewardReply {
  const owned = ownedDefIds(l.playerId);
  const levelBefore = levelForXp(before.totalXp);
  const level = levelForXp(l.totalXp);
  const fresh = new Set<string>();
  for (const id of entitlementsFor(l.playerId)) if (!before.ents.has(id)) fresh.add(id);
  for (const it of l.newItems) fresh.add(it.def);
  return {
    xpGained: l.totalXp - before.totalXp,
    creditsGained: l.credits - before.credits,
    leveledUp: level > levelBefore,
    newUnlocks: [...fresh],
    newItems: l.newItems,
    progression: {
      totalXp: l.totalXp,
      level,
      credits: l.credits,
      unlocked: [...owned],
      equipped: l.playerId ? legacyEquipped(resolveEquipped(l.playerId).looks) : {},
      caseKeys: l.freeRolls,
      freeRolls: l.freeRolls,
      roadLevel: l.roadLevel,
    },
    ...extras,
    levelBefore,
    totalXpBefore: before.totalXp,
  };
}

// Records a match and pays out everything it earns, atomically: the career-stat
// upsert, match XP (itemized), first-win bonus, offline scale + daily cap,
// challenge progress + auto-payout, and any Career Road steps reached.
// better-sqlite3 is synchronous and the whole thing runs in one transaction, so
// nothing can interleave. Guests (no account) get the same computation as a
// preview (saved: false) with nothing written. Achievement titles are
// entitlements computed live from the career stats (economy.ts), not granted.
type MatchLog = { detail: object; strangeKills: number; strangeUids: string[] };
export function recordMatch(delta: MatchDelta, log?: MatchLog): MatchRecordResult {
  if (!delta.playerId) {
    const reply = previewMatch(delta);
    if (log) logMatch(delta, log, reply);
    return reply;
  }
  return recordMatchTx(delta, log);
}

// The log and Strange counters go through the same savepoint as the rewards.
function logMatch(delta: MatchDelta, log: MatchLog, reply: MatchRecordResult): void {
  insertAuditStmt.run(auditRow({
    event: 'match', actorId: delta.playerId, actorName: delta.userName, now: delta.now,
    detail: { ...log.detail, xp: reply.xpGained, credits: delta.playerId ? reply.creditsGained : 0 },
  }));
  if (!delta.playerId || log.strangeKills <= 0 || log.strangeUids.length === 0) return;
  try {
    addStrangeKills(delta.playerId, log.strangeUids, log.strangeKills); // has a savepoint of its own
  } catch (err) {
    if (!sqlite.inTransaction) throw err; // the disk: all of it again, later
    console.error('[instagib] addStrangeKills failed', err); // a counter is not worth the rewards
  }
}

const recordMatchTx = sqlite.transaction((delta: MatchDelta, log?: MatchLog): MatchRecordResult => {
  ensureOnboarded(delta.playerId);
  const entsBefore = entitlementsFor(delta.playerId);
  let stats: PublicStats;
  if (delta.offline || delta.bots?.only) {
    // Offline (client-reported) matches are XP-only: they never feed career
    // totals, leaderboards or achievement titles — a forged POST can't pump them.
    // Nor does an online match with nobody but bots in it.
    ensureRowStmt.run(delta.playerId, delta.now, delta.now);
    touchRowStmt.run({ playerId: delta.playerId, userName: delta.userName, now: delta.now });
    stats = getStats(delta.playerId);
  } else {
    // Best-accuracy (career + period, and the Sharpshooter title) only counts a
    // match with enough shots — a 1-shot/1-hit "100%" is noise.
    const bestAccuracy = delta.shotsFired >= ACCURACY_MIN_SHOTS ? delta.accuracy : 0;
    const row = { ...delta, bestAccuracy, games: delta.called ? 0 : 1 };
    stats = toPublic(upsertStmt.get(row) as Row | undefined); // also creates the row
    // Daily/weekly leaderboard buckets.
    periodUpsertStmt.run({ ...row, periodKey: dayKey(delta.now) });
    periodUpsertStmt.run({ ...row, periodKey: weekKey(delta.now) });
  }

  const l = loadLedger(delta.playerId, progSelectStmt.get(delta.playerId) as ProgRow | undefined);
  const before: Before = { totalXp: l.totalXp, credits: l.credits, ents: entsBefore };

  const won = delta.wins > 0;
  const today = ymd(delta.now);
  const firstWin = won && !delta.offline && l.firstWinDay !== today;
  const offlineUsed = l.offlineDay === today ? l.offlineXp : 0;
  const { xp, lines, practiceXp } = matchXp(delta, firstWin, OFFLINE_DAILY_XP_CAP - offlineUsed);
  const twice = pay(l, delta, xp, lines);
  if (firstWin) l.firstWinDay = today;
  if (practiceXp > 0) {
    l.offlineDay = today;
    l.offlineXp = offlineUsed + practiceXp;
  }

  // Challenges: the match advances them; any completed-but-unpaid row is then
  // paid out right here (incl. legacy rows from before auto-payout).
  trackChallenges(delta.playerId, delta);
  const extraCases: ExtraCase[] = [];
  const challenges = payoutCompletedChallenges(l, lines, delta.now, extraCases);
  const steps = payFirstSteps(l, lines, withBots(delta));
  const achievements = recordAchievements(l, delta, withBots(delta));
  for (const a of achievements) if (a.cases) extraCases.push({ label: achievementById(a.id)!.name, n: a.cases });
  const meter = fillMeter(l, { ...withBots(delta), metres: delta.deeds?.m.metres });

  const roadRewards = grantRoad(l);
  saveLedger(l);
  const shelf = reachShelf(delta.playerId, delta.now, l.totalXp);
  const reply = {
    stats,
    ...buildReply(l, before, { saved: true, offline: delta.offline, xpLines: lines, roadRewards, challenges, steps, achievements, meter, extraCases, twice, ...(shelf.length ? { shelf } : {}) }),
  };
  if (log) logMatch(delta, log, reply);
  return reply;
});

// A guest's would-be rewards: the same math from a fresh account (0 XP), never
// persisted — so the results screen can show what signing up would have kept.
function previewMatch(delta: MatchDelta): MatchRecordResult {
  const l = loadLedger('', undefined);
  const before: Before = { totalXp: 0, credits: 0, ents: entitlementsFor('') };
  const won = delta.wins > 0;
  const { xp, lines } = matchXp(delta, won && !delta.offline, undefined);
  const twice = pay(l, delta, xp, lines);
  const steps = payFirstSteps(l, lines, withBots(delta));
  const achievements = recordAchievements(l, delta, withBots(delta));
  const roadRewards = grantRoad(l);
  return {
    // Would-be career stats after this one match (offline never feeds them).
    stats: delta.offline || delta.bots?.only
      ? { ...ZERO_STATS }
      : {
          totalKills: delta.kills,
          totalDeaths: delta.deaths,
          totalGames: 1,
          totalWins: delta.wins,
          bestKillStreak: delta.bestStreak,
          headshots: delta.headshots,
          bestAccuracy: delta.shotsFired >= ACCURACY_MIN_SHOTS ? delta.accuracy : 0,
        },
    ...buildReply(l, before, { saved: false, offline: delta.offline, xpLines: lines, roadRewards, challenges: [], steps, achievements, twice }),
  };
}

export type Profile = {
  level: number;
  totalXp: number;
  xpIntoLevel: number;
  xpForNext: number;
  credits: number;
  unlocked: string[]; // def ids owned / entitled (back-compat)
  equipped: Record<string, string>; // legacy slot key → def id (back-compat)
  equippedUids: EquippedMap; // v3: slot → uid | 'def:<id>'
  looks: Loadout; // v3: resolved Looks of the equipped items
  stats: PublicStats;
  // Ranked Duel standing (null = never played ranked) — drives the rating card
  // stat + the live rank title. `getRankedProfile` is declared below (hoisted).
  ranked: { rating: number; rank: number; provisional: boolean } | null;
  freeRolls: number; // unspent free case rolls
  caseKeys: number; // == freeRolls (back-compat alias)
  roadLevel: number; // highest Career Road level paid out (== level after catch-up)
  meter?: MeterView; // the case meter (accounts only)
  // Road steps this request just paid out as a catch-up (road_level had fallen
  // behind the XP level — e.g. the first visit after the curve change). Usually [].
  catchUp: RoadStep[];
};

// Catch-up: pay any Career Road steps between the stored road_level and the
// XP-derived level. Idempotent; a no-op (no write) when already current.
const catchUpRoadTx = sqlite.transaction((playerId: string): RoadStep[] => {
  ensureOnboarded(playerId);
  const prog = progSelectStmt.get(playerId) as ProgRow | undefined;
  if (!prog) return [];
  const level = levelForXp(prog.total_xp);
  if (prog.road_level >= level && prog.level === level) return [];
  const l = loadLedger(playerId, prog);
  const steps = grantRoad(l);
  saveLedger(l);
  return steps;
});

export function getProfile(playerId: string): Profile {
  const catchUp = playerId ? catchUpRoadTx(playerId) : [];
  const prog = progSelectStmt.get(playerId) as ProgRow | undefined;
  const totalXp = prog?.total_xp ?? 0;
  const lp = levelProgress(totalXp);
  const rp = getRankedProfile(playerId);
  const { equipped, looks } = playerId ? resolveEquipped(playerId) : { equipped: {}, looks: {} };
  return {
    level: lp.level,
    totalXp,
    xpIntoLevel: lp.xpIntoLevel,
    xpForNext: lp.xpForNext,
    credits: prog?.credits ?? 0,
    unlocked: [...ownedDefIds(playerId)],
    equipped: legacyEquipped(looks),
    equippedUids: equipped,
    looks,
    stats: getStats(playerId),
    ranked: rp ? { rating: rp.rating, rank: rp.rank, provisional: rp.provisional } : null,
    freeRolls: prog?.free_rolls ?? 0,
    caseKeys: prog?.free_rolls ?? 0,
    roadLevel: Math.max(1, prog?.road_level ?? 1),
    meter: meterOf(playerId),
    catchUp,
  };
}

// --- Challenges -------------------------------------------------------------

// Progress upserts. 'add' accumulates, 'max' keeps the best single match; both
// clamp at the goal. The stored goal follows the manifest, so a row started
// before a goal was lowered finishes at the new number. SQLite's 2-arg MIN/MAX
// are scalar.
const chAddStmt = sqlite.prepare(`
  INSERT INTO instagib_challenges (player_id, challenge, period, progress, goal, claimed)
  VALUES (@playerId, @challenge, @period, MIN(@goal, @value), @goal, 0)
  ON CONFLICT(player_id, challenge, period) DO UPDATE SET goal = @goal, progress = MIN(@goal, progress + @value)`);
const chMaxStmt = sqlite.prepare(`
  INSERT INTO instagib_challenges (player_id, challenge, period, progress, goal, claimed)
  VALUES (@playerId, @challenge, @period, MIN(@goal, @value), @goal, 0)
  ON CONFLICT(player_id, challenge, period) DO UPDATE SET goal = @goal, progress = MIN(@goal, MAX(progress, @value))`);
const chRowStmt = sqlite.prepare(
  `SELECT progress, claimed FROM instagib_challenges
    WHERE player_id = ? AND challenge = ? AND period = ?`,
);
const chClaimStmt = sqlite.prepare(
  `UPDATE instagib_challenges SET claimed = 1
    WHERE player_id = @playerId AND challenge = @challenge AND period = @period AND claimed = 0`,
);
// Completed but not yet paid, in the current or previous daily/weekly period —
// so a completion is never lost to a rollover, but a stale backlog from the
// manual-claim era can't land as one windfall (older rows simply never pay).
const chUnpaidStmt = sqlite.prepare(
  `SELECT challenge, period FROM instagib_challenges
    WHERE player_id = @playerId AND claimed = 0 AND progress >= goal
      AND period IN (@d0, @d1, @w0, @w1, @lw0, @lw1)`,
);
const DAY_MS_CH = 86_400_000;
function payablePeriods(now: number) {
  // lw0/lw1: the pre-Monday weekly keys (`w` + floor(epochDays / 7)) so the
  // last legacy week still pays across the switch. Harmless once it's aged out.
  const legacyWeek = Math.floor(now / DAY_MS_CH / 7);
  return {
    d0: dailyPeriod(now),
    d1: dailyPeriod(now - DAY_MS_CH),
    w0: weeklyPeriod(now),
    w1: weeklyPeriod(now - 7 * DAY_MS_CH),
    lw0: `w${legacyWeek}`,
    lw1: `w${legacyWeek - 1}`,
  };
}

function metricValue(metric: ChallengeMetric, d: MatchDelta): number {
  switch (metric) {
    case 'kills': return d.kills;
    case 'headshots': return d.headshots;
    case 'wins': return d.wins; // 0 or 1
    case 'streak': return d.bestStreak;
    // A look at the bots and out again is not a match played.
    case 'games': return d.bots?.only && (d.presence ?? 1) < 0.25 ? 0 : 1;
    case 'podium': return podiumPoints(d.wins > 0, d.place, d.players);
  }
}

function periodFor(def: ChallengeDef, now: number): string {
  return def.period === 'daily' ? dailyPeriod(now) : weeklyPeriod(now);
}

function activeFor(playerId: string, def: ChallengeDef, now: number): boolean {
  const pool = def.period === 'daily' ? DAILY_CHALLENGES : WEEKLY_CHALLENGES;
  const count = def.period === 'daily' ? DAILY_COUNT : WEEKLY_COUNT;
  return activeChallenges(playerId, pool, periodFor(def, now), count).some((c) => c.id === def.id);
}

// Advance the player's active challenges from a match, frags on bots included
// (bot-worth.ts).
function trackChallenges(playerId: string, delta: MatchDelta): void {
  const all = withBots(delta);
  const now = delta.now;
  const today = practiceToday(playerId, now);
  const daily = activeChallenges(playerId, DAILY_CHALLENGES, dailyPeriod(now), DAILY_COUNT);
  const weekly = activeChallenges(playerId, WEEKLY_CHALLENGES, weeklyPeriod(now), WEEKLY_COUNT);
  for (const c of [...daily, ...weekly]) {
    if (!movesGoal(delta, c, today)) continue;
    const value = metricValue(c.metric, all);
    if (value <= 0) continue; // nothing to record this match
    const stmt = c.track === 'max' ? chMaxStmt : chAddStmt;
    stmt.run({ playerId, challenge: c.id, period: periodFor(c, now), goal: c.goal, value });
  }
}

const challengeLabel = (def: ChallengeDef): string =>
  `${def.period === 'daily' ? 'Daily' : 'Weekly'}: ${def.title}`;

// The whole daily or weekly set done: free cases, once per period. Checked for
// the periods a goal was just paid in, so it lands with the last goal of it.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_goal_sets (
  player_id TEXT NOT NULL,
  period    TEXT NOT NULL, -- the daily or weekly period key
  at        INTEGER NOT NULL,
  PRIMARY KEY (player_id, period)
)`);
const setPaidStmt = sqlite.prepare(`INSERT OR IGNORE INTO instagib_goal_sets (player_id, period, at) VALUES (?, ?, ?)`);
function payGoalSets(l: Ledger, done: readonly { def: ChallengeDef; period: string }[], now: number): ExtraCase[] {
  const out: ExtraCase[] = [];
  for (const kind of ['daily', 'weekly'] as const) {
    const [pool, count] = kind === 'daily' ? [DAILY_CHALLENGES, DAILY_COUNT] : [WEEKLY_CHALLENGES, WEEKLY_COUNT];
    for (const period of new Set(done.filter((d) => d.def.period === kind).map((d) => d.period))) {
      const all = activeChallenges(l.playerId, pool, period, count).every((c) => (chRowStmt.get(l.playerId, c.id, period) as { claimed: number } | undefined)?.claimed);
      if (!all || setPaidStmt.run(l.playerId, period, now).changes === 0) continue;
      l.freeRolls += SET_CASES[kind];
      out.push({ label: kind === 'daily' ? 'All daily goals' : 'All weekly goals', n: SET_CASES[kind] });
    }
  }
  return out;
}

// Auto-payout: claim (atomically — `AND claimed = 0`) every completed row and
// add its XP + credits to the ledger, appending a 'challenge' XP line each.
function payoutCompletedChallenges(l: Ledger, lines: XpLine[], now: number, extra: ExtraCase[]): ChallengeCompletion[] {
  const out: ChallengeCompletion[] = [];
  const done: { def: ChallengeDef; period: string }[] = [];
  const rows = chUnpaidStmt.all({ playerId: l.playerId, ...payablePeriods(now) }) as {
    challenge: string;
    period: string;
  }[];
  for (const r of rows) {
    const info = chClaimStmt.run({ playerId: l.playerId, challenge: r.challenge, period: r.period });
    if (info.changes === 0) continue;
    const def = challengeById(r.challenge);
    if (!def) continue; // a retired challenge: marked paid, nothing to pay
    l.totalXp += def.rewardXp;
    l.credits += def.rewardCredits;
    const label = challengeLabel(def);
    lines.push({ key: 'challenge', label, xp: def.rewardXp, detail: `+${def.rewardCredits} credits` });
    out.push({ id: def.id, label, xp: def.rewardXp, credits: def.rewardCredits });
    done.push({ def, period: r.period });
  }
  extra.push(...payGoalSets(l, done, now));
  return out;
}

export { firstStepsOf };

export type ChallengeView = {
  id: string;
  title: string;
  metric: ChallengeMetric;
  period: 'daily' | 'weekly';
  goal: number;
  progress: number;
  claimed: boolean;
  complete: boolean;
  rewardXp: number;
  rewardCredits: number;
};

export function getChallenges(
  playerId: string,
  now: number,
): { daily: ChallengeView[]; weekly: ChallengeView[] } {
  const view = (def: ChallengeDef): ChallengeView => {
    const row = chRowStmt.get(playerId, def.id, periodFor(def, now)) as
      | { progress: number; claimed: number }
      | undefined;
    const progress = Math.min(def.goal, row?.progress ?? 0);
    return {
      id: def.id,
      title: def.title,
      metric: def.metric,
      period: def.period,
      goal: def.goal,
      progress,
      claimed: !!row?.claimed,
      complete: progress >= def.goal,
      rewardXp: def.rewardXp,
      rewardCredits: def.rewardCredits,
    };
  };
  return {
    daily: activeChallenges(playerId, DAILY_CHALLENGES, dailyPeriod(now), DAILY_COUNT).map(view),
    weekly: activeChallenges(playerId, WEEKLY_CHALLENGES, weeklyPeriod(now), WEEKLY_COUNT).map(view),
  };
}

// When the current daily / weekly challenge sets rotate (ms epoch, UTC).
export function challengeResets(now: number): { daily: number; weekly: number } {
  return { daily: dailyResetsAt(now), weekly: weeklyResetsAt(now) };
}

export type ClaimResult =
  | ({ ok: true } & RewardReply)
  | { ok: false; reason: 'unknown' | 'not_active' | 'incomplete' | 'claimed' };

// Manual claim — kept for legacy completed-but-unpaid rows in the CURRENT period
// (new completions are paid automatically by the match that completes them).
// Returns the full reward payload, so a level-up / road step it causes is shown.
export function claimChallenge(playerId: string, id: string, now: number): ClaimResult {
  if (!playerId) return { ok: false, reason: 'not_active' }; // guest: no challenges
  const def = challengeById(id);
  if (!def) return { ok: false, reason: 'unknown' };
  if (!activeFor(playerId, def, now)) return { ok: false, reason: 'not_active' };
  return claimTx(playerId, def, now);
}

const claimTx = sqlite.transaction((playerId: string, def: ChallengeDef, now: number): ClaimResult => {
  const period = periodFor(def, now);
  const row = chRowStmt.get(playerId, def.id, period) as { progress: number; claimed: number } | undefined;
  if ((row?.progress ?? 0) < def.goal) return { ok: false, reason: 'incomplete' };
  if (row?.claimed) return { ok: false, reason: 'claimed' };
  // Atomic claim: the `AND claimed = 0` guard means a second claim flips no rows.
  const info = chClaimStmt.run({ playerId, challenge: def.id, period });
  if (info.changes === 0) return { ok: false, reason: 'claimed' };
  ensureOnboarded(playerId);
  ensureRowStmt.run(playerId, now, now);
  const l = loadLedger(playerId, progSelectStmt.get(playerId) as ProgRow | undefined);
  const before: Before = { totalXp: l.totalXp, credits: l.credits, ents: entitlementsFor(playerId) };
  l.totalXp += def.rewardXp;
  l.credits += def.rewardCredits;
  const label = challengeLabel(def);
  const extraCases = payGoalSets(l, [{ def, period }], now);
  const roadRewards = grantRoad(l);
  saveLedger(l);
  return {
    ok: true,
    ...buildReply(l, before, {
      saved: true,
      offline: false,
      xpLines: [{ key: 'challenge', label, xp: def.rewardXp, detail: `+${def.rewardCredits} credits` }],
      roadRewards,
      extraCases,
      challenges: [{ id: def.id, label, xp: def.rewardXp, credits: def.rewardCredits }],
    }),
  };
});

// --- Global leaderboard -----------------------------------------------------

export type LeaderboardEntry = {
  id: string; // player_id — lets the client highlight the local player's row
  userName: string;
  totalKills: number;
  totalDeaths: number;
  totalGames: number;
  totalWins: number;
  bestKillStreak: number;
  headshots: number;
  bestAccuracy: number;
  kd: number; // totalDeaths > 0 ? kills/deaths : kills, rounded to 2dp
  admin: boolean; // staff badge on the standings
  verified: boolean; // blue verified check on the standings
};

// One prepared statement per sort column so we never interpolate user input
// into SQL — the router whitelists `sort`, and we pick a stmt from this map.
// kills uses the existing idx_instagib_stats_kills index; all tiebreak on
// total_kills DESC. We only surface players who have actually played a match
// (total_games > 0). `limit` is bound as a parameter (and clamped by callers).
// Accuracy and K/D have a floor below which nobody is listed or ranked.
export type BoardSort = 'kills' | 'wins' | 'accuracy' | 'kd';
const MIN_ACC_GAMES = BOARD_FLOOR.accuracy.least;
const MIN_KD_KILLS = BOARD_FLOOR.kd.least;
const KD = 'CAST(total_kills AS REAL) / MAX(total_deaths, 1)';

// Boards list registered players only. A guest's rows are kept, so they show up once they sign up.
// Whoever staff took off is still counted by themselves, but has no place.
const LISTED = `player_id NOT IN (SELECT id FROM instagib_users WHERE ${UNLISTED})`;
const offBoards = sqlite.prepare('SELECT 1 FROM instagib_users WHERE id = ? AND off_boards = 1');
const LEADERBOARD_COLS = `player_id, user_name, total_kills, total_deaths, total_games,
          total_wins, best_kill_streak, headshots, best_accuracy`;

const leaderboardStmts = {
  kills: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS}
      FROM instagib_stats
     WHERE ${LISTED} AND total_games > 0
     ORDER BY total_kills DESC
     LIMIT ?`),
  wins: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS}
      FROM instagib_stats
     WHERE ${LISTED} AND total_games > 0
     ORDER BY total_wins DESC, total_kills DESC
     LIMIT ?`),
  accuracy: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS}
      FROM instagib_stats
     WHERE ${LISTED} AND total_games >= ${MIN_ACC_GAMES}
     ORDER BY best_accuracy DESC, total_kills DESC
     LIMIT ?`),
  kd: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS}
      FROM instagib_stats
     WHERE ${LISTED} AND total_kills >= ${MIN_KD_KILLS}
     ORDER BY ${KD} DESC, total_kills DESC
     LIMIT ?`),
} as const;

// Rank = 1 + (players strictly ahead on the primary metric). Ties share a rank.
const rankStmts = {
  kills: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_stats WHERE ${LISTED} AND total_games > 0 AND total_kills > ?`),
  wins: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_stats WHERE ${LISTED} AND total_games > 0 AND total_wins > ?`),
  accuracy: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_stats WHERE ${LISTED} AND total_games >= ${MIN_ACC_GAMES} AND best_accuracy > ?`),
  kd: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_stats WHERE ${LISTED} AND total_kills >= ${MIN_KD_KILLS} AND ${KD} > ?`),
} as const;

const playerStatsRowStmt = sqlite.prepare(
  `SELECT ${LEADERBOARD_COLS} FROM instagib_stats WHERE player_id = ?`,
);

// Same queries against the period table, parameterised by period_key (bound, not
// interpolated). Window 'daily'/'weekly' use these; 'all' uses the statements above.
const periodLeaderboardStmts = {
  kills: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS} FROM instagib_period_stats
     WHERE period_key = ? AND ${LISTED} AND total_games > 0
     ORDER BY total_kills DESC LIMIT ?`),
  wins: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS} FROM instagib_period_stats
     WHERE period_key = ? AND ${LISTED} AND total_games > 0
     ORDER BY total_wins DESC, total_kills DESC LIMIT ?`),
  accuracy: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS} FROM instagib_period_stats
     WHERE period_key = ? AND ${LISTED} AND total_games >= ${MIN_ACC_GAMES}
     ORDER BY best_accuracy DESC, total_kills DESC LIMIT ?`),
  kd: sqlite.prepare(`
    SELECT ${LEADERBOARD_COLS} FROM instagib_period_stats
     WHERE period_key = ? AND ${LISTED} AND total_kills >= ${MIN_KD_KILLS}
     ORDER BY ${KD} DESC, total_kills DESC LIMIT ?`),
} as const;

const periodRankStmts = {
  kills: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_period_stats WHERE period_key = ? AND ${LISTED} AND total_games > 0 AND total_kills > ?`),
  wins: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_period_stats WHERE period_key = ? AND ${LISTED} AND total_games > 0 AND total_wins > ?`),
  accuracy: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_period_stats WHERE period_key = ? AND ${LISTED} AND total_games >= ${MIN_ACC_GAMES} AND best_accuracy > ?`),
  kd: sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_period_stats WHERE period_key = ? AND ${LISTED} AND total_kills >= ${MIN_KD_KILLS} AND ${KD} > ?`),
} as const;

const periodRowStmt = sqlite.prepare(
  `SELECT ${LEADERBOARD_COLS} FROM instagib_period_stats WHERE player_id = ? AND period_key = ?`,
);

export type LeaderWindow = 'all' | 'daily' | 'weekly';
// The period_key a window resolves to right now (null for all-time).
function windowKey(win: LeaderWindow, now: number): string | null {
  return win === 'daily' ? dayKey(now) : win === 'weekly' ? weekKey(now) : null;
}

type LeaderboardRow = Row & { user_name: string; player_id: string };

const round2 = (n: number): number => Math.round(n * 100) / 100;

const toLeaderboardEntry = (row: LeaderboardRow): LeaderboardEntry => ({
  id: row.player_id,
  userName: row.user_name,
  totalKills: row.total_kills,
  totalDeaths: row.total_deaths,
  totalGames: row.total_games,
  totalWins: row.total_wins,
  bestKillStreak: row.best_kill_streak,
  headshots: row.headshots,
  bestAccuracy: row.best_accuracy,
  kd: round2(
    row.total_deaths > 0 ? row.total_kills / row.total_deaths : row.total_kills,
  ),
  admin: false,
  verified: false,
});

// Fill in admin/verified for a batch of entries with one parameterized query
// (player ids are the account ids, which is the users table PK). Mutates + returns.
function attachUserFlags(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  if (entries.length === 0) return entries;
  const ids = entries.map((e) => e.id);
  const ph = ids.map(() => '?').join(',');
  const rows = sqlite
    .prepare(`SELECT id, is_admin, is_verified FROM instagib_users WHERE id IN (${ph})`)
    .all(...ids) as { id: string; is_admin: number; is_verified: number }[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const e of entries) {
    const f = byId.get(e.id);
    if (f) {
      e.admin = !!f.is_admin;
      e.verified = !!f.is_verified;
    }
  }
  return entries;
}

export function getLeaderboard(opts: {
  sort: BoardSort;
  limit: number;
  window?: LeaderWindow;
}): LeaderboardEntry[] {
  const limit = Math.max(1, Math.min(100, Math.floor(opts.limit)));
  const win = opts.window ?? 'all';
  const key = windowKey(win, Date.now());
  const stmt = key
    ? (periodLeaderboardStmts[opts.sort] ?? periodLeaderboardStmts.kills)
    : (leaderboardStmts[opts.sort] ?? leaderboardStmts.kills);
  const rows = (key ? stmt.all(key, limit) : stmt.all(limit)) as LeaderboardRow[];
  return attachUserFlags(rows.map(toLeaderboardEntry));
}

// The requesting player's rank + their own entry within the window, for the "you
// are #N" pin. `rank: 0` = unranked (below the floor of accuracy or K/D). Returns null if the player has no row in the window at all.
export function getPlayerRank(
  playerId: string,
  sort: BoardSort,
  window: LeaderWindow = 'all',
): { rank: number; entry: LeaderboardEntry } | null {
  if (!playerId) return null;
  const key = windowKey(window, Date.now());
  const row = (
    key ? periodRowStmt.get(playerId, key) : playerStatsRowStmt.get(playerId)
  ) as LeaderboardRow | undefined;
  if (!row || row.total_games <= 0) return null;
  const [entry] = attachUserFlags([toLeaderboardEntry(row)]);
  if (offBoards.get(playerId)) return { rank: 0, entry };
  if (sort === 'accuracy' && row.total_games < MIN_ACC_GAMES) return { rank: 0, entry };
  if (sort === 'kd' && row.total_kills < MIN_KD_KILLS) return { rank: 0, entry };
  const metric = {
    kills: row.total_kills, wins: row.total_wins, accuracy: row.best_accuracy,
    kd: row.total_kills / Math.max(row.total_deaths, 1), // KD
  }[sort];
  const above = (
    key
      ? (periodRankStmts[sort].get(key, metric) as { n: number })
      : (rankStmts[sort].get(metric) as { n: number })
  ).n;
  return { rank: above + 1, entry };
}

// ── Accounts (auth) ──────────────────────────────────────────────────────────
// Registered users + opaque session tokens. Passwords are hashed in
// server/auth.ts (scrypt); this layer only stores/reads. The account id is the
// progression player_id, so logging in carries your XP/cosmetics across devices.
const insertUserStmt = sqlite.prepare(
  `INSERT INTO instagib_users (id, username, username_lower, pw_hash, pw_salt, email, created_at, is_guest)
   VALUES (@id, @username, @usernameLower, @pwHash, @pwSalt, @email, @createdAt, @guest)`,
);
const userByLowerStmt = sqlite.prepare(
  `SELECT id, username, pw_hash, pw_salt FROM instagib_users WHERE username_lower = ?`,
);
const userByIdStmt = sqlite.prepare(
  `SELECT id, username, is_admin, is_verified, is_guest FROM instagib_users WHERE id = ?`,
);
const accountByLowerStmt = sqlite.prepare(
  `SELECT id, username, is_admin, is_verified, is_guest FROM instagib_users WHERE username_lower = ?`,
);
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60_000;
const sessionHash = (token: string): string => createHash('sha256').update(token).digest('hex');
// Migrate existing sessions without changing the browser's opaque cookie.
const sessionCols = sqlite.prepare('PRAGMA table_info(instagib_sessions)').all() as { name: string }[];
if (!sessionCols.some((c) => c.name === 'token_hashed')) {
  sqlite.transaction(() => {
    sqlite.exec('ALTER TABLE instagib_sessions ADD COLUMN token_hashed INTEGER NOT NULL DEFAULT 0');
    const migrate = sqlite.prepare('UPDATE instagib_sessions SET token = ?, token_hashed = 1 WHERE token = ?');
    for (const r of sqlite.prepare('SELECT token FROM instagib_sessions').all() as { token: string }[]) migrate.run(sessionHash(r.token), r.token);
  })();
}
const insertSessionStmt = sqlite.prepare(
  `INSERT INTO instagib_sessions (token, user_id, created_at, token_hashed) VALUES (?, ?, ?, 1)`,
);
const sessionStmt = sqlite.prepare(
  `SELECT s.user_id AS id, s.created_at, u.is_guest AS guest
     FROM instagib_sessions s JOIN instagib_users u ON u.id = s.user_id
    WHERE s.token = ? AND s.created_at > ?`,
);
const renewSessionStmt = sqlite.prepare('UPDATE instagib_sessions SET created_at = ? WHERE token = ?');
const deleteSessionStmt = sqlite.prepare(`DELETE FROM instagib_sessions WHERE token = ?`);
const pruneSessions = sqlite.prepare('DELETE FROM instagib_sessions WHERE created_at <= ? RETURNING token').pluck();
pruneSessions.all(Date.now() - SESSION_MAX_AGE);
setInterval(guardTimer('prune sessions', () => over(pruneSessions.all(Date.now() - SESSION_MAX_AGE) as string[])), 60 * 60_000).unref();

// A connection of the game outlasts the request it came with, so it has to hear when its
// session ends. It knows it by this key, which is what the table holds, never the cookie.
export const sessionKey = (token: string): string => sessionHash(token);
const livesStmt = sqlite.prepare('SELECT 1 FROM instagib_sessions WHERE token = ?');
export const sessionLives = (key: string): boolean => !!livesStmt.get(key);
const listening = new Set<(key: string, now?: string) => void>();
// `now`: it goes on under this key (a guest has signed up).
export const onSessionOver = (fn: (key: string, now?: string) => void): void => { listening.add(fn); };
function over(keys: readonly string[], now?: string): void {
  for (const key of keys) for (const fn of listening) fn(key, now);
}
const setVerifiedStmt = sqlite.prepare(`UPDATE instagib_users SET is_verified = @v WHERE id = @id`);
const setAdminStmt = sqlite.prepare(`UPDATE instagib_users SET is_admin = @v WHERE id = @id`);

export type UserRow = { id: string; username: string; pw_hash: string; pw_salt: string };
// Public account info (no secrets) — id, name, and moderation flags.
export type AccountInfo = { id: string; username: string; isAdmin: boolean; isVerified: boolean; isGuest: boolean };
type FlagsRow = { id: string; username: string; is_admin: number; is_verified: number; is_guest: number };
const toAccountInfo = (r: FlagsRow | undefined): AccountInfo | undefined =>
  r ? { id: r.id, username: r.username, isAdmin: !!r.is_admin, isVerified: !!r.is_verified, isGuest: !!r.is_guest } : undefined;

export function createUser(u: {
  id: string;
  username: string;
  usernameLower: string;
  pwHash: string;
  pwSalt: string;
  email: string | null;
  createdAt: number;
  isGuest?: boolean;
}): void {
  const { isGuest, ...row } = u;
  insertUserStmt.run({ ...row, guest: isGuest ? 1 : 0 });
  // Starter bundle (credits + free rolls by level 1) — the same one-time
  // onboarding existing accounts got at the v3 reset. Never blocks registration.
  try {
    ensureOnboarded(u.id);
  } catch (err) {
    console.error('[economy] onboarding failed for new account', err);
  }
}
export function findUserByName(usernameLower: string): UserRow | undefined {
  return userByLowerStmt.get(usernameLower) as UserRow | undefined;
}
// '' = none: signed up through Wavedash.
const passwordStmt = sqlite.prepare(`SELECT pw_hash, pw_salt FROM instagib_users WHERE id = ? AND pw_hash <> ''`);
export const passwordOf = (id: string): Pick<UserRow, 'pw_hash' | 'pw_salt'> | undefined => passwordStmt.get(id) as UserRow | undefined;
export const hasPassword = (id: string): boolean => !!passwordOf(id);
export function findUserById(id: string): AccountInfo | undefined {
  return toAccountInfo(userByIdStmt.get(id) as FlagsRow | undefined);
}
// Resolve a username (lowercased) to its public account info — used by the admin
// API to verify/promote a player by name without touching password fields.
export function findAccountByName(usernameLower: string): AccountInfo | undefined {
  return toAccountInfo(accountByLowerStmt.get(usernameLower) as FlagsRow | undefined);
}
export function setVerified(id: string, value: boolean): boolean {
  return setVerifiedStmt.run({ id, v: value ? 1 : 0 }).changes > 0;
}
export function setAdmin(id: string, value: boolean): boolean {
  const ok = setAdminStmt.run({ id, v: value ? 1 : 0 }).changes > 0;
  if (ok) {
    try {
      // Staff ("Sovereign") gear is granted as bound instances and taken back on demotion.
      if (value) {
        ensureOnboarded(id);
        ensureStaffItems(id);
      } else revokeStaffItems(id);
    } catch (err) {
      console.error('[economy] staff items sync failed', err);
    }
  }
  return ok;
}
// Promote the configured ADMIN_USERNAMES to admin on boot (idempotent). Lets you
// designate your account on Railway via an env var — register first, set the var,
// redeploy. Returns the number of rows flipped.
export function syncAdminsFromEnv(usernamesLower: string[]): number {
  if (usernamesLower.length === 0) return 0;
  const ph = usernamesLower.map(() => '?').join(',');
  const changes = sqlite
    .prepare(`UPDATE instagib_users SET is_admin = 1 WHERE username_lower IN (${ph})`)
    .run(...usernamesLower).changes;
  for (const r of sqlite.prepare(`SELECT id FROM instagib_users WHERE username_lower IN (${ph})`).all(...usernamesLower) as { id: string }[]) {
    try {
      ensureOnboarded(r.id);
      ensureStaffItems(r.id);
    } catch (err) {
      console.error('[economy] staff items sync failed', err);
    }
  }
  return changes;
}
export function createSession(token: string, userId: string, now: number): void {
  over(sqlite.transaction(() => {
    insertSessionStmt.run(sessionHash(token), userId, now);
    return sqlite.prepare(`DELETE FROM instagib_sessions WHERE user_id = ? AND token NOT IN
      (SELECT token FROM instagib_sessions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8) RETURNING token`).pluck().all(userId, userId) as string[];
  })());
}
// The same person in the same browser, with a new cookie.
export function renameSession(from: string, token: string, userId: string, now: number): void {
  const had = deleteSessionStmt.run(sessionHash(from)).changes > 0; // first, or it might be the oldest of too many
  createSession(token, userId, now);
  if (had) over([sessionHash(from)], sessionHash(token));
}
// Who a session belongs to: a registered account, a guest who owns something
// (see guests.ts), or nobody (id '', which counts as a guest).
export type Owner = { id: string; guest: boolean };
// Being deleted at this moment (server/account-delete.ts): already nobody's.
const leaving = new Set<string>();
export function lockOut(id: string, on: boolean): void {
  if (on) leaving.add(id);
  else leaving.delete(id);
}
export function ownerFromSession(token: string): Owner {
  const row = /^[A-Za-z0-9_-]{43}$/.test(token)
    ? (sessionStmt.get(sessionHash(token), Date.now() - SESSION_MAX_AGE) as { id: string; guest: number } | undefined)
    : undefined;
  return row && !leaving.has(row.id) ? { id: row.id, guest: !!row.guest } : { id: '', guest: true };
}
// The registered account behind a session, '' for anybody else.
export function userIdFromSession(token: string): string {
  const owner = ownerFromSession(token);
  return owner.guest ? '' : owner.id;
}
// A guest's session is all they have: every visit starts its 30 days again.
export function renewSession(token: string, now: number): void {
  renewSessionStmt.run(now, sessionHash(token));
}
export function deleteSession(token: string): void {
  if (deleteSessionStmt.run(sessionHash(token)).changes > 0) over([sessionHash(token)]);
}

// ── Admin metrics (dashboard) ────────────────────────────────────────────────
// Read-only aggregates for the /admin dashboard. Everything here derives from
// data we already keep: instagib_stats (career totals + created_at/updated_at),
// instagib_users (registrations), and instagib_audit (the per-event timeline —
// every 'match', 'login', 'register' with a ts). All callers go through the
// requireAdmin gate. Statements are prepared once; the queries run infrequently.

const DAY_MS = 86_400_000;

// Floor a timestamp to its UTC day index (days since epoch). Used to bucket the
// audit/registration timelines without pulling strftime into hot SQL.
function dayIndex(ts: number): number {
  return Math.floor(ts / DAY_MS);
}
function dayIndexToISO(d: number): string {
  return new Date(d * DAY_MS).toISOString().slice(0, 10);
}

const mAccountsTotal = sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_users WHERE is_guest = 0`);
const mPlayersWithGames = sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_stats WHERE total_games > 0`);
const mMatchesTotal = sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_audit WHERE event = 'match'`);
// Offline/practice matches serialize "offline":true into the detail JSON; the
// online count is everything that isn't that. A coarse but reliable LIKE — our
// detail serialization is stable (see server/stats.ts).
const mOnlineMatchesTotal = sqlite.prepare(
  `SELECT COUNT(*) AS n FROM instagib_audit WHERE event = 'match' AND detail NOT LIKE '%"offline":true%'`,
);
const mAgg = sqlite.prepare(`
  SELECT COALESCE(SUM(total_kills),0)  AS kills,
         COALESCE(SUM(total_deaths),0) AS deaths,
         COALESCE(SUM(shots_fired),0)  AS fired,
         COALESCE(SUM(shots_hit),0)    AS hit,
         COALESCE(SUM(total_xp),0)     AS xp
    FROM instagib_stats`);
const mLifetime = sqlite.prepare(
  `SELECT AVG(updated_at - created_at) AS ms FROM instagib_stats WHERE total_games > 0`,
);
const mWinMatches = sqlite.prepare(
  `SELECT COUNT(*) AS n FROM instagib_audit WHERE event = 'match' AND ts >= ?`,
);
const mWinActive = sqlite.prepare(
  `SELECT COUNT(DISTINCT actor_id) AS n FROM instagib_audit
     WHERE event IN ('match','login') AND actor_id <> '' AND ts >= ?`,
);
const mWinNewAccounts = sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_users WHERE is_guest = 0 AND created_at >= ?`);
const mWinLogins = sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_audit WHERE event = 'login' AND ts >= ?`);

export type MetricsWindow = {
  matches: number;
  activePlayers: number;
  newAccounts: number;
  logins: number;
};
export type MetricsOverview = {
  totalAccounts: number;
  playersWithGames: number;
  totalMatches: number; // recorded match submissions (incl. offline/practice)
  onlineMatches: number; // excludes offline/practice
  totalKills: number;
  totalDeaths: number;
  globalAccuracy: number; // SUM(hit)/SUM(fired) × 100, 0 if no shots
  totalXp: number;
  avgLifetimeDays: number; // mean (updated_at − created_at) over players with games
  stickiness: number; // DAU / MAU, 0..1
  windows: { day: MetricsWindow; week: MetricsWindow; month: MetricsWindow };
};

const num = (r: unknown): number => (r as { n: number }).n;
function windowMetrics(sinceTs: number): MetricsWindow {
  return {
    matches: num(mWinMatches.get(sinceTs)),
    activePlayers: num(mWinActive.get(sinceTs)),
    newAccounts: num(mWinNewAccounts.get(sinceTs)),
    logins: num(mWinLogins.get(sinceTs)),
  };
}

export function getMetricsOverview(now: number = Date.now()): MetricsOverview {
  const agg = mAgg.get() as { kills: number; deaths: number; fired: number; hit: number; xp: number };
  const day = windowMetrics(now - DAY_MS);
  const week = windowMetrics(now - 7 * DAY_MS);
  const month = windowMetrics(now - 30 * DAY_MS);
  const lifeMs = (mLifetime.get() as { ms: number | null }).ms ?? 0;
  return {
    totalAccounts: num(mAccountsTotal.get()),
    playersWithGames: num(mPlayersWithGames.get()),
    totalMatches: num(mMatchesTotal.get()),
    onlineMatches: num(mOnlineMatchesTotal.get()),
    totalKills: agg.kills,
    totalDeaths: agg.deaths,
    globalAccuracy: agg.fired > 0 ? round2((agg.hit / agg.fired) * 100) : 0,
    totalXp: agg.xp,
    avgLifetimeDays: round2(lifeMs / DAY_MS),
    stickiness: month.activePlayers > 0 ? round2(day.activePlayers / month.activePlayers) : 0,
    windows: { day, week, month },
  };
}

const mTsMatches = sqlite.prepare(
  `SELECT CAST(ts/${DAY_MS} AS INTEGER) AS d, COUNT(*) AS n
     FROM instagib_audit WHERE event = 'match' AND ts >= ? GROUP BY d`,
);
const mTsLogins = sqlite.prepare(
  `SELECT CAST(ts/${DAY_MS} AS INTEGER) AS d, COUNT(*) AS n
     FROM instagib_audit WHERE event = 'login' AND ts >= ? GROUP BY d`,
);
const mTsActive = sqlite.prepare(
  `SELECT CAST(ts/${DAY_MS} AS INTEGER) AS d, COUNT(DISTINCT actor_id) AS n
     FROM instagib_audit WHERE event IN ('match','login') AND actor_id <> '' AND ts >= ? GROUP BY d`,
);
const mTsRegs = sqlite.prepare(
  `SELECT CAST(created_at/${DAY_MS} AS INTEGER) AS d, COUNT(*) AS n
     FROM instagib_users WHERE is_guest = 0 AND created_at >= ? GROUP BY d`,
);

export type DayPoint = {
  date: string; // YYYY-MM-DD (UTC)
  matches: number;
  logins: number;
  registrations: number;
  activePlayers: number;
};

// A continuous daily series (gaps filled with zeros) for the last `days` days —
// charts need a dense series, so we materialize every day in the range.
export function getMetricsTimeseries(days: number, now: number = Date.now()): DayPoint[] {
  const span = Math.max(1, Math.min(180, Math.floor(days)));
  const today = dayIndex(now);
  const start = today - (span - 1);
  const cutoff = start * DAY_MS;
  const toMap = (rows: unknown[]): Map<number, number> =>
    new Map((rows as { d: number; n: number }[]).map((r) => [r.d, r.n]));
  const matches = toMap(mTsMatches.all(cutoff));
  const logins = toMap(mTsLogins.all(cutoff));
  const active = toMap(mTsActive.all(cutoff));
  const regs = toMap(mTsRegs.all(cutoff));
  const out: DayPoint[] = [];
  for (let d = start; d <= today; d++) {
    out.push({
      date: dayIndexToISO(d),
      matches: matches.get(d) ?? 0,
      logins: logins.get(d) ?? 0,
      registrations: regs.get(d) ?? 0,
      activePlayers: active.get(d) ?? 0,
    });
  }
  return out;
}

// Cohort retention: of the accounts that registered on day D, how many came back
// (a 'match' or 'login') within the next 1 day (D1) and the next 7 days (D7).
// Both windows exclude the registration day itself. A single correlated-subquery
// pass — fine at alpha volume, all indexed on (event, ts) / (actor_id implicit).
const mRetention = sqlite.prepare(`
  SELECT CAST(u.created_at/${DAY_MS} AS INTEGER) AS d,
         COUNT(*) AS size,
         SUM(CASE WHEN EXISTS (
           SELECT 1 FROM instagib_audit a
            WHERE a.actor_id = u.id AND a.event IN ('match','login')
              AND a.ts >= u.created_at + ${DAY_MS} AND a.ts < u.created_at + 2*${DAY_MS}
         ) THEN 1 ELSE 0 END) AS d1,
         SUM(CASE WHEN EXISTS (
           SELECT 1 FROM instagib_audit a
            WHERE a.actor_id = u.id AND a.event IN ('match','login')
              AND a.ts >= u.created_at + ${DAY_MS} AND a.ts < u.created_at + 8*${DAY_MS}
         ) THEN 1 ELSE 0 END) AS d7
    FROM instagib_users u
   WHERE u.is_guest = 0 AND u.created_at >= ?
   GROUP BY d ORDER BY d`);

export type RetentionCohort = { date: string; size: number; d1: number; d7: number };
export function getRetention(days: number, now: number = Date.now()): RetentionCohort[] {
  const span = Math.max(1, Math.min(120, Math.floor(days)));
  const cutoff = (dayIndex(now) - (span - 1)) * DAY_MS;
  return (mRetention.all(cutoff) as { d: number; size: number; d1: number; d7: number }[]).map(
    (r) => ({ date: dayIndexToISO(r.d), size: r.size, d1: r.d1, d7: r.d7 }),
  );
}

const mRecentMatches = sqlite.prepare(
  `SELECT id, ts, actor_id, actor_name, detail FROM instagib_audit
     WHERE event = 'match' ORDER BY id DESC LIMIT ?`,
);
const mRecentMatchesBefore = sqlite.prepare(
  `SELECT id, ts, actor_id, actor_name, detail FROM instagib_audit
     WHERE event = 'match' AND id < ? ORDER BY id DESC LIMIT ?`,
);

export type MatchRow = {
  id: number;
  ts: number;
  playerId: string;
  playerName: string;
  kills: number;
  deaths: number;
  won: boolean;
  headshots: number;
  accuracy: number;
  offline: boolean;
  xp: number;
  mode: string | null;
};

// Recent recorded matches, newest first, keyset-paginated by audit id (pass the
// last id you saw as `beforeId`). The per-match detail blob is parsed here.
export function getRecentMatches(limit: number, beforeId?: number): MatchRow[] {
  const n = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = (
    beforeId && beforeId > 0 ? mRecentMatchesBefore.all(beforeId, n) : mRecentMatches.all(n)
  ) as { id: number; ts: number; actor_id: string; actor_name: string; detail: string }[];
  return rows.map((r) => {
    let d: Record<string, unknown> = {};
    try {
      d = JSON.parse(r.detail) as Record<string, unknown>;
    } catch {
      /* malformed/empty detail → zeros */
    }
    const intOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return {
      id: r.id,
      ts: r.ts,
      playerId: r.actor_id,
      playerName: r.actor_name || 'Guest',
      kills: intOf(d.kills),
      deaths: intOf(d.deaths),
      won: d.won === true,
      headshots: intOf(d.headshots),
      accuracy: intOf(d.accuracy),
      offline: d.offline === true,
      xp: intOf(d.xp),
      mode: typeof d.mode === 'string' ? d.mode : null,
    };
  });
}

export type PlayerRow = {
  id: string;
  userName: string;
  level: number;
  totalGames: number;
  totalKills: number;
  totalDeaths: number;
  headshots: number;
  bestAccuracy: number;
  totalXp: number;
  credits: number;
  kd: number;
  lastSeen: number; // updated_at
  createdAt: number; // registration (users) or first stat row
  admin: boolean;
  verified: boolean;
};

type PlayerTableRow = {
  player_id: string;
  user_name: string;
  level: number;
  total_games: number;
  total_kills: number;
  total_deaths: number;
  headshots: number;
  best_accuracy: number;
  total_xp: number;
  credits: number;
  updated_at: number;
  created_at: number;
  is_admin: number;
  is_verified: number;
};

// Whitelisted sort → ORDER BY clause. The key is validated against this map's
// own keys, so nothing user-supplied is ever interpolated into the SQL string.
const PLAYER_SORTS: Record<string, string> = {
  kills: 's.total_kills DESC',
  games: 's.total_games DESC',
  level: 's.level DESC, s.total_xp DESC',
  accuracy: 's.best_accuracy DESC, s.total_games DESC',
  xp: 's.total_xp DESC',
  recent: 's.updated_at DESC',
};
const PLAYER_COLS = `s.player_id, s.user_name, s.level, s.total_games, s.total_kills,
  s.total_deaths, s.headshots, s.best_accuracy, s.total_xp, s.credits, s.updated_at,
  COALESCE(u.created_at, s.created_at) AS created_at,
  COALESCE(u.is_admin, 0) AS is_admin, COALESCE(u.is_verified, 0) AS is_verified`;

export function getPlayersTable(opts: {
  sort?: string;
  q?: string;
  limit?: number;
}): PlayerRow[] {
  const orderBy = PLAYER_SORTS[opts.sort ?? 'recent'] ?? PLAYER_SORTS.recent;
  const limit = Math.max(1, Math.min(500, Math.floor(opts.limit ?? 100)));
  const like = `%${(opts.q ?? '').slice(0, 40)}%`;
  const rows = sqlite
    .prepare(
      `SELECT ${PLAYER_COLS}
         FROM instagib_stats s LEFT JOIN instagib_users u ON u.id = s.player_id
        WHERE s.total_games > 0 AND s.user_name LIKE ?
        ORDER BY ${orderBy} LIMIT ?`,
    )
    .all(like, limit) as PlayerTableRow[];
  return rows.map((r) => ({
    id: r.player_id,
    userName: r.user_name,
    level: r.level,
    totalGames: r.total_games,
    totalKills: r.total_kills,
    totalDeaths: r.total_deaths,
    headshots: r.headshots,
    bestAccuracy: r.best_accuracy,
    totalXp: r.total_xp,
    credits: r.credits,
    kd: round2(r.total_deaths > 0 ? r.total_kills / r.total_deaths : r.total_kills),
    lastSeen: r.updated_at,
    createdAt: r.created_at,
    admin: !!r.is_admin,
    verified: !!r.is_verified,
  }));
}

// ── Ranked Duel ladder (Elo) ─────────────────────────────────────────────────
// Separate from career stats: a hidden-then-shown Elo rating per account, updated
// only by ranked 1v1 results (server-authoritative — the game server reports the
// winner, the client never sends a rating). Login-gated, so player_id is always a
// real account id. Cosmetic-adjacent: rank is bragging rights, never an advantage.
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_ranked (
  player_id  TEXT PRIMARY KEY,
  user_name  TEXT NOT NULL,
  rating     INTEGER NOT NULL DEFAULT 1000,
  peak       INTEGER NOT NULL DEFAULT 1000,
  games      INTEGER NOT NULL DEFAULT 0,
  wins       INTEGER NOT NULL DEFAULT 0,
  losses     INTEGER NOT NULL DEFAULT 0,
  streak     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ranked_rating ON instagib_ranked(rating);
-- What came of the seasons that are over (server/ranked-season.ts).
CREATE TABLE IF NOT EXISTS instagib_ranked_seasons (
  player_id TEXT NOT NULL,
  season    INTEGER NOT NULL,
  rating    INTEGER NOT NULL, -- at the end
  best      INTEGER NOT NULL,
  games     INTEGER NOT NULL,
  ended_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ranked_seasons ON instagib_ranked_seasons(player_id, season);
`);
const rankedCols = new Set((sqlite.prepare('PRAGMA table_info(instagib_ranked)').all() as { name: string }[]).map((r) => r.name));
// Whoever is on the ladder already is in the season of this very start, so it moves nobody
// (tests/ranked-first-start.test.ts). Their matches count for its title from here on.
for (const [name, start] of [['season', CURRENT_SEASON], ['season_games', 0], ['back_games', 0]] as const) {
  if (!rankedCols.has(name)) sqlite.exec(`ALTER TABLE instagib_ranked ADD COLUMN ${name} INTEGER NOT NULL DEFAULT ${start}`);
}

export const RANKED_BASE_RATING = 1000;
export const RANKED_PLACEMENT_GAMES = PLACEMENT_GAMES; // below this, the rating is "provisional" and nobody sees it

// Elo's K, the most one match can move somebody: big steps in placement, calmer once
// established, and smallest at the top so elite ratings don't swing on a single game.
// Against somebody still in placement it is half: their rating says little yet. After a
// month away the first three matches move more too, because so may the player have.
const PLACEMENT_STEPS = [160, 120, 90, 70, 50];
const BACK_STEPS = [80, 65, 50];
const AWAY_MS = 30 * 86_400_000;
const backGames = (r: RankedRow, now: number): number =>
  r.games >= RANKED_PLACEMENT_GAMES && now - r.updated_at > AWAY_MS ? BACK_STEPS.length : r.back_games;
function kFactor(me: RankedRow, other: RankedRow, now: number): number {
  if (me.games < RANKED_PLACEMENT_GAMES) return PLACEMENT_STEPS[me.games];
  const back = backGames(me, now);
  const k = back > 0 ? BACK_STEPS[BACK_STEPS.length - back] : me.games < 10 ? 40 : me.rating >= 2100 ? 16 : 24;
  return other.games < RANKED_PLACEMENT_GAMES ? k / 2 : k;
}

const rankedRowStmt = sqlite.prepare(`SELECT * FROM instagib_ranked WHERE player_id = ?`);
const rankedEnsureStmt = sqlite.prepare(`
  INSERT OR IGNORE INTO instagib_ranked (player_id, user_name, rating, peak, season, created_at, updated_at)
  VALUES (@playerId, @userName, ${RANKED_BASE_RATING}, ${RANKED_BASE_RATING}, ${CURRENT_SEASON}, @now, @now)`);
const rankedUpdateStmt = sqlite.prepare(`
  UPDATE instagib_ranked
     SET user_name = @userName, rating = @rating,
         peak = CASE WHEN games < ${RANKED_PLACEMENT_GAMES} THEN @rating ELSE max(peak, @rating) END,
         games = games + 1, season_games = season_games + 1, wins = wins + @win, losses = losses + @loss,
         streak = @streak, back_games = @back, updated_at = @now
   WHERE player_id = @playerId`);
const rankedRankStmt = sqlite.prepare(
  `SELECT COUNT(*) AS n FROM instagib_ranked WHERE games >= ${RANKED_PLACEMENT_GAMES} AND rating > ? AND ${LISTED}`,
);
const rankAt = (rating: number): number => num(rankedRankStmt.get(rating)) + 1;

type RankedRow = {
  player_id: string;
  user_name: string;
  rating: number;
  peak: number; // the best of this season, once placed
  games: number;
  season_games: number;
  back_games: number; // of the first three after a month away: how many are left
  wins: number;
  losses: number;
  streak: number;
  created_at: number;
  updated_at: number;
};

export type RankedProfile = {
  id: string;
  userName: string;
  rating: number;
  peak: number;
  games: number;
  wins: number;
  losses: number;
  streak: number;
  rank: number; // ladder position (1 = top); 0 until placed
  provisional: boolean;
};

function toRankedProfile(r: RankedRow): RankedProfile {
  return {
    id: r.player_id,
    userName: r.user_name,
    rating: r.rating,
    peak: r.peak,
    games: r.games,
    wins: r.wins,
    losses: r.losses,
    streak: r.streak,
    rank: r.games >= RANKED_PLACEMENT_GAMES && !offBoards.get(r.player_id) ? rankAt(r.rating) : 0,
    provisional: r.games < RANKED_PLACEMENT_GAMES,
  };
}

// A player's ranked profile (null = never queued ranked). The base rating for a
// brand-new ranked player (so the queue can match on it before their first game).
export function getRankedProfile(playerId: string): RankedProfile | null {
  if (!playerId) return null;
  const r = rankedRowStmt.get(playerId) as RankedRow | undefined;
  return r ? toRankedProfile(r) : null;
}

// Current rating for matchmaking — the stored value, or the base for a newcomer.
export function getRankedRating(playerId: string): number {
  const r = rankedRowStmt.get(playerId) as RankedRow | undefined;
  return r?.rating ?? RANKED_BASE_RATING;
}

type RankedSide = {
  id: string; userName: string; rating: number; delta: number; rank: number;
  placement?: { n: number; of: number }; // this was a placement match, the n-th
};
export type RankedResult = { winner: RankedSide; loser: RankedSide };
const placementOf = (before: RankedRow): Pick<RankedSide, 'placement'> =>
  before.games < RANKED_PLACEMENT_GAMES ? { placement: { n: before.games + 1, of: RANKED_PLACEMENT_GAMES } } : {};

const rankAfter = (before: RankedRow, rating: number): number => (before.games + 1 >= RANKED_PLACEMENT_GAMES && !offBoards.get(before.player_id) ? rankAt(rating) : 0);

// Apply a ranked 1v1 result (server-authoritative). Elo: each moves by their own
// step, scaled by the upset. `weight` (0..1) damps the
// rating change for a repeat opponent (anti match-fixing — see endRankedMatch);
// at weight 1 it's a normal full-value game. Both rows are created on demand,
// floored at 100 so a rating can't go negative. Synchronous + single-threaded,
// so the read-compute-write can't interleave. Audited as 'ranked.match'.
export function recordRankedResult(
  winnerId: string,
  winnerName: string,
  loserId: string,
  loserName: string,
  now: number = Date.now(),
  weight: number = 1,
): RankedResult | null {
  if (!winnerId || !loserId || winnerId === loserId) return null;
  const w8 = Math.max(0, Math.min(1, weight));
  rankedEnsureStmt.run({ playerId: winnerId, userName: winnerName, now });
  rankedEnsureStmt.run({ playerId: loserId, userName: loserName, now });
  const w = rankedRowStmt.get(winnerId) as RankedRow;
  const l = rankedRowStmt.get(loserId) as RankedRow;
  const expectedW = 1 / (1 + 10 ** ((l.rating - w.rating) / 400));
  const dW = Math.round(kFactor(w, l, now) * (1 - expectedW) * w8);
  const dL = Math.round(kFactor(l, w, now) * (0 - (1 - expectedW)) * w8);
  const newW = Math.max(100, w.rating + dW);
  const newL = Math.max(100, l.rating + dL);
  rankedUpdateStmt.run({
    playerId: winnerId,
    userName: winnerName,
    rating: newW,
    win: 1,
    loss: 0,
    streak: w.streak >= 0 ? w.streak + 1 : 1,
    back: Math.max(0, backGames(w, now) - 1),
    now,
  });
  rankedUpdateStmt.run({
    playerId: loserId,
    userName: loserName,
    rating: newL,
    win: 0,
    loss: 1,
    streak: l.streak <= 0 ? l.streak - 1 : -1,
    back: Math.max(0, backGames(l, now) - 1),
    now,
  });
  logEvent({
    event: 'ranked.match',
    actorId: winnerId,
    actorName: winnerName,
    targetId: loserId,
    detail: { winnerRating: newW, loserRating: newL, dW, dL, weight: w8, loser: loserName },
    now,
  });
  return {
    winner: { id: winnerId, userName: winnerName, rating: newW, delta: newW - w.rating, rank: rankAfter(w, newW), ...placementOf(w) },
    loser: { id: loserId, userName: loserName, rating: newL, delta: newL - l.rating, rank: rankAfter(l, newL), ...placementOf(l) },
  };
}

const rankedLeaderboardStmt = sqlite.prepare(
  `SELECT * FROM instagib_ranked WHERE games >= ${RANKED_PLACEMENT_GAMES} AND ${LISTED} ORDER BY rating DESC, wins DESC LIMIT ?`,
);
export type RankedLeaderEntry = {
  id: string;
  userName: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  streak: number;
  admin: boolean;
  verified: boolean;
};
export function getRankedLeaderboard(limit: number): RankedLeaderEntry[] {
  const n = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = rankedLeaderboardStmt.all(n) as RankedRow[];
  const base: RankedLeaderEntry[] = rows.map((r) => ({
    id: r.player_id,
    userName: r.user_name,
    rating: r.rating,
    games: r.games,
    wins: r.wins,
    losses: r.losses,
    streak: r.streak,
    admin: false,
    verified: false,
  }));
  if (base.length) {
    const ph = base.map(() => '?').join(',');
    const flags = sqlite
      .prepare(`SELECT id, is_admin, is_verified FROM instagib_users WHERE id IN (${ph})`)
      .all(...base.map((e) => e.id)) as { id: string; is_admin: number; is_verified: number }[];
    const byId = new Map(flags.map((f) => [f.id, f]));
    for (const e of base) {
      const f = byId.get(e.id);
      if (f) {
        e.admin = !!f.is_admin;
        e.verified = !!f.is_verified;
      }
    }
  }
  return base;
}

// Economy v3: tables + the one-time reset/onboarding migration (idempotent). Last, so
// every table/statement above exists first.
initEconomy({ logEvent, isAdmin: isAdminId });
settleMovedRoad();
sendReleaseLetter();
catchUpAchievements();
settleDueItems();
catchUpShelf();
firstWave();
