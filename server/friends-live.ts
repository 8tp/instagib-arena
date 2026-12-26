// Tells friends about each other while they play: online, in a match, a room they
// could join. Built from the game server's own lists; the database is only asked
// for the friends of somebody whose state changed, and only if a menu is open.

import { guardTimer } from './guard-timer';
import type { WebSocket } from 'ws';
import type { FriendNews, FriendsNews, FriendStatus } from '../src/game/friends';
import { appearsOffline, connectFriends, friendIdsOf, requestsTo } from './friends';
import { nameOf } from './gone';

type Client = { playerId: string; guest: boolean; brain?: unknown; hidden: boolean; disconnectedAt: number; roomId: string | null; hub?: string | null; socket: WebSocket };
type Room = { id: string; isPublic: boolean; isRanked: boolean; capacity: number };
type Game<C extends Client, R extends Room> = {
  clients: ReadonlyMap<string, C>;
  rooms: ReadonlyMap<string, R>;
  listers: ReadonlySet<string>; // the menu is open
  humansIn: (room: R) => number;
  send: (socket: WebSocket, msg: FriendsNews | FriendNews) => void;
  hidingChanged: () => void; // the public "who is online" list needs a new look
  blocked: (by: string, whom: string) => void; // accounts
};

const SOON_MS = 200; // like the public list: a burst goes out once
const GONE_MS = 4_000; // reloading the page, or changing from menu to match, isn't leaving
const PER_PASS = 50; // after a restart everybody comes back at once
const OFFLINE: FriendStatus = { online: false, inMatch: false, join: null };

export function watchFriends<C extends Client, R extends Room>(game: Game<C, R>): { touch: () => void; menuOpened: (c: C) => void } {
  const { clients, rooms, listers, send } = game;
  const isHere = (c: C): boolean => !c.guest && !c.brain && !!c.playerId && c.disconnectedAt === 0;
  const open = (c: C): boolean => c.socket.readyState === c.socket.OPEN;

  // The same rule as the public list: a tab in the background isn't online.
  const statusOf = (ids?: ReadonlySet<string>): Map<string, FriendStatus> => {
    const out = new Map<string, FriendStatus>();
    for (const c of clients.values()) {
      if (!isHere(c) || c.hidden || (ids && !ids.has(c.playerId)) || appearsOffline(c.playerId)) continue;
      const s = out.get(c.playerId) ?? { ...OFFLINE, online: true };
      out.set(c.playerId, s);
      if (c.hub) s.inHub = true;
      const room = c.roomId ? rooms.get(c.roomId) : undefined;
      if (!room) continue;
      s.inMatch = true;
      if (room.isPublic && !room.isRanked && game.humansIn(room) < room.capacity) s.join ??= room.id;
    }
    return out;
  };

  const told = new Map<string, FriendStatus>(); // what friends were told last; only who is online
  const gone = new Map<string, number>(); // not here any more, since when
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = Infinity;
  const later = (ms: number): void => {
    if (due <= Date.now() + ms) return;
    clearTimeout(timer);
    due = Date.now() + ms;
    timer = setTimeout(guardTimer('friends', () => { due = Infinity; pass(); }), ms);
    timer.unref();
  };
  const pass = (): void => {
    const now = Date.now(), here = statusOf();
    const changed: [string, FriendStatus][] = [];
    for (const [id, s] of here) {
      gone.delete(id);
      const old = told.get(id);
      if (!old || old.inMatch !== s.inMatch || old.join !== s.join || old.inHub !== s.inHub) changed.push([id, s]);
    }
    for (const id of told.keys()) {
      if (here.has(id)) continue;
      if (!gone.has(id)) gone.set(id, now);
      if (now - gone.get(id)! >= GONE_MS) changed.push([id, OFFLINE]);
    }
    const menus = new Map<string, C[]>();
    for (const cid of listers) {
      const c = clients.get(cid);
      if (c && isHere(c) && !c.hidden && open(c)) menus.set(c.playerId, [...(menus.get(c.playerId) ?? []), c]);
    }
    const batch = menus.size ? changed.slice(0, PER_PASS) : changed; // nobody to tell: no queries
    for (const [id, s] of batch) {
      if (s.online) told.set(id, s);
      else { told.delete(id); gone.delete(id); }
      if (!menus.size) continue;
      const to = friendIdsOf(id).flatMap((friend) => menus.get(friend) ?? []);
      if (!to.length) continue;
      const msg: FriendNews = { type: 'friend', name: nameOf(id), ...s };
      for (const c of to) send(c.socket, msg);
    }
    if (batch.length < changed.length) later(SOON_MS);
    else if (gone.size) later(1_000);
  };

  connectFriends({
    statusOf,
    tell(id, news) {
      const msg: FriendsNews = { type: 'friends', requests: requestsTo(id), ...news };
      for (const c of clients.values()) if (c.playerId === id && isHere(c) && open(c)) send(c.socket, msg);
    },
    hidingChanged(id) {
      if (told.has(id)) gone.set(id, 0); // appearing offline takes no grace
      later(SOON_MS);
      game.hidingChanged();
    },
    blocked: game.blocked,
  });

  return {
    touch: () => later(SOON_MS),
    menuOpened: (c) => { if (isHere(c)) send(c.socket, { type: 'friends', requests: requestsTo(c.playerId) }); },
  };
}
