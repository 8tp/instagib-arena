// Account auth: guest-by-default, optional username/password account (Krunker
// model). Progression keys off the account id — guests save nothing. Passwords
// are scrypt-hashed (Node built-in, no dependency) with a per-user salt and
// compared in constant time. The session is an opaque httpOnly cookie token.
// A guest who opens a case gets a row of their own first and signs up later
// (server/guests.ts).

import { Router, type Request, type RequestHandler, type Response } from 'express';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { cleanEmail } from '../src/game/email-address';
import type { Standing } from '../src/game/moderation';
import {
  createSession,
  createUser,
  deleteSession,
  findUserById,
  findUserByName,
  hasPassword,
  passwordOf,
  logEvent,
  ownerFromSession,
  renameSession,
  renewSession,
  sessionKey,
  SESSION_MAX_AGE,
  type Owner,
  type UserRow,
} from './db';
import { deleteAccount, onlyAdmin } from './account-delete';
import { nameProblem, USERNAME_RE } from './account-names';
import { nameTaken } from './gone';
import { NO_NAME } from './guest-color';
import { claimGuest, createGuest } from './guests';
import { renamedFrom, standingOf } from './moderation';
import { clientIp, isPortalOrigin, RateLimiter } from './security';
import { hasWavedashAccount, hasWavedashIdentity, verifyWavedashIdentity, wavedashAccount, wavedashIdForAccount } from './wavedash';

const SESSION_COOKIE = 'igsession';

const cookieOpts = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  maxAge: SESSION_MAX_AGE,
  path: '/',
};

function sessionCookieOptions(req: Request) {
  // CHIPS gives the portal its own session even when third-party cookies are
  // blocked. The ordinary website retains its first-party SameSite=Lax cookie.
  return isPortalOrigin(req.get('origin'))
    ? { ...cookieOpts, sameSite: 'none' as const, secure: true, partitioned: true }
    : cookieOpts;
}

let activeHashes = 0;
export async function hashPw(password: string, salt: string): Promise<Buffer> {
  activeHashes++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, (err, hash) => err ? reject(err) : resolve(hash));
    });
  } finally {
    activeHashes--;
  }
}
// Runs the hash even without a user, so the time it takes doesn't tell who exists.
async function isPassword(user: Pick<UserRow, 'pw_hash' | 'pw_salt'> | undefined, password: string): Promise<boolean> {
  const calc = await hashPw(password, user?.pw_salt ?? 'x');
  const stored = user ? Buffer.from(user.pw_hash, 'hex') : Buffer.alloc(calc.length);
  return !!user && calc.length === stored.length && timingSafeEqual(calc, stored);
}
function genId(): string {
  return randomBytes(12).toString('hex');
}
function genToken(): string {
  return randomBytes(32).toString('base64url');
}

const sessionToken = (req: Request): string => {
  const token = req.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' ? token : '';
};
const ownerOf = (req: Request): Owner => ownerFromSession(sessionToken(req));

// Who is asking? Two answers, on purpose.
// accountId: a registered account, '' for everybody else. The default: whatever
// uses it is closed to guests.
export function accountId(req: Request): string {
  const owner = ownerOf(req);
  return owner.guest ? '' : owner.id;
}
// ownerId: whoever the progress belongs to, so also a guest who opened a case
// ('' = nobody yet). Only for what a guest may do.
export function ownerId(req: Request): string {
  return ownerOf(req).id;
}

// Both at once, from a raw `Cookie:` header: the game WebSocket upgrade doesn't
// go through Express's cookie parser. `session`: which one it is (onSessionOver).
export function ownerFromCookieHeader(header: string | undefined): Owner & { session: string } {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0 || part.slice(0, i).trim() !== SESSION_COOKIE) continue;
    try {
      const token = decodeURIComponent(part.slice(i + 1).trim());
      const owner = ownerFromSession(token);
      return { ...owner, session: owner.id && sessionKey(token) };
    } catch {
      break;
    }
  }
  return { ...ownerFromSession(''), session: '' };
}

// For server/password-reset.ts: is there room for one more hash, and sign in.
export const hashesBusy = (): boolean => activeHashes >= 4;
export function startSession(req: Request, res: Response, id: string): void {
  const token = genToken();
  createSession(token, id, Date.now());
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
}

// Lightweight per-IP attempt limiter so register/login can't be brute-forced.
const attempts = new RateLimiter(12, 60_000);
function rateLimited(ip: string, now: number): boolean {
  return !attempts.allow(ip, now);
}

// New guests, apart from sign-ins. A whole school can sit behind one address, so
// that one is generous; the second caps everybody together, so a script with
// many addresses can't fill the disk.
const guestsPerIp = new RateLimiter(60, 10 * 60_000);
const guestsInAll = new RateLimiter(2_000, 60 * 60_000);
const nameChecks = new RateLimiter(60, 10 * 60_000);

export const authRouter = Router();

// No chat or no online play for now, if that is so (moderation.ts).
function standing(id: string): { standing?: Standing } {
  const s = standingOf(id);
  return s.muted || s.suspended ? { standing: s } : {};
}

// Who am I? → the account behind the session, or null. `guest`: signed out, but
// with something saved under this cookie.
authRouter.get('/auth/me', (req, res) => {
  const owner = ownerOf(req);
  if (owner.id && owner.guest) {
    renewSession(sessionToken(req), Date.now());
    res.cookie(SESSION_COOKIE, sessionToken(req), sessionCookieOptions(req));
    const name = findUserById(owner.id)?.username;
    res.json({ user: null, guest: true, guestName: name === NO_NAME ? null : name, ...standing(owner.id) });
    return;
  }
  const id = owner.id;
  const user = id ? findUserById(id) : undefined;
  res.json({
    user: user
      ? { username: user.username, isAdmin: user.isAdmin, isVerified: user.isVerified, hasPassword: hasPassword(id), wavedash: hasWavedashAccount(id), wavedashUserId: wavedashIdForAccount(id) }
      : null,
    ...standing(id),
  });
});

// Could they have this name? Asked while they are still typing it: nothing is
// made, kept or logged. Asked too often (somebody listing accounts), every name
// is `free`; whoever really wants it hears the truth when they sign up.
authRouter.post('/auth/name', (req, res) => {
  const name = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  if (nameProblem(name)) res.json({ name: 'not_allowed' });
  else res.json({ name: nameChecks.allow(clientIp(req)) && nameTaken(name.toLowerCase()) ? 'taken' : 'free' });
});

// Somebody without an account is about to own something. Never called for a mere
// visit, so crawlers and people who leave again create nothing.
authRouter.post('/auth/guest', (req, res) => {
  const name = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const owner = ownerOf(req);
  if (owner.id) {
    // Asked twice (a double click, a second tab): they already are somebody.
    const user = findUserById(owner.id)!;
    res.json(owner.guest ? { user: null, guest: true, guestName: user.username === NO_NAME ? null : user.username } : { user: { username: user.username, isAdmin: user.isAdmin, isVerified: user.isVerified } });
    return;
  }
  const problem = name ? nameProblem(name) : null;
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  // Counted before the name is looked up, or this would tell who has an account.
  if (!guestsPerIp.allow(clientIp(req))) {
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  // Nobody plays under somebody else's name.
  if (name && nameTaken(name.toLowerCase())) {
    res.status(409).json({ error: 'taken' });
    return;
  }
  if (!guestsInAll.allow('all')) {
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  const id = createGuest(name);
  const token = genToken();
  createSession(token, id, Date.now());
  logEvent({ event: 'guest', actorId: id, actorName: name || NO_NAME, ip: clientIp(req) });
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
  res.json({ user: null, guest: true, guestName: name || null });
});

authRouter.post('/auth/wavedash', async (req, res, next) => {
  if (rateLimited(clientIp(req), Date.now())) {
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.token !== 'string' || body.token.length > 8192) {
    res.status(401).json({ error: 'invalid_wavedash' });
    return;
  }
  let identity: string;
  try { identity = await verifyWavedashIdentity(body.token); }
  catch { res.status(401).json({ error: 'invalid_wavedash' }); return; }
  const linker = ownerOf(req);
  const linkId = body.link === true ? linker.id : undefined; // for a guest, linking is signing up
  if (body.link === true && !linkId) {
    res.status(401).json({ error: 'login_required' });
    return;
  }
  try {
    const isNew = !hasWavedashIdentity(identity);
    const user = wavedashAccount(identity, typeof body.username === 'string' ? body.username : '', linkId);
    const token = genToken();
    createSession(token, user.id, Date.now());
    // Wavedash signs in on every launch, so these 'login' rows are its sessions
    // (DAU / retention); a first-time identity is its registration.
    logEvent({
      event: isNew && (!linkId || linker.guest) ? 'register' : 'login',
      actorId: user.id,
      actorName: user.username,
      detail: { src: 'wavedash', ...(linkId && isNew ? { linked: true } : {}) },
      ip: clientIp(req),
    });
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
    res.json({ user: { username: user.username, isAdmin: user.isAdmin, isVerified: user.isVerified, hasPassword: hasPassword(user.id), wavedash: true, wavedashUserId: identity } });
  } catch (err) {
    if (err instanceof Error && err.message === 'already_linked') {
      res.status(409).json({ error: 'already_linked' });
    } else next(err);
  }
});

// Sign up. A guest keeps their row: item, XP and stats stay, whichever of the
// two addresses is asked. /auth/claim insists on there being something to keep.
const signUp = (claimOnly: boolean): RequestHandler => async (req, res, next) => {
  try {
    if (rateLimited(clientIp(req), Date.now())) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const email = cleanEmail(body.email); // the form has checked it; an older one may send anything
    const owner = ownerOf(req);
    const guest = owner.guest ? owner.id : '';
    if (claimOnly && !guest) {
      res.status(owner.id ? 409 : 401).json({ error: owner.id ? 'already_registered' : 'guest_required' });
      return;
    }
    const problem = nameProblem(username);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    if (password.length < 6 || password.length > 200) {
      res.status(400).json({ error: 'bad_password' });
      return;
    }
    const lower = username.toLowerCase();
    if (nameTaken(lower)) {
      res.status(409).json({ error: 'taken' });
      return;
    }
    const salt = randomBytes(16).toString('hex');
    const id = guest || genId();
    if (activeHashes >= 4) {
      res.status(503).json({ error: 'auth_busy' });
      return;
    }
    const pwHash = (await hashPw(password, salt)).toString('hex');
    // Another registration may have completed while hashing ran in a worker.
    if (nameTaken(lower)) {
      res.status(409).json({ error: 'taken' });
      return;
    }
    if (guest) {
      const claimed = claimGuest(guest, { username, pwHash, pwSalt: salt, email });
      if (claimed !== 'ok') {
        res.status(409).json({ error: claimed });
        return;
      }
    } else {
      createUser({ id, username, usernameLower: lower, pwHash, pwSalt: salt, email, createdAt: Date.now() });
    }
    const token = genToken();
    if (guest) renameSession(sessionToken(req), token, id, Date.now());
    else createSession(token, id, Date.now());
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
    logEvent({ event: 'register', actorId: id, actorName: username, ...(guest ? { detail: { guest: true } } : {}), ip: clientIp(req) });
    res.json({ user: { username, isAdmin: false, isVerified: false, hasPassword: true } });
  } catch (err) {
    next(err);
  }
};
authRouter.post('/auth/register', signUp(false));
authRouter.post('/auth/claim', signUp(true));

authRouter.post('/auth/login', async (req, res, next) => {
  try {
    if (rateLimited(clientIp(req), Date.now())) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!USERNAME_RE.test(username) || password.length < 6 || password.length > 200) {
      res.status(401).json({ error: 'invalid' });
      return;
    }
    if (activeHashes >= 4) {
      res.status(503).json({ error: 'auth_busy' });
      return;
    }
    const lower = username.toLowerCase();
    // Given a new name by staff, and they don't know it yet: the old one works too.
    const renamed = findUserByName(lower) ? undefined : renamedFrom(lower);
    const user = findUserByName(renamed ? findUserById(renamed)?.username.toLowerCase() ?? '' : lower);
    const ok = await isPassword(user, password);
    const acct = user && findUserById(user.id); // gone by now if it was being deleted
    if (!ok || !acct) {
      res.status(401).json({ error: 'invalid' });
      return;
    }
    const token = genToken();
    createSession(token, user!.id, Date.now());
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
    logEvent({ event: 'login', actorId: user!.id, actorName: user!.username, ip: clientIp(req) });
    res.json({
      user: { username: user!.username, isAdmin: acct.isAdmin, isVerified: acct.isVerified, hasPassword: true },
      ...standing(user!.id),
    });
  } catch (err) {
    next(err);
  }
});

function clearCookie(req: Request, res: Response): void {
  const { maxAge: _maxAge, ...clearOptions } = sessionCookieOptions(req);
  res.clearCookie(SESSION_COOKIE, clearOptions);
}
authRouter.post('/auth/logout', (req, res) => {
  deleteSession(sessionToken(req));
  clearCookie(req, res);
  res.json({ ok: true });
});

// Delete my account (server/account-delete.ts). A session alone isn't enough: the
// password again, or for an account without one a fresh Wavedash token of its own.
// (With a password, a token won't do: a stolen session could link one first.)
const deletions = new RateLimiter(5, 10 * 60_000);
const REFUSED = { login_required: 401, wrong_password: 403, invalid_wavedash: 403, last_admin: 409, rate_limited: 429, auth_busy: 503 } as const;
authRouter.post('/auth/delete', async (req, res, next) => {
  try {
    const no = (error: keyof typeof REFUSED): void => { res.status(REFUSED[error]).json({ error }); };
    const id = accountId(req);
    if (!id) return no('login_required');
    if (!deletions.allow(id) || rateLimited(clientIp(req), Date.now())) return no('rate_limited');
    const { password, token } = (req.body ?? {}) as Record<string, unknown>;
    const login = passwordOf(id);
    if (login) {
      if (typeof password !== 'string' || password.length > 200) return no('wrong_password');
      if (activeHashes >= 4) return no('auth_busy');
      if (!(await isPassword(login, password))) return no('wrong_password');
    } else {
      const identity = typeof token === 'string' && token.length <= 8192 ? await verifyWavedashIdentity(token).catch(() => null) : null;
      if (!identity || identity !== wavedashIdForAccount(id)) return no('invalid_wavedash');
    }
    if (accountId(req) !== id) return no('login_required'); // signed out meanwhile
    if (onlyAdmin(id)) return no('last_admin');
    const done = await deleteAccount(id);
    if (done !== 'ok') return no(done);
    clearCookie(req, res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
