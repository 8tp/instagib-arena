// You and one other person in the Plaza: who asked whom, the open trade, what was said.
// The game's connection plugs in (`plug`, `hear`), the screens read `now` and call what you
// do. What is offered and who is Ready is the server's word; only your own half may be a
// step ahead of it, for as long as its answer is on the way. No React and no socket here.
import { TRADE, type ItemInstanceWire } from '../items/types';
import {
  HUB_PHRASES, HUB_REQUESTS, HUB_TRADE,
  type HubAsk, type HubAsked, type HubAskEnd, type HubAskKind, type HubAskRefused, type HubClientMessage, type HubPerson, type HubPhrase, type HubRequests, type HubServerMessage, type HubTradeEnd, type HubTradeNo, type HubTradeState,
} from './protocol';

export type Half = { items: readonly ItemInstanceWire[]; coins: number };
export type Said = { n: number; phrase: HubPhrase };
export type TalkNow = {
  people: ReadonlyMap<string, HubPerson>;
  asks: readonly HubAsk[]; // others would like to trade with you; the oldest is shown
  asked: readonly HubAsked[]; // you would like to trade with them
  trade: HubTradeState | null;
  mine: Half | null; // your half as you left it, until the server says the same
  out: readonly ItemInstanceWire[]; // taken out by them with the last change …
  fell: boolean; // … and fewer coins than before it
  said: { you?: Said; they?: Said };
  requests: HubRequests;
};
// Something happened once: a sound, a word at the edge, the end of a trade.
export type TalkEvent =
  | { kind: 'ask'; ask: HubAsk }
  | { kind: 'ask-no'; no: HubAskRefused }
  | { kind: 'ask-end'; why: HubAskEnd['why']; name: string; yours: boolean }
  | { kind: 'open' }
  | { kind: 'theirs'; what: 'in' | 'out' | 'more' | 'less' | 'ready' | 'unready' | 'confirmed' } // the other one did this
  | { kind: 'locked' }
  | { kind: 'said'; from: 'you' | 'they' }
  | { kind: 'no'; no: HubTradeNo }
  | { kind: 'end'; end: HubTradeEnd; trade: HubTradeState };

const NOBODY: TalkNow = { people: new Map(), asks: [], asked: [], trade: null, mine: null, out: [], fell: false, said: {}, requests: 'everyone' };
const NO_TRADE: Partial<TalkNow> = { mine: null, out: [], fell: false, said: {} };
const GAP = 160; // ms between two offers: the server reads ten messages a second
const COINS = 280; // … after the last step or digit, before coins are sent
const ANSWER = 2_000; // no answer by then: the server's half counts
const AGAIN = 250; // a little too early for the server: once more …
const TRIES = 3; // … this often, for the same offer only
const SAY = 750;
const AWAKE = 20_000;

const sameHalf = (a: Half, b: Half): boolean => a.coins === b.coins && a.items.length === b.items.length && a.items.every((i) => b.items.some((j) => j.uid === i.uid));

export class HubTalk {
  now: TalkNow = NOBODY;
  private post = (_: HubClientMessage): void => {};
  private clock: () => number = Date.now; // the server's
  private readonly seen = new Set<() => void>();
  private readonly told = new Set<(e: TalkEvent) => void>();
  private readonly timers: Partial<Record<'offer' | 'answer' | 'again', ReturnType<typeof setTimeout>>> = {};
  private waiting = false; // your half has changed and isn't sent yet
  private flying = false; // … was sent, and the server hasn't said it back yet
  private backing = false; // you went back from the last page
  private yes = { no: 0, tries: 0 }; // the offer you said Ready or Confirm to
  private readyAt = 0; // on this computer's clock
  private sentAt = 0;
  private saidAt = 0;
  private awakeAt = 0;
  private n = 0;

  // ── The connection ──
  plug(send: (m: HubClientMessage) => void, clock: () => number = Date.now): () => void {
    this.unplug();
    this.post = send;
    this.clock = clock;
    return () => { if (this.post === send) this.unplug(); };
  }
  // Out of the Plaza, or the connection is lost: the server has ended everything by now.
  unplug(): void {
    const { trade } = this.now;
    this.post = () => {};
    this.stop();
    this.set(NOBODY);
    if (trade) this.tell({ kind: 'end', end: { type: 'hub-trade-end', id: trade.id, why: 'left', by: 'you' }, trade });
  }
  meets(players: readonly HubPerson[]): void { this.set({ people: new Map(players.map((p) => [p.id, p])) }); } // 'meta', on arriving
  gone(id: string): void { // 'peer-left'
    if (!this.now.people.has(id)) return;
    const people = new Map(this.now.people);
    people.delete(id);
    this.set({ people });
  }

  // True: it was about this.
  hear(m: HubServerMessage): boolean {
    const { now } = this;
    switch (m.type) {
      case 'hub-meta':
        this.set({ people: new Map([...now.people, ...m.players.map((p) => [p.id, p] as const)]) });
        return true;
      case 'hub-requests':
        this.set({ requests: m.from });
        return true;
      case 'hub-ask':
        this.set({ asks: [...now.asks.filter((a) => a.id !== m.id), m] });
        this.tell({ kind: 'ask', ask: m });
        return true;
      case 'hub-asked':
        this.set({ asked: [...now.asked.filter((a) => a.id !== m.id), m] });
        return true;
      case 'hub-ask-no':
        this.tell({ kind: 'ask-no', no: m });
        return true;
      case 'hub-ask-end': {
        const yours = now.asked.find((a) => a.id === m.id);
        const theirs = now.asks.find((a) => a.id === m.id);
        this.set({ asks: now.asks.filter((a) => a !== theirs), asked: now.asked.filter((a) => a !== yours) });
        if (yours || theirs) this.tell({ kind: 'ask-end', why: m.why, name: yours?.name ?? theirs!.from.name, yours: !!yours });
        return true;
      }
      case 'hub-trade':
        this.trade(m);
        return true;
      case 'hub-trade-say':
        if (m.id !== now.trade?.id) return true;
        this.set({ said: { ...now.said, [m.from]: { n: (this.n += 1), phrase: m.phrase } } });
        this.tell({ kind: 'said', from: m.from });
        return true;
      case 'hub-trade-no':
        this.refused(m);
        return true;
      case 'hub-trade-end': {
        const { trade } = now;
        if (!trade || m.id !== trade.id) return true;
        this.stop();
        this.set({ ...NO_TRADE, trade: null });
        this.tell({ kind: 'end', end: m, trade });
        return true;
      }
      default:
        return false;
    }
  }

  private trade(m: HubTradeState): void {
    const { trade: was, mine } = this.now;
    if (was?.id !== m.id) {
      this.stop();
      this.readyAt = Date.now();
      this.set({ ...NO_TRADE, trade: m, asks: [], asked: [] });
      return this.tell({ kind: 'open' });
    }
    if (m.no < was.no) return;
    // The wait begins when you see the change, whatever the clocks say: never too early.
    if (m.readyFrom > was.readyFrom) this.readyAt = Date.now() + HUB_TRADE.waitMs;
    const same = !!mine && sameHalf(mine, m.you);
    if (same || m.locked) this.flying = false;
    const ahead = mine && !m.locked && (this.waiting || !same);
    if (!ahead) this.still();
    const out = m.no === was.no ? this.now.out : was.they.items.filter((i) => !m.they.items.some((j) => j.uid === i.uid));
    const [a, b] = [was.they, m.they];
    const fell = m.no === was.no ? this.now.fell : b.coins < a.coins;
    this.set({ trade: m, mine: ahead ? mine : null, out, fell });

    if (b.coins < a.coins) this.tell({ kind: 'theirs', what: 'less' }); // as loud as a hat taken out
    else if (m.no !== was.no && out.length) this.tell({ kind: 'theirs', what: 'out' });
    else if (m.no !== was.no && b.items.some((i) => !a.items.some((j) => j.uid === i.uid))) this.tell({ kind: 'theirs', what: 'in' });
    else if (a.coins < b.coins) this.tell({ kind: 'theirs', what: 'more' });
    if (!was.locked && m.locked) this.tell({ kind: 'locked' });
    else if (!a.ready && b.ready) this.tell({ kind: 'theirs', what: 'ready' });
    // Taken back by them: not because of a change, and not by you.
    else if (a.ready && !b.ready && (m.no === was.no || (was.locked && sameHalf(was.you, m.you) && sameHalf(a, b) && !this.backing))) this.tell({ kind: 'theirs', what: 'unready' });
    if (!a.confirmed && b.confirmed) this.tell({ kind: 'theirs', what: 'confirmed' });
    if (m.no !== was.no) this.backing = false;
  }

  private refused(no: HubTradeNo): void {
    const { trade } = this.now;
    if (!trade || no.id !== trade.id) return;
    if (no.why === 'early') { // the last page was not up long enough
      const { yes } = this;
      if (yes.no !== trade.no || (yes.tries += 1) > TRIES) return;
      this.after('again', AGAIN, () => { if (this.now.trade?.no === yes.no) this.agree(no.what === 'confirm'); });
      return;
    }
    if (no.what === 'offer' && no.why === 'too_fast' && this.now.mine) {
      this.waiting = true;
      this.after('offer', 1_000, () => this.flush());
      return;
    }
    if (no.why === 'old') return; // what is true now is on its way
    if (no.what === 'offer') {
      this.still();
      this.set({ mine: null });
    }
    this.tell({ kind: 'no', no });
  }

  // ── Asking ──
  // `place`: at their car, wherever they are.
  ask(to: string, kind: HubAskKind = 'trade', place?: number): void { this.post({ type: 'hub-ask', to, ...(kind === 'battle' && { kind }), ...(place !== undefined && { place }) }); }
  askBack(id: number): void { this.post({ type: 'hub-ask-back', id }); }
  answer(id: number, yes: boolean): void {
    if (!this.now.asks.some((a) => a.id === id)) return;
    this.set({ asks: this.now.asks.filter((a) => a.id !== id) });
    this.post({ type: 'hub-answer', id, yes });
  }
  takeRequests(from: HubRequests): void {
    if (!HUB_REQUESTS.includes(from)) return;
    this.set({ requests: from });
    this.post({ type: 'hub-requests', from });
  }

  // ── Your half ──
  get half(): Half {
    const { mine, trade } = this.now;
    return mine ?? trade?.you ?? { items: [], coins: 0 };
  }
  // The most coins you can give now, and what sets the limit.
  get most(): { coins: number; by: 'purse' | 'day' } {
    const { trade } = this.now;
    if (!trade) return { coins: 0, by: 'purse' };
    const day = Math.max(0, trade.coinsMax - trade.they.coins);
    return day < trade.purse ? { coins: day, by: 'day' } : { coins: trade.purse, by: 'purse' };
  }
  put(item: ItemInstanceWire): boolean {
    const { items, coins } = this.half;
    if (items.length >= TRADE.maxItemsPerSide || items.some((i) => i.uid === item.uid)) return false;
    return this.change({ items: [...items, item], coins }, 0);
  }
  take(uid: string): boolean {
    const { items, coins } = this.half;
    return items.some((i) => i.uid === uid) && this.change({ items: items.filter((i) => i.uid !== uid), coins }, 0);
  }
  coins(n: number): boolean {
    const { items, coins } = this.half;
    const to = Math.max(0, Math.min(this.most.coins, Math.round(n) || 0));
    return to !== coins && this.change({ items, coins: to }, COINS);
  }
  private change(mine: Half, wait: number): boolean {
    const { trade } = this.now;
    if (!trade || trade.locked) return false;
    this.waiting = true;
    clearTimeout(this.timers.answer);
    this.set({ mine });
    this.after('offer', Math.max(wait, this.sentAt + GAP - Date.now()), () => this.flush());
    return true;
  }
  private flush(): void {
    const { trade, mine } = this.now;
    this.waiting = false;
    if (!trade || !mine || trade.locked) return;
    if (!this.flying && sameHalf(mine, trade.you)) return this.set({ mine: null }); // there and back again
    this.flying = true;
    this.sentAt = Date.now();
    this.after('answer', ANSWER, () => {
      this.flying = false;
      this.set({ mine: null });
    });
    this.post({ type: 'hub-offer', id: trade.id, items: mine.items.map((i) => i.uid), coins: mine.coins });
  }

  // ── Ready, and the last page ──
  readyFrom(): number { return this.readyAt; } // when Ready counts, on this computer's clock
  here(server: number): number { // a moment of the server's, on this computer's clock
    return Date.now() + server - this.clock();
  }
  ready(on: boolean): void {
    const { trade, mine } = this.now;
    if (!trade || (on && (mine || trade.you.ready || Date.now() < this.readyAt))) return; // not to what is still on its way
    clearTimeout(this.timers.again);
    this.yes = { no: trade.no, tries: 0 };
    if (on) return this.agree(false);
    this.backing = trade.locked;
    this.post({ type: 'hub-ready', id: trade.id, no: trade.no, on });
  }
  // `no`: of the page they held it on. If the offer is another one by now, nothing happens.
  confirm(no: number): void {
    const { trade } = this.now;
    if (!trade?.locked || trade.no !== no || trade.you.confirmed) return;
    this.yes = { no, tries: 0 };
    this.agree(true);
  }
  private agree(sure: boolean): void {
    const { id } = this.now.trade!;
    const { no } = this.yes;
    this.post(sure ? { type: 'hub-confirm', id, no } : { type: 'hub-ready', id, no, on: true });
  }

  wish(uid: string): void {
    const { trade } = this.now;
    if (trade) this.post({ type: 'hub-wish', id: trade.id, uid, on: !trade.they.wished.includes(uid) });
  }
  say(phrase: HubPhrase): boolean {
    const { trade } = this.now;
    if (!trade || !HUB_PHRASES.some((p) => p.id === phrase) || Date.now() - this.saidAt < SAY) return false;
    this.saidAt = Date.now();
    this.post({ type: 'hub-say', id: trade.id, phrase });
    return true;
  }
  leave(): void {
    const { trade } = this.now;
    if (trade) this.post({ type: 'hub-close', id: trade.id });
  }
  awake(): void { // the mouse moves, a key was pressed
    if (Date.now() - this.awakeAt < AWAKE) return;
    this.awakeAt = Date.now();
    this.post({ type: 'hub-awake' });
  }

  // ── Who looks on ──
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): TalkNow => this.now;
  on(fn: (e: TalkEvent) => void): () => void {
    this.told.add(fn);
    return () => void this.told.delete(fn);
  }
  private set(to: Partial<TalkNow>): void {
    this.now = { ...this.now, ...to };
    for (const fn of [...this.seen]) fn();
  }
  private tell(e: TalkEvent): void {
    for (const fn of [...this.told]) fn(e);
  }
  private after(what: 'offer' | 'answer' | 'again', ms: number, fn: () => void): void {
    clearTimeout(this.timers[what]);
    this.timers[what] = setTimeout(fn, Math.max(0, ms));
  }
  private still(): void { // nothing of your half is on its way any more
    clearTimeout(this.timers.offer);
    clearTimeout(this.timers.answer);
    this.waiting = this.flying = false;
  }
  private stop(): void {
    this.still();
    clearTimeout(this.timers.again);
    this.backing = false;
  }
}

export const hubTalk = new HubTalk(); // the one of the Plaza you are in
