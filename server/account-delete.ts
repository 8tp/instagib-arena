// "Delete my account": the player goes from every table, for good. What other
// people own stays whole: their finished sales and trades, their items' history,
// their match results and log rows keep standing, with GONE (server/gone.ts) where
// this player was.
//
// SQLite runs on the game thread. Finding the player inside other people's rows
// means reading whole tables, so that is done first, in slices, while matches go
// on; the player is out of the game and signed out everywhere by then, so nothing
// new appears. The change itself is one transaction and only touches known rows.
// Thousands of matches make thousands of log rows, though: of those only the last
// few hundred are left to the transaction. If the server stops before it, the
// account is still there, with a shorter log, and its owner asks again.

import { randomBytes } from 'node:crypto';
import { lockOut, logEvent } from './db';
import { pluck, q } from './economy';
import { forgetFriends } from './friends';
import { GONE, GONE_NAME, holdName } from './gone';
import { NO_NAME } from './guest-color';
import { WIPE } from './guests';
import { clearRankedTitles } from './ranked-title';
import { clearBoardPage } from './seo-pages';
import { forgetBattles } from './battle-rows';
import { forgetPartner } from './hub-marks';
import { sqlite } from './sqlite';
import { flushWrites, matchIsLive } from './write-buffer';

type Who = { id: string; now: number; lower: string; keep: Set<string>; found: Found; clean: (text: string) => string };
// Row IDs in tables where the player is part of somebody else's row.
type Found = { events: number[]; lastEvent: number; careers: number[]; guests: string[]; names: Set<string> };

// ── The player out of a text ─────────────────────────────────────────────────
// Fields that hold the game's own words: somebody may be called "epic".
const GAME_WORDS = new Set(['mode', 'src', 'step', 'type', 'case', 'def', 'defs', 'tier', 'quality', 'slot', 'effect', 'origin', 'pay', 'status', 'uid', 'uids', 'give', 'get']);
function cleaner(id: string, seen: ReadonlySet<string>): Who['clean'] {
  const theirs = pluck(
    `SELECT username FROM instagib_users WHERE id = @id UNION SELECT user_name FROM instagib_stats WHERE player_id = @id
      UNION SELECT actor_name FROM instagib_audit WHERE actor_id = @id AND actor_id <> ''`,
  ).all({ id }) as string[];
  const names = [...new Set([...theirs, ...seen])].filter((n) => n && n !== NO_NAME && n !== 'Player');
  const any = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const name = any ? new RegExp(`(?<![\\w.])(?:${any})(?!\\w|\\.\\w)`, 'gi') : null;
  const self = new RegExp(`(?<!\\w)${id}(?!\\w)`, 'g');
  const words = (s: string): string => (name ? s.replace(name, GONE_NAME) : s);
  const walk = (v: unknown, key = ''): unknown => {
    if (typeof v === 'string') return GAME_WORDS.has(key) ? v : words(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return (text) => {
    const s = text.replace(self, GONE);
    if (!/^[[{]/.test(s)) return words(s);
    try {
      return JSON.stringify(walk(JSON.parse(s)));
    } catch {
      return words(s); // a long one, cut off
    }
  };
}

// ── Tables other people are in too, in this order ────────────────────────────
export const SHARED: Record<string, (w: Who) => number> = {
  instagib_trades(w) {
    q(`UPDATE instagib_trades SET state = 'cancelled', resolved_at = @now WHERE state = 'pending' AND (from_id = @id OR to_id = @id)`).run({ id: w.id, now: w.now });
    const rows = q('SELECT id, from_id, to_id, give, get, note FROM instagib_trades WHERE from_id = @id OR to_id = @id').all({ id: w.id }) as {
      id: number; from_id: string; to_id: string; give: string; get: string; note: string;
    }[];
    for (const t of rows) {
      const mine = t.from_id === w.id;
      if ((mine ? t.to_id : t.from_id) === GONE) {
        q('DELETE FROM instagib_trades WHERE id = ?').run(t.id);
        continue;
      }
      for (const uid of [...(JSON.parse(t.give) as string[]), ...(JSON.parse(t.get) as string[])]) w.keep.add(uid);
      q('UPDATE instagib_trades SET from_id = ?, to_id = ?, note = ? WHERE id = ?').run(mine ? GONE : t.from_id, mine ? t.to_id : GONE, mine ? '' : w.clean(t.note), t.id);
    }
    return rows.length;
  },
  // Sales stay: the other side's list and everybody's price history are made of them.
  instagib_market(w) {
    return (
      q(`DELETE FROM instagib_market WHERE seller_id = ? AND state <> 'sold'`).run(w.id).changes +
      q(`UPDATE instagib_market SET seller_id = '${GONE}', seller_net = '' WHERE seller_id = ?`).run(w.id).changes +
      q(`UPDATE instagib_market SET buyer_id = '${GONE}' WHERE buyer_id = ?`).run(w.id).changes
    );
  },
  // An item that changed hands is still shown in somebody's sales or trades: it
  // stays as a destroyed one. The rest was only ever theirs.
  instagib_items(w) {
    const uids = pluck('SELECT uid FROM instagib_items WHERE owner_id = ?').all(w.id) as string[];
    for (const uid of uids) {
      if (w.keep.has(uid) || q(`SELECT 1 FROM instagib_item_events WHERE uid = ? AND kind IN ('sale', 'trade')`).get(uid)) {
        q(`UPDATE instagib_items SET owner_id = '${GONE}', state = CASE WHEN state = 'revoked' THEN state ELSE 'salvaged' END, updated_at = ? WHERE uid = ?`).run(w.now, uid);
      } else {
        q('DELETE FROM instagib_item_events WHERE uid = ?').run(uid);
        q('DELETE FROM instagib_items WHERE uid = ?').run(uid);
      }
    }
    return uids.length;
  },
  instagib_item_events(w) {
    const late = pluck(`SELECT id FROM instagib_item_events WHERE id > @last AND ${IN_EVENT}`).all({ id: w.id, last: w.found.lastEvent }) as number[];
    let n = 0;
    for (const row of [...w.found.events, ...late]) {
      const e = q('SELECT from_id, to_id, meta FROM instagib_item_events WHERE id = ?').get(row) as { from_id: string; to_id: string; meta: string } | undefined;
      if (!e) continue; // gone with its item
      const swap = (x: string): string => (x === w.id ? GONE : x);
      n += q('UPDATE instagib_item_events SET from_id = ?, to_id = ?, meta = ? WHERE id = ?').run(swap(e.from_id), swap(e.to_id), w.clean(e.meta), row).changes;
    }
    return n;
  },
  // Other people's achievements count whom they met, by ID. The count stays.
  instagib_ach_stats(w) {
    q('DELETE FROM instagib_ach_stats WHERE player_id = ?').run(w.id);
    const as = `"${GONE}:${randomBytes(6).toString('hex')}"`;
    for (const row of w.found.careers) q('UPDATE instagib_ach_stats SET data = replace(data, ?, ?) WHERE rowid = ?').run(JSON.stringify(w.id), as, row);
    return w.found.careers.length;
  },
  // Whom somebody has traded with in the Plaza is only counted. The count stays.
  instagib_hub_partners: (w) => q('DELETE FROM instagib_hub_partners WHERE player_id = ?').run(w.id).changes + forgetPartner(w.id),
  // A case battle was the other one's too, and the things they won in it.
  instagib_battles: (w) => forgetBattles(w.id),
  // The log: their rows go. One that is just as much about somebody who is still
  // here stays without them, and so does what they did as staff.
  instagib_audit(w) {
    const n = OWN_LOG.reduce((sum, where) => sum + q(`DELETE FROM instagib_audit WHERE ${where}`).run({ id: w.id }).changes, 0);
    const rows = q(
      `SELECT id, actor_id, target_id, detail FROM instagib_audit WHERE actor_id = @id AND actor_id <> ''
        UNION SELECT id, actor_id, target_id, detail FROM instagib_audit WHERE target_id = @id AND target_id <> ''`,
    ).all({ id: w.id }) as { id: number; actor_id: string; target_id: string; detail: string }[];
    for (const r of rows) {
      if (r.actor_id === w.id) q(`UPDATE instagib_audit SET actor_id = '${GONE}', actor_name = '${GONE_NAME}', ip = '' WHERE id = ?`).run(r.id);
      if (r.target_id === w.id) q(`UPDATE instagib_audit SET target_id = '${GONE}' WHERE id = ?`).run(r.id);
      const detail = w.clean(r.detail);
      if (detail !== r.detail) q('UPDATE instagib_audit SET detail = ? WHERE id = ?').run(detail, r.id);
    }
    return n + rows.length;
  },
  // About them: gone. What they told us about somebody else stays, without them; so
  // does what they did as staff.
  instagib_reports(w) {
    const n = q('DELETE FROM instagib_reports WHERE target_id = ?').run(w.id).changes
      + q(`UPDATE instagib_reports SET reporter_id = '${GONE}', reporter_net = '' WHERE reporter_id = ?`).run(w.id).changes
      + q(`UPDATE instagib_reports SET closed_by = '${GONE}' WHERE closed_by = ?`).run(w.id).changes;
    // Named in a line of chat that was reported.
    const rows = q('SELECT id, facts FROM instagib_reports WHERE instr(lower(facts), ?)').all(w.lower) as { id: number; facts: string }[];
    for (const r of rows) q('UPDATE instagib_reports SET facts = ? WHERE id = ?').run(w.clean(r.facts), r.id);
    return n + rows.length;
  },
  instagib_staff_actions(w) {
    const n = q('DELETE FROM instagib_staff_actions WHERE player_id = ?').run(w.id).changes
      + q(`UPDATE instagib_staff_actions SET done_by = '${GONE}' WHERE done_by = ?`).run(w.id).changes
      + q(`UPDATE instagib_staff_actions SET undone_by = '${GONE}' WHERE undone_by = ?`).run(w.id).changes;
    const rows = q('SELECT id, note FROM instagib_staff_actions WHERE instr(lower(note), ?)').all(w.lower) as { id: number; note: string }[];
    for (const r of rows) q('UPDATE instagib_staff_actions SET note = ? WHERE id = ?').run(w.clean(r.note), r.id);
    return n + rows.length;
  },
  // A letter to them alone goes; one they sent as staff stays.
  instagib_letters: (w) =>
    q('DELETE FROM instagib_letters WHERE player_id = ?').run(w.id).changes + q(`UPDATE instagib_letters SET sent_by = '${GONE}' WHERE sent_by = ?`).run(w.id).changes,
  instagib_codes: (w) => q(`UPDATE instagib_codes SET created_by = '${GONE}' WHERE created_by = ?`).run(w.id).changes,
  // Rooms kept over a restart: a ranked opponent, and a name like "Nova's Lobby".
  instagib_reopen(w) {
    const rows = q('SELECT id, room FROM instagib_reopen').all() as { id: string; room: string }[];
    for (const r of rows) q('UPDATE instagib_reopen SET room = ? WHERE id = ?').run(w.clean(r.room), r.id);
    return rows.length;
  },
  // With the name free, a guest who had picked it too would be shown by it again.
  instagib_users(w) {
    let renamed = 0;
    // A guest may have signed up or given their rowid to a new guest by now.
    for (const guest of w.found.guests) {
      const id = pluck('UPDATE instagib_users SET username = ? WHERE id = ? AND is_guest = 1 AND lower(username) = ? RETURNING id').get(NO_NAME, guest, w.lower) as string | undefined;
      if (!id) continue;
      renamed++;
      for (const t of ['instagib_stats', 'instagib_period_stats']) q(`UPDATE ${t} SET user_name = ? WHERE player_id = ?`).run(NO_NAME, id);
    }
    holdName(w.lower, w.now);
    return q('DELETE FROM instagib_users WHERE id = ?').run(w.id).changes + renamed;
  },
};
// Nothing in here is anybody's. Every other table has a line in SHARED, or one in
// WIPE (guests.ts) that takes the player's own rows; tests/account-delete.test.ts
// asks the database which tables there are.
export const NOBODYS = ['instagib_browser_errors', 'instagib_casino_days', 'instagib_casino_pots', 'instagib_concurrency', 'instagib_day_totals', 'instagib_events', 'instagib_held_names', 'instagib_meta', 'instagib_mint_counters'];

// ── Before the transaction, a slice at a time ────────────────────────────────
const somebodyElse = (col: string): string => `EXISTS (SELECT 1 FROM instagib_users u WHERE u.id = ${col} AND u.id <> @id)`;
const OWN_LOG = [
  `actor_id = @id AND actor_id <> '' AND event NOT LIKE 'admin.%' AND NOT ${somebodyElse('target_id')}`,
  `target_id = @id AND target_id <> '' AND actor_id <> @id AND NOT ${somebodyElse('actor_id')}`,
];
const LOG_SLICE = 200;
const LOG_LEFT = 400; // for the transaction
async function shortenLog(id: string, names: Set<string>): Promise<void> {
  let n = pluck(`SELECT COUNT(*) FROM instagib_audit WHERE actor_id = ? AND actor_id <> ''`).get(id) as number;
  const slice = pluck(`DELETE FROM instagib_audit WHERE id IN (SELECT id FROM instagib_audit WHERE ${OWN_LOG[0]} LIMIT ${LOG_SLICE}) RETURNING actor_name`);
  for (; n > LOG_LEFT; n -= LOG_SLICE) {
    const gone = slice.all({ id }) as string[];
    if (gone.length === 0) break;
    for (const name of gone) names.add(name);
    await breathe();
  }
}
const IN_EVENT = '(from_id = @id OR to_id = @id OR instr(meta, @id))';
const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
async function search(id: string, lower: string): Promise<Found> {
  const names = new Set<string>();
  await shortenLog(id, names);
  const read = async <T extends number | string = number>(table: string, slice: number, where: string, column = 'rowid'): Promise<[T[], number]> => {
    const end = (pluck(`SELECT MAX(rowid) FROM ${table}`).get() as number | null) ?? 0;
    const stmt = pluck(`SELECT ${column} FROM ${table} WHERE rowid > @from AND rowid <= @to AND ${where}`);
    const rows: T[] = [];
    for (let from = 0; from < end; from += slice) {
      rows.push(...(stmt.all({ from, to: from + slice, id, lower }) as T[]));
      await breathe();
    }
    return [rows, end];
  };
  const [events, lastEvent] = await read('instagib_item_events', 2_000, IN_EVENT);
  const [careers] = await read('instagib_ach_stats', 250, 'player_id <> @id AND instr(data, @id)');
  const [guests] = await read<string>('instagib_users', 2_000, 'is_guest = 1 AND lower(username) = @lower AND id <> @id', 'id');
  return { events, lastEvent, careers, guests, names };
}

// A few milliseconds for most accounts. One with hundreds of items (50 ms and up)
// waits a little for a moment without a match, if there is one.
const MANY_ITEMS = 100;
async function quietMoment(id: string): Promise<void> {
  if ((pluck('SELECT COUNT(*) FROM instagib_items WHERE owner_id = ?').get(id) as number) < MANY_ITEMS) return;
  for (let i = 0; i < 40 && matchIsLive(); i++) await new Promise((resolve) => setTimeout(resolve, 250));
}

// ── Deleting ─────────────────────────────────────────────────────────────────
const listeners = new Set<(id: string, username: string) => void>();
// The game server: out of every match and off every socket, now.
export const onLeaving = (fn: (id: string, username: string) => void): void => { listeners.add(fn); };

type Row = { username: string; username_lower: string; is_admin: number };
const accountRow = (id: string): Row | undefined => q('SELECT username, username_lower, is_admin FROM instagib_users WHERE id = ? AND is_guest = 0').get(id) as Row | undefined;
export function onlyAdmin(id: string): boolean {
  return !!accountRow(id)?.is_admin && (pluck('SELECT COUNT(*) FROM instagib_users WHERE is_admin = 1').get() as number) === 1;
}

export type Deleted = 'ok' | 'last_admin' | 'login_required';
export async function deleteAccount(id: string): Promise<Deleted> {
  const row = accountRow(id);
  if (!row) return 'login_required';
  if (onlyAdmin(id)) return 'last_admin';
  lockOut(id, true);
  try {
    for (const fn of listeners) fn(id, row.username);
    const found = await search(id, row.username_lower);
    await quietMoment(id);
    if (onlyAdmin(id)) return 'last_admin'; // the other one left meanwhile
    const started = performance.now();
    flushWrites(); // log rows still waiting
    let rows = 0;
    const tell = sqlite.transaction(() => {
      const w: Who = { id, now: Date.now(), lower: row.username_lower, keep: new Set(), found, clean: cleaner(id, found.names) };
      const after = forgetFriends(id);
      for (const part of Object.values(SHARED)) rows += part(w);
      for (const [table, where] of Object.entries(WIPE)) if (where && !(table in SHARED)) rows += q(`DELETE FROM ${table} WHERE ${where}`).run({ id }).changes;
      return after;
    })();
    clearRankedTitles();
    clearBoardPage();
    tell();
    logEvent({ event: 'account.deleted' }); // that it happened, not to whom
    console.log(`[account] one deleted: ${rows} rows, ${Math.round(performance.now() - started)} ms`);
    return 'ok';
  } finally {
    lockOut(id, false);
  }
}
