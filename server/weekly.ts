// The weekly challenge: the browser sends what the hands did (a tape), and the
// result is what comes out when it is played again here (run-worker.ts).
//
// Anybody may try. A guest's run is checked and kept but not listed; signing up
// turns the same row of instagib_users into an account, and the run is on the board.
//
// The best medal of a week pays credits once (economy-numbers.ts), a guest's when
// they sign up. Places pay nothing.
//
// What this stops: made-up scores, a faster gun or player, runs from other weeks,
// slow motion in the real game. What it can't stop: a program that aims. For that
// there is `late` and `parted` in the admin list, and hiding a run.

import { guardTimer } from './guard-timer';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { Router, type Request } from 'express';
import { TICK_HZ } from '../src/game/constants';
import { TAPE_BYTES } from '../src/game/training/tape';
import { TAPE_RULES, TURN, weekOf, weekStart, weeklyOf, type RaceBoard, type WeeklyBoard, type WeeklyPlace, type WeeklyRow } from '../src/game/training/weekly';
import { WEEKLY_MEDAL_CREDITS } from '../src/game/economy-numbers';
import { ownerId } from './auth';
import { findUserById, logEvent } from './db';
import { addCredits, dressRows } from './economy';
import { onClaimed } from './guests';
import { dropRecordings, lastRace, raceBoard, raceOf } from './race-weeks';
import { playAgain } from './run-queue';
import type { Checked } from './run-worker';
import { clientIp, RateLimiter } from './security';
import { isStopping } from './shutdown';
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_weekly_runs (
  player_id TEXT NOT NULL,
  week      INTEGER NOT NULL,           -- weekly.ts: Mondays since 1970
  points    INTEGER NOT NULL,           -- the order on the board, more is better
  score     REAL NOT NULL,
  medal     INTEGER NOT NULL,
  tries     INTEGER NOT NULL DEFAULT 1, -- runs sent, not runs played
  at        INTEGER NOT NULL,           -- when the best one arrived
  ticks     INTEGER NOT NULL,
  rules     INTEGER NOT NULL,
  tape      BLOB,                       -- gzip; gone when the week after is over (/privacy)
  late      INTEGER NOT NULL DEFAULT 0, -- ms it arrived later than it should have
  parted    INTEGER,                    -- the tick from which the browser saw another run
  hidden    INTEGER NOT NULL DEFAULT 0, -- by an admin, for the whole week
  paid      INTEGER NOT NULL DEFAULT 0, -- credits its medals have paid
  PRIMARY KEY (player_id, week)
);
CREATE INDEX IF NOT EXISTS idx_weekly_runs ON instagib_weekly_runs(week, points);
CREATE INDEX IF NOT EXISTS idx_weekly_tapes ON instagib_weekly_runs(week) WHERE tape IS NOT NULL;
`);

// ── the start ticket ────────────────────────────────────────────────────────
// Says when a try began, signed, so nothing has to be remembered. A run has to
// arrive when it can have been played: not before it is over, and soon after.
const EARLY_MS = 3_000; // a fast clock and a quick line
const GRACE_MS = 60_000; // "Saving…" on a bad line, or a release in between
const SLOW = 1.1; // up to here a slow computer; beyond, an admin sees it
const SLOW_MS = 8_000;

let key: Buffer | null = null;
function sign(what: string): Buffer {
  if (!key) {
    sqlite.prepare(`INSERT OR IGNORE INTO instagib_meta (k, v) VALUES ('weekly_key', ?)`).run(randomBytes(32).toString('hex'));
    key = Buffer.from((sqlite.prepare(`SELECT v FROM instagib_meta WHERE k = 'weekly_key'`).get() as { v: string }).v, 'hex');
  }
  return createHmac('sha256', key).update(what).digest();
}
export function ticketFor(week: number, now: number): string {
  const what = `${week}.${now}`;
  return `${what}.${sign(what).toString('base64url')}`;
}
export function readTicket(ticket: string): { week: number; at: number } | null {
  const [week, at, mac = '', more] = ticket.split('.');
  if (more !== undefined || !/^\d{1,6}$/.test(week) || !/^\d{1,15}$/.test(at ?? '')) return null;
  const given = Buffer.from(mac, 'base64url');
  const right = sign(`${week}.${at}`);
  return given.length === right.length && timingSafeEqual(given, right) ? { week: Number(week), at: Number(at) } : null;
}

// ── runs ────────────────────────────────────────────────────────────────────
type Row = { player_id: string; week: number; points: number; score: number; medal: number; tries: number; at: number; paid: number };
const bestOf = sqlite.prepare('SELECT * FROM instagib_weekly_runs WHERE player_id = ? AND week = ?');
const again = sqlite.prepare('UPDATE instagib_weekly_runs SET tries = tries + 1 WHERE player_id = ? AND week = ?');
const keep = sqlite.prepare(`
  INSERT INTO instagib_weekly_runs (player_id, week, points, score, medal, at, ticks, rules, tape, late, parted)
  VALUES (@id, @week, @points, @score, @medal, @at, @ticks, @rules, @tape, @late, @parted)
  ON CONFLICT(player_id, week) DO UPDATE SET points = @points, score = @score, medal = @medal, tries = tries + 1,
    at = @at, ticks = @ticks, rules = @rules, tape = @tape, late = @late, parted = @parted`);
const LISTED = `FROM instagib_weekly_runs r JOIN instagib_users u ON u.id = r.player_id AND u.is_guest = 0 AND u.off_boards = 0 WHERE r.week = @week AND r.hidden = 0`;
const list = sqlite.prepare(`SELECT r.player_id AS id, u.username AS name, r.score, r.medal, u.is_admin AS admin, u.is_verified AS verified ${LISTED} ORDER BY r.points DESC, r.at LIMIT @limit`);
const AHEAD = `${LISTED} AND r.player_id <> @id AND (r.points > @points OR (r.points = @points AND r.at < @at))`;
const ahead = sqlite.prepare(`SELECT COUNT(*) ${AHEAD}`).pluck();
const listed = sqlite.prepare(`SELECT COUNT(*) ${LISTED} AND r.player_id <> @id`).pluck();
const newest = sqlite.prepare('SELECT MAX(week) FROM instagib_weekly_runs WHERE week < ? AND hidden = 0').pluck();

export function standing(id: string, week: number): WeeklyPlace | null {
  const r = id ? (bestOf.get(id, week) as Row | undefined) : undefined;
  if (!r) return null;
  const of = { week, id, points: r.points, at: r.at };
  return { points: r.points, score: r.score, medal: r.medal, tries: r.tries, place: (ahead.get(of) as number) + 1, of: (listed.get({ week, id }) as number) + 1, guest: !!findUserById(id)?.isGuest };
}

// The top of the last finished week with anybody on its board: a statue in the Plaza.
const winner = sqlite.prepare(`SELECT r.week, r.player_id AS id, u.username AS name, r.score, r.medal, u.is_admin AS admin, u.is_verified AS verified ${LISTED.replace('r.week = @week', 'r.week < @week')} ORDER BY r.week DESC, r.points DESC, r.at LIMIT 1`);
export const lastWinner = (now = Date.now()): (WeeklyRow & { week: number }) | null => (winner.get({ week: weekOf(now) }) as (WeeklyRow & { week: number }) | undefined) ?? null;

// ── what the medals pay ─────────────────────────────────────────────────────
const owing = sqlite.prepare('SELECT week, medal, paid FROM instagib_weekly_runs WHERE player_id = ? AND hidden = 0 AND medal > 0');
const settled = sqlite.prepare('UPDATE instagib_weekly_runs SET paid = ? WHERE player_id = ? AND week = ?');
// Whatever an account's medals have not paid yet. Returns the credits.
export function payMedals(id: string): number {
  return sqlite.transaction((): number => {
    const who = findUserById(id);
    if (!who || who.isGuest) return 0;
    let sum = 0;
    for (const r of owing.all(id) as Row[]) {
      const credits = WEEKLY_MEDAL_CREDITS[r.medal] - r.paid;
      if (credits <= 0 || !addCredits(id, credits)) continue;
      settled.run(r.paid + credits, id, r.week);
      logEvent({ event: 'weekly.medal', actorId: id, actorName: who.username, detail: { week: r.week, medal: r.medal, credits } });
      sum += credits;
    }
    return sum;
  })();
}
onClaimed((id) => void payMedals(id));

// A crash between registration and the listener can leave a medal unpaid.
const due = sqlite.prepare(`SELECT DISTINCT r.player_id FROM instagib_weekly_runs r
  JOIN instagib_users u ON u.id = r.player_id
  WHERE r.hidden = 0 AND r.medal > 0 AND u.is_guest = 0
    AND r.paid < CASE r.medal ${WEEKLY_MEDAL_CREDITS.map((amount, medal) => `WHEN ${medal} THEN ${amount}`).join(' ')} END`);
for (const id of due.pluck().all() as string[]) payMedals(id);

// Null: the player was deleted while the run was being checked.
export const saveRun = sqlite.transaction((id: string, week: number, run: Checked, late: number, now: number): { best: boolean; paid: number } | null => {
  if (!findUserById(id)) return null;
  const old = bestOf.get(id, week) as Row | undefined;
  const best = !old || run.points > old.points;
  if (best) keep.run({ id, week, points: run.points, score: run.score, medal: run.medal, at: now, ticks: run.ticks, rules: TAPE_RULES, tape: Buffer.from(run.gz), late, parted: run.parted });
  else again.run(id, week);
  return { best, paid: payMedals(id) };
});

// Recordings of this week and the last are kept, no older ones.
const oldTapes = sqlite.prepare('UPDATE instagib_weekly_runs SET tape = NULL WHERE week < ? AND tape IS NOT NULL');
export function dropTapes(now = Date.now()): void {
  oldTapes.run(weekOf(now) - 1);
  dropRecordings(now);
}
dropTapes();
setInterval(guardTimer('delete tapes', dropTapes), 60 * 60_000).unref();

// ── the API ─────────────────────────────────────────────────────────────────
export const weeklyRouter = Router();

// A school can sit behind one address. The cap that protects the replay thread is
// the line itself (run-queue.ts).
const RUNS_MS = 5 * 60_000;
const runsOfOne = new RateLimiter(30, RUNS_MS);
const runsPerAddress = new RateLimiter(200, RUNS_MS);
const checking = new Set<string>(); // whose run is in line

// The week before this one that anybody entered. `race`: it was "First to 20"; the
// week the two changed over in has a board of each.
function olderThan(week: number): WeeklyBoard['older'] {
  const run = newest.get(week) as number | null;
  const race = lastRace(week);
  return run !== null && (race === null || run >= race) ? { week: run, race: false } : race !== null ? { week: race, race: true } : null;
}
const askedWeek = (req: Request, now: number): number | null => {
  const n = typeof req.query.week === 'string' ? Number(req.query.week) : now;
  return Number.isInteger(n) && n >= 0 && n <= now ? n : null;
};

// The board of this week, or with ?week=N of one that is over.
weeklyRouter.get('/weekly', (req: Request, res) => {
  const time = Date.now();
  const now = weekOf(time);
  const week = askedWeek(req, now);
  if (week === null) return void res.status(400).json({ error: 'week' });
  const id = ownerId(req);
  const w = weeklyOf(week);
  const board = list.all({ week, limit: 50 }) as WeeklyRow[];
  // On Home last week's best three stay until this week has three of its own.
  const older = olderThan(week);
  const last: WeeklyBoard['last'] = week === now && board.length < 3 && older && older.week >= week - 1
    ? older.race
      ? { week: older.week, id: 'race', top: raceBoard(older.week, 3).flatMap(({ id, name, ms }) => (ms === null ? [] : [{ id, name, score: ms / 1000 }])) }
      : { week: older.week, id: weeklyOf(older.week).id, top: list.all({ week: older.week, limit: 3 }) as WeeklyRow[] }
    : null;
  dressRows([...board, ...(last?.top ?? [])]);
  // What you did when this challenge was last on.
  const before = weeklyOf(week - TURN.length).id === w.id && id ? (bestOf.get(id, week - TURN.length) as Row | undefined)?.score ?? null : null;
  res.json({ now: time, week, id: w.id, rules: TAPE_RULES, ends: weekStart(week + 1), board, me: standing(id, week), before, last, older } satisfies WeeklyBoard);
});

// A finished week of "First to 20".
weeklyRouter.get('/weekly/race', (req: Request, res) => {
  const week = askedWeek(req, weekOf(Date.now()));
  if (week === null) return void res.status(400).json({ error: 'week' });
  const board = raceBoard(week, 50);
  const me = raceOf(week, ownerId(req));
  dressRows([...board, me]);
  res.json({ week, board, me, older: lastRace(week - 1) } satisfies RaceBoard);
});

weeklyRouter.post('/weekly/start', (req: Request, res) => {
  const now = Date.now();
  const week = weekOf(now);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.rules !== TAPE_RULES) res.status(409).json({ error: 'rules' });
  else if (body.week !== week) res.status(409).json({ error: 'week', week });
  else res.json({ ticket: ticketFor(week, now) });
});

// In the address, not a header: other sites the game runs on may send no header of ours.
const ticketOf = (req: Request): string => (typeof req.query.ticket === 'string' ? req.query.ticket : '');

weeklyRouter.post(
  '/weekly/run',
  (req, res, next) => {
    const id = ownerId(req);
    if (!id) res.status(401).json({ error: 'nobody' });
    else if (isStopping()) res.status(503).json({ error: 'stopping' });
    else if (!readTicket(ticketOf(req))) res.status(400).json({ error: 'ticket' });
    else if (checking.has(id) || !runsOfOne.allow(id) || !runsPerAddress.allow(clientIp(req))) res.status(429).json({ error: 'rate_limited' });
    else next();
  },
  express.raw({ type: 'application/octet-stream', limit: TAPE_BYTES, inflate: false }),
  async (req: Request, res) => {
    const now = Date.now();
    const id = ownerId(req);
    const { week, at } = readTicket(ticketOf(req))!;
    const tape = req.body as Buffer;
    if (!Buffer.isBuffer(tape) || tape.length < 5) return void res.status(400).json({ error: 'empty' });
    if (tape[0] !== TAPE_RULES) return void res.status(409).json({ error: 'rules' });
    // The ticket was fetched a second into the run.
    const length = (tape.readUInt32LE(1) / TICK_HZ - 1) * 1000;
    const took = now - at;
    if (took < length - EARLY_MS) return void res.status(400).json({ error: 'early' });
    if (took > length + GRACE_MS) return void res.status(400).json({ error: 'too_late' });
    if (checking.has(id)) return void res.status(429).json({ error: 'rate_limited' });
    const answer = playAgain(Uint8Array.from(tape), week);
    if (answer) checking.add(id);
    const run = (await answer?.finally(() => checking.delete(id))) ?? { bad: 'away' };
    if ('bad' in run && run.bad === 'away') {
      res.setHeader('Retry-After', '5');
      return void res.status(503).json({ error: 'busy' }); // the browser sends it again (src/weekly-run.ts)
    }
    if ('bad' in run) return void res.status(run.bad === 'broke' || run.bad === 'slow' ? 500 : 400).json({ error: 'bad_run', why: run.bad });
    if (run.parted !== null) console.warn(`[weekly] a browser and the replay parted at tick ${run.parted} of ${run.ticks}`);
    const saved = saveRun(id, week, run, Math.max(0, Math.round(took - length * SLOW - SLOW_MS)), now);
    if (!saved) return void res.status(401).json({ error: 'gone' });
    res.json({ week, run: { score: run.score, medal: run.medal }, ...saved, me: standing(id, week) });
  },
);

// ── for admins (server/admin.ts) ────────────────────────────────────────────
const all = sqlite.prepare(`
  SELECT r.player_id AS id, u.username AS name, u.is_guest AS guest, r.score, r.medal, r.tries, r.at, r.ticks, r.late, r.parted, r.hidden, r.paid
    FROM instagib_weekly_runs r JOIN instagib_users u ON u.id = r.player_id WHERE r.week = ? ORDER BY r.points DESC, r.at LIMIT 200`);
export const runsOf = (week: number): unknown[] => all.all(week);
const hide = sqlite.prepare('UPDATE instagib_weekly_runs SET hidden = ? WHERE player_id = ? AND week = ?');
export const hideRun = (id: string, week: number, hidden: boolean): boolean => hide.run(hidden ? 1 : 0, id, week).changes > 0;

const count = sqlite.prepare(`
  SELECT COUNT(*) AS players, COALESCE(SUM(u.is_guest), 0) AS guests, COALESCE(SUM(r.tries), 0) AS runs, COALESCE(SUM(r.hidden), 0) AS hidden, COALESCE(SUM(r.paid), 0) AS paid,
    COALESCE(SUM(r.medal = 1), 0) AS bronze, COALESCE(SUM(r.medal = 2), 0) AS silver, COALESCE(SUM(r.medal = 3), 0) AS gold, COALESCE(SUM(r.medal = 4), 0) AS star
    FROM instagib_weekly_runs r JOIN instagib_users u ON u.id = r.player_id WHERE r.week = ?`);
export type WeekStats = { week: number; id: string; players: number; guests: number; runs: number; hidden: number; paid: number; bronze: number; silver: number; gold: number; star: number };
export const weekStats = (week: number): WeekStats => ({ week, id: weeklyOf(week).id, ...(count.get(week) as Omit<WeekStats, 'week' | 'id'>) });
