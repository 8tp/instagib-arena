// "Would you like to trade?" in the Plaza, or to have a case battle (docs/hub.md): who may
// ask whom, and what becomes of it. The rules only; who stands where comes from hub.ts (AskHost).
import { TRADE } from '../src/game/items/types';
import { HUB_ASK, HUB_BATTLE, type HubAskEnd, type HubAskKind, type HubAskNo, type HubGate, type HubRequests, type HubServerMessage } from '../src/game/hub/protocol';
import type { CardPayload } from '../src/game/types';

export type Asker = { conn: string; id: string; name: string; card: CardPayload | null }; // id: the account, '' for a guest
export type AskHost = {
  who: (conn: string) => Asker | null; // somebody in a Plaza
  near: (a: string, b: string) => boolean; // same Plaza, a few steps apart
  together: (a: string, b: string) => boolean; // same Plaza
  ownerAt: (conn: string, place: unknown) => string | null; // whose car stands on that spot of theirs
  nearCar: (conn: string, place: number) => boolean;
  busy: (conn: string) => boolean; // has a trade or a battle open
  gate: (id: string) => HubGate;
  tradesLeft: (id: string) => number;
  battles: (conn: string) => boolean; // there are any now, for this one
  battlesLeft: (id: string) => number;
  requests: (id: string) => HubRequests;
  friends: (a: string, b: string) => boolean;
  blocked: (a: string, b: string) => boolean;
  send: (conn: string, msg: HubServerMessage) => void;
  open: (a: string, b: string, kind: HubAskKind) => void; // they said yes
};
type Ask = { id: number; kind: HubAskKind; from: Asker; to: Asker; until: number };

const said = (kind: HubAskKind): { kind?: 'battle' } => (kind === 'battle' ? { kind } : {});

export class HubAsks {
  private asks = new Map<number, Ask>();
  private again = new Map<string, number>(); // `from to`, by account: not before then
  private seq = 0;

  constructor(private readonly host: AskHost) {}

  // `place`: at somebody's car. Then it goes by the way to the car, and the owner may be
  // anywhere in the Plaza.
  ask(conn: string, target: unknown, now: number, kind: HubAskKind = 'trade', place?: unknown): void {
    const { host } = this;
    const me = host.who(conn);
    if (!me || typeof target !== 'string' || target === conn) return;
    const no = (why: HubAskNo, more: { need?: number; until?: number } = {}): void => host.send(conn, { type: 'hub-ask-no', ...said(kind), to: target, why, ...more });
    if (kind === 'battle' && !host.battles(conn)) return no('closed');
    const gate = host.gate(me.id);
    if (!gate.ok) return no(`gate_${gate.reason}`, { need: gate.need });
    if (host.busy(conn)) return no('you_busy');
    const them = host.who(target);
    if (!them || !host.together(conn, target)) return no('gone');
    if (them.id === me.id) return;
    if (!host.gate(them.id).ok) return no('their_gate');
    if (kind === 'battle' && !host.battles(target)) return no('closed');

    // They have asked the same already: that is a yes.
    const theirs = this.between(target, conn);
    if (theirs?.kind === kind) return this.answer(conn, theirs.id, true, now);
    if (this.between(conn, target)) return no('again', { until: this.again.get(`${me.id} ${them.id}`) });

    const car = kind === 'trade' && Number.isInteger(place) ? (place as number) : null;
    if (car !== null && host.ownerAt(conn, car) !== target) return no('gone');
    if (!(car === null ? host.near(conn, target) : host.nearCar(conn, car))) return no('far');
    if (host.busy(target)) return no('busy');
    const takes = host.requests(them.id);
    if (host.blocked(me.id, them.id) || takes === 'nobody' || (takes === 'friends' && !host.friends(me.id, them.id))) return no('refuses');
    const until = this.again.get(`${me.id} ${them.id}`) ?? 0;
    if (now < until) return no('again', { until });
    if (this.of(conn).filter((a) => a.from.conn === conn).length >= HUB_ASK.open) return no('too_many', { need: HUB_ASK.open });
    if (host.tradesLeft(me.id) === 0) return no('daily_trades', { need: TRADE.maxTradesPerDay });
    if (kind === 'battle' && host.battlesLeft(me.id) === 0) return no('daily_battles', { need: HUB_BATTLE.aDay });

    const a: Ask = { id: (this.seq += 1), kind, from: me, to: them, until: now + HUB_ASK.lifeMs };
    this.asks.set(a.id, a);
    this.again.set(`${me.id} ${them.id}`, now + HUB_ASK.againMs);
    host.send(target, { type: 'hub-ask', id: a.id, ...said(kind), ...(car !== null && { place: car }), from: { id: conn, name: me.name, friend: host.friends(me.id, them.id), card: me.card }, until: a.until });
    host.send(conn, { type: 'hub-asked', id: a.id, ...said(kind), to: target, name: them.name, until: a.until });
  }

  answer(conn: string, id: unknown, yes: unknown, now: number): void {
    const a = this.asks.get(id as number);
    if (!a || a.to.conn !== conn) return;
    if (yes !== true) {
      this.again.set(`${a.from.id} ${a.to.id}`, now + HUB_ASK.noMs);
      return this.end(a, 'no');
    }
    if (now > a.until || !this.host.together(a.from.conn, conn) || this.host.busy(a.from.conn) || this.host.busy(conn)
      || (a.kind === 'battle' && !(this.host.battles(a.from.conn) && this.host.battles(conn)))) return this.end(a, 'gone');
    this.end(a, 'yes');
    for (const c of [a.from.conn, conn]) this.drop(c);
    this.host.open(a.from.conn, conn, a.kind);
  }

  back(conn: string, id: unknown): void {
    const a = this.asks.get(id as number);
    if (a?.from.conn === conn) this.end(a, 'back');
  }

  // They left, or began a trade: whatever was open with them is over.
  drop(conn: string): void {
    for (const a of this.of(conn)) this.end(a, 'gone');
  }
  blocked(a: string, b: string): void {
    for (const x of [...this.asks.values()]) if ((x.from.id === a && x.to.id === b) || (x.from.id === b && x.to.id === a)) this.end(x, 'gone');
  }
  // The account is gone.
  forget(id: string): void {
    for (const k of this.again.keys()) if (k.split(' ').includes(id)) this.again.delete(k);
  }

  // Once a second.
  tick(now: number): void {
    for (const a of [...this.asks.values()]) if (now >= a.until) this.end(a, 'late');
    for (const [k, until] of this.again) if (now >= until) this.again.delete(k);
  }

  private of(conn: string): Ask[] {
    return [...this.asks.values()].filter((a) => a.from.conn === conn || a.to.conn === conn);
  }
  private between(from: string, to: string): Ask | undefined {
    return [...this.asks.values()].find((a) => a.from.conn === from && a.to.conn === to);
  }
  private end(a: Ask, why: HubAskEnd['why']): void {
    if (!this.asks.delete(a.id)) return;
    for (const c of [a.from.conn, a.to.conn]) this.host.send(c, { type: 'hub-ask-end', id: a.id, why });
  }
}
