// The corner with the machines, as the others in the Plaza see it: who sits where, whose
// light is on, what somebody won, the jackpots (docs/hub.md, "The corner"). The games
// themselves are not in here (docs/casino.md): they ask `seat` and say what happened, `tell`.
//
// Whatever they say goes out together, four times a second at most, however fast people
// play. Nothing here touches the disk.
import { HUB_CORNER, type HubCorner as News, type HubLast, type HubSeatNow, type HubShown, type HubSitNo, type HubWin } from '../src/game/hub/protocol';
import type { HubSeat } from '../src/game/hub/places';
import type { Vec3 } from '../src/game/types';

export type CornerLast = HubLast & { id: string }; // whose
export type CornerGames = {
  open: () => boolean;
  pots: () => Record<string, number>;
  last?: () => CornerLast[]; // before this server started
  up?: (playerId: string) => void; // somebody is not in their seat any more, for whatever reason
};
export type CornerWhat = 'play' | 'over' | HubShown;

export type CornerPerson = { conn: string; plaza: string; id: string; name: string; pos: Vec3 }; // id: of the account, '' = guest
export type CornerHost = {
  seats: () => readonly HubSeat[];
  who: (conn: string) => CornerPerson | null;
  find: (playerId: string) => CornerPerson | null; // where that account is, if it is here
  gate: (playerId: string) => boolean;
  shut?: (conn: string) => boolean; // for this one it is closed, whatever it is for the others
  trading: (conn: string) => boolean;
  send: (conn: string, msg: HubSitNo) => void;
  all: (plaza: string, msg: News) => void;
  sat: (conn: string, spot: HubSeat, now: number) => void; // put them there
  told: (conn: string) => void; // busy, or not any more
  awake: (conn: string, now: number) => void;
  named: (playerId: string) => string | null; // as it may stand on the board at the gate; null: not at all
};

type Sitting = { conn: string; id: string; on: boolean; offAt: number };
type Said = { at: number; id: string; name: string; conn: string; seat: number; what: CornerWhat; coins: number };
type Room = { seats: Map<number, Sitting>; said: Said[]; fresh: Set<number>; wins: Map<number, HubWin>; sentAt: number };

const LONGEST_MS = 120_000; // no reel turns longer, and no film
const RANK: Record<HubShown, number> = { win: 1, good: 2, big: 3, jackpot: 4 };
const isWin = (what: CornerWhat): what is HubShown => what in RANK;
const NONE: CornerGames = { open: () => false, pots: () => ({}) };

export class HubCorner {
  private games = NONE;
  private rooms = new Map<string, Room>(); // by Plaza
  private isOpen = false;
  private pots: Record<string, number> = {}; // as they are shown
  private potsAt = 0;
  private last: CornerLast[] = []; // for the board, the newest first
  private lastSaid = '[]';

  constructor(private readonly host: CornerHost) {}

  // ── For the games ─────────────────────────────────────────────────────────
  run(games: CornerGames): void {
    this.games = games;
    try {
      this.last = games.last?.() ?? [];
    } catch (err) {
      console.error('[plaza] no large wins', err);
    }
    this.names();
  }
  // The machines go, and with them the case battles.
  get running(): boolean {
    return this.open();
  }
  seat(playerId: string): { seat: number; game: string } | null {
    if (!playerId) return null;
    for (const room of this.rooms.values()) {
      for (const [seat, s] of room.seats) if (s.id === playerId) return { seat, game: this.host.seats()[seat].game };
    }
    return null;
  }
  tell(playerId: string, seat: number, what: CornerWhat, more: { coins?: number; inMs?: number } = {}, now = Date.now()): void {
    const who = this.host.find(playerId);
    if (!who || !this.host.seats()[seat]) return;
    const room = this.room(who.plaza);
    // The next round: they have seen how the last one ended, whatever the reels still do.
    if (what === 'play') for (const s of room.said) if (s.id === playerId) s.at = Math.min(s.at, now);
    const wait = Math.min(LONGEST_MS, Math.max(0, Number(more.inMs) || 0));
    room.said.push({ at: now + wait, id: playerId, name: who.name, conn: who.conn, seat, what, coins: Math.max(0, Math.round(Number(more.coins) || 0)) });
    this.host.awake(who.conn, now);
  }

  // ── For the room ──────────────────────────────────────────────────────────
  sits(conn: string): boolean {
    for (const room of this.rooms.values()) for (const s of room.seats.values()) if (s.conn === conn) return true;
    return false;
  }
  sit(conn: string, seat: unknown, now: number): void {
    const who = this.host.who(conn);
    const spot = this.host.seats()[seat as number];
    if (!who || !Number.isInteger(seat) || !spot) return;
    const n = seat as number;
    const no = (why: HubSitNo['why']): void => this.host.send(conn, { type: 'hub-sit-no', seat: n, why });
    const room = this.room(who.plaza);
    const there = room.seats.get(n);
    if (there?.conn === conn) return;
    if (!this.open() || this.host.shut?.(conn)) return no('closed');
    if (!who.id || !this.host.gate(who.id)) return no('gate');
    if (this.host.trading(conn)) return no('busy');
    if (there) return no('taken');
    if (Math.hypot(who.pos.x - spot.x, who.pos.y - spot.y, who.pos.z - spot.z) > HUB_CORNER.reach + HUB_CORNER.slack) return no('far');
    this.up(conn, room); // from the one beside it
    room.seats.set(n, { conn, id: who.id, on: false, offAt: 0 });
    room.fresh.add(n);
    this.host.sat(conn, spot, now);
    this.host.told(conn);
    this.send(who.plaza, room, now);
  }
  stand(conn: string, now: number): void {
    const who = this.host.who(conn);
    const room = who && this.rooms.get(who.plaza);
    if (!room || !this.up(conn, room)) return;
    this.host.told(conn);
    this.send(who.plaza, room, now);
  }
  // Out of the Plaza.
  leave(conn: string, plaza: string, now: number): void {
    const room = this.rooms.get(plaza);
    if (!room) return;
    room.said = room.said.filter((s) => s.conn !== conn);
    if (this.up(conn, room)) this.send(plaza, room, now);
  }
  closed(plaza: string): void {
    this.rooms.delete(plaza);
  }
  // Everything, for somebody who has just come in.
  all(plaza: string): News {
    const room = this.room(plaza); // from now on they hear of everything
    if (!this.open()) return { type: 'hub-corner', open: false };
    return { type: 'hub-corner', open: true, seats: [...room.seats].map(([n]) => this.now(room, n)), pots: this.pots, last: this.board() };
  }

  // As often as the frames.
  tick(now: number): void {
    if (this.rooms.size === 0) return;
    const pots = now - this.potsAt >= HUB_CORNER.potsMs ? this.look(now) : null;
    for (const [plaza, room] of this.rooms) {
      if (pots) this.host.all(plaza, { type: 'hub-corner', ...pots });
      if (now - room.sentAt >= HUB_CORNER.everyMs) this.send(plaza, room, now);
    }
    const last = this.board();
    const said = JSON.stringify(last);
    if (said === this.lastSaid || !this.isOpen) return;
    this.lastSaid = said;
    for (const plaza of this.rooms.keys()) this.host.all(plaza, { type: 'hub-corner', last });
  }
  // Now and then: names change, accounts go, somebody appears offline from now on.
  names(): void {
    this.last = this.last.flatMap((w) => {
      const name = this.host.named(w.id);
      return name ? [{ ...w, name }] : [];
    });
  }

  // ── Inside ────────────────────────────────────────────────────────────────
  private board(): HubLast[] {
    return this.last.slice(0, HUB_CORNER.lastRows).map(({ name, game, coins, jackpot }) => ({ name, game, coins, ...(jackpot && { jackpot }) }));
  }
  private room(plaza: string): Room {
    let r = this.rooms.get(plaza);
    if (!r) this.rooms.set(plaza, (r = { seats: new Map(), said: [], fresh: new Set(), wins: new Map(), sentAt: 0 }));
    return r;
  }
  private open(): boolean {
    if (this.host.seats().length === 0) return false;
    try {
      return this.games.open();
    } catch {
      return false;
    }
  }
  private now(room: Room, seat: number): HubSeatNow {
    const s = room.seats.get(seat);
    return { seat, who: s?.conn ?? null, ...(s?.on && { on: true as const }) };
  }
  private up(conn: string, room: Room): boolean {
    for (const [n, s] of room.seats) {
      if (s.conn !== conn) continue;
      room.seats.delete(n);
      room.fresh.add(n);
      this.games.up?.(s.id);
      return true;
    }
    return false;
  }

  // Open or not, and the jackpots. One that has been won keeps its old number until the
  // whole lot has seen it: or everybody would know before the one who plays.
  private look(now: number): Pick<News, 'open' | 'pots' | 'last'> | null {
    this.potsAt = now;
    const open = this.open();
    const opened = open !== this.isOpen;
    this.isOpen = open;
    if (!open) {
      if (!opened) return null;
      for (const room of this.rooms.values()) {
        const up = [...room.seats.values()].map((s) => s.conn);
        room.said = [];
        for (const conn of up) if (this.up(conn, room)) this.host.told(conn);
      }
      this.pots = {};
      return { open: false };
    }
    let all: Record<string, number> = {};
    try {
      all = this.games.pots();
    } catch (err) {
      console.error('[plaza] no jackpots', err);
    }
    const seats = this.host.seats();
    const held = new Set([...this.rooms.values()].flatMap((r) => r.said.filter((s) => s.what === 'jackpot').map((s) => seats[s.seat]?.game)));
    const pots = Object.fromEntries(Object.entries(all).filter(([game, n]) => Number.isFinite(n) && !held.has(game) && this.pots[game] !== n));
    this.pots = { ...this.pots, ...pots };
    if (opened) return { open: true, pots: this.pots, last: this.board() };
    return Object.keys(pots).length ? { pots } : null;
  }

  private send(plaza: string, room: Room, now: number): void {
    const due = room.said.filter((s) => s.at <= now).sort((a, b) => a.at - b.at);
    if (due.length) room.said = room.said.filter((s) => s.at > now);
    for (const s of due) {
      const there = room.seats.get(s.seat);
      if (there?.id === s.id) {
        if (s.what === 'play') {
          if (!there.on) room.fresh.add(s.seat);
          [there.on, there.offAt] = [true, Infinity];
        } else if (there.on) there.offAt = now + HUB_CORNER.darkMs;
      }
      if (!isWin(s.what)) continue;
      const jackpot = s.what === 'jackpot';
      const name = jackpot || (s.what === 'big' && s.coins >= HUB_CORNER.lastFrom) ? this.host.named(s.id) : null;
      if (name) this.last = [{ id: s.id, name, game: this.host.seats()[s.seat].game, coins: s.coins, ...(jackpot && { jackpot }) }, ...this.last].slice(0, 2 * HUB_CORNER.lastRows);
      const old = room.wins.get(s.seat);
      if (old && RANK[old.what] > RANK[s.what]) continue;
      const tells = s.coins > 0 && RANK[s.what] >= RANK.big;
      room.wins.set(s.seat, { seat: s.seat, who: s.conn, name: s.name, what: s.what, ...(tells && { coins: s.coins }) });
      if (jackpot) this.potsAt = 0; // now its number may fall
    }
    for (const [n, s] of room.seats) {
      if (!s.on || now < s.offAt) continue;
      s.on = false;
      room.fresh.add(n);
    }
    if (room.fresh.size === 0 && room.wins.size === 0) return;
    const seats = [...room.fresh].map((n) => this.now(room, n));
    const wins = [...room.wins.values()];
    room.fresh.clear();
    room.wins.clear();
    room.sentAt = now;
    this.host.all(plaza, { type: 'hub-corner', ...(seats.length && { seats }), ...(wins.length && { wins }) });
  }
}
