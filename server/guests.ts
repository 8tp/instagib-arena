// Guest accounts: somebody who opened a case before signing up. They are a real
// instagib_users row flagged `is_guest`, so their item, XP and stats have an
// owner; signing up later ("claiming") turns that same row into an account.
//
// Everywhere else a guest is signed out: `accountId(req)` is '' for them, and
// only what they may do asks for `ownerId(req)` instead (see auth.ts).
//
// A guest has no password, so the session cookie is the only way back. Once
// that has run out (30 days without a visit) nobody can reach the row again,
// and it is deleted with everything it owns.

import { randomBytes } from 'node:crypto';
import type { Statement } from 'better-sqlite3';
import { createUser, SESSION_MAX_AGE } from './db';
import { nameTaken } from './gone';
import { NO_NAME } from './guest-color';
import { sqlite } from './sqlite';
import { flushWrites, matchIsLive } from './write-buffer';

export function createGuest(name: string, now = Date.now()): string {
  const id = randomBytes(12).toString('hex');
  // ':' is not allowed in a username, so this can't be registered or signed in to.
  createUser({ id, username: name || NO_NAME, usernameLower: `guest:${id}`, pwHash: '', pwSalt: '', email: null, createdAt: now, isGuest: true });
  return id;
}

export type NewLogin = { username: string; pwHash: string; pwSalt: string; email: string | null };

const listeners = new Set<(id: string, username: string) => void>();
// A guest became an account, perhaps in the middle of a match.
export const onClaimed = (fn: (id: string, username: string) => void): void => { listeners.add(fn); };

const claimRow = sqlite.prepare(
  `UPDATE instagib_users SET username = @username, username_lower = @lower, pw_hash = @pwHash, pw_salt = @pwSalt,
          email = @email, created_at = @now, is_guest = 0
    WHERE id = @id AND is_guest = 1`,
);
const renameStats = sqlite.prepare('UPDATE instagib_stats SET user_name = ? WHERE player_id = ?');
const renamePeriods = sqlite.prepare('UPDATE instagib_period_stats SET user_name = ? WHERE player_id = ?');
// What they got from cases was theirs alone until now; from here it trades like anybody's.
const unbind = sqlite.prepare(`UPDATE instagib_items SET tradable = 1 WHERE owner_id = ? AND origin = 'case' AND tradable = 0`);

// The account's age counts from here (created_at), as for anybody who registers.
export function claimGuest(id: string, login: NewLogin, now = Date.now()): 'ok' | 'taken' | 'already_registered' {
  const lower = login.username.toLowerCase();
  const result = sqlite.transaction(() => {
    if (nameTaken(lower)) return 'taken';
    if (claimRow.run({ ...login, id, lower, now }).changes === 0) return 'already_registered';
    renameStats.run(login.username, id);
    renamePeriods.run(login.username, id);
    unbind.run(id);
    return 'ok';
  })();
  if (result === 'ok') for (const fn of listeners) fn(id, login.username);
  return result;
}

const idle = sqlite.prepare(
  `SELECT id FROM instagib_users u WHERE is_guest = 1 AND created_at < @cutoff
      AND NOT EXISTS (SELECT 1 FROM instagib_sessions s WHERE s.user_id = u.id AND s.created_at >= @cutoff)
      AND NOT EXISTS (SELECT 1 FROM instagib_stats t WHERE t.player_id = u.id AND t.updated_at >= @cutoff)
    LIMIT @limit`,
).pluck();
// What goes when a guest is deleted, table by table (@id = the guest). `null`:
// nothing in there belongs to a player. Every table needs a line:
// tests/guest-wipe.test.ts asks the database which tables there are.
export const WIPE: Record<string, string | null> = {
  instagib_item_events: 'uid IN (SELECT uid FROM instagib_items WHERE owner_id = @id)', // before the items
  instagib_items: 'owner_id = @id',
  instagib_market: 'seller_id = @id OR buyer_id = @id', // guests can't trade; here in case that changes
  instagib_trades: 'from_id = @id OR to_id = @id',
  instagib_battles: 'from_id = @id OR to_id = @id', // accounts only; here in case that changes
  instagib_inbox: 'player_id = @id',
  instagib_letters: 'player_id = @id', // written to them alone
  instagib_code_redemptions: 'player_id = @id',
  instagib_challenges: 'player_id = @id',
  instagib_goal_sets: 'player_id = @id',
  instagib_achievements: 'player_id = @id',
  instagib_ach_stats: 'player_id = @id',
  instagib_shelf: 'player_id = @id',
  instagib_cards: 'player_id = @id',
  instagib_friends: 'player_id = @id OR target_id = @id', // accounts only; here in case that changes
  instagib_friend_settings: 'player_id = @id',
  instagib_hub_partners: 'player_id = @id OR partner_id = @id', // accounts only; here in case that changes
  instagib_hub_marks: 'player_id = @id',
  instagib_hub_runs: 'player_id = @id',
  instagib_casino_accounts: 'player_id = @id', // accounts only; here in case that changes
  instagib_casino_open: 'player_id = @id',
  instagib_casino_rounds: 'player_id = @id',
  instagib_casino_secrets: 'player_id = @id',
  instagib_ranked: 'player_id = @id',
  instagib_ranked_seasons: 'player_id = @id',
  instagib_ranked_pairs: 'player_id = @id OR rival_id = @id',
  instagib_weekly_challenge: 'player_id = @id',
  instagib_weekly_replay: 'player_id = @id',
  instagib_weekly_runs: 'player_id = @id',
  instagib_feedback: 'player_id = @id',
  instagib_reports: 'target_id = @id OR reporter_id = @id',
  instagib_staff_actions: 'player_id = @id',
  instagib_period_stats: 'player_id = @id',
  instagib_stats: 'player_id = @id',
  instagib_wavedash_accounts: 'user_id = @id',
  instagib_sessions: 'user_id = @id',
  instagib_password_links: 'user_id = @id',
  instagib_users: 'id = @id AND is_guest = 1',
  instagib_audit: null, // the row stays, without the person: see `forget`
  instagib_codes: null, // made by staff
  instagib_browser_errors: null,
  instagib_casino_days: null,
  instagib_casino_pots: null,
  instagib_concurrency: null,
  instagib_day_totals: null,
  instagib_events: null, // the calendar
  instagib_held_names: null, // of deleted accounts, unreadable
  instagib_meta: null,
  instagib_mint_counters: null,
  instagib_reopen: null, // rooms, for ten minutes
};

// The log keeps what happened and when, under an ID that now leads nowhere. Name
// and address go; so do the name and a feedback title inside `detail`.
const namesOf = sqlite.prepare(
  `SELECT username FROM instagib_users WHERE id = @id UNION SELECT user_name FROM instagib_stats WHERE player_id = @id
    UNION SELECT actor_name FROM instagib_audit WHERE actor_id = @id AND actor_id <> ''`,
).pluck();
const logged = sqlite.prepare(
  `SELECT id, actor_id = @id AS own, detail FROM instagib_audit WHERE actor_id = @id AND actor_id <> ''
    UNION SELECT id, actor_id = @id, detail FROM instagib_audit WHERE target_id = @id AND target_id <> ''`,
);
const blankOwn = sqlite.prepare(`UPDATE instagib_audit SET actor_name = '', ip = '', detail = @detail WHERE id = @row`);
const blankDetail = sqlite.prepare('UPDATE instagib_audit SET detail = @detail WHERE id = @row'); // somebody else's name and address
function forget(id: string): void {
  const names = (namesOf.all({ id }) as string[]).filter((n) => n && n !== NO_NAME);
  const quoted = names.map((n) => JSON.stringify(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // Any value that is the name, except where the game's own words stand (somebody may be called "ffa").
  const theirs = quoted ? new RegExp(`(?<!"(?:mode|src|step|type)":)(?:${quoted})`, 'gi') : null;
  for (const r of logged.all({ id }) as { id: number; own: number; detail: string }[]) {
    let detail = theirs ? r.detail.replace(theirs, '""') : r.detail;
    if (r.own) detail = detail.replace(/"title":"(?:[^"\\]|\\.)*"?/, '"title":""');
    if (r.own) blankOwn.run({ row: r.id, detail });
    else if (detail !== r.detail) blankDetail.run({ row: r.id, detail });
  }
}

// Prepared on first use: other modules make some of these tables.
let wipe: Statement[] | null = null;
export function pruneGuests(limit: number, now = Date.now()): number {
  const ids = idle.all({ cutoff: now - SESSION_MAX_AGE, limit }) as string[];
  if (ids.length === 0) return 0;
  flushWrites(); // log rows still waiting
  wipe ??= Object.entries(WIPE).flatMap(([table, where]) => (where ? sqlite.prepare(`DELETE FROM ${table} WHERE ${where}`) : []));
  const statements = wipe;
  sqlite.transaction(() => {
    for (const id of ids) {
      forget(id);
      for (const stmt of statements) stmt.run({ id });
    }
  })();
  return ids.length;
}

// A few at a time, and fewer while a match is on.
export function startGuestPrune(): void {
  setInterval(() => {
    try {
      const n = pruneGuests(matchIsLive() ? 2 : 25);
      if (n > 0) console.log(`[guests] ${n} idle guests deleted`);
    } catch (err) {
      console.error('[guests] prune failed', err);
    }
  }, 5 * 60_000).unref();
}
