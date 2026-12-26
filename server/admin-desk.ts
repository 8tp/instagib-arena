// What the staff page shows first: today, the queue, players, the log, the search.
// SQLite runs on the game's thread: every query here is short, long reads go a slice
// at a time (day-totals.ts), and an answer that takes some counting is kept a minute.

import { statfsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { PlayerList, PlayerSort } from '../src/game/staff-lists';
import type { Check, Day, Desk, Found, Here, Log, LogLine, MailStop, NameDoubt, PersonMore, PlayerLine, Players, Today, Totals } from '../src/admin/desk';
import type { ReportCase } from '../src/admin/people';
import { levelForXp } from '../src/game/progression';
import { TIERS } from '../src/game/items/types';
import { besides, countedSince, DAY, dayOf, daysBetween, haveDays, onlyKnown, Tally } from './day-totals';
import { listFeedback } from './db';
import { econState, equippedOf, pluck, q, tierOf, toWire, type ItemRow } from './economy';
import { nameOf } from './gone';
import { mail, mailMetrics } from './mail';
import { muted, suspended } from './moderation';
import { nameDoubt } from './profanity';
import { openReports } from './reports';
import { databasePath } from './sqlite';

// ── Kept for a minute ────────────────────────────────────────────────────────
const kept = new Map<string, { at: number; answer: Promise<unknown> }>();
export function keep<T>(key: string, make: () => T | Promise<T>, now = Date.now(), ms = 60_000): Promise<T> {
  const old = kept.get(key);
  if (old && now - old.at < ms) return old.answer as Promise<T>;
  if (kept.size > 200) kept.clear();
  const answer = Promise.resolve().then(make);
  kept.set(key, { at: now, answer });
  answer.catch(() => kept.delete(key));
  return answer;
}
export const forget = (key: string): void => { kept.delete(key); };

// ── Who is on ────────────────────────────────────────────────────────────────
export type LiveNow = { online: number; inMatch: number; rooms: number; bots?: number; loopLagMs: number; loopLagMaxMs: number };
let live: () => LiveNow = () => ({ online: 0, inMatch: 0, rooms: 0, loopLagMs: 0, loopLagMaxMs: 0 });
let whoIsHere: () => { here: Here[]; hidden: number } = () => ({ here: [], hidden: 0 });
export const liveNow = (): LiveNow => live();
export function connectDesk(from: { live: () => LiveNow; here: () => { here: Here[]; hidden: number } }): void {
  live = from.live;
  whoIsHere = from.here;
}

// ── Today ────────────────────────────────────────────────────────────────────
const HALF_HOUR = 30 * 60_000;
const DAYS_SHOWN = 14;
let running: { day: number; now: Tally; before: Tally } | null = null; // read on from where the last answer stopped

function mostOnline(from: number, to: number): (number | null)[] {
  const out: (number | null)[] = Array.from({ length: Math.round((to - from) / HALF_HOUR) }, () => null);
  const rows = q(`SELECT CAST((ts - @from) / ${HALF_HOUR} AS INTEGER) AS i, MAX(online) AS n FROM instagib_concurrency WHERE ts >= @from AND ts < @to GROUP BY i`).all({ from, to }) as { i: number; n: number }[];
  for (const r of rows) out[r.i] = r.n;
  return out;
}

const mb = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const ago = (ms: number): string => (ms < 90_000 ? 'a minute' : ms < 90 * 60_000 ? `${Math.round(ms / 60_000)} minutes` : ms < 36 * 3_600_000 ? `${Math.round(ms / 3_600_000)} hours` : `${Math.round(ms / DAY)} days`);

function checks(now: number, soFar: Totals, usual: (key: string) => number | null): Check[] {
  const l = live();
  const out: Check[] = [];
  const lag = l.loopLagMaxMs;
  out.push({ id: 'server', state: lag >= 250 ? 'bad' : lag >= 60 ? 'look' : 'good', what: lag >= 60 ? `The server was ${lag} ms late` : 'The server keeps time', more: `Longest wait in the last 30 seconds: ${lag} ms. Players feel it from about 60 ms.` });
  // More than twice a usual day; in the first days, with none to compare with, simply a lot.
  const unusual = (key: string, few: number, lot: number): string | null => {
    const n = soFar[key] ?? 0, before = usual(key);
    if (n <= few || n <= (before === null ? lot : 2 * before)) return null;
    return before === null ? 'No whole day to compare with yet.' : `A usual day has ${Math.round(before)}.`;
  };
  const slow = unusual('tech.slow', 5, 30);
  if (slow) out.push({ id: 'slow', state: 'look', what: `${soFar['tech.slow']} hitches today`, more: `Times the server was over 50 ms late. ${slow}` });
  const wrong = soFar['tech.errors'] ?? 0;
  if (wrong > 0) out.push({ id: 'errors', state: wrong > 10 ? 'bad' : 'look', what: `${wrong} server ${wrong === 1 ? 'error' : 'errors'} today`, more: 'Requests the server failed on. The words are in the server\'s own log.' });
  const crashes = unusual('tech.crash', 3, 10);
  if (crashes) out.push({ id: 'crashes', state: 'look', what: `${soFar['tech.crash']} browser errors today`, more: `${crashes} See Tech.` });

  const m = mailMetrics(1, now);
  const today = m.days.find((d) => d.date === new Date(now).toISOString().slice(0, 10));
  const lost = (today?.bounced ?? 0) + (today?.failed ?? 0);
  if (!m.on) out.push({ id: 'mail', state: 'bad', what: 'Password letters are off', more: `Not set on the server: ${mail.missing.join(', ')}.` });
  else if (m.today >= m.perDay) out.push({ id: 'mail', state: 'bad', what: 'No password letters left today', more: `${m.perDay} a day are allowed (EMAIL_PER_DAY). It starts again at midnight UTC.` });
  else out.push({ id: 'mail', state: lost ? 'look' : 'good', what: lost ? `${lost} password ${lost === 1 ? 'letter' : 'letters'} didn't arrive` : 'Password letters go out', more: `${m.today} of ${m.perDay} sent today.` });

  try {
    const disk = statfsSync(path.dirname(databasePath));
    const free = disk.bavail / disk.blocks;
    const little = disk.bavail * disk.bsize < 5e9; // a small part of a big disk is still a lot
    const size = statSync(databasePath).size;
    out.push({ id: 'disk', state: !little || free >= 0.15 ? 'good' : free < 0.05 ? 'bad' : 'look', what: little && free < 0.15 ? `Only ${Math.round(free * 100)}% of the disk is free` : 'There is room on the disk', more: `${mb(disk.bavail * disk.bsize)} free. The database is ${mb(size)}.` });
  } catch {
    /* no file (a test), or no way to ask */
  }
  const up = process.uptime() * 1000;
  if (up < 3_600_000) out.push({ id: 'start', state: 'good', what: `Started ${ago(up)} ago`, more: 'A new version, or it was restarted.' });
  return out;
}

const tallies = (day: number): { now: Tally; before: Tally } => {
  if (running?.day !== day) running = { day, now: new Tally(day * DAY), before: new Tally((day - 7) * DAY) };
  return running;
};
export async function soFarToday(now: number): Promise<Totals> {
  const day = dayOf(now);
  return { ...(await tallies(day).now.readTo(now)), ...(daysBetween(day, day + 1, true)[0]?.totals ?? {}), ...besides(day * DAY, now) };
}
export async function today(now = Date.now()): Promise<Today> {
  const day = dayOf(now);
  await haveDays(now, DAYS_SHOWN);
  const since = countedSince(now);
  const soFar = await soFarToday(now);
  const before = onlyKnown(day - 7, { ...(await tallies(day).before.readTo(now - 7 * DAY)), ...besides((day - 7) * DAY, now - 7 * DAY) }, since);
  const days: Day[] = daysBetween(day - DAYS_SHOWN, day).map((d) => ({ ...d, totals: d.totals && onlyKnown(d.day, d.totals, since) }));
  const usual = (key: string): number | null => {
    const known = days.flatMap((d) => (d.totals && d.day >= since ? [d.totals[key] ?? 0] : []));
    return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  };
  const to = Math.ceil(now / HALF_HOUR) * HALF_HOUR;
  const l = live(), who = whoIsHere();
  return {
    at: now,
    live: { online: l.online, inMatch: l.inMatch, rooms: l.rooms, bots: l.bots ?? 0, hidden: who.hidden },
    here: who.here,
    soFar, before, days,
    online: { from: to - DAY, step: HALF_HOUR, now: mostOnline(to - DAY, to), before: mostOnline(to - 8 * DAY, to - 7 * DAY) },
    checks: checks(now, soFar, usual),
  };
}

// ── The queue ────────────────────────────────────────────────────────────────
const NEW_NAMES = 30 * DAY;
function doubtful(now: number): NameDoubt[] {
  const fine = new Map((q(`SELECT target_id AS id, detail FROM instagib_audit WHERE event = 'admin.name_ok'`).all() as { id: string; detail: string }[]).map((r) => [r.id, (JSON.parse(r.detail) as { name?: string }).name]));
  const staff = (pluck('SELECT username_lower FROM instagib_users WHERE is_admin = 1').all() as string[]);
  const rows = q('SELECT id, username AS name, created_at AS since FROM instagib_users WHERE is_guest = 0 AND is_admin = 0 AND created_at >= ? ORDER BY created_at DESC LIMIT 3000').all(now - NEW_NAMES) as Omit<NameDoubt, 'why'>[];
  return rows.flatMap((r) => {
    const why = nameDoubt(r.name, staff);
    return why && fine.get(r.id) !== r.name ? [{ ...r, why }] : [];
  }).slice(0, 100);
}

const MAIL_DAYS = 7;
function stopped(now: number): MailStop[] {
  const seen = new Set((q(`SELECT detail FROM instagib_audit WHERE event = 'admin.mail_seen' AND ts >= ?`).all(now - (MAIL_DAYS + 1) * DAY) as { detail: string }[]).map((r) => { const d = JSON.parse(r.detail) as { day?: number; kind?: string; n?: number }; return `${d.day} ${d.kind} ${d.n}`; }));
  const rows = q(`SELECT ts / ${DAY} AS day, json_extract(detail, '$.kind') AS kind, COALESCE(SUM(json_extract(detail, '$.result') = 'bounced'), 0) AS refused,
                         COALESCE(SUM(json_extract(detail, '$.result') = 'failed'), 0) AS failed, COALESCE(SUM(json_extract(detail, '$.result') = 'sent'), 0) AS sent
                    FROM instagib_audit WHERE event = 'mail' AND ts >= ? GROUP BY day, kind ORDER BY day DESC`).all((dayOf(now) - MAIL_DAYS + 1) * DAY) as MailStop[];
  return rows.filter((r) => r.refused + r.failed > 0 && !seen.has(`${r.day} ${r.kind} ${r.refused + r.failed}`)); // more since then: it is there again
}

// A list of reports without what was written: that is only sent to who opens one
// (admin-people.ts), so the log can say who read it.
export const unsaid = (cases: ReportCase[]): ReportCase[] => cases.map((c) => ({
  ...c,
  reports: c.reports.map(({ facts: { chat, ...facts }, ...r }) => ({ ...r, facts, ...(chat?.length && { said: chat.length }) })),
}));

export async function desk(now = Date.now()): Promise<Desk> {
  const { cases } = openReports();
  const feedback = listFeedback({ status: 'open', limit: 200 }).map(({ ip: _, ...f }) => f);
  const names = await keep('names', () => doubtful(now), now);
  const letters = stopped(now);
  return { reports: unsaid(cases), feedback, names, mail: letters, waiting: cases.length + feedback.length + names.length + letters.length };
}

// ── Players ──────────────────────────────────────────────────────────────────
const SEEN = 'MAX(COALESCE(s.updated_at, 0), u.created_at)';
const SORT_BY: Record<PlayerSort, string> = {
  seen: SEEN,
  new: 'u.created_at',
  level: 'COALESCE(s.total_xp, 0)',
  games: 'COALESCE(s.total_games, 0)',
  kd: 'CASE WHEN COALESCE(s.total_games, 0) >= 5 THEN CAST(s.total_kills AS REAL) / MAX(1, s.total_deaths) ELSE -1 END',
  accuracy: 'CASE WHEN COALESCE(s.shots_fired, 0) >= 100 THEN CAST(s.shots_hit AS REAL) / s.shots_fired ELSE -1 END',
  coins: 'COALESCE(s.credits, 0)',
  rating: 'COALESCE((SELECT rating FROM instagib_ranked r WHERE r.player_id = u.id), 0)',
  reports: '(SELECT COUNT(*) FROM instagib_reports r WHERE r.target_id = u.id AND r.closed_at = 0)',
};
const IN_FORCE = `kind IN ('mute', 'suspend') AND undone_at = 0 AND (until = 0 OR until > @now)`;
const LISTS: Record<PlayerList, string> = {
  all: 'u.is_guest = 0',
  new: 'u.is_guest = 0 AND u.created_at >= @week',
  reported: `u.id IN (SELECT target_id FROM instagib_reports WHERE target_id <> '')`,
  stopped: `(u.off_boards = 1 OR u.id IN (SELECT player_id FROM instagib_staff_actions WHERE ${IN_FORCE}))`,
  staff: 'u.is_admin = 1',
  guests: 'u.is_guest = 1',
};
const LIKE = (text: string): string => `%${text.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
export const PLAYERS_PER_PAGE = 60;

const LINE = `u.id, u.username AS name, u.is_guest AS guest, u.is_admin AS admin, u.is_verified AS verified, u.created_at AS made, u.off_boards AS offBoards, ${SEEN} AS seen,
  COALESCE(s.total_xp, 0) AS xp, COALESCE(s.total_games, 0) AS games, COALESCE(s.total_kills, 0) AS kills, COALESCE(s.total_deaths, 0) AS deaths,
  COALESCE(s.shots_fired, 0) AS fired, COALESCE(s.shots_hit, 0) AS hit, COALESCE(s.credits, 0) AS coins`;
type LineRow = Record<'id' | 'name', string> & Record<'guest' | 'admin' | 'verified' | 'made' | 'offBoards' | 'seen' | 'xp' | 'games' | 'kills' | 'deaths' | 'fired' | 'hit' | 'coins', number>;
function line(id: string, now: number): PlayerLine {
  const r = q(`SELECT ${LINE} FROM instagib_users u LEFT JOIN instagib_stats s ON s.player_id = u.id WHERE u.id = ?`).get(id) as LineRow;
  return {
    id: r.id, name: r.name, guest: !!r.guest, admin: !!r.admin, verified: !!r.verified, made: r.made, seen: r.seen, level: levelForXp(r.xp), games: r.games, kills: r.kills, deaths: r.deaths,
    accuracy: r.fired ? r.hit / r.fired : null, coins: r.coins,
    rating: (pluck('SELECT rating FROM instagib_ranked WHERE player_id = ? AND games > 0').get(id) as number | undefined) ?? null,
    reports: pluck('SELECT COUNT(*) FROM instagib_reports WHERE target_id = ? AND closed_at = 0').get(id) as number,
    muted: !!muted(id, now) && !suspended(id, now), suspended: !!suspended(id, now), offBoards: !!r.offBoards,
  };
}
export function players(ask: { list: PlayerList; sort: PlayerSort; q: string; from: number }, now = Date.now()): Players {
  const like = LIKE(ask.q.trim().slice(0, 40));
  const where = `${LISTS[ask.list]}${ask.q.trim() ? ` AND lower(u.username) LIKE @like ESCAPE '\\'` : ''}`;
  const all = { now, week: now - 7 * DAY, like };
  const bind = Object.fromEntries(Object.entries(all).filter(([k]) => where.includes(`@${k}`)));
  // The order first, over short rows; the rest only for the ones that are shown.
  const ids = pluck(`SELECT u.id FROM instagib_users u LEFT JOIN instagib_stats s ON s.player_id = u.id WHERE ${where} ORDER BY ${SORT_BY[ask.sort]} DESC, u.id LIMIT @n OFFSET @from`)
    .all({ ...bind, n: PLAYERS_PER_PAGE, from: ask.from }) as string[];
  const n = pluck(`SELECT COUNT(*) FROM instagib_users u WHERE ${where}`);
  return { players: ids.map((id) => line(id, now)), all: (Object.keys(bind).length ? n.get(bind) : n.get()) as number };
}

// ── The rest about one ───────────────────────────────────────────────────────
const MATCHES = 25;
const LOG_OF_ONE = 60;
type MatchDetail = { mode?: string; offline?: boolean; won?: boolean; kills?: number; deaths?: number; accuracy?: number; headshots?: number; durationMs?: number; partial?: boolean; called?: boolean; botsOnly?: boolean };
export function moreAbout(id: string): PersonMore {
  const s = econState(id);
  const items = q(`SELECT * FROM instagib_items WHERE owner_id = ? AND state IN ('owned', 'listed')`).all(id) as ItemRow[];
  const rank = (r: ItemRow): number => TIERS.indexOf(tierOf(r)) * 10 + (JSON.parse(r.quality) as string[]).length;
  const matches = q(`SELECT id, ts, detail FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND event = 'match' ORDER BY id DESC LIMIT ${MATCHES}`).all(id) as { id: number; ts: number; detail: string }[];
  return {
    coins: s.credits, rolls: s.freeRolls,
    seen: (pluck('SELECT updated_at FROM instagib_stats WHERE player_id = ?').get(id) as number | undefined) ?? 0,
    hasMail: !!pluck(`SELECT email IS NOT NULL AND email <> '' FROM instagib_users WHERE id = ?`).get(id),
    wavedash: !!q('SELECT 1 FROM instagib_wavedash_accounts WHERE user_id = ?').get(id),
    friends: pluck(`SELECT COUNT(*) FROM instagib_friends WHERE player_id = ? AND state = 'friend'`).get(id) as number,
    look: Object.entries(equippedOf(id)).flatMap(([slot, uid]) => {
      const def = uid.startsWith('def:') ? uid.slice(4) : items.find((i) => i.uid === uid)?.def;
      return def ? [{ slot, def }] : [];
    }),
    items: {
      n: items.length, listed: items.filter((i) => i.state === 'listed').length,
      best: items.sort((a, b) => rank(b) - rank(a)).slice(0, 8).map(toWire),
    },
    matches: matches.map((m) => {
      let d: MatchDetail = {};
      try { d = JSON.parse(m.detail) as MatchDetail; } catch { /* cut off */ }
      return { id: m.id, at: m.ts, mode: d.mode ?? '', offline: !!d.offline, won: !!d.won, kills: d.kills ?? 0, deaths: d.deaths ?? 0, accuracy: d.accuracy ?? 0, headshots: d.headshots ?? 0, ms: d.durationMs ?? null, left: !!d.partial && !d.called, bots: !!d.botsOnly };
    }),
    weekly: (q('SELECT week, score, medal, tries, hidden FROM instagib_weekly_runs WHERE player_id = ? ORDER BY week DESC LIMIT 6').all(id) as { week: number; score: number; medal: number; tries: number; hidden: number }[]).map((w) => ({ ...w, hidden: !!w.hidden })),
    letters: (q('SELECT id, created_at AS at, title, kind, read_at AS read FROM instagib_inbox WHERE player_id = ? ORDER BY id DESC LIMIT 12').all(id) as { id: number; at: number; title: string; kind: string; read: number }[]).map((l) => ({ ...l, read: !!l.read })),
    log: aboutOne(id),
  };
}

type AuditRow = { id: number; ts: number; event: string; actor_id: string; actor_name: string; target_id: string; detail: string };
// `target_id` is an item, a code or a number then, and no player.
const ABOUT_A_THING = /^(admin\.(code_|letter_stop$|event|feedback_)|case\.open$|item\.buy$|market\.(un)?list$|code\.redeem$|feedback\.|letter\.)/;
function toLine(r: AuditRow): LogLine {
  let detail: Record<string, unknown> = {};
  try { detail = JSON.parse(r.detail) as Record<string, unknown>; } catch { /* cut off */ }
  const thing = ABOUT_A_THING.test(r.event);
  if (thing) detail[/code[_.]/.test(r.event) ? 'code' : 'id'] = r.target_id;
  const to = r.target_id && r.target_id !== '*' && !thing ? { id: r.target_id, name: nameOf(r.target_id) } : null;
  return { id: r.id, at: r.ts, event: r.event, by: { id: r.actor_id, name: r.actor_name || nameOf(r.actor_id) }, to, detail };
}
// Theirs and what was done to them, without the hundreds of matches and menus.
function aboutOne(id: string): LogLine[] {
  const quiet = `event NOT IN ('match', 'funnel', 'request', 'admin.look')`;
  const rows = (['actor_id', 'target_id'] as const).flatMap((col) =>
    q(`SELECT id, ts, event, actor_id, actor_name, target_id, detail FROM (SELECT * FROM instagib_audit WHERE ${col} = ? AND ${col} <> '' ORDER BY id DESC LIMIT 1000) WHERE ${quiet} ORDER BY id DESC LIMIT ${LOG_OF_ONE}`).all(id) as AuditRow[]);
  return [...new Map(rows.map((r) => [r.id, r])).values()].sort((a, b) => b.id - a.id).slice(0, LOG_OF_ONE).map(toLine);
}

// ── What staff did ───────────────────────────────────────────────────────────
const STAFF = `event >= 'admin.' AND event < 'admin/'`;
const LOG_PAGE = 100;
export function staffLog(ask: { by: string; kind: string; before: number }): Log {
  const one = ask.kind && ask.kind !== 'all';
  const where = [STAFF, ask.by && 'actor_id = @by', one ? 'event = @kind' : !ask.kind && `event <> 'admin.look'`, ask.before && 'id < @before'].filter(Boolean).join(' AND ');
  const bind = { ...(ask.by && { by: ask.by }), ...(one && { kind: `admin.${ask.kind}` }), ...(ask.before && { before: ask.before }), n: LOG_PAGE + 1 };
  const rows = q(`SELECT id, ts, event, actor_id, actor_name, target_id, detail FROM instagib_audit WHERE ${where} ORDER BY id DESC LIMIT @n`).all(bind) as AuditRow[];
  const who = pluck(`SELECT DISTINCT actor_id FROM instagib_audit WHERE ${STAFF} AND actor_id <> ''`).all() as string[];
  return {
    lines: rows.slice(0, LOG_PAGE).map(toLine), more: rows.length > LOG_PAGE,
    staff: who.map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name)),
    kinds: (pluck(`SELECT DISTINCT event FROM instagib_audit WHERE ${STAFF}`).all() as string[]).map((e) => e.slice(6)).sort(),
  };
}

// ── The search ───────────────────────────────────────────────────────────────
export function find(text: string): Found {
  const t = text.trim().slice(0, 40);
  if (!t) return { players: [], codes: [], feedback: [] };
  const like = LIKE(t);
  const ids = pluck(`SELECT id FROM instagib_users WHERE (is_guest = 0 AND username_lower LIKE @like ESCAPE '\\') OR id = @id
                      ORDER BY username_lower = @low DESC, instr(username_lower, @low) = 1 DESC, length(username_lower), username_lower LIMIT 8`).all({ like, id: t, low: t.toLowerCase() }) as string[];
  const codes = q(`SELECT code, note FROM instagib_codes WHERE lower(code) LIKE @like ESCAPE '\\' OR lower(note) LIKE @like ESCAPE '\\' ORDER BY created_at DESC LIMIT 4`).all({ like }) as Found['codes'];
  const feedback = q(`SELECT id, title, player_name AS name FROM (SELECT id, title, body, player_name FROM instagib_feedback ORDER BY id DESC LIMIT 2000) WHERE lower(title) LIKE @like ESCAPE '\\' OR lower(body) LIKE @like ESCAPE '\\' LIMIT 5`).all({ like }) as Found['feedback'];
  return { players: ids.map((id) => { const l = line(id, Date.now()); return { id, name: l.name, guest: l.guest, level: l.level, seen: l.seen }; }), codes, feedback };
}
