// The floor of the games corner: who may play now, how fast, and who hears of it
// (docs/casino.md). Between the sockets, the seats (hub-corner.ts) and the table, where the
// rounds are played and written (casino-table.ts). Matches run on this thread, and any write
// may have to wait for the disk: here it is only the staff's switch, and the totals in a
// moment without a match.
import { CASINO } from '../src/game/economy-numbers';
import { CASINO_PACE, type CasinoNo, type CasinoRound, type CasinoState } from '../src/game/casino/protocol';
import { isSlot, winStep, type GameId } from '../src/game/casino/rules';
import { showsFor } from '../src/game/casino/show';
import { HUB_CORNER } from '../src/game/hub/protocol';
import { countHall } from './achievements';
import { isGame, type Answer } from './casino';
import { countRound, lastLarge, openSince, potsNow, setSwitch, showPot, switchedOff } from './casino-book';
import { CasinoTable, refuse, type Msg, type Out, type Table, type TableHost } from './casino-table';
import type { CornerGames, CornerWhat } from './hub-corner';
import { sqlite } from './sqlite';
import { whereOpen } from './where-open';

const WAITING = 200; // bets and moves of everybody that wait at most
const SWEEP_MS = 5_000;
const AHEAD = { rounds: 10, times: 2 }; // "Quit While Ahead": so many rounds at a machine, and so many times what was bet there

export type FloorHost = {
  corner: {
    run(games: CornerGames): void;
    seat(playerId: string): { seat: number; game: string } | null;
    sits(conn: string): boolean;
    tell(playerId: string, seat: number, what: CornerWhat, more?: { coins?: number; inMs?: number }): void;
  };
  send(conn: string, msg: CasinoState | CasinoRound | CasinoNo): void;
  feats?(conn: string, ids: string[]): void; // achievements they have earned
  begins?(): void; // somebody sits down to play
  waits?(): boolean; // the disk is busy: writing now would hold up everybody
  table?(host: TableHost): Table; // else on this thread
};
export type FloorPerson = { id: string; playerId: string; guest: boolean }; // id: of the connection

// So many a second, some of them at once.
class Pace {
  private left = new Map<string, { n: number; at: number }>();
  constructor(private readonly perSecond: number, private readonly most: number) {}
  // 0: go on. Else in how many ms.
  take(who: string, now: number): number {
    const b = this.left.get(who) ?? { n: this.most, at: now };
    b.n = Math.min(this.most, b.n + (Math.max(0, now - b.at) / 1000) * this.perSecond);
    b.at = now;
    this.left.set(who, b);
    if (b.n >= 1) {
      b.n -= 1;
      return 0;
    }
    return Math.ceil(((1 - b.n) / this.perSecond) * 1000);
  }
  sweep(now: number): void {
    for (const [who, b] of this.left) if (now - b.at > 10_000) this.left.delete(who);
  }
}

export class CasinoFloor {
  private readonly bets = new Pace(CASINO_PACE.bets, CASINO_PACE.betsAtOnce);
  private readonly moves = new Pace(CASINO_PACE.moves, CASINO_PACE.movesAtOnce);
  private readonly table: Table;
  private readonly waiting = new Map<number, { conn: string; who: string; game: GameId; bet: boolean }>(); // for an answer
  private count = 0;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private last = new Map<string, string>(); // the connection an account plays with
  private closed = switchedOff();
  private readonly sitting = new Map<string, { rounds: number; staked: number; won: number; open: number }>(); // an account since it sat down; won in hundredths

  // `off`: CASINO=off, for as long as the server runs.
  constructor(private readonly host: FloorHost, private readonly off = whereOpen() === 'off') {
    const at: TableHost = { open: this.open, waits: () => host.waits?.() ?? false, out: (o) => this.hear(o) };
    this.table = host.table?.(at) ?? new CasinoTable(at);
    host.corner.run({ open: () => this.open, pots: potsNow, last: () => lastLarge(2 * HUB_CORNER.lastRows, Date.now()), up: (who) => this.up(who) });
    this.sweeper = setInterval(() => this.sweep(Date.now()), SWEEP_MS);
    this.sweeper.unref();
    if (!this.open) this.closeAll(Date.now());
  }
  get open(): boolean { return !this.off && !this.closed; }

  // What has a limit of its own here, instead of the one for all other messages.
  static takes(type: string): boolean { return type === 'casino-bet' || type === 'casino-move'; }

  // True: it was one of ours.
  take(c: FloorPerson, msg: Msg, now: number): boolean {
    if (msg.type !== 'casino' && !CasinoFloor.takes(msg.type)) return false;
    const no = (why: CasinoNo['why'], more?: Partial<CasinoNo>): true => {
      this.host.send(c.id, refuse(msg, why, more));
      return true;
    };
    // The one that sits there, not another window of the same account.
    const at = !c.guest && c.playerId && this.host.corner.sits(c.id) ? this.host.corner.seat(c.playerId) : null;
    if (!at || !isGame(at.game)) return no(this.open ? 'seat' : 'closed');
    if (this.last.size === 0) this.host.begins?.();
    this.last.set(c.playerId, c.id);
    if (msg.type !== 'casino') {
      if (!this.open) return no('closed');
      const wait = (msg.type === 'casino-bet' ? this.bets : this.moves).take(c.playerId, now);
      if (wait) return no('fast', { ms: wait });
      if (this.waiting.size >= WAITING) return no('fast', { ms: 1_000 });
    }
    this.order(c.id, c.playerId, at.game, msg);
    return true;
  }
  private order(conn: string, who: string, game: GameId, msg: Msg): void {
    const id = (this.count += 1);
    this.waiting.set(id, { conn, who, game, bet: msg.type === 'casino-bet' });
    this.table.deal({ id, who, game, msg });
  }

  // It is written: the one who plays, the numbers above the machines, the totals, the others.
  private hear(o: Out): void {
    if ('closed' in o) {
      const { who, game, answer } = o.closed;
      this.after(() => {
        const conn = this.last.get(who);
        if (conn && this.host.corner.seat(who)?.game === game) this.host.send(conn, answer.msg);
        this.tell(who, game, answer, false);
      });
      return;
    }
    for (const { id, answer } of o.dealt) {
      const one = this.waiting.get(id);
      if (!one) continue;
      this.waiting.delete(id);
      this.after(() => {
        this.host.send(one.conn, answer.msg);
        if (answer.msg.type !== 'casino') this.tell(one.who, one.game, answer as Answer, one.bet && answer.msg.type === 'casino-round');
      });
    }
  }
  // Whatever goes wrong here, the coins stay where they are.
  private after(what: () => void): void {
    try {
      what();
    } catch (err) {
      console.error('[casino] played and paid, but not everybody was told', err);
    }
  }
  private tell(who: string, game: GameId, { msg, over }: Answer, begins: boolean): void {
    if (over) {
      countRound(over.game, over.staked, over.won, over.jackpot, Date.now());
      if (over.pot !== null && isSlot(over.game)) showPot(over.game, over.pot);
    }
    const at = this.host.corner.seat(who);
    // Said when the reels have stopped, like the win itself.
    const inMs = over && msg.type === 'casino-round' ? showsFor(msg) : 0;
    const conn = this.last.get(who);
    if (over?.feats.length && conn) setTimeout(() => this.host.feats?.(conn, over.feats), inMs).unref();
    if (at?.game !== game) return;
    if (msg.type === 'casino-round') {
      const s = this.sitting.get(who) ?? { rounds: 0, staked: 0, won: 0, open: 0 };
      this.sitting.set(who, over ? { rounds: s.rounds + 1, staked: s.staked + over.staked, won: s.won + over.won + over.jackpot * 100, open: 0 } : { ...s, open: msg.staked });
    }
    if (begins) this.host.corner.tell(who, at.seat, 'play');
    if (over) this.host.corner.tell(who, at.seat, winStep(over.played), { coins: Math.floor(over.won / 100) + over.jackpot, inMs });
  }

  // Not in their seat any more, for whatever reason: what waits is dropped.
  private up(who: string): void {
    this.ahead(who);
    this.table.drop(who);
  }
  // With a round open or a bet on its way, that is lost as far as this goes.
  private ahead(who: string): void {
    const s = this.sitting.get(who);
    this.sitting.delete(who);
    if (!s || s.rounds < AHEAD.rounds || s.won < (s.staked + s.open) * 100 * AHEAD.times || [...this.waiting.values()].some((w) => w.who === who && w.bet)) return;
    this.after(() => {
      const ids = sqlite.transaction(() => countHall(who, () => ({ ahead: 1 }), Date.now()))();
      const conn = this.last.get(who);
      if (ids.length && conn) this.host.feats?.(conn, ids);
    });
  }

  // ── Rounds nobody goes on with ────────────────────────────────────────────
  sweep(now: number): void {
    this.bets.sweep(now);
    this.moves.sweep(now);
    for (const [who, conn] of this.last) if (!this.host.corner.sits(conn)) this.last.delete(who);
    this.closeAll(now);
    this.table.forgetNext(now);
  }
  // All whose time is up, or every open one while the corner is closed.
  private closeAll(now: number): void {
    if (openSince(this.open ? now - CASINO.waitMs : now, 1).length > 0) this.table.close(now);
  }

  // The staff's switch: at once, for everybody, and still so after a restart.
  setOpen(open: boolean): void {
    setSwitch(open);
    this.closed = !open;
    this.table.setOpen(this.open);
    if (!this.open) this.table.close(Date.now()); // also what is on its way there now
    for (const [who, conn] of this.last) {
      const at = this.host.corner.seat(who);
      if (at && isGame(at.game) && this.host.corner.sits(conn)) this.order(conn, who, at.game, { type: 'casino' });
    }
  }
  // The server stops: what has come in is still played, within STOP_MS; open rounds stay as they are.
  stop(): void {
    if (this.sweeper) clearInterval(this.sweeper);
    this.table.stop();
  }
}
