// Letters while people are here. Whoever has the menu open hears at once that mail
// came; somebody in a match finds it there afterwards, because the menu asks for the
// count when it opens. And one line from us for right now ("Update in 5 minutes"),
// which every page gets and shows anywhere but over the arena.

import { guardTimer } from './guard-timer';
import type { WebSocket } from 'ws';
import { LETTER_LIMITS, type MailNews, type NowNews } from '../src/game/letters';
import { audit } from './economy';
import { onLetter } from './letters';
import { containsProfanity } from './profanity';
import { inboxCounts } from './rewards';

type Client = { playerId: string; guest: boolean; brain?: unknown; socket: WebSocket };
type Game<C extends Client> = {
  clients: ReadonlyMap<string, C>;
  listers: ReadonlySet<string>; // the menu is open
  send: (socket: WebSocket, msg: MailNews | NowNews) => void;
};

let line: { text: string; until: number } | null = null; // in memory only: after a restart it is over
const watchers = new Set<() => void>();

export function nowLine(now = Date.now()): NowNews | null {
  return line && line.until > now ? { type: 'now', text: line.text, left: line.until - now } : null;
}

// '' takes it back.
export function sayNow(actor: string, rawText: unknown, rawMinutes: unknown, now = Date.now()): { ok: true; line: NowNews | null } | { ok: false; error: string } {
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (text.length > LETTER_LIMITS.now) return { ok: false, error: 'too_long' };
  if (containsProfanity(text)) return { ok: false, error: 'profanity' };
  const minutes = rawMinutes == null ? LETTER_LIMITS.nowMinutes : Number(rawMinutes);
  if (text && !(minutes >= 1 && minutes <= LETTER_LIMITS.nowMinutes)) return { ok: false, error: 'bad_minutes' };
  line = text ? { text, until: now + minutes * 60_000 } : null;
  audit({ event: 'admin.now', actorId: actor, targetId: '*', detail: { text, minutes: text ? minutes : 0 } });
  for (const tell of watchers) tell();
  return { ok: true, line: nowLine(now) };
}

const PER_TURN = 20; // each count is a look at the database, and matches run on this thread

export function watchLetters<C extends Client>({ clients, listers, send }: Game<C>): { arrived: (c: C) => void } {
  const open = (c: C): boolean => !c.brain && c.socket.readyState === c.socket.OPEN;
  onLetter((playerId) => {
    const menus = new Map<string, WebSocket[]>();
    for (const id of listers) {
      const c = clients.get(id);
      if (!c || c.guest || !c.playerId || !open(c) || (playerId && c.playerId !== playerId)) continue;
      menus.set(c.playerId, [...(menus.get(c.playerId) ?? []), c.socket]);
    }
    const all = [...menus];
    const some = (): void => {
      for (const [id, sockets] of all.splice(0, PER_TURN)) {
        const { waiting, newest } = inboxCounts(id);
        for (const s of sockets) if (s.readyState === s.OPEN) send(s, { type: 'mail', waiting, newest });
      }
      if (all.length) setTimeout(guardTimer('mail', some), 50).unref();
    };
    some();
  });
  watchers.add(() => {
    const msg = nowLine() ?? { type: 'now' as const, text: '', left: 0 };
    for (const c of clients.values()) if (open(c)) send(c.socket, msg);
  });
  return {
    arrived: (c) => {
      const msg = nowLine();
      if (msg) send(c.socket, msg);
    },
  };
}
