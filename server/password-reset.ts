// A lost password, and the email on an account.
//
// Asking for a link always gets the same answer, given before anything is looked
// up, so neither the words nor the time tell who has an account or an email. The
// mail follows after it. The link carries 32 random bytes behind a '#', which a
// browser never sends to a server; the database only has their hash. It works for
// an hour and once. Opening it uses nothing up: mail programs open links by themselves.

import { guardTimer } from './guard-timer';
import { Router, type Request, type Response } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cleanEmail, sameEmail, shortEmail } from '../src/game/email-address';
import { accountId, hashesBusy, hashPw, startSession } from './auth';
import { findUserById, logEvent } from './db';
import { renamedFrom } from './moderation';
import { emailChangedMail, mail, mailLeft, resetMail, sendMail } from './mail';
import { clientIp, RateLimiter } from './security';
import { sqlite } from './sqlite';

const LINK_MS = 60 * 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_password_links (
  user_id    TEXT PRIMARY KEY,     -- one each: a new link ends the older one
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON instagib_users(lower(email)) WHERE email IS NOT NULL;
`);

type Account = { id: string; username: string; pw_hash: string; pw_salt: string; email: string | null; is_admin: number };
const COLS = 'id, username, pw_hash, pw_salt, email, is_admin';
const byId = sqlite.prepare(`SELECT ${COLS} FROM instagib_users WHERE id = ? AND is_guest = 0`);
// Accounts with a password only: Wavedash signs in its own players. And no admins:
// whoever gets into their mailbox would get the whole game. They have
// scripts/set-password.ts.
const RESETS = `is_guest = 0 AND pw_hash <> '' AND is_admin = 0`;
const byName = sqlite.prepare(`SELECT ${COLS} FROM instagib_users WHERE username_lower = ? AND ${RESETS}`);
// The oldest first: somebody who signs up again and again with another person's
// address can't push that person's own account out of the mail.
const byEmail = sqlite.prepare(
  `SELECT ${COLS} FROM instagib_users WHERE lower(email) = ? AND email IS NOT NULL AND ${RESETS} ORDER BY created_at LIMIT 10`,
);
const setPassword = sqlite.prepare('UPDATE instagib_users SET pw_hash = ?, pw_salt = ? WHERE id = ?');
const setEmail = sqlite.prepare('UPDATE instagib_users SET email = ? WHERE id = ?');
const endSessions = sqlite.prepare('DELETE FROM instagib_sessions WHERE user_id = ?');

// ── Links ────────────────────────────────────────────────────────────────────
const linkHash = (token: string): string => createHash('sha256').update(token).digest('hex');
const putLink = sqlite.prepare('INSERT OR REPLACE INTO instagib_password_links (user_id, token_hash, created_at) VALUES (?, ?, ?)');
const linkOwner = sqlite.prepare('SELECT user_id FROM instagib_password_links WHERE token_hash = ? AND created_at > ?').pluck();
const dropLink = sqlite.prepare('DELETE FROM instagib_password_links WHERE user_id = ?');
const dropOld = sqlite.prepare('DELETE FROM instagib_password_links WHERE created_at <= ?');
export const pruneLinks = (now = Date.now()): number => dropOld.run(now - LINK_MS).changes;
pruneLinks();
setInterval(guardTimer('prune links', () => pruneLinks()), 10 * 60_000).unref();

export function makeLink(id: string, now = Date.now()): string {
  const token = randomBytes(32).toString('base64url');
  putLink.run(id, linkHash(token), now);
  return token;
}
export function ownerOfLink(token: unknown, now = Date.now()): Account | undefined {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
  const id = linkOwner.get(linkHash(token), now - LINK_MS) as string | undefined;
  const account = id === undefined ? undefined : (byId.get(id) as Account | undefined);
  return account?.is_admin ? undefined : account; // made one since the mail went out
}

const listeners = new Set<(id: string) => void>();
// Every session of this account has ended. The game server closes its connections.
export const onSignedOut = (fn: (id: string) => void): void => { listeners.add(fn); };

// ── Limits ───────────────────────────────────────────────────────────────────
// A whole school can sit behind one IP address, so that one is generous, and the
// only one people hear about. The others are silent (an answer would tell who has
// an account): the mail that was sent before still works.
const asksPerIp = new RateLimiter(30, HOUR);
const mailsPerAccount = new RateLimiter(3, HOUR);
const mailsPerAddress = new RateLimiter(4, HOUR);
const mailsPerAddressDay = new RateLimiter(10, DAY);
const addressHasRoom = (email: string): boolean => {
  const key = email.toLowerCase();
  return mailsPerAddress.allow(key) && mailsPerAddressDay.allow(key);
};
const linkTriesPerIp = new RateLimiter(60, 10 * 60_000);
const emailTries = new RateLimiter(10, 10 * 60_000);

// ── Asking for a link ────────────────────────────────────────────────────────
async function sendLinks(who: string): Promise<void> {
  const asEmail = cleanEmail(who);
  const lower = who.toLowerCase();
  let found = (asEmail ? byEmail.all(asEmail.toLowerCase()) : byName.all(lower)) as Account[];
  if (!asEmail && found.length === 0) { // the name they had until staff gave them a new one
    const renamed = findUserById(renamedFrom(lower) ?? '');
    if (renamed) found = byName.all(renamed.username.toLowerCase()) as Account[];
  }
  const to = cleanEmail(found[0]?.email); // some of the old ones aren't addresses
  if (!to) return;
  const accounts = found.filter((a) => mailsPerAccount.allow(a.id));
  if (accounts.length === 0 || !addressHasRoom(to)) return;
  await sendMail(resetMail(to, accounts.map((a) => ({ name: a.username, token: makeLink(a.id) }))));
}

export const passwordRouter = Router();
const body = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>;
const no = (res: Response, status: number, error: string): void => { res.status(status).json({ error }); };

// Can we send mail? If not, the form is no use and the game shows the address.
const canMail = (): boolean => mail.how !== 'off' && mailLeft();
passwordRouter.get('/auth/forgot', (_req, res) => {
  res.json({ mail: canMail(), support: mail.from });
});
passwordRouter.post('/auth/forgot', (req, res) => {
  const { who } = body(req);
  if (typeof who !== 'string' || !who.trim() || who.length > 254) return no(res, 400, 'bad_request');
  if (!asksPerIp.allow(clientIp(req))) return no(res, 429, 'rate_limited');
  if (!canMail()) return no(res, 503, 'no_mail');
  res.json({ ok: true, support: mail.from });
  setImmediate(() => {
    sendLinks(who.trim()).catch((err: unknown) => console.error('[mail] reset failed:', err instanceof Error ? err.name : 'error'));
  });
});

// ── Using it ─────────────────────────────────────────────────────────────────
// Whose link is it? Nothing is used up.
passwordRouter.post('/auth/reset/check', (req, res) => {
  if (!linkTriesPerIp.allow(clientIp(req))) return no(res, 429, 'rate_limited');
  const account = ownerOfLink(body(req).token);
  if (!account) return no(res, 410, 'link_old');
  res.json({ username: account.username });
});

passwordRouter.post('/auth/reset', async (req, res, next) => {
  try {
    if (!linkTriesPerIp.allow(clientIp(req))) return no(res, 429, 'rate_limited');
    const { token, password } = body(req);
    const account = ownerOfLink(token);
    if (!account) return no(res, 410, 'link_old');
    if (typeof password !== 'string' || password.length < 6 || password.length > 200) return no(res, 400, 'bad_password');
    if (hashesBusy()) return no(res, 503, 'auth_busy');
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPw(password, salt)).toString('hex');
    // Asked twice at once, only one of them still finds the link here.
    const done = sqlite.transaction(() => {
      if (ownerOfLink(token)?.id !== account.id) return false;
      dropLink.run(account.id);
      endSessions.run(account.id);
      return setPassword.run(hash, salt, account.id).changes === 1;
    })();
    if (!done) return no(res, 410, 'link_old');
    for (const fn of listeners) fn(account.id);
    startSession(req, res, account.id);
    logEvent({ event: 'password.reset', actorId: account.id, actorName: account.username, ip: clientIp(req) });
    const user = findUserById(account.id);
    res.json({ user: { username: account.username, isAdmin: !!user?.isAdmin, isVerified: !!user?.isVerified, hasPassword: true } });
  } catch (err) {
    next(err);
  }
});

// ── The email on the account ─────────────────────────────────────────────────
const shown = (email: string | null): string | null => {
  const clean = cleanEmail(email);
  return clean && shortEmail(clean);
};
// `reset`: a lost password can be reset by mail. Not without one (Wavedash) and not
// for admins; an email would be for nothing there.
const canReset = (a: Account): boolean => a.pw_hash !== '' && !a.is_admin;
passwordRouter.get('/auth/email', (req, res) => {
  const account = byId.get(accountId(req)) as Account | undefined;
  if (!account) return no(res, 401, 'login_required');
  res.json({ email: shown(account.email), reset: canReset(account) });
});

// `email: ''` removes it. A session alone isn't enough: whoever holds the address
// can take the account.
passwordRouter.post('/auth/email', async (req, res, next) => {
  try {
    const id = accountId(req);
    const account = byId.get(id) as Account | undefined;
    if (!account) return no(res, 401, 'login_required');
    if (!account.pw_hash) return no(res, 409, 'no_password');
    const { email: raw, password } = body(req);
    const email = raw === '' ? null : cleanEmail(raw);
    if (raw !== '' && !email) return no(res, 400, 'bad_email');
    if (!emailTries.allow(id)) return no(res, 429, 'rate_limited');
    if (typeof password !== 'string' || password.length > 200) return no(res, 403, 'wrong_password');
    if (hashesBusy()) return no(res, 503, 'auth_busy');
    const hash = await hashPw(password, account.pw_salt);
    const stored = Buffer.from(account.pw_hash, 'hex');
    if (hash.length !== stored.length || !timingSafeEqual(hash, stored)) return no(res, 403, 'wrong_password');
    // Signed out meanwhile, or changed in another window.
    const now = byId.get(accountId(req)) as Account | undefined;
    if (now?.id !== id || now.pw_hash !== account.pw_hash) return no(res, 401, 'login_required');
    setEmail.run(email, id);
    const before = cleanEmail(now.email);
    if (!before || !email || !sameEmail(before, email)) {
      dropLink.run(id); // a link in the old mailbox opens nothing any more
      logEvent({ event: email ? 'email.set' : 'email.removed', actorId: id, actorName: account.username, ip: clientIp(req) });
    }
    res.json({ email: shown(email), reset: canReset(now) });
    if (before && !(email && sameEmail(before, email)) && addressHasRoom(before)) {
      sendMail(emailChangedMail(before, account.username, !email)).catch((err: unknown) => console.error('[mail] note failed:', err instanceof Error ? err.name : 'error'));
    }
  } catch (err) {
    next(err);
  }
});

// ── The page behind the link ─────────────────────────────────────────────────
// Nobody else's script on it (Cloudflare adds its visit counter to pages it may
// change, and that one could see the address with the link), and no copies kept.
export function privatePage(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const csp = res.getHeader('Content-Security-Policy');
  if (typeof csp === 'string') res.setHeader('Content-Security-Policy', csp.replace(/ https:\/\/(?:static\.)?cloudflareinsights\.com/g, ''));
}
