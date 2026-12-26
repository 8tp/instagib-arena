// "Report" on a player: one press, one of four reasons, no text. The server adds
// what it saw itself. A report changes nothing for anybody: it waits for a person
// (the staff page, server/admin-people.ts).
//
// The answer never says how the reported player stands, and the reported player
// never learns that there was a report, let alone from whom.

import { Router, type Request } from 'express';
import { REPORT_REASONS, type ReportAsk, type ReportReply } from '../src/game/moderation';
import type { CareerFacts, ChatLine, MatchFacts, MaybeSame, PersonView, Queue, ReportCase, ReportFacts, ReportView, SeenReason } from '../src/admin/people';
import { levelForXp } from '../src/game/progression';
import { netHash } from './addresses';
import { ownerId } from './auth';
import { findAccountByName, findUserById, getRankedProfile, logEvent } from './db';
import { pluck, q } from './economy';
import { GONE, nameOf } from './gone';
import { letterCame } from './letters';
import { actionsOn, isOffBoards, muted, suspended, type Staff } from './moderation';
import './moderation-tables';
import { insertMessage } from './rewards';
import { clientIp, RateLimiter } from './security';
import { sqlite } from './sqlite';

const DAY = 86_400_000;
export const REPORTS_A_DAY = 5;
export const REPORTS_A_DAY_GUEST = 3;
export const REPORTS_A_DAY_ADDRESS = 20; // a classroom shares one
const GUEST_WEIGHT = 0.5;
const markOf = (ip: string): string => (ip === 'unknown' ? '' : netHash(ip)); // '' never matches

// ── What the game server saw ─────────────────────────────────────────────────
export type Seen = {
  playerId: string; // '' = a guest who owns nothing yet
  name: string;
  bot: boolean;
  ip: string;
  match: Omit<MatchFacts, 'sameNet'> | null;
  said: ChatLine[]; // their last lines there
};
type Look = { byId: (connection: string) => Seen | null; byPlayer: (playerId: string, name: string) => ChatLine[] };
let look: Look = { byId: () => null, byPlayer: () => [] };
export const connectReports = (l: Look): void => { look = l; };

type StatsRow = { xp: number; games: number; kills: number; deaths: number; headshots: number; fired: number; hit: number };
export function careerOf(id: string): CareerFacts {
  const s = q(`SELECT total_xp AS xp, total_games AS games, total_kills AS kills, total_deaths AS deaths, headshots, shots_fired AS fired, shots_hit AS hit
                 FROM instagib_stats WHERE player_id = ?`).get(id) as StatsRow | undefined;
  return {
    level: levelForXp(s?.xp ?? 0), games: s?.games ?? 0, kills: s?.kills ?? 0, deaths: s?.deaths ?? 0, headshots: s?.headshots ?? 0,
    accuracy: s?.fired ? s.hit / s.fired : null,
    since: (pluck('SELECT created_at FROM instagib_users WHERE id = ?').get(id) as number | undefined) ?? 0,
  };
}

// ── Taking one in ────────────────────────────────────────────────────────────
const openFrom = (sql: string) => `SELECT 1 FROM instagib_reports WHERE closed_at = 0 AND ${sql} LIMIT 1`;
const since = (sql: string) => `SELECT COUNT(*) FROM instagib_reports WHERE ${sql} AND at > ?`;

export function takeReport(from: { id: string; guest: boolean; ip: string }, ask: Partial<Record<keyof ReportAsk, unknown>>, now = Date.now()): ReportReply {
  const reason = REPORT_REASONS.find((r) => r === ask.reason);
  const [connection, name] = [ask.id, ask.name].map((v) => (typeof v === 'string' && v.length <= 40 ? v.trim() : ''));
  if (!reason || (!connection && !name)) return { ok: false, error: 'bad_request' };
  const seen = connection ? look.byId(connection) : null;
  if (seen?.bot) return { ok: false, error: 'bot' };
  const account = seen ? (seen.playerId ? findUserById(seen.playerId) : undefined) : name ? findAccountByName(name.toLowerCase()) : undefined;
  if (!seen && (!account || account.isGuest)) return { ok: false, error: 'gone' };
  const target = { id: account?.id ?? '', name: account && !account.isGuest ? account.username : seen?.name ?? '', net: seen ? markOf(seen.ip) : '' };
  if (target.id && target.id === from.id) return { ok: false, error: 'self' };
  const net = markOf(from.ip);

  // One open report from the same person about the same person. They hear "Thanks" again.
  const about = target.id ? 'target_id = @target' : `target_id = '' AND target_net = @targetNet AND target_name = @targetName`;
  const by = from.id ? 'reporter_id = @from' : `reporter_id = '' AND reporter_net = @net`;
  if (q(openFrom(`${about} AND ${by}`)).get({ target: target.id, targetNet: target.net, targetName: target.name, from: from.id, net })) return { ok: true };

  const mine = (from.id ? pluck(since('reporter_id = ?')).get(from.id, now - DAY) : pluck(since(`reporter_id = '' AND reporter_net = ?`)).get(net, now - DAY)) as number;
  const here = net ? (pluck(since(`reporter_net <> '' AND reporter_net = ?`)).get(net, now - DAY) as number) : 0;
  if (mine >= (from.guest ? REPORTS_A_DAY_GUEST : REPORTS_A_DAY) || here >= REPORTS_A_DAY_ADDRESS) return { ok: false, error: 'limit' };

  const chat = reason === 'chat' ? (seen ? seen.said : look.byPlayer(target.id, target.name)).slice(-10) : [];
  const facts: ReportFacts = {
    ...(seen?.match && { match: { ...seen.match, sameNet: net !== '' && net === target.net } }),
    ...(target.id && { career: careerOf(target.id) }),
    ...(chat.length > 0 && { chat }),
  };
  q(`INSERT INTO instagib_reports (at, reporter_id, reporter_net, target_id, target_name, target_net, reason, weight, facts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(now, from.id, net, target.id, target.name, target.net, reason, from.guest ? GUEST_WEIGHT : 1, JSON.stringify(facts));
  return { ok: true };
}

// The server's own: a controller whose view turned like something else, several matches in
// a row (stick-check.ts). For a person to look at; nothing happens by itself. Once a month
// at most, whatever came of the last one.
const AGAIN = 30 * DAY;
export function oddStick(seen: Seen, now = Date.now()): boolean {
  const u = seen.playerId ? findUserById(seen.playerId) : undefined;
  if (!u || !seen.match) return false;
  if (q(`SELECT 1 FROM instagib_reports WHERE target_id = ? AND reason = 'stick' AND (closed_at = 0 OR at > ?) LIMIT 1`).get(u.id, now - AGAIN)) return false;
  const facts: ReportFacts = { match: { ...seen.match, sameNet: false, odd: true }, career: careerOf(u.id) };
  q(`INSERT INTO instagib_reports (at, target_id, target_name, reason, weight, facts) VALUES (?, ?, ?, 'stick', ?, ?)`).run(now, u.id, u.username, GUEST_WEIGHT, JSON.stringify(facts));
  return true;
}

const tries = new RateLimiter(60, 10 * 60_000);
const STATUS = { bad_request: 400, self: 400, bot: 400, gone: 404, limit: 429 } as const;
export const reportsRouter = Router();
reportsRouter.post('/report', (req: Request, res) => {
  const ip = clientIp(req);
  const id = ownerId(req);
  const r: ReportReply = tries.allow(ip) ? takeReport({ id, guest: !id || !!findUserById(id)?.isGuest, ip }, (req.body ?? {}) as object) : { ok: false, error: 'limit' };
  res.status(r.ok ? 200 : STATUS[r.error]).json(r);
});

// ── The queue ────────────────────────────────────────────────────────────────
type Row = {
  id: number; at: number; reporter_id: string; target_id: string; target_name: string; target_net: string; reason: SeenReason; weight: number; facts: string;
  closed_at: number; closed_by: string; outcome: '' | 'acted' | 'nothing'; thanks: number;
};
const madeBy = (id: string): { all: number; useful: number } => (id && id !== GONE
  ? (q(`SELECT COUNT(*) AS 'all', COALESCE(SUM(outcome = 'acted'), 0) AS useful FROM instagib_reports WHERE reporter_id = ?`).get(id) as { all: number; useful: number })
  : { all: 0, useful: 0 });
function view(r: Row): ReportView {
  const made = madeBy(r.reporter_id);
  return {
    id: r.id, at: r.at, reason: r.reason, weight: r.weight, facts: JSON.parse(r.facts) as ReportFacts,
    by: { id: r.reporter_id === GONE ? '' : r.reporter_id, name: r.reporter_id ? nameOf(r.reporter_id) : r.reason === 'stick' ? 'the server' : 'A guest', made: made.all, useful: made.useful },
    closedAt: r.closed_at, closedBy: r.closed_by && nameOf(r.closed_by), outcome: r.outcome,
  };
}
// Numbers only put the queue in order: how many said so, and an aim nobody has.
const striking = (r: ReportView): boolean => {
  const m = r.facts.match;
  return r.reason === 'cheating' && !!m && m.shots >= 20 && m.hits / m.shots >= 0.7;
};
function casesOf(rows: Row[], keyOf: (r: Row) => string): ReportCase[] {
  const cases = new Map<string, ReportCase>();
  for (const r of rows) {
    const key = keyOf(r);
    let c = cases.get(key);
    if (!c) {
      const u = r.target_id ? findUserById(r.target_id) : undefined;
      c = { key, player: { id: u ? r.target_id : '', name: u?.username ?? r.target_name, guest: u ? u.isGuest : true, gone: !!r.target_id && !u }, score: 0, last: 0, reports: [] };
      cases.set(key, c);
    }
    const v = view(r);
    c.reports.push(v);
    c.score += v.weight;
    c.last = Math.max(c.last, r.at);
  }
  for (const [key, c] of cases) {
    if (c.reports.some(striking)) c.score += 1;
    if (key.includes('guest:')) c.key = `guest${Math.min(...c.reports.map((r) => r.id))}`; // an address isn't for the page
  }
  return [...cases.values()];
}
const whoOf = (r: Row): string => (r.target_id ? r.target_id : `guest:${r.target_net}:${r.target_name}`);

export function openReports(): Queue {
  const rows = q('SELECT * FROM instagib_reports WHERE closed_at = 0 ORDER BY at DESC LIMIT 500').all() as Row[];
  const cases = casesOf(rows, whoOf).sort((a, b) => b.score - a.score || a.last - b.last); // the same weight: whoever waits longest
  return { cases, open: pluck('SELECT COUNT(*) FROM instagib_reports WHERE closed_at = 0').get() as number };
}
export function closedReports(limit = 100): ReportCase[] {
  const rows = q('SELECT * FROM instagib_reports WHERE closed_at > 0 ORDER BY closed_at DESC, at DESC LIMIT ?').all(limit) as Row[];
  return casesOf(rows, (r) => `${r.closed_at}:${whoOf(r)}`);
}

// What a player without an account wrote before this report was made.
export function saidIn(id: number): { target: string; lines: ChatLine[] } | null {
  const r = q('SELECT target_id, facts FROM instagib_reports WHERE id = ?').get(id) as Pick<Row, 'target_id' | 'facts'> | undefined;
  return r ? { target: r.target_id, lines: (JSON.parse(r.facts) as ReportFacts).chat ?? [] } : null;
}

// ── Closing ──────────────────────────────────────────────────────────────────
const THANKS = { kind: 'system', title: 'Thanks for your report', body: 'We looked at your report. Thank you.' } as const; // not what came of it
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x) && x > 0).slice(0, 500) : []);

export function closeReports(by: Staff, which: unknown, outcome: 'acted' | 'nothing', now = Date.now()): number {
  const rows = ids(which).flatMap((id) => (q('SELECT * FROM instagib_reports WHERE id = ? AND closed_at = 0').get(id) as Row | undefined) ?? []);
  if (rows.length === 0) return 0;
  const letters = new Map<string, number>(); // one each, however many reports
  sqlite.transaction(() => {
    for (const r of rows) {
      if (r.reporter_id && !letters.has(r.reporter_id) && findUserById(r.reporter_id)) letters.set(r.reporter_id, insertMessage(r.reporter_id, THANKS, now));
      q('UPDATE instagib_reports SET closed_at = ?, closed_by = ?, outcome = ?, thanks = ? WHERE id = ?').run(now, by.id, outcome, letters.get(r.reporter_id) ?? 0, r.id);
    }
  })();
  for (const id of letters.keys()) letterCame(id);
  for (const target of new Set(rows.map((r) => r.target_id))) {
    logEvent({ event: 'admin.report_close', actorId: by.id, actorName: by.name, targetId: target, detail: { outcome, reports: rows.filter((r) => r.target_id === target).map((r) => r.id) }, ip: by.ip, now });
  }
  return rows.length;
}
export function reopenReports(by: Staff, which: unknown, now = Date.now()): number {
  const rows = ids(which).flatMap((id) => (q('SELECT * FROM instagib_reports WHERE id = ? AND closed_at > 0').get(id) as Row | undefined) ?? []);
  if (rows.length === 0) return 0;
  sqlite.transaction(() => {
    for (const r of rows) {
      if (r.thanks) q('DELETE FROM instagib_inbox WHERE id = ? AND player_id = ? AND read_at = 0').run(r.thanks, r.reporter_id);
      q(`UPDATE instagib_reports SET closed_at = 0, closed_by = '', outcome = '', thanks = 0 WHERE id = ?`).run(r.id);
    }
  })();
  logEvent({ event: 'admin.report_reopen', actorId: by.id, actorName: by.name, targetId: rows[0].target_id, detail: { reports: rows.map((r) => r.id) }, ip: by.ip, now });
  return rows.length;
}

// ── One person ───────────────────────────────────────────────────────────────
type MatchDetail = { kills?: number; headshots?: number; shots?: number; landed?: number; accuracy?: number; durationMs?: number; partial?: boolean; called?: boolean; botsOnly?: boolean; offline?: boolean };
function recentOf(id: string): PersonView['recent'] {
  const rows = pluck(`SELECT detail FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND event = 'match' ORDER BY id DESC LIMIT 60`).all(id) as string[];
  const played = rows.flatMap((d) => { try { return [JSON.parse(d) as MatchDetail]; } catch { return []; } }).filter((d) => !d.offline && !d.botsOnly).slice(0, 30);
  if (played.length === 0) return null;
  const sum = (of: (d: MatchDetail) => number | undefined) => played.reduce((n, d) => n + (of(d) ?? 0), 0);
  const kills = sum((d) => d.kills), minutes = sum((d) => d.durationMs) / 60_000;
  const aimed = played.filter((d) => (d.shots ?? 0) > 0 && typeof d.accuracy === 'number');
  return {
    n: played.length, kills, perMinute: minutes > 0 ? kills / minutes : 0, headshots: sum((d) => d.headshots),
    accuracy: aimed.length ? aimed.reduce((n, d) => n + d.accuracy! * d.shots!, 0) / aimed.reduce((n, d) => n + d.shots!, 0) / 100 : null,
    left: played.filter((d) => d.partial && !d.called).length,
  };
}

// Who else has played from the same address. The log has addresses for 90 days; staff
// see only that it was the same, and how many accounts are behind it.
sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_audit_behind ON instagib_audit(ip, actor_id, ts) WHERE ip <> '' AND actor_id <> ''`);
const ADDRESSES = 20;
const SAME_SHOWN = 8;
export function maybeSame(id: string, now = Date.now()): MaybeSame[] {
  const recent = pluck(`SELECT ip FROM instagib_audit WHERE actor_id = ? AND actor_id <> '' AND ip NOT IN ('', 'unknown') ORDER BY id DESC LIMIT 400`).all(id) as string[];
  const found = new Map<string, { shared: number; behind: number; last: number }>();
  for (const ip of [...new Set(recent)].slice(0, ADDRESSES)) {
    const there = q(`SELECT actor_id AS id, MAX(ts) AS last FROM instagib_audit WHERE ip = ? AND ip <> '' AND actor_id <> '' GROUP BY actor_id`).all(ip) as { id: string; last: number }[];
    for (const t of there) {
      if (t.id === id || t.id === GONE) continue;
      const f = found.get(t.id) ?? { shared: 0, behind: Infinity, last: 0 };
      found.set(t.id, { shared: f.shared + 1, behind: Math.min(f.behind, there.length), last: Math.max(f.last, t.last) });
    }
  }
  return [...found].sort(([, a], [, b]) => a.behind - b.behind || b.shared - a.shared || b.last - a.last).flatMap(([other, f]) => {
    const u = findUserById(other);
    return u ? [{ id: other, name: u.username, since: pluck('SELECT created_at FROM instagib_users WHERE id = ?').get(other) as number, last: f.last, shared: f.shared, behind: f.behind, suspended: !!suspended(other, now), muted: !!muted(other, now) }] : [];
  }).slice(0, SAME_SHOWN);
}

export function person(key: string, now = Date.now()): PersonView | null {
  const u = findUserById(key) ?? findAccountByName(key.toLowerCase());
  if (!u) return null;
  const ranked = getRankedProfile(u.id);
  const untilOf = (r: { until: number } | null): number | null => (r ? r.until : null);
  const stop = suspended(u.id, now), quiet = muted(u.id, now);
  return {
    id: u.id, name: u.username, guest: u.isGuest, admin: u.isAdmin, verified: u.isVerified,
    career: careerOf(u.id),
    rating: ranked && { rating: ranked.rating, games: ranked.games },
    standing: { muted: untilOf(quiet), suspended: untilOf(stop), offBoards: isOffBoards(u.id) },
    recent: recentOf(u.id),
    actions: actionsOn(u.id, now),
    reports: (q('SELECT * FROM instagib_reports WHERE target_id = ? ORDER BY id DESC LIMIT 50').all(u.id) as Row[]).map(view),
    made: madeBy(u.id),
    maybe: maybeSame(u.id, now),
  };
}
