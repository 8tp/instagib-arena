// A friend, unrated: one asks, the other has a minute, and a yes puts both into a private
// duel. Whoever asks can't tell from the answer that somebody appears offline, is no
// friend of theirs any more or doesn't exist: all of it looks like no answer. No sockets
// and no rooms in here (DuelHost), so a test can run it by its own clock.
import { randomBytes } from 'node:crypto';
import { DUEL_ASK_SEC, type DuelMessage, type DuelWhy } from '../src/game/friend-duel';
import { RateLimiter } from './security';

export const DUEL_ASK_MS = DUEL_ASK_SEC * 1000;
const LATE_MS = 300; // a yes in the last moment is still on its way
const PER_MINUTE = 5;
// After a no, or two in a row that got no answer, the same friend's questions don't reach
// them for a while. Taken back counts as no answer: it was on their screen.
const QUIET_MS = 5 * 60_000;
const UNANSWERED = 2;

export type Player = { id: string; conn: string }; // the account, and the connection that goes into the duel
type Ask = { id: string; from: Player; fromName: string; toName: string; to: string | null; until: number; quiet: boolean; heard: boolean }; // to: null = nobody to ask, quiet = they don't hear of it

const pair = (from: string, to: string): string => JSON.stringify([from, to]);

export type DuelHost = {
  send: (playerId: string, msg: DuelMessage) => boolean; // on every connection of the account. false: there is none
  nameOf: (playerId: string) => string;
  reach: (from: string, name: string) => string | null; // the friend of that name, if they may be asked
  friends: (a: string, b: string) => boolean;
  start: (askId: string, players: [Player, Player]) => boolean; // tells both. false: it can't be
};

export class FriendDuels {
  private asks = new Map<string, Ask>(); // by who asks, one at a time
  private often = new RateLimiter(PER_MINUTE, 60_000);
  private refused = new Map<string, { from: string; to: string; unanswered: number; at: number }>(); // forgotten after QUIET_MS
  constructor(private readonly host: DuelHost) {}

  ask(from: Player, name: string, now: number): void {
    if (!this.often.allow(from.id, now)) {
      this.host.send(from.id, { type: 'duel-answer', id: '', why: 'often' });
      return;
    }
    const open = this.asks.get(from.id);
    if (open?.toName === name) return this.tellFrom(open); // pressed twice
    this.cancel(from.id, now);
    const friend = this.host.reach(from.id, name);
    const theirs = friend ? this.asks.get(friend) : undefined;
    if (theirs?.to === from.id) return this.reply(from, theirs.id, true, now); // both want it
    if (friend) this.refused.delete(pair(friend, from.id)); // they want one themselves now
    const quiet = !!friend && this.quiet(from.id, friend, now);
    const a: Ask = { id: randomBytes(6).toString('hex'), from, fromName: this.host.nameOf(from.id), toName: name, to: friend, until: now + DUEL_ASK_MS, quiet, heard: false };
    this.asks.set(from.id, a);
    this.tellFrom(a);
    this.tellTo(a);
  }

  cancel(from: string, now: number): void {
    const a = this.asks.get(from);
    if (!a) return;
    this.unanswered(a, now);
    this.over(a, 'gone');
  }

  reply(who: Player, askId: unknown, yes: boolean, now: number): void {
    const a = [...this.asks.values()].find((x) => x.id === askId && x.to === who.id);
    if (!a) return;
    if (!yes) {
      this.refused.set(pair(a.from.id, who.id), { from: a.from.id, to: who.id, unanswered: UNANSWERED, at: now });
      return this.over(a, 'no');
    }
    this.refused.delete(pair(a.from.id, who.id));
    this.asks.delete(a.from.id);
    if (!this.host.friends(a.from.id, who.id) || !this.host.start(a.id, [a.from, who])) this.over(a, 'gone');
  }

  // What is open, for a page that has just opened.
  tell(id: string): void {
    for (const a of this.asks.values()) {
      if (a.from.id === id) this.tellFrom(a);
      if (a.to === id) this.tellTo(a);
    }
  }

  // The account is deleted.
  forget(id: string): void {
    for (const a of [...this.asks.values()]) if (a.from.id === id || a.to === id) this.over(a, 'gone');
    for (const [key, r] of this.refused) if (r.from === id || r.to === id) this.refused.delete(key);
  }

  tick(now: number): void {
    for (const a of [...this.asks.values()]) {
      if (now < a.until + LATE_MS) continue;
      this.unanswered(a, now);
      this.over(a, 'late');
    }
    for (const [key, r] of this.refused) if (now - r.at >= QUIET_MS) this.refused.delete(key);
  }

  private quiet(from: string, to: string, now: number): boolean {
    const r = this.refused.get(pair(from, to));
    return !!r && r.unanswered >= UNANSWERED && now - r.at < QUIET_MS;
  }
  private unanswered(a: Ask, now: number): void {
    if (!a.to || !a.heard) return; // it was on nobody's screen
    const key = pair(a.from.id, a.to);
    this.refused.set(key, { from: a.from.id, to: a.to, unanswered: (this.refused.get(key)?.unanswered ?? 0) + 1, at: now });
  }

  private tellFrom(a: Ask): void { this.host.send(a.from.id, { type: 'duel-waiting', id: a.id, name: a.toName, until: a.until }); }
  private tellTo(a: Ask): void { if (a.to && !a.quiet && this.host.send(a.to, { type: 'duel-asked', id: a.id, name: a.fromName, until: a.until })) a.heard = true; }
  private over(a: Ask, why: DuelWhy): void {
    this.asks.delete(a.from.id);
    for (const p of [a.from.id, a.heard && a.to]) if (p) this.host.send(p, { type: 'duel-answer', id: a.id, why });
  }
}
