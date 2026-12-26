// What staff do about a player: a note, a warning, a new name, no chat for a while,
// off the leaderboards, a new rating, no online play. By hand only: nothing in the
// game calls act(). Each one is a row that says who, why and until when, has a line
// in the log, tells the player in plain words, and can be taken back.
//
// A player's page never learns who did it, and nobody else learns that it happened.

import { ABOUT, ACTION_REASONS, SUPPORT, type ActionReason, type Restriction, type Standing } from '../src/game/moderation';
import { ACTION_KINDS, LENGTHS, LENGTHS_OF, type ActionKind, type Length } from '../src/game/staff-lists';
import type { ActError, ActionView } from '../src/admin/people';
import { nameProblem } from './account-names';
import { findUserById, logEvent, RANKED_BASE_RATING } from './db';
import { pluck, q } from './economy';
import { holdName, nameOf, nameTaken } from './gone';
import { NO_NAME } from './guest-color';
import { letterCame } from './letters';
import './moderation-tables';
import { clearRankedTitles } from './ranked-title';
import { insertMessage } from './rewards';
import { clearBoardPage } from './seo-pages';
import { sqlite } from './sqlite';

export type Staff = { id: string; name: string; ip?: string };

// ── Who may not chat or play online right now ────────────────────────────────
// Asked with every chat line and every match, so it is in memory. Few rows.
type Ban = Restriction & { action: number };
const bans: Record<'mute' | 'suspend', Map<string, Ban>> = { mute: new Map(), suspend: new Map() };
type Held = { id: number; player_id: string; kind: 'mute' | 'suspend'; until: number; reason: ActionReason };
const IN_FORCE = `kind IN ('mute', 'suspend') AND undone_at = 0 AND (until = 0 OR until > @now)`;
function readBans(playerId: string | null, now: number): void {
  if (playerId === null) for (const m of Object.values(bans)) m.clear();
  else for (const m of Object.values(bans)) m.delete(playerId);
  const rows = (playerId === null
    ? q(`SELECT id, player_id, kind, until, reason FROM instagib_staff_actions WHERE ${IN_FORCE} ORDER BY id`).all({ now })
    : q(`SELECT id, player_id, kind, until, reason FROM instagib_staff_actions WHERE player_id = @playerId AND ${IN_FORCE} ORDER BY id`).all({ playerId, now })) as Held[];
  for (const r of rows) bans[r.kind].set(r.player_id, { until: r.until, reason: r.reason, action: r.id }); // the newest one counts
}
readBans(null, Date.now());

function banOf(kind: 'mute' | 'suspend', playerId: string, now: number): Restriction | null {
  const b = playerId ? bans[kind].get(playerId) : undefined;
  return b && (b.until === 0 || b.until > now) ? { until: b.until, reason: b.reason } : null;
}
export const suspended = (playerId: string, now = Date.now()): Restriction | null => banOf('suspend', playerId, now);
// Somebody who can't play online can't write to those who do either.
export const muted = (playerId: string, now = Date.now()): Restriction | null => banOf('mute', playerId, now) ?? suspended(playerId, now);
export const standingOf = (playerId: string, now = Date.now()): Standing => ({ muted: banOf('mute', playerId, now), suspended: suspended(playerId, now) });

// The game server: a new name in the match, out of it when suspended.
type Change = { kind: ActionKind; name: string; old: string }; // `old`: their name before it, the same unless it was changed
const listeners = new Set<(playerId: string, change: Change) => void>();
export const onStaffAction = (fn: (playerId: string, change: Change) => void): void => { listeners.add(fn); };

// ── What the player reads ────────────────────────────────────────────────────
const FOR: Record<Length, string> = { hour: 'for an hour', day: 'for a day', week: 'for a week', good: 'for good' };
const WRONG = `If we got it wrong, write to ${SUPPORT}.`;
type Letter = { title: string; body: string };
function letterFor(kind: ActionKind, reason: ActionReason, length: Length, names: { old: string; now: string }): Letter | null {
  const why = `This is because of ${ABOUT[reason]}.`;
  switch (kind) {
    case 'note': return null;
    case 'warn': return { title: 'A warning', body: `${why} Please stop. Next time we may mute or suspend you. ${WRONG}` };
    case 'mute': return { title: `You are muted ${FOR[length]}`, body: `${why} You can play, but not write in chat. ${WRONG}` };
    case 'suspend': return { title: `You are suspended ${FOR[length]}`, body: `${why} You can't play online. Practice and bots still work. ${WRONG}` };
    case 'boards': return { title: 'You are off the leaderboards', body: `${why} You can play on as before. ${WRONG}` };
    case 'rating': return { title: 'Your rating starts again', body: `${why} Play your placement matches to get a new one. ${WRONG}` };
    case 'name': return { title: `You are ${names.now} now`, body: `Your old name, ${names.old}, doesn't fit our rules. Sign in with the new one from now on. ${WRONG}` };
  }
}
const BACK: Record<Exclude<ActionKind, 'note'>, (name: string) => Letter> = {
  warn: () => ({ title: 'We took our warning back', body: 'Sorry about that.' }),
  mute: () => ({ title: 'You can chat again', body: 'We took it back.' }),
  suspend: () => ({ title: 'You can play online again', body: 'We took it back. Welcome.' }),
  boards: () => ({ title: 'You are back on the leaderboards', body: 'We took it back.' }),
  rating: () => ({ title: 'You have your rating back', body: 'What you won since then counts on top.' }),
  name: (name) => ({ title: `You are ${name} again`, body: 'You have your old name back. Sign in with it from now on.' }),
};

// ── What each one changes ────────────────────────────────────────────────────
// What an undo needs. `letter`: the one that was sent.
type Prior = { letter?: number; name?: string; ranked?: RankedNumbers };
type RankedNumbers = Record<(typeof RANKED)[number], number>;
const RANKED = ['rating', 'peak', 'games', 'season_games', 'back_games', 'wins', 'losses', 'streak'] as const;
const rankedOf = (id: string): RankedNumbers | undefined => q(`SELECT ${RANKED.join(', ')} FROM instagib_ranked WHERE player_id = ?`).get(id) as RankedNumbers | undefined;
const setRanked = (id: string, r: RankedNumbers): void => { q(`UPDATE instagib_ranked SET ${RANKED.map((c) => `${c} = @${c}`).join(', ')} WHERE player_id = @id`).run({ ...r, id }); };
const setOffBoards = (id: string, off: boolean): void => { q('UPDATE instagib_users SET off_boards = ? WHERE id = ?').run(off ? 1 : 0, id); };

// Every place that keeps a copy of the name. The log keeps the one of its time.
function rename(id: string, name: string, guest: boolean): void {
  if (guest) q('UPDATE instagib_users SET username = ? WHERE id = ?').run(name, id); // username_lower is made of their ID (guests.ts)
  else q('UPDATE instagib_users SET username = ?, username_lower = ? WHERE id = ?').run(name, name.toLowerCase(), id);
  for (const t of ['instagib_stats', 'instagib_period_stats', 'instagib_ranked', 'instagib_weekly_challenge']) q(`UPDATE ${t} SET user_name = ? WHERE player_id = ?`).run(name, id);
}
const taken = (lower: string): boolean => !!q('SELECT 1 FROM instagib_users WHERE username_lower = ?').get(lower);
// One nobody has, for staff who don't want to think of one.
function freeName(): string {
  for (;;) {
    const name = `Player${10_000 + Math.floor(Math.random() * 90_000)}`;
    if (!nameTaken(name.toLowerCase())) return name;
  }
}

// Whose name this was until staff changed it: signing in with it still works. Not
// once it is somebody else's.
export function renamedFrom(lower: string): string | undefined {
  return pluck(`SELECT player_id FROM instagib_staff_actions WHERE kind = 'name' AND undone_at = 0 AND lower(json_extract(prior, '$.name')) = ? ORDER BY id DESC LIMIT 1`).get(lower) as string | undefined;
}

// ── Doing it ─────────────────────────────────────────────────────────────────
export type ActInput = { kind?: unknown; reason?: unknown; length?: unknown; note?: unknown; name?: unknown };
const NOTE_MAX = 500;
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
type Acted = { ok: true; id: number; until: number; name: string } | { ok: false; error: ActError };

export function act(by: Staff, playerId: string, input: ActInput, now = Date.now()): Acted {
  const no = (error: ActError): Acted => ({ ok: false, error });
  const kind = oneOf(ACTION_KINDS, input.kind);
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, NOTE_MAX) : '';
  const reason = oneOf(ACTION_REASONS, input.reason);
  if (!kind || (kind === 'note' ? !note : !reason)) return no('bad_request');
  const lengths = LENGTHS_OF[kind];
  const length = lengths ? oneOf(lengths, input.length) : 'good';
  if (!length) return no('bad_request');
  const who = findUserById(playerId);
  if (!who) return no('not_found');
  if (who.isAdmin && kind !== 'note') return no('staff'); // a slip must not lock staff out
  const until = LENGTHS[length] ? now + LENGTHS[length] : 0;

  const prior: Prior = {};
  let name = who.username;
  if (kind === 'name') {
    prior.name = who.username;
    if (who.isGuest) name = NO_NAME;
    else {
      name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : freeName();
      if (nameProblem(name)) return no('bad_name');
      if (nameTaken(name.toLowerCase(), now)) return no('taken');
    }
    if (name === who.username) return no('already');
  }
  if (kind === 'boards' && pluck('SELECT off_boards FROM instagib_users WHERE id = ?').get(playerId)) return no('already');
  if (kind === 'rating') {
    prior.ranked = rankedOf(playerId);
    if (!prior.ranked) return no('unranked');
  }

  const id = sqlite.transaction((): number => {
    if (kind === 'name') {
      rename(playerId, name, who.isGuest);
      if (!who.isGuest) holdName(who.username.toLowerCase(), now); // not for whoever comes along next
    }
    if (kind === 'boards') setOffBoards(playerId, true);
    if (kind === 'rating') setRanked(playerId, { rating: RANKED_BASE_RATING, peak: RANKED_BASE_RATING, games: 0, season_games: 0, back_games: 0, wins: 0, losses: 0, streak: 0 });
    const letter = reason && letterFor(kind, reason, length, { old: who.username, now: name });
    if (letter) prior.letter = insertMessage(playerId, { kind: 'system', ...letter }, now);
    return Number(q('INSERT INTO instagib_staff_actions (at, player_id, kind, reason, until, note, prior, done_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(now, playerId, kind, reason ?? '', until, note, JSON.stringify(prior), by.id).lastInsertRowid);
  })();
  settle(playerId, kind, { now: name, old: who.username }, now);
  letterCame(playerId);
  logEvent({ event: `admin.${kind}`, actorId: by.id, actorName: by.name, targetId: playerId, detail: { action: id, ...(reason && { reason }), ...(lengths && { length }) }, ip: by.ip, now });
  return { ok: true, id, until, name };
}

function settle(playerId: string, kind: ActionKind, name: { now: string; old: string }, now: number): void {
  if (kind === 'mute' || kind === 'suspend') readBans(playerId, now);
  if (kind === 'name' || kind === 'boards' || kind === 'rating') {
    clearRankedTitles();
    clearBoardPage();
  }
  for (const fn of listeners) fn(playerId, { kind, name: name.now, old: name.old });
}

type ActionRow = { id: number; at: number; player_id: string; kind: ActionKind; reason: ActionReason | ''; until: number; note: string; prior: string; done_by: string; undone_at: number; undone_by: string };
const actionRow = (id: number): ActionRow | undefined => q('SELECT * FROM instagib_staff_actions WHERE id = ?').get(id) as ActionRow | undefined;

// ── Taking it back ───────────────────────────────────────────────────────────
export function undo(by: Staff, actionId: number, now = Date.now()): Acted {
  const no = (error: ActError): Acted => ({ ok: false, error });
  const a = actionRow(actionId);
  if (!a) return no('not_found');
  if (a.undone_at) return no('undone');
  const who = findUserById(a.player_id);
  if (!who) return no('not_found');
  const prior = JSON.parse(a.prior) as Prior;
  let name = who.username;
  if (a.kind === 'name') {
    name = prior.name ?? name;
    if (!who.isGuest && taken(name.toLowerCase())) return no('taken');
  }
  sqlite.transaction(() => {
    if (a.kind === 'name') rename(a.player_id, name, who.isGuest);
    if (a.kind === 'boards') setOffBoards(a.player_id, false);
    if (a.kind === 'rating' && prior.ranked) {
      const was = prior.ranked;
      const since = rankedOf(a.player_id);
      if (since) setRanked(a.player_id, {
        rating: Math.max(100, was.rating + since.rating - RANKED_BASE_RATING),
        peak: Math.max(was.peak, was.rating + since.rating - RANKED_BASE_RATING),
        games: was.games + since.games, season_games: was.season_games + since.season_games, back_games: was.back_games,
        wins: was.wins + since.wins, losses: was.losses + since.losses, streak: since.games ? since.streak : was.streak,
      });
    }
    // An older mute under this one would come back to life: all of them go.
    if (a.kind === 'mute' || a.kind === 'suspend') q(`UPDATE instagib_staff_actions SET undone_at = @now, undone_by = @by WHERE player_id = @player AND kind = @kind AND undone_at = 0 AND (until = 0 OR until > @now)`).run({ now, by: by.id, player: a.player_id, kind: a.kind });
    q('UPDATE instagib_staff_actions SET undone_at = ?, undone_by = ? WHERE id = ?').run(now, by.id, a.id);
    // Not read yet: as if it had never been sent.
    const unread = prior.letter ? q('DELETE FROM instagib_inbox WHERE id = ? AND player_id = ? AND read_at = 0').run(prior.letter, a.player_id).changes > 0 : false;
    const over = a.until > 0 && a.until <= now;
    if (a.kind !== 'note' && !over && !(unread && a.kind === 'warn')) insertMessage(a.player_id, { kind: 'system', ...BACK[a.kind](name) }, now);
  })();
  settle(a.player_id, a.kind, { now: name, old: who.username }, now);
  letterCame(a.player_id);
  logEvent({ event: 'admin.undo', actorId: by.id, actorName: by.name, targetId: a.player_id, detail: { action: a.id, was: a.kind }, ip: by.ip, now });
  return { ok: true, id: a.id, until: a.until, name };
}

// ── For the staff page ───────────────────────────────────────────────────────
export function actionsOn(playerId: string, now = Date.now(), limit = 50): ActionView[] {
  const rows = q('SELECT * FROM instagib_staff_actions WHERE player_id = ? ORDER BY id DESC LIMIT ?').all(playerId, limit) as ActionRow[];
  return rows.map((a) => ({
    id: a.id, at: a.at, kind: a.kind, reason: a.reason, until: a.until, note: a.note,
    old: (JSON.parse(a.prior) as Prior).name ?? '',
    by: nameOf(a.done_by), undoneAt: a.undone_at, undoneBy: a.undone_by && nameOf(a.undone_by),
    on: !a.undone_at && (a.until === 0 || a.until > now),
  }));
}
export const isOffBoards = (playerId: string): boolean => !!pluck('SELECT off_boards FROM instagib_users WHERE id = ?').get(playerId);
