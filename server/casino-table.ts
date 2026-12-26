// Where the rounds are played and written: bets and moves in the order they come, open
// rounds nobody goes on with, old ones to forget. Only the database, no seats and no
// sockets: those are the floor's (casino-floor.ts). Beside matches it runs on a thread of
// its own (casino-thread.ts), because any write may have to wait for the disk.
//
// Whatever waits is played together, a millisecond at most, in one transaction: nobody else
// has to wait longer for his turn to write. Each bet is a step of its own inside it, and
// nobody hears of a round before it is written.
import { performance } from 'node:perf_hooks';
import Database from 'better-sqlite3';
import { CASINO } from '../src/game/economy-numbers';
import type { CasinoNo, CasinoState } from '../src/game/casino/protocol';
import type { GameId } from '../src/game/casino/rules';
import { closeRound, giveBack, makeMove, placeBet, stateOf, type Answer } from './casino';
import { FORGET_EVERY, forgetNext, forgetOld, openSince } from './casino-book';
import { pluck } from './economy';
import { sqlite } from './sqlite';
import { tradeGate } from './trades';

const BATCH_MS = 1; // at a time, then the others have their turn
const GAP_MS = 15; // between two of them: about a tick
const HELD_MS = 2_000; // for the disk, at most
const CLOSE_MOST = 20;
export const STOP_MS = 1_500; // for all of stop(): the server is killed a few seconds after it was asked to go

export type Msg = Record<string, unknown> & { type: string };
export type Order = { id: number; who: string; game: GameId; msg: Msg }; // `game`: where they sit
export type Out = { dealt: { id: number; answer: Answer | { msg: CasinoState } }[] } | { closed: { who: string; game: GameId; answer: Answer } };
export type TableHost = {
  open: boolean; // when it begins; then setOpen
  waits(): boolean; // the disk is busy: writing now would hold up everybody
  over?(): boolean; // the server has stopped waiting for this thread: nothing may be written any more
  out(o: Out): void;
};
// What casino-thread.ts passes on to the thread, by name.
export interface Table {
  deal(order: Order): void;
  drop(who: string): void; // they have got up: what of theirs still waits is refused, and nothing taken
  close(now: number): void; // all whose time is up; every open one while the corner is closed
  forget(who: string): void;
  forgetNext(now: number): void;
  setOpen(open: boolean): void; // close() then ends what is open
  stop(): void; // what has come in is still played, or refused if the database can't take it; open rounds stay as they are
}

export const refuse = (msg: Msg, why: CasinoNo['why'], more: Partial<CasinoNo> = {}): CasinoNo =>
  ({ type: 'casino-no', what: msg.type === 'casino-move' ? 'move' : 'bet', n: Number.isSafeInteger(msg.n) ? (msg.n as number) : 0, why, ...more });

export class CasinoTable implements Table {
  private waiting: Order[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ranAt = 0;
  private heldAt: number | null = null; // since when the disk is waited for
  private closer: ReturnType<typeof setTimeout> | null = null;
  private tidier: ReturnType<typeof setTimeout> | null = null;
  private readonly untidy = new Set<string>(); // players with old rounds to forget
  private open: boolean;

  constructor(private readonly host: TableHost) { this.open = host.open; }

  deal(order: Order): void {
    this.waiting.push(order);
    this.timer ??= setTimeout(() => this.run(), Math.max(0, this.ranAt + GAP_MS - performance.now()));
  }
  drop(who: string): void {
    const theirs = this.waiting.filter((o) => o.who === who);
    if (theirs.length === 0) return;
    this.waiting = this.waiting.filter((o) => o.who !== who);
    this.refuse(theirs, 'seat');
  }
  private refuse(orders: Order[], why: CasinoNo['why']): void {
    this.host.out({ dealt: orders.map(({ id, msg }) => ({ id, answer: { msg: refuse(msg, why) } })) });
  }
  private run(last = false): void {
    this.timer = null;
    if (this.host.over?.()) return void (this.waiting = []);
    const from = performance.now();
    if (!last && this.host.waits()) {
      this.heldAt ??= from;
      if (from - this.heldAt < HELD_MS) {
        this.timer = setTimeout(() => this.run(), GAP_MS);
        return;
      }
    }
    this.heldAt = null;
    let done: { order: Order; answer: Answer | { msg: CasinoState } }[] = [];
    try {
      sqlite.transaction(() => {
        for (let order = this.waiting.shift(); order; order = performance.now() - from < BATCH_MS ? this.waiting.shift() : undefined) {
          const one = order;
          try {
            done.push({ order, answer: sqlite.transaction(() => this.play(one, Date.now()))() });
          } catch (err) {
            console.error('[casino] a round failed, nothing was taken', err);
            done.push({ order, answer: { msg: refuse(order.msg, 'error') } });
            // It took the whole batch with it. What still waits goes into the next one, or it
            // would be written by itself, whatever is said about it afterwards.
            if (!sqlite.inTransaction) throw err;
          }
        }
        if (this.host.over?.()) throw new Error('the server is gone');
      })();
    } catch (err) {
      console.error('[casino] could not write, nothing was taken', err);
      done = done.map(({ order }) => ({ order, answer: { msg: refuse(order.msg, 'error') } }));
    }
    for (const { order, answer } of done) if ('over' in answer && answer.over && Number(order.msg.n) % FORGET_EVERY === 0) this.forget(order.who);
    this.host.out({ dealt: done.map(({ order, answer }) => ({ id: order.id, answer })) });
    this.ranAt = performance.now();
    if (!last && this.waiting.length > 0) this.timer ??= setTimeout(() => this.run(), GAP_MS);
  }
  private play({ who, game, msg }: Order, now: number): Answer | { msg: CasinoState } {
    // Deleted since: nothing may be left of them.
    if (!pluck('SELECT 1 FROM instagib_users WHERE id = ?').get(who)) return { msg: refuse(msg, 'seat') };
    if (msg.type === 'casino') return { msg: stateOf(who, game, this.open, now) };
    if (!this.open) return { msg: refuse(msg, 'closed') };
    if (msg.type === 'casino-move') return makeMove(who, msg, game, now);
    if (msg.game !== game) return { msg: refuse(msg, 'seat') };
    if (!tradeGate(who, now).ok) return { msg: refuse(msg, 'gate') };
    return placeBet(who, msg, now);
  }

  // Old rounds of those who play much, a few at a time and never while the disk is busy.
  forget(who?: string): void {
    if (who) this.untidy.add(who);
    this.tidier ??= setTimeout(() => {
      this.tidier = null;
      const from = performance.now();
      for (const id of this.host.waits() ? [] : this.untidy) {
        if (performance.now() - from > BATCH_MS) break;
        this.untidy.delete(id);
        this.try(() => { if (forgetOld(id, Date.now())) this.untidy.add(id); });
      }
      if (this.untidy.size > 0) this.forget();
    }, 10 * GAP_MS);
    this.tidier.unref();
  }
  forgetNext(now: number): void {
    if (!this.host.waits()) this.try(() => forgetNext(now));
  }
  private try(what: () => void): void {
    try {
      what();
    } catch (err) {
      console.error('[casino] could not tidy up', err);
    }
  }

  // The rest goes on at once.
  close(now: number): void {
    if (this.closer || !this.closeSome(now)) return;
    this.closer = setTimeout(() => {
      this.closer = null;
      this.close(now + GAP_MS);
    }, GAP_MS);
    this.closer.unref();
  }
  // True if there may be more.
  private closeSome(now: number): boolean {
    if (this.host.waits()) return true;
    const by = this.open ? 'time' : 'closed';
    const from = performance.now();
    const rows = openSince(this.open ? now - CASINO.waitMs : now, CLOSE_MOST);
    for (const [i, row] of rows.entries()) {
      if (i > 0 && performance.now() - from > BATCH_MS) return true;
      let answer: Answer;
      try {
        answer = sqlite.transaction(() => closeRound(row, by, now))();
      } catch (err) {
        if (err instanceof Database.SqliteError) {
          console.error('[casino] an open round could not be closed, next time', err);
          continue;
        }
        console.error('[casino] an open round can not be played to its end any more: its bet goes back', err);
        this.try(() => sqlite.transaction(() => giveBack(row))());
        continue;
      }
      this.host.out({ closed: { who: row.player_id, game: row.game, answer } });
    }
    return rows.length === CLOSE_MOST;
  }

  setOpen(open: boolean): void { this.open = open; }
  stop(most = STOP_MS): void {
    for (const t of [this.timer, this.closer, this.tidier]) if (t) clearTimeout(t);
    const until = performance.now() + most;
    const usual = sqlite.pragma('busy_timeout', { simple: true }) as number;
    try {
      while (this.waiting.length > 0 && performance.now() < until) {
        sqlite.pragma(`busy_timeout = ${Math.ceil(until - performance.now())}`);
        const n = this.waiting.length;
        this.run(true);
        if (this.waiting.length === n) break; // somebody holds the database
      }
    } finally {
      sqlite.pragma(`busy_timeout = ${usual}`);
    }
    if (this.waiting.length > 0) this.refuse(this.waiting.splice(0), 'error');
  }
}
