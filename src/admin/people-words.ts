// The words staff read for reasons, actions and lengths. What a player reads about
// them is in src/game/moderation.ts and server/moderation.ts.
import type { ActionReason } from '../game/moderation';
import type { SymbolName } from '../kit';
import type { ActionKind, Length } from '../game/staff-lists';

export const REASON: Record<ActionReason | 'stick', string> = { stick: 'Not like a controller', cheating: 'Cheating', name: 'Name', chat: 'Chat', leaving: 'Leaving or stalling', matches: 'Arranged matches', other: 'Something else' };
export const REASON_SYM: Record<ActionReason | 'stick', SymbolName> = { stick: 'pad', cheating: 'target', name: 'name', chat: 'chat', leaving: 'leave', matches: 'duel', other: 'flag' };
export const LENGTH: Record<Length, string> = { hour: 'An hour', day: 'A day', week: 'A week', good: 'For good' };
const FOR: Record<Length, string> = { hour: 'for an hour', day: 'for a day', week: 'for a week', good: 'for good' };

// `does`: what happens, one line. `button`: with what is chosen in it.
type Kind = { word: string; sym: SymbolName; does: string; button: (l: Length) => string; done: (name: string, l: Length) => string };
export const ACTION: Record<ActionKind, Kind> = {
  warn: { word: 'Warn', sym: 'news', does: 'They get a letter with the reason. Nothing else changes.', button: () => 'Send the warning', done: (n) => `Warned ${n}` },
  mute: { word: 'Mute', sym: 'chat', does: 'They play as before, but can’t write in chat. They get a letter.', button: (l) => `Mute ${FOR[l]}`, done: (n, l) => `Muted ${n} ${FOR[l]}` },
  suspend: { word: 'Suspend', sym: 'block', does: 'Out of their match now, and no online play. Practice and bots still work. They get a letter.', button: (l) => `Suspend ${FOR[l]}`, done: (n, l) => `Suspended ${n} ${FOR[l]}` },
  name: { word: 'New name', sym: 'name', does: 'Their name changes everywhere at once. They sign in with the new one, and the old one still finds them. They get a letter.', button: () => 'Change the name', done: (n) => `They are ${n} now` },
  boards: { word: 'Off the boards', sym: 'bars', does: 'No longer on any leaderboard. They play as before, and get a letter.', button: () => 'Take them off', done: (n) => `Took ${n} off the leaderboards` },
  rating: { word: 'New rating', sym: 'ranked', does: 'Their rating starts again with placement matches. They get a letter.', button: () => 'Start it again', done: (n) => `${n}’s rating starts again` },
  note: { word: 'Note', sym: 'pencil', does: 'For staff only. The player never sees it.', button: () => 'Keep the note', done: (n) => `Noted about ${n}` },
};
export const ACTIONS: ActionKind[] = ['warn', 'mute', 'suspend', 'name', 'boards', 'rating', 'note'];
// What usually fits; staff pick another one with a click.
export const USUAL: Record<ActionReason, { kind: ActionKind; length: Length }> = {
  cheating: { kind: 'suspend', length: 'week' }, name: { kind: 'name', length: 'good' }, chat: { kind: 'mute', length: 'day' },
  leaving: { kind: 'warn', length: 'day' }, matches: { kind: 'rating', length: 'good' }, other: { kind: 'warn', length: 'day' },
};

export const ACT_ERROR: Record<string, string> = {
  bad_request: 'Something is missing.', not_found: 'There is no such account any more.', staff: 'Staff can’t be stopped from here. Take the admin role away first.',
  bad_name: 'That name doesn’t work.', taken: 'Somebody has that name.', unranked: 'They haven’t played ranked.', already: 'That is already so.', undone: 'That was taken back already.',
};

const MAILS: Record<string, string> = { reset: 'New password', 'email-changed': 'Address changed' };
export const MAIL_WORD = (kind: string): string => MAILS[kind] ?? kind;
// The server's own doubt is no reason to tell anybody: staff choose one themselves.
export const toAct = (r: { reason: ActionReason | 'stick' }): ActionReason | undefined => (r.reason === 'stick' ? undefined : r.reason);
