// The staff routes for the first pages of /admin: today, the queue, players and the
// log. Mounted by admin.ts, behind the same door: only an admin's own session gets here.
import type { Request, RequestHandler, Router } from 'express';
import { PLAYER_LISTS, PLAYER_SORTS, SPANS } from '../src/game/staff-lists';
import type { Person } from '../src/admin/desk';
import type { ActError } from '../src/admin/people';
import { economyNow, severalDays, techNow } from './admin-days';
import { desk, find, forget, keep, moreAbout, players, staffLog, today, unsaid } from './admin-desk';
import { findUserById, logEvent } from './db';
import { newPlayersPace } from './economy-pace';
import { act, undo, type Staff } from './moderation';
import { closedReports, closeReports, openReports, person, reopenReports, saidIn } from './reports';

const LOOK_AGAIN = 10 * 60_000;
const STATUS: Partial<Record<ActError, number>> = { not_found: 404, taken: 409, already: 409, undone: 409 };

export function peopleRoutes(router: Router, staffOf: (req: Request) => Staff): void {
  const body = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>;
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  const whole = (v: unknown): number => Math.max(0, Math.floor(Number(v)) || 0);
  // Express 4 doesn't wait for a promise: an error goes to the handler by hand.
  const slow = (answer: (req: Request) => Promise<unknown>): RequestHandler => (req, res, next) => { answer(req).then((a) => res.json(a), next); };

  // Who looked at whom is in the log too, once in a while for the same two.
  const looked = new Map<string, number>();
  const look = (req: Request, target: string, lines: number): void => {
    const by = staffOf(req), key = `${by.id} ${target}`, now = Date.now();
    if (now - (looked.get(key) ?? 0) < LOOK_AGAIN) return;
    if (looked.size > 500) looked.clear();
    looked.set(key, now);
    logEvent({ event: 'admin.look', actorId: by.id, actorName: by.name, targetId: target, detail: { lines }, ip: by.ip });
  };

  router.get('/today', slow(() => keep('today', () => today())));
  const back = (req: Request): number => SPANS.find((s) => s === Number(req.query.back)) ?? 30;
  router.get('/days', slow(async (req) => {
    const key = `days ${back(req)}`, answer = await keep(key, () => severalDays(back(req)));
    if (answer.filling) forget(key); // the page asks again soon, and more of it is there
    return answer;
  }));
  router.get('/economy', slow(() => keep('economy', () => economyNow(), Date.now(), 10 * 60_000)));
  router.get('/economy/pace', slow(() => keep('pace', () => newPlayersPace(), Date.now(), 10 * 60_000)));
  router.get('/tech', slow((req) => keep(`tech ${back(req)}`, () => techNow(back(req)), Date.now(), 20_000)));
  router.get('/queue', slow(() => desk()));
  router.get('/players', (req, res) => {
    const list = PLAYER_LISTS.find((l) => l === req.query.list) ?? 'all';
    const sort = PLAYER_SORTS.find((s) => s === req.query.sort) ?? 'seen';
    res.json(players({ list, sort, q: text(req.query.q), from: Math.min(20_000, whole(req.query.from)) }));
  });
  router.get('/find', (req, res) => { res.json(find(text(req.query.q))); });
  router.get('/log', (req, res) => { res.json(staffLog({ by: text(req.query.by), kind: text(req.query.kind), before: whole(req.query.before) })); });

  // "Nothing wrong with it": out of the queue until it is another name, or more letters.
  router.post('/names/fine', (req, res) => {
    const u = findUserById(text(body(req).id));
    if (!u) return void res.status(404).json({ error: 'not_found' });
    const by = staffOf(req);
    logEvent({ event: 'admin.name_ok', actorId: by.id, actorName: by.name, targetId: u.id, detail: { name: u.username }, ip: by.ip });
    forget('names');
    res.json({ ok: true });
  });
  router.post('/mail/seen', (req, res) => {
    const { day, kind, n } = body(req);
    if (!Number.isInteger(day) || !Number.isInteger(n) || !/^[a-z-]{1,20}$/.test(text(kind))) return void res.status(400).json({ error: 'bad_request' });
    const by = staffOf(req);
    logEvent({ event: 'admin.mail_seen', actorId: by.id, actorName: by.name, detail: { day, kind, n }, ip: by.ip });
    res.json({ ok: true });
  });

  router.get('/reports', (req, res) => {
    const all = openReports();
    res.json({ cases: unsaid(req.query.state === 'closed' ? closedReports() : all.cases), open: all.open });
  });
  // What somebody without an account wrote. Everybody else's is on their page.
  router.get('/reports/:id/said', (req, res) => {
    const said = saidIn(whole(req.params.id));
    if (!said) return void res.status(404).json({ error: 'not_found' });
    look(req, said.target, said.lines.length);
    res.json({ lines: said.lines });
  });
  router.post('/reports/close', (req, res) => {
    const { reports, outcome } = body(req);
    if (outcome !== 'acted' && outcome !== 'nothing') return void res.status(400).json({ error: 'bad_request' });
    res.json({ ok: true, closed: closeReports(staffOf(req), reports, outcome) });
  });
  router.post('/reports/reopen', (req, res) => {
    res.json({ ok: true, opened: reopenReports(staffOf(req), body(req).reports) });
  });
  router.get('/people/:key', (req, res) => {
    const p = person(String(req.params.key));
    if (!p) return void res.status(404).json({ error: 'not_found' });
    look(req, p.id, p.reports.reduce((n, r) => n + (r.facts.chat?.length ?? 0), 0));
    res.json({ ...p, more: moreAbout(p.id) } satisfies Person);
  });
  // A table was saved as a file: the page says so first, and saves it after.
  router.post('/exported', (req, res) => {
    const { what, rows } = body(req);
    if (!/^[a-z-]{1,30}$/.test(text(what)) || !Number.isInteger(rows)) return void res.status(400).json({ error: 'bad_request' });
    const by = staffOf(req);
    logEvent({ event: 'admin.export', actorId: by.id, actorName: by.name, detail: { what, rows }, ip: by.ip });
    res.json({ ok: true });
  });
  // One action, and with `reports` those are closed as dealt with.
  router.post('/act', (req, res) => {
    const ask = body(req);
    const by = staffOf(req);
    const r = act(by, typeof ask.player === 'string' ? ask.player : '', ask);
    if (!r.ok) return void res.status(STATUS[r.error] ?? 400).json({ error: r.error });
    if (ask.kind === 'name') forget('names');
    const closed = ask.reports === undefined ? 0 : closeReports(by, ask.reports, 'acted');
    res.json({ ...r, closed });
  });
  router.post('/undo', (req, res) => {
    const r = undo(staffOf(req), Number(body(req).id));
    forget('names');
    if (r.ok) res.json(r);
    else res.status(STATUS[r.error] ?? 400).json({ error: r.error });
  });
}
