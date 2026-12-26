// Mail from us to the players. One letter is one row, whoever it is for: everybody
// who had an account when it was sent, those of them who played lately, or one
// player. Nobody's copy is made by sending. A player's own copy comes when they next
// ask for their mail, once per player and letter, and holds what they read and
// collected (instagib_inbox, server/rewards.ts).
//
// The text is ours and stays text: the page never reads it as HTML. Pictures and the
// one button come from fixed lists (src/game/letters.ts).

import { isGo, isPic, LETTER_LIMITS, type LetterGo, type LetterPic, type LetterTo, type SentLetter } from '../src/game/letters';
import type { RewardBundle } from '../src/game/items/types';
import { audit, pluck, q } from './economy';
import { nameOf } from './gone';
import { containsProfanity } from './profanity';
import { bundleWire, hasAttachments, prepareBundle } from './rewards';
import { sqlite } from './sqlite';

const DAY_MS = 86_400_000;

export function ensureLettersSchema(): void {
  sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_letters (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  pic         TEXT NOT NULL DEFAULT '',
  go          TEXT NOT NULL DEFAULT '',
  reward      TEXT NOT NULL DEFAULT '{}',
  player_id   TEXT NOT NULL DEFAULT '',     -- only this one. '': everybody
  active_days INTEGER NOT NULL DEFAULT 0,   -- who had played in that many days. 0: played or not
  sent_by     TEXT NOT NULL DEFAULT '',     -- '': the game itself
  sent_at     INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL DEFAULT 0,
  stopped_at  INTEGER NOT NULL DEFAULT 0
);
`);
  const has = new Set((sqlite.prepare('PRAGMA table_info(instagib_inbox)').all() as { name: string }[]).map((c) => c.name));
  if (!has.has('letter')) sqlite.exec('ALTER TABLE instagib_inbox ADD COLUMN letter INTEGER'); // which letter this is a copy of
  for (const c of ['pic', 'go']) if (!has.has(c)) sqlite.exec(`ALTER TABLE instagib_inbox ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
  sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_inbox_letter ON instagib_inbox(letter, player_id)');
}

// ── Who gets it ──────────────────────────────────────────────────────────────
// Letter `l`, player `u`. Decided by what was true when it was sent, however late they
// come: the days somebody played are on record (instagib_period_stats, by UTC day).
// Guests have no mail; they keep nothing for longer than their cookie.
const day = (ms: string): string => `'d:' || strftime('%Y%m%d', ${ms} / 1000, 'unixepoch')`;
const FOR = `
  (l.player_id = u.id OR (l.player_id = '' AND u.is_guest = 0))
  AND u.created_at <= l.sent_at
  AND (l.active_days = 0 OR u.created_at >= l.sent_at - l.active_days * ${DAY_MS} OR EXISTS (
    SELECT 1 FROM instagib_period_stats p WHERE p.player_id = u.id
       AND p.period_key BETWEEN ${day(`(l.sent_at - l.active_days * ${DAY_MS})`)} AND ${day('l.sent_at')}))`;
const DUE = `FROM instagib_letters l JOIN instagib_users u ON u.id = @playerId
  WHERE l.stopped_at = 0 AND (l.expires_at = 0 OR l.expires_at > @now) AND ${FOR}
    AND NOT EXISTS (SELECT 1 FROM instagib_inbox i WHERE i.player_id = u.id AND i.letter = l.id)`;

// The player's own copies of what was sent since they last asked. Asked twice at once,
// the index lets one through.
export function takeLetters(playerId: string, now = Date.now()): void {
  if (!q(`SELECT 1 ${DUE} LIMIT 1`).get({ playerId, now })) return; // nearly always: nothing is written
  q(`INSERT INTO instagib_inbox (player_id, kind, title, body, sender, reward, created_at, expires_at, letter, pic, go)
     SELECT u.id, CASE WHEN l.reward = '{}' THEN 'system' ELSE 'gift' END, l.title, l.body, 'Instagib', l.reward, l.sent_at, l.expires_at, l.id, l.pic, l.go
     ${DUE} ORDER BY l.id ON CONFLICT DO NOTHING`).run({ playerId, now });
}

type Audience = { to: LetterTo; playerId: string; days: number };
export function countPlayers(a: Audience, now = Date.now()): number {
  return pluck(
    `SELECT COUNT(*) FROM instagib_users u, (SELECT @playerId AS player_id, @days AS active_days, @now AS sent_at) l WHERE ${FOR}`,
  ).get({ playerId: a.playerId, days: a.days, now }) as number;
}

// ── Sending ──────────────────────────────────────────────────────────────────
type Letter = { title: string; body: string; pic: LetterPic | ''; go: LetterGo | ''; reward: RewardBundle; expiresAt: number };
type No = { ok: false; error: string };
export type LetterInput = { title?: unknown; body?: unknown; pic?: unknown; go?: unknown; reward?: unknown; expiresAt?: unknown };
export type AudienceInput = { to?: unknown; playerId?: string; days?: unknown };

const listeners = new Set<(playerId: string) => void>();
// Whoever has the menu open hears about it at once (letters-live.ts). '': for everybody.
export const onLetter = (fn: (playerId: string) => void): void => { listeners.add(fn); };
export const letterCame = (playerId: string): void => { for (const fn of listeners) fn(playerId); };

function put(l: Letter, a: Audience, by: string, now: number): number {
  return Number(q(
    `INSERT INTO instagib_letters (title, body, pic, go, reward, player_id, active_days, sent_by, sent_at, expires_at)
     VALUES (@title, @body, @pic, @go, @reward, @playerId, @days, @by, @now, @expiresAt)`,
  ).run({ ...l, reward: JSON.stringify(l.reward), playerId: a.playerId, days: a.days, by, now }).lastInsertRowid);
}

function readLetter(i: LetterInput, now: number): { ok: true; letter: Letter } | No {
  const title = typeof i.title === 'string' ? i.title.trim() : '';
  const body = typeof i.body === 'string' ? i.body.trim() : '';
  if (!title) return { ok: false, error: 'no_title' };
  if (title.length > LETTER_LIMITS.title || body.length > LETTER_LIMITS.text) return { ok: false, error: 'too_long' };
  if (containsProfanity(title) || containsProfanity(body)) return { ok: false, error: 'profanity' };
  if (i.pic && !isPic(i.pic)) return { ok: false, error: 'bad_picture' };
  if (i.go && !isGo(i.go)) return { ok: false, error: 'bad_button' };
  let reward: RewardBundle = {};
  if (i.reward != null && !(typeof i.reward === 'object' && Object.keys(i.reward).length === 0)) {
    const prep = prepareBundle(i.reward);
    if (!prep.ok) return prep;
    reward = bundleWire(prep.bundle);
  }
  const expiresAt = i.expiresAt == null || i.expiresAt === '' ? 0 : Math.floor(Number(i.expiresAt));
  if (!Number.isFinite(expiresAt) || expiresAt < 0 || (expiresAt > 0 && expiresAt <= now)) return { ok: false, error: 'bad_expiry' };
  return { ok: true, letter: { title, body, pic: isPic(i.pic) ? i.pic : '', go: isGo(i.go) ? i.go : '', reward, expiresAt } };
}

export function readAudience(i: AudienceInput): { ok: true; to: Audience } | No {
  if (i.to === 'all') return { ok: true, to: { to: 'all', playerId: '', days: 0 } };
  if (i.to === 'active') {
    const days = Number(i.days);
    return Number.isInteger(days) && days >= 1 && days <= LETTER_LIMITS.days ? { ok: true, to: { to: 'active', playerId: '', days } } : { ok: false, error: 'bad_days' };
  }
  return i.to === 'one' && i.playerId && q('SELECT 1 FROM instagib_users WHERE id = ?').get(i.playerId)
    ? { ok: true, to: { to: 'one', playerId: i.playerId, days: 0 } } : { ok: false, error: 'no_player' };
}

const TWICE_MS = 60_000; // the same words to many people again: a second press, or a request sent twice
export function sendLetter(actor: string, i: LetterInput & AudienceInput, now = Date.now()): { ok: true; id: number; players: number } | No {
  const read = readLetter(i, now);
  if (!read.ok) return read;
  const who = readAudience(i);
  if (!who.ok) return who;
  const { letter } = read, { to } = who;
  if (to.to !== 'one' && q(`SELECT 1 FROM instagib_letters WHERE player_id = '' AND title = ? AND body = ? AND sent_at > ?`).get(letter.title, letter.body, now - TWICE_MS)) return { ok: false, error: 'just_sent' };
  const players = countPlayers(to, now);
  if (players === 0) return { ok: false, error: 'no_player' };
  const id = put(letter, to, actor, now);
  audit({ event: 'admin.letter', actorId: actor, targetId: to.playerId || '*', detail: { letter: id, title: letter.title, to: to.to, days: to.days, players, reward: letter.reward, expiresAt: letter.expiresAt } });
  letterCame(to.playerId);
  return { ok: true, id, players };
}

// No further copies. Who has theirs keeps it.
export function stopLetter(actor: string, id: number, now = Date.now()): { ok: boolean; error?: string } {
  if (!Number.isInteger(id)) return { ok: false, error: 'bad_request' };
  if (q('UPDATE instagib_letters SET stopped_at = ? WHERE id = ? AND stopped_at = 0').run(now, id).changes === 0) return { ok: false, error: 'not_found' };
  audit({ event: 'admin.letter_stop', actorId: actor, targetId: String(id) });
  return { ok: true };
}

export function sentLetters(limit = 50): SentLetter[] {
  type Row = { id: number; title: string; player_id: string; active_days: number; sent_by: string; sent_at: number; expires_at: number; stopped_at: number; reward: string; delivered: number; read: number; collected: number };
  const rows = q(
    `SELECT l.*, COUNT(i.id) AS delivered, COALESCE(SUM(i.read_at > 0), 0) AS read, COALESCE(SUM(i.claimed_at > 0), 0) AS collected
       FROM (SELECT * FROM instagib_letters ORDER BY id DESC LIMIT ?) l LEFT JOIN instagib_inbox i ON i.letter = l.id GROUP BY l.id ORDER BY l.id DESC`,
  ).all(limit) as Row[];
  return rows.map((r) => ({
    id: r.id, title: r.title, to: r.player_id ? 'one' : r.active_days ? 'active' : 'all', days: r.active_days, player: r.player_id && nameOf(r.player_id), by: r.sent_by && nameOf(r.sent_by),
    sentAt: r.sent_at, expiresAt: r.expires_at, stoppedAt: r.stopped_at, gives: hasAttachments(JSON.parse(r.reward) as RewardBundle), delivered: r.delivered, read: r.read, collected: r.collected,
  }));
}

// ── The letter of version 2.0 ────────────────────────────────────────────────
// Sent once, at the first start with this version, to every account there is by then.
// The title in it can't be had in any other way.
const RELEASE_DONE = 'letter_v2_at';
export const RELEASE_LETTER: Letter = {
  title: 'The big update',
  body: `New maps, King of the Hill, ranked seasons and four robots. You played before all this, so these are for you.

There is also a Drive-in now: climb the roofs, trade face to face, or park your own car and sell from it. And if you played a match before this update, the First Wave Hat waits for you on the Top Shelf in the Market. It's free, and nobody new can get it.`,
  pic: 'robots',
  go: 'news',
  reward: { rolls: 2, items: [{ def: 'title.firstwave', bound: true }] },
  expiresAt: 0,
};
export function sendReleaseLetter(now = Date.now()): boolean {
  return sqlite.transaction((): boolean => {
    if (q('INSERT OR IGNORE INTO instagib_meta (k, v) VALUES (?, ?)').run(RELEASE_DONE, String(now)).changes === 0) return false;
    if (!q('SELECT 1 FROM instagib_users WHERE is_guest = 0 LIMIT 1').get()) return false; // a new game: nobody played before
    const to: Audience = { to: 'all', playerId: '', days: 0 };
    const id = put(RELEASE_LETTER, to, '', now);
    audit({ event: 'letter.release', targetId: String(id), detail: { players: countPlayers(to, now) } });
    return true;
  })();
}
