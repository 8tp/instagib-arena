import { clientIp } from './security';
// Admin / moderation + metrics API. Mounted at /api/admin. Two ways to authorize:
//   1) a logged-in session whose account has is_admin = 1 (designate admins via
//      the ADMIN_USERNAMES env var — see server/auth.ts). The browser dashboard /
//      mod-tool path; can do everything.
//   2) a bearer token equal to the ADMIN_API_TOKEN env var (Authorization: Bearer
//      <token>, or an X-Admin-Token header). The headless/script/agent path for
//      pulling metrics + traffic. READ-ONLY: state-changing routes (verify/grant)
//      reject token auth and require a real session, so a leaked read token can
//      never mutate accounts. If ADMIN_API_TOKEN is unset, token auth is disabled
//      entirely (session-only). All mutations are audit-logged.

import { timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { accountId } from './auth';
import {
  FEEDBACK_STATUSES,
  feedbackCounts,
  feedbackTypeCounts,
  findAccountByName,
  findUserById,
  getAuditLog,
  getMetricsOverview,
  getMetricsTimeseries,
  getPlayersTable,
  getRecentMatches,
  getRetention,
  listFeedback,
  logEvent,
  setAdmin,
  setFeedbackStatus,
  setVerified,
  type AccountInfo,
  type FeedbackStatus,
} from './db';
import { economyPace } from './economy-pace';
import { peopleRoutes } from './admin-people';
import { adminGrant, adminInventory, adminMint, adminRevoke, itemHistory } from './economy';
import { TOKEN_ACTOR } from './gone';
import { staffTable } from './casino-book';
import { whereOpen } from './where-open';
import { addLetterRoutes } from './letters-routes';
import { addEventRoutes } from './events-routes';
import { oneSidedPairs } from './ranked-pairs';
import { adminCodeRedemptions, adminCreateCode, adminListCodes, adminSetCodeActive, prepareBundle } from './rewards';
import {
  getConcurrency,
  getEconomyMetrics,
  getEngagementMetrics,
  getFunnel,
  getWeeklyCohorts,
  playerCard,
  recentMatchesByTime,
  searchPlayers,
  startConcurrencySampler,
} from './admin-metrics';
import { mailMetrics } from './mail';
import { flushWrites } from './write-buffer';
import { hideRun, runsOf, weekStats } from './weekly';
import { weekOf } from '../src/game/training/weekly';

export const adminRouter = Router();

type AdminVia = 'session' | 'token';
type AdminRequest = Request & { admin: AccountInfo; adminVia: AdminVia };

// Live concurrency source. The WS layer owns the real counts; index.ts injects
// them via setLiveCountsSource after attaching the socket. Default zeros so the
// report is well-formed even before the socket attaches.
type LiveCounts = {
  online: number;
  inMatch: number;
  rooms: number;
  loopLagMs: number;
  loopLagMaxMs: number;
};
let liveSource: () => LiveCounts = () => ({
  online: 0,
  inMatch: 0,
  rooms: 0,
  loopLagMs: 0,
  loopLagMaxMs: 0,
});
export function setLiveCountsSource(fn: () => LiveCounts): void {
  liveSource = fn;
  startConcurrencySampler(fn); // once-a-minute ring for the concurrency chart
}

const API_TOKEN = process.env.ADMIN_API_TOKEN || '';
export const adminApiTokenEnabled = API_TOKEN.length > 0;

// Constant-time check of the request's bearer/header token against ADMIN_API_TOKEN.
// Disabled (always false) when no token is configured.
function tokenOk(req: Request): boolean {
  if (!API_TOKEN) return false;
  const auth = req.get('authorization') ?? '';
  const bearer = auth.slice(0, 7).toLowerCase() === 'bearer ';
  const provided = (bearer ? auth.slice(7) : req.get('x-admin-token') ?? '').trim();
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(API_TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Synthetic identity for a token caller (never used to mutate — denyToken blocks
// that — so it never lands in an audit row).
const TOKEN_ADMIN: AccountInfo = { id: TOKEN_ACTOR, username: TOKEN_ACTOR, isAdmin: true, isVerified: false, isGuest: false };

// The current request's admin account, or null if the caller isn't an admin.
function currentAdmin(req: Request): AccountInfo | null {
  const id = accountId(req);
  if (!id) return null;
  const u = findUserById(id);
  return u?.isAdmin ? u : null;
}

const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  const admin = currentAdmin(req);
  if (admin) {
    (req as AdminRequest).admin = admin;
    (req as AdminRequest).adminVia = 'session';
    next();
    return;
  }
  if (tokenOk(req) && ['GET', 'HEAD'].includes(req.method) && req.path.startsWith('/metrics/')) {
    (req as AdminRequest).admin = TOKEN_ADMIN;
    (req as AdminRequest).adminVia = 'token';
    next();
    return;
  }
  res.status(404).json({ error: 'not_found' }); // as for an address that isn't there (index.ts)
};
adminRouter.use(requireAdmin);
// Telemetry rows wait in memory while matches run; the dashboard sees them all.
adminRouter.use((_req, _res, next) => {
  flushWrites();
  next();
});

// Guard for state-changing routes: a read-only API token may not mutate — only a
// real logged-in admin session can. Returns true (and responds 403) when blocked.
function denyToken(req: Request, res: Response): boolean {
  if ((req as AdminRequest).adminVia === 'token') {
    res.status(403).json({ error: 'session_required' });
    return true;
  }
  return false;
}

const cleanUsername = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const intParam = (v: unknown, fallback: number): number => {
  const n = typeof v === 'string' ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

// Reports and what is done about them.
peopleRoutes(adminRouter, (req) => {
  const { admin } = req as AdminRequest;
  return { id: admin.id, name: admin.username, ip: clientIp(req) };
});

// Set/clear a player's verified blue-check (Krunker-style), by username.
adminRouter.post('/verify', (req, res) => {
  if (denyToken(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const target = findAccountByName(cleanUsername(body.username).toLowerCase());
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const value = body.verified !== false; // default true
  setVerified(target.id, value);
  const admin = (req as AdminRequest).admin;
  logEvent({
    event: value ? 'admin.verify' : 'admin.unverify',
    actorId: admin.id,
    actorName: admin.username,
    targetId: target.id,
    detail: { username: target.username },
    ip: clientIp(req),
  });
  res.json({ ok: true, username: target.username, verified: value });
});

// Promote/demote an admin, by username. (A body carrying `credits` / `rolls`
// is the economy grant instead — see grantEconomy below.)
adminRouter.post('/grant', (req, res) => {
  if (denyToken(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.credits != null || body.rolls != null) {
    grantEconomy(req, res);
    return;
  }
  const target = findAccountByName(cleanUsername(body.username).toLowerCase());
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const value = body.admin !== false; // default true
  setAdmin(target.id, value);
  const admin = (req as AdminRequest).admin;
  logEvent({
    event: value ? 'admin.grant' : 'admin.revoke',
    actorId: admin.id,
    actorName: admin.username,
    targetId: target.id,
    detail: { username: target.username },
    ip: clientIp(req),
  });
  res.json({ ok: true, username: target.username, admin: value });
});

// ── Economy (docs/economy.md §7) ─────────────────────────────────────────────
// Resolve `player` (username, case-insensitive; or an account id) to an account.
function resolvePlayer(v: unknown): AccountInfo | undefined {
  const s = cleanUsername(v);
  if (!s) return undefined;
  return findAccountByName(s.toLowerCase()) ?? findUserById(s);
}

// Grant (or take, with negatives) credits / free rolls. Session-only, audit-logged.
function grantEconomy(req: Request, res: Response): void {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const target = resolvePlayer(body.player ?? body.username);
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const admin = (req as AdminRequest).admin;
  const r = adminGrant(admin.id, target.id, Number(body.credits) || 0, Number(body.rolls) || 0);
  res.status(r.ok ? 200 : 400).json(r.ok ? { ...r, username: target.username } : r);
}
adminRouter.post('/economy/grant', (req, res) => {
  if (denyToken(req, res)) return;
  grantEconomy(req, res);
});

// Mint any def (optionally a custom one-off: customName / customDesc / tint /
// effect / tier incl. unobtainable, bound or not) into a player's inventory.
adminRouter.post('/items/mint', (req, res) => {
  if (denyToken(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const target = resolvePlayer(body.player);
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const admin = (req as AdminRequest).admin;
  const r = adminMint(admin.id, {
    player: target.id,
    def: cleanUsername(body.def),
    quality: body.quality,
    attrs: body.attrs,
    tier: body.tier,
    bound: body.bound,
    count: body.count,
  });
  res.status(r.ok ? 200 : 400).json(r);
});

// ── Redeem codes ─────────────────────────────────────────────────────────────
adminRouter.get('/codes', (_req, res) => {
  res.json({ codes: adminListCodes() });
});
adminRouter.get('/codes/:code/redemptions', (req, res) => {
  res.json({ redemptions: adminCodeRedemptions(req.params.code) });
});
adminRouter.post('/codes', (req, res) => {
  if (denyToken(req, res)) return;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const r = adminCreateCode((req as AdminRequest).admin.id, { code: b.code, reward: b.reward, maxUses: b.maxUses, expiresAt: b.expiresAt, minLevel: b.minLevel, note: b.note });
  res.status(r.ok ? 200 : 400).json(r);
});
adminRouter.post('/codes/:code/active', (req, res) => {
  if (denyToken(req, res)) return;
  const r = adminSetCodeActive((req as unknown as AdminRequest).admin.id, String(req.params.code), ((req.body ?? {}) as Record<string, unknown>).active);
  res.status(r.ok ? 200 : r.error === 'not_found' ? 404 : 400).json(r);
});
// Validate a reward bundle without saving (the GUI's live check).
adminRouter.post('/rewards/validate', (req, res) => {
  const r = prepareBundle(((req.body ?? {}) as Record<string, unknown>).reward);
  res.status(r.ok ? 200 : 400).json(r.ok ? { ok: true } : r);
});

addLetterRoutes(adminRouter, { denyToken, resolvePlayer, adminId: (req) => (req as AdminRequest).admin.id });
addEventRoutes(adminRouter, { denyToken, adminId: (req) => (req as AdminRequest).admin.id });

adminRouter.post('/items/revoke', (req, res) => {
  if (denyToken(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const admin = (req as AdminRequest).admin;
  const r = adminRevoke(admin.id, cleanUsername(body.uid), typeof body.reason === 'string' ? body.reason : '');
  res.status(r.ok ? 200 : r.error === 'not_found' ? 404 : 400).json(r);
});

adminRouter.get('/items/:uid/history', (req, res) => {
  const h = itemHistory(String(req.params.uid));
  if (!h) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json(h);
});

adminRouter.get('/inventory/:player', (req, res) => {
  const target = resolvePlayer(req.params.player);
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ player: target.username, id: target.id, ...adminInventory(target.id, req.query.all === '1') });
});

// Player combobox typeahead: accounts by name (exact → prefix → substring,
// most recently seen first); an empty ?q= lists recently seen accounts.
// Session-only (not under /metrics/), read-only.
adminRouter.get('/players/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json({ players: searchPlayers(q, intParam(req.query.limit, 20)) });
});

// One account's summary card (by username or id) — the "who did I pick" card.
adminRouter.get('/players/:player/card', (req, res) => {
  const card = playerCard(String(req.params.player));
  if (!card) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ player: card });
});

// Look up a player's current flags so the admin UI can show/toggle state.
adminRouter.get('/lookup', (req, res) => {
  const target = findAccountByName(cleanUsername(req.query.username).toLowerCase());
  if (!target) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ username: target.username, admin: target.isAdmin, verified: target.isVerified });
});

// Update a player feedback row's moderation status (open → ack → resolved /
// spam). Session-only: a read-only token may not mutate. Audit-logged.
adminRouter.post('/feedback/:id/status', (req, res) => {
  if (denyToken(req, res)) return;
  const id = parseInt(req.params.id, 10);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const status = typeof body.status === 'string' ? body.status : '';
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'bad_id' });
    return;
  }
  if (!(FEEDBACK_STATUSES as readonly string[]).includes(status)) {
    res.status(400).json({ error: 'bad_status' });
    return;
  }
  if (!setFeedbackStatus(id, status as FeedbackStatus)) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const admin = (req as unknown as AdminRequest).admin;
  logEvent({
    event: 'admin.feedback_status',
    actorId: admin.id,
    actorName: admin.username,
    targetId: String(id),
    detail: { status },
    ip: clientIp(req),
  });
  res.json({ ok: true, id, status });
});

// Recent audit events for moderation review / the future metrics dashboard.
// Optional ?event= filter and ?limit= (clamped server-side).
adminRouter.get('/audit', (req, res) => {
  const rawLimit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 100;
  const event =
    typeof req.query.event === 'string' && req.query.event ? req.query.event : undefined;
  res.json({ events: getAuditLog(Number.isFinite(rawLimit) ? rawLimit : 100, event) });
});

// ── Metrics dashboard (read-only aggregates) ─────────────────────────────────
// All gated by requireAdmin (router-level). The dashboard at /admin renders these.

// Headline KPIs + 24h/7d/30d activity windows + live concurrency.
adminRouter.get('/metrics/overview', (_req, res) => {
  res.json({ overview: getMetricsOverview() });
});

// Dense daily series (matches / logins / registrations / active players).
adminRouter.get('/metrics/timeseries', (req, res) => {
  res.json({ series: getMetricsTimeseries(intParam(req.query.days, 30)) });
});

// D1/D7 cohort retention by registration day.
adminRouter.get('/metrics/retention', (req, res) => {
  res.json({ cohorts: getRetention(intParam(req.query.days, 14)) });
});

// Recent recorded matches, keyset-paginated by audit id (?before=<lastId>).
adminRouter.get('/metrics/matches', (req, res) => {
  const before = intParam(req.query.before, 0);
  res.json({ matches: getRecentMatches(intParam(req.query.limit, 50), before > 0 ? before : undefined) });
});

// Searchable player table (?sort=kills|games|level|accuracy|xp|recent &q=&limit=).
adminRouter.get('/metrics/players', (req, res) => {
  const sort = typeof req.query.sort === 'string' ? req.query.sort : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ players: getPlayersTable({ sort, q, limit: intParam(req.query.limit, 100) }) });
});

// Recent matches newest-first by match time (?before=<ts>:<id> keyset). The
// dashboard's Matches tab; /metrics/matches stays id-ordered for the report.
adminRouter.get('/metrics/matches-by-time', (req, res) => {
  const [ts, id] = (typeof req.query.before === 'string' ? req.query.before : '').split(':').map(Number);
  const before = Number.isFinite(ts) && Number.isFinite(id) && ts > 0 ? { ts, id } : undefined;
  res.json({ matches: recentMatchesByTime(intParam(req.query.limit, 100), before) });
});

// Economy health: faucets vs sinks per day, case opens by case, market + trades,
// mint mix by origin / tier, what's held now (?days=7..90, prev-period totals).
adminRouter.get('/metrics/economy', (req, res) => {
  const days = Math.max(7, Math.min(90, intParam(req.query.days, 30)));
  res.json({ economy: { ...getEconomyMetrics(days), pace: economyPace(days) } });
});

// Engagement: DAU/WAU/MAU, matches by mode, guest share, hour-of-day, top
// players over the range (?days=7..90, prev-period totals).
adminRouter.get('/metrics/engagement', (req, res) => {
  res.json({ engagement: getEngagementMetrics(intParam(req.query.days, 30)) });
});

// Weekly signup cohorts × weeks since signup (?weeks=2..12).
adminRouter.get('/metrics/cohorts', (req, res) => {
  res.json(getWeeklyCohorts(intParam(req.query.weeks, 8)));
});

// Player-journey funnel per day × source (web / wavedash / guest): menu →
// match start → practice, sign-ups/sign-ins, recorded matches (?days=1..90).
adminRouter.get('/metrics/funnel', (req, res) => {
  res.json({ funnel: getFunnel(intParam(req.query.days, 14)) });
});

// Sampled concurrency (1/min, persisted; ?hours=1..2160, default 24).
adminRouter.get('/metrics/concurrency', (req, res) => {
  res.json({ concurrency: getConcurrency(intParam(req.query.hours, 24)), live: liveSource() });
});

// Live concurrency right now (online players / players in a match / open rooms).
// /api/live is the public version; this mirrors it inside the token-gated API.
adminRouter.get('/metrics/live', (_req, res) => {
  res.json({ live: liveSource() });
});

// Player-submitted feedback / bug reports, newest first, keyset-paginated by id
// (?before=<lastId>); optional ?status= and ?type= (bug/feature/general)
// filters. Read-only (token or session).
adminRouter.get('/metrics/feedback', (req, res) => {
  const before = intParam(req.query.before, 0);
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const type = typeof req.query.type === 'string' ? req.query.type : undefined;
  res.json({
    feedback: listFeedback({
      limit: intParam(req.query.limit, 50),
      beforeId: before > 0 ? before : undefined,
      status,
      type,
    }),
    counts: feedbackCounts(),
    typeCounts: feedbackTypeCounts(),
  });
});

// The games corner: bets, paid out, jackpots and the biggest wins of the last days
// (?days=1..30, default 7), and the switch that closes it for everybody at once.
let casino: { readonly open: boolean; setOpen: (open: boolean) => void } | null = null;
export const connectCasino = (floor: NonNullable<typeof casino>): void => { casino = floor; };
adminRouter.get('/metrics/casino', (req, res) => {
  const days = Math.max(1, Math.min(30, intParam(req.query.days, 7)));
  res.json({ isOpen: casino?.open ?? false, off: whereOpen() === 'off', days, ...staffTable(days, Date.now()) });
});
adminRouter.post('/casino', (req, res) => {
  if (denyToken(req, res)) return;
  const { open } = (req.body ?? {}) as { open?: unknown };
  if (typeof open !== 'boolean' || !casino) {
    res.status(400).json({ error: 'bad_request' });
    return;
  }
  casino.setOpen(open);
  const { admin } = req as AdminRequest;
  logEvent({ event: open ? 'admin.casino_open' : 'admin.casino_close', actorId: admin.id, actorName: admin.username, ip: clientIp(req) });
  res.json({ ok: true, isOpen: casino.open });
});

// Ranked pairs where nearly always the same one wins (see ranked-pairs.ts).
adminRouter.get('/metrics/ranked-pairs', (_req, res) => {
  res.json({ pairs: oneSidedPairs(Date.now()) });
});

// Who took part in a week's challenge (this one's), and which medals they have.
adminRouter.get('/metrics/weekly', (req, res) => {
  res.json({ weekly: weekStats(intParam(req.query.week, weekOf(Date.now()))) });
});

// Every run of a week, hidden ones and guests' included, and what is odd about it:
// `late` (ms it took too long), `parted` (the browser saw another run).
adminRouter.get('/weekly/runs', (req, res) => {
  const week = intParam(req.query.week, weekOf(Date.now()));
  res.json({ week, runs: runsOf(week) });
});

// Take somebody off a week's board, or put them back.
adminRouter.post('/weekly/hide', (req, res) => {
  if (denyToken(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const player = typeof body.id === 'string' ? body.id : '';
  const week = Number(body.week);
  const hidden = body.hidden !== false; // default true
  if (!Number.isInteger(week) || !hideRun(player, week, hidden)) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const admin = (req as AdminRequest).admin;
  logEvent({ event: hidden ? 'admin.weekly_hide' : 'admin.weekly_show', actorId: admin.id, actorName: admin.username, targetId: player, detail: { week }, ip: clientIp(req) });
  res.json({ ok: true, id: player, week, hidden });
});

// Tally a recent slice of matches by game mode + online/offline split — a cheap
// "what's actually being played" read for the report (mode lives in match audit
// detail; historical rows without it fall under 'unknown').
function modeBreakdown(limit: number) {
  const rows = getRecentMatches(limit);
  const byMode: Record<string, number> = {};
  let online = 0;
  let offline = 0;
  for (const m of rows) {
    const mode = m.mode ?? 'unknown';
    byMode[mode] = (byMode[mode] ?? 0) + 1;
    if (m.offline) offline += 1;
    else online += 1;
  }
  return { sampled: rows.length, byMode, online, offline };
}

// One-call consolidated snapshot for analysis/agents: KPIs + live concurrency +
// recent daily traffic + what's being played + the weekly challenge. Everything a
// dashboard or an agent needs in a single GET. `days` (default 14) sizes the
// timeseries; `sample` (default 200, max 200) sizes the mode tally.
adminRouter.get('/metrics/report', (req, res) => {
  const days = intParam(req.query.days, 14);
  const sample = intParam(req.query.sample, 200);
  res.json({
    generatedAt: Date.now(),
    via: (req as AdminRequest).adminVia,
    live: liveSource(),
    overview: getMetricsOverview(),
    timeseries: getMetricsTimeseries(days),
    recentModeBreakdown: modeBreakdown(sample),
    funnel: getFunnel(days),
    mail: mailMetrics(days),
    weekly: weekStats(weekOf(Date.now())),
  });
});
