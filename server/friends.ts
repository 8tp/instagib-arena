// Friends: who is on whose list, who asked, who is blocked. Accounts only.
//
// One row per direction. `friend` always comes in pairs. `asked` waits for the
// other one. `ignored` = asked, but they declined or have blocked the sender: the
// sender sees it as `asked`, so nobody learns either from here. `blocked` ends
// everything else between the two.
//
// Who is online comes from the game server (server/friends-live.ts), which is also
// told whose list changed. Everything here is a few rows by index.

import { Router, type Request, type Response } from 'express';
import { FRIEND_ACTIONS, FRIEND_LIMITS, type FriendAction, type FriendError, type FriendPerson, type FriendReply, type FriendSettings, type FriendsList, type FriendsNews, type FriendStatus } from '../src/game/friends';
import { HUB_REQUESTS, type HubRequests } from '../src/game/hub/protocol';
import { accountId } from './auth';
import { findAccountByName } from './db';
import { loadoutsOf, pluck, q } from './economy';
import { nameOf } from './gone';
import { RateLimiter } from './security';
import { sqlite } from './sqlite';

export function ensureFriendsSchema(): void {
  sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_friends (
  player_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  state     TEXT NOT NULL, -- friend | asked | ignored | blocked
  at        INTEGER NOT NULL,
  PRIMARY KEY (player_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_friends_target ON instagib_friends(target_id, state);
CREATE TABLE IF NOT EXISTS instagib_friend_settings (
  player_id TEXT PRIMARY KEY,
  refuse    INTEGER NOT NULL DEFAULT 0,
  hide      INTEGER NOT NULL DEFAULT 0
);
-- However an account is deleted, its friends don't keep a row of it.
CREATE TRIGGER IF NOT EXISTS trg_friends_gone AFTER DELETE ON instagib_users BEGIN
  DELETE FROM instagib_friends WHERE player_id = OLD.id OR target_id = OLD.id;
  DELETE FROM instagib_friend_settings WHERE player_id = OLD.id;
END;`);
}
ensureFriendsSchema();
// Who may ask for a trade in the Plaza (hub-asks.ts): the place in HUB_REQUESTS.
if (!(sqlite.pragma('table_info(instagib_friend_settings)') as { name: string }[]).some((c) => c.name === 'trades')) {
  sqlite.exec('ALTER TABLE instagib_friend_settings ADD COLUMN trades INTEGER NOT NULL DEFAULT 0');
}

type State = 'friend' | 'asked' | 'ignored' | 'blocked';
const stateOf = (from: string, to: string): State | undefined =>
  pluck('SELECT state FROM instagib_friends WHERE player_id = ? AND target_id = ?').get(from, to) as State | undefined;
const set = (from: string, to: string, state: State): void => {
  q(`INSERT INTO instagib_friends (player_id, target_id, state, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (player_id, target_id) DO UPDATE SET state = excluded.state, at = excluded.at`).run(from, to, state, Date.now());
};
const drop = (from: string, to: string): void => { q('DELETE FROM instagib_friends WHERE player_id = ? AND target_id = ?').run(from, to); };
const count = (id: string, a: State, b: State = a): number =>
  pluck('SELECT COUNT(*) FROM instagib_friends WHERE player_id = ? AND state IN (?, ?)').get(id, a, b) as number;
export const requestsTo = (id: string): number =>
  pluck(`SELECT COUNT(*) FROM instagib_friends WHERE target_id = ? AND state = 'asked'`).get(id) as number;
export const areFriends = (a: string, b: string): boolean => stateOf(a, b) === 'friend' && stateOf(b, a) === 'friend';
export const eitherBlocked = (a: string, b: string): boolean => stateOf(a, b) === 'blocked' || stateOf(b, a) === 'blocked';
export const friendIdsOf = (id: string): string[] =>
  pluck(`SELECT target_id FROM instagib_friends WHERE player_id = ? AND state = 'friend'`).all(id) as string[];

// ── The game server's side ───────────────────────────────────────────────────
const OFFLINE: FriendStatus = { online: false, inMatch: false, join: null };
type News = Pick<FriendsNews, 'event' | 'name'>;
type Live = {
  statusOf: (ids: ReadonlySet<string>) => Map<string, FriendStatus>;
  tell: (id: string, news?: News) => void;
  hidingChanged: (id: string) => void;
  blocked: (by: string, whom: string) => void;
};
let live: Live = { statusOf: () => new Map(), tell: () => {}, hidingChanged: () => {}, blocked: () => {} };
export const connectFriends = (l: Live): void => { live = l; };

// Asked for every connected player at every change, so it is kept in memory.
let hidden: Set<string> | null = null;
export const appearsOffline = (id: string): boolean =>
  (hidden ??= new Set(pluck('SELECT player_id FROM instagib_friend_settings WHERE hide = 1').all() as string[])).has(id);

// ── Reading ──────────────────────────────────────────────────────────────────
function settingsOf(id: string): FriendSettings {
  const r = q('SELECT refuse, hide FROM instagib_friend_settings WHERE player_id = ?').get(id) as { refuse: number; hide: number } | undefined;
  return { refuseRequests: !!r?.refuse, appearOffline: !!r?.hide };
}

type Row = { id: string; name: string; admin: number; verified: number; state: State; mine: number };
export function friendsList(id: string): FriendsList {
  const rows = q(
    `SELECT u.id, u.username AS name, u.is_admin AS admin, u.is_verified AS verified, f.state, 1 AS mine, f.at
       FROM instagib_friends f JOIN instagib_users u ON u.id = f.target_id WHERE f.player_id = @id
     UNION ALL
     SELECT u.id, u.username, u.is_admin, u.is_verified, f.state, 0, f.at
       FROM instagib_friends f JOIN instagib_users u ON u.id = f.player_id WHERE f.target_id = @id AND f.state = 'asked'
     ORDER BY 7 DESC`,
  ).all({ id }) as Row[];
  const looks = loadoutsOf(rows.filter((r) => r.state !== 'blocked').map((r) => r.id));
  const person = (r: Row): FriendPerson => ({ name: r.name, looks: looks.get(r.id) ?? {}, admin: !!r.admin, verified: !!r.verified });
  const mine = rows.filter((r) => r.mine);
  const friends = mine.filter((r) => r.state === 'friend');
  const status = live.statusOf(new Set(friends.map((r) => r.id)));
  return {
    friends: friends
      .map((r) => ({ ...person(r), ...(status.get(r.id) ?? OFFLINE) }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })),
    incoming: rows.filter((r) => !r.mine).map(person),
    outgoing: mine.filter((r) => r.state === 'asked' || r.state === 'ignored').map(person),
    blocked: mine.filter((r) => r.state === 'blocked').map((r) => ({ name: r.name })),
    settings: settingsOf(id),
  };
}

// ── Changing ─────────────────────────────────────────────────────────────────
type Done = { error: FriendError } | { result?: 'sent' | 'friends'; tell?: News | true };
const no = (error: FriendError): Done => ({ error });

function befriend(me: string, them: string, myName: string): Done {
  if (count(me, 'friend') >= FRIEND_LIMITS.friends) return no('friends_full');
  if (count(them, 'friend') >= FRIEND_LIMITS.friends) return no('their_list_full');
  set(me, them, 'friend');
  set(them, me, 'friend');
  return { result: 'friends', tell: { event: 'accepted', name: myName } };
}

const ACTIONS: Record<FriendAction, (me: string, them: string, myName: string) => Done> = {
  add(me, them, myName) {
    const mine = stateOf(me, them), theirs = stateOf(them, me);
    if (mine === 'friend') return { result: 'friends' };
    if (mine === 'blocked') return no('you_blocked');
    if (theirs === 'asked' || theirs === 'ignored') return befriend(me, them, myName); // both want it
    if (mine) return { result: 'sent' };
    if (count(me, 'friend') >= FRIEND_LIMITS.friends) return no('friends_full');
    if (count(me, 'asked', 'ignored') >= FRIEND_LIMITS.sent) return no('too_many_requests');
    if (settingsOf(them).refuseRequests) return no('refuses');
    if (requestsTo(them) >= FRIEND_LIMITS.received) return no('their_inbox_full');
    // Last, so that somebody blocked gets every answer anybody else would.
    if (theirs === 'blocked') {
      set(me, them, 'ignored');
      return { result: 'sent' };
    }
    set(me, them, 'asked');
    return { result: 'sent', tell: { event: 'request', name: myName } };
  },
  accept: (me, them, myName) => (stateOf(them, me) === 'asked' ? befriend(me, them, myName) : no('no_request')),
  decline(me, them) {
    if (stateOf(them, me) === 'asked') set(them, me, 'ignored');
    return {};
  },
  cancel(me, them) {
    const mine = stateOf(me, them);
    if (mine === 'asked' || mine === 'ignored') drop(me, them);
    return mine === 'asked' ? { tell: true } : {};
  },
  remove(me, them) {
    if (stateOf(me, them) !== 'friend') return {};
    drop(me, them);
    drop(them, me);
    return { tell: true };
  },
  block(me, them) {
    const mine = stateOf(me, them), theirs = stateOf(them, me);
    if (mine === 'blocked') return {};
    if (count(me, 'blocked') >= FRIEND_LIMITS.blocked) return no('blocked_full');
    set(me, them, 'blocked');
    if (theirs === 'friend') drop(them, me);
    if (theirs === 'asked') set(them, me, 'ignored');
    return mine === 'friend' || mine === 'asked' ? { tell: true } : {}; // to them: removed, or taken back
  },
  unblock(me, them) {
    if (stateOf(me, them) === 'blocked') drop(me, them);
    return {};
  },
};

export function friendAction(me: string, action: FriendAction, name: unknown): FriendReply {
  const lower = typeof name === 'string' ? name.trim().toLowerCase() : '';
  if (!lower || lower.length > 40) return { ok: false, error: 'bad_request' };
  const them = findAccountByName(lower);
  if (!them || them.isGuest) return { ok: false, error: 'not_found' };
  if (them.id === me) return { ok: false, error: 'self' };
  const done = sqlite.transaction(() => ACTIONS[action](me, them.id, nameOf(me)))();
  if ('error' in done) return { ok: false, error: done.error };
  if (done.tell) live.tell(them.id, done.tell === true ? undefined : done.tell);
  if (action === 'block') live.blocked(me, them.id);
  return { ok: true, ...(done.result && { result: done.result }), list: friendsList(me) };
}

export function setFriendSettings(me: string, to: { refuseRequests?: unknown; appearOffline?: unknown }): FriendReply {
  const now = settingsOf(me);
  const pick = (v: unknown, old: boolean): boolean | null => (v === undefined ? old : typeof v === 'boolean' ? v : null);
  const refuse = pick(to.refuseRequests, now.refuseRequests), hide = pick(to.appearOffline, now.appearOffline);
  if (refuse === null || hide === null) return { ok: false, error: 'bad_request' };
  const before = appearsOffline(me);
  q(`INSERT INTO instagib_friend_settings (player_id, refuse, hide) VALUES (?, ?, ?)
     ON CONFLICT (player_id) DO UPDATE SET refuse = excluded.refuse, hide = excluded.hide`).run(me, Number(refuse), Number(hide));
  if (hide) hidden?.add(me);
  else hidden?.delete(me);
  if (hide !== before) live.hidingChanged(me);
  return { ok: true, list: friendsList(me) };
}

// "Trade requests: everyone, friends, nobody".
export const tradeRequestsOf = (id: string): HubRequests =>
  HUB_REQUESTS[(pluck('SELECT trades FROM instagib_friend_settings WHERE player_id = ?').get(id) as number | undefined) ?? 0] ?? 'everyone';
export function setTradeRequests(id: string, from: HubRequests): void {
  q(`INSERT INTO instagib_friend_settings (player_id, trades) VALUES (?, ?)
     ON CONFLICT (player_id) DO UPDATE SET trades = excluded.trades`).run(id, HUB_REQUESTS.indexOf(from));
}

// The player is being deleted. The rows go with the account (trg_friends_gone); call
// what comes back once they have, and whoever had them on a list gets a new one.
export function forgetFriends(me: string): () => void {
  const theirs = pluck(
    `SELECT player_id FROM instagib_friends WHERE target_id = @me AND state <> 'blocked'
      UNION SELECT target_id FROM instagib_friends WHERE player_id = @me AND state IN ('friend', 'asked')`,
  ).all({ me }) as string[];
  return () => {
    hidden?.delete(me);
    for (const id of theirs) live.tell(id);
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────
// Per account, not per address: a classroom shares one.
const reads = new RateLimiter(20, 10_000);
const asks = new RateLimiter(FRIEND_LIMITS.asksPerMinute, 60_000);
const actions = new RateLimiter(FRIEND_LIMITS.actionsPerMinute, 60_000);
const STATUS: Partial<Record<FriendError, number>> = { guest: 401, rate_limited: 429, not_found: 404 };
const refuse = (res: Response, error: FriendError): void => { res.status(STATUS[error] ?? 400).json({ ok: false, error }); };
function caller(req: Request, res: Response, limit: RateLimiter): string {
  const id = accountId(req);
  if (!id) refuse(res, 'guest');
  else if (!limit.allow(id)) refuse(res, 'rate_limited');
  else return id;
  return '';
}
const answer = (res: Response, r: FriendReply): void => { if (r.ok) res.json(r); else refuse(res, r.error); };

export const friendsRouter = Router();
friendsRouter.get('/friends', (req, res) => {
  const id = caller(req, res, reads);
  if (id) res.json({ ok: true, ...friendsList(id) });
});
friendsRouter.post('/friends/settings', (req, res) => {
  const id = caller(req, res, actions);
  if (id) answer(res, setFriendSettings(id, (req.body ?? {}) as object));
});
for (const action of FRIEND_ACTIONS) {
  friendsRouter.post(`/friends/${action}`, (req, res) => {
    const id = caller(req, res, action === 'add' ? asks : actions);
    if (id) answer(res, friendAction(id, action, (req.body as { name?: unknown } | undefined)?.name));
  });
}
