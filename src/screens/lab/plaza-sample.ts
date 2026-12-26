// Two made-up people, their things, and as much of the server as they need: ?uilab=plaza.
import type { HubClientMessage, HubPhrase, HubServerMessage, HubSide, HubTradeState, HubWarning } from '../../game/hub/protocol';
import { HUB_TRADE } from '../../game/hub/protocol';
import { ITEM_DEFS } from '../../game/items/catalog';
import type { ItemInstanceWire } from '../../game/items/types';
import type { CardPayload } from '../../game/types';
import { knowFacts } from '../plaza/facts';
import { CARD, robot, YOU as HOME_YOU } from './sample';

let n = 0;
type More = Partial<Pick<ItemInstanceWire, 'mint' | 'quality' | 'attrs'>> & { trades?: number; last?: number };
function thing(def: string, { trades, last, ...more }: More = {}): ItemInstanceWire {
  n += 1;
  const uid = `lab-${def}-${n}`;
  knowFacts(uid, { trades: trades ?? n % 3, last: last === undefined ? 60 + n * 25 : last });
  return { uid, def, mint: 30 + ((n * 137) % 900), quality: [], attrs: {}, origin: 'case', tradable: true, state: 'owned', createdAt: n, ...more };
}

const card = (more: Partial<CardPayload>): CardPayload => ({ ...CARD, ...more });
export const YOU = { name: 'biscuit', look: { ...HOME_YOU, items: { ...HOME_YOU.items, finish: undefined } } };
export const YOUR_CARD = card({ name: 'biscuit', level: 12, style: 'card.koi', title: 'Long Distance', emblem: 'emblem.bolt', pins: ['frags_500', 'win_50'] });
export const THEM = { id: 'them', name: 'Juniper', looks: robot('#cb6a80', 'beanie', { back: { d: 'back.wings.bat' }, dye: { d: 'dye.rosegold' } }).items, card: card({ name: 'Juniper' }) };

export const MINE = {
  kabuto: thing('hat.samurai', { mint: 112, trades: 1, last: 2150 }),
  jetpack: thing('back.jetpack', { mint: 640, trades: 0, last: 310 }),
  viking: thing('hat.viking', { mint: 71, last: 820 }),
  toxic: thing('gun.toxic', { mint: 903, last: 150, quality: ['strange'], attrs: { kills: 58 } }),
  monocle: thing('face.monocle', { mint: 288, last: 290 }),
  crown: thing('hat.crown.foil', { mint: 45, last: 340 }),
  goggles: thing('face.goggles', { mint: 512, last: 260 }),
  carbon: thing('gun.carbon', { mint: 77, last: 330 }),
};
export const THEIRS = {
  wizard: thing('hat.wizard', { quality: ['unusual'], attrs: { effect: 'fx.ghostfire' }, mint: 37, trades: 3, last: 2900 }),
  midas: thing('gun.gold', { quality: ['strange'], attrs: { kills: 241 }, mint: 18, trades: 1, last: 960 }),
  party: thing('hat.party', { mint: 1530, trades: 0, last: 60 }),
  plain: thing('hat.wizard', { mint: 402, trades: 0, last: 780 }),
  void: thing('gun.void', { mint: 66, last: 900 }),
  aviators: thing('face.aviators', { mint: 720, last: 140 }),
  katana: thing('back.katana', { mint: 210, last: 420 }),
  cowboy: thing('hat.cowboy', { mint: 555, last: 90 }),
};
// Somebody who has opened a few hundred cases: many things, some of them often.
export const MANY: ItemInstanceWire[] = (() => {
  const all = ITEM_DEFS.filter((d) => d.tradable && !d.default);
  return Array.from({ length: 212 }, (_, i) => {
    const d = all[(i * 37 + (i >> 3) * 5) % Math.min(all.length, 120)];
    const special = i % 11 === 0;
    return thing(d.id, !special ? {} : d.slot === 'hat' || d.slot === 'emote' ? { quality: ['unusual'], attrs: { effect: 'fx.ghostfire' } } : d.slot === 'finish' || d.slot === 'beam' ? { quality: ['strange'], attrs: { kills: 7 * i } } : {});
  });
})();

type Half = { items: ItemInstanceWire[]; coins: number };
const side = (h: Half, more: Partial<HubSide> = {}): HubSide => ({ ...h, fresh: [], taken: [], wished: [], ready: false, confirmed: false, ...more });

// One trade as the server would tell it. `they` is moved by the lab.
export class MadeUp {
  you: HubSide;
  they: HubSide;
  warn: HubWarning[] = [];
  purse = 1240;
  coinsMax = 5000;
  private no = 1;
  private readyFrom = Date.now();
  private lockedAt = 0;
  after: (m: HubClientMessage) => void = () => {}; // what the other one does then

  constructor(private readonly mine: readonly ItemInstanceWire[], private readonly tell: (m: HubServerMessage) => void, you: Half = { items: [], coins: 0 }, they: Half = { items: [], coins: 0 }) {
    this.you = side(you);
    this.they = side(they);
  }
  open(): void { this.send(); }
  send(): void {
    const copy = (s: HubSide) => ({ ...s, items: [...s.items], taken: [...s.taken], wished: [...s.wished] });
    const state: HubTradeState = {
      type: 'hub-trade', id: 1, no: this.no, with: { id: THEM.id, name: THEM.name, admin: false, verified: false, friend: false, card: THEM.card },
      you: copy(this.you), they: copy(this.they), readyFrom: this.readyFrom, locked: this.lockedAt > 0, confirmFrom: this.lockedAt + HUB_TRADE.lookMs, purse: this.purse, coinsMax: this.coinsMax, warn: this.warn,
    };
    this.tell(state);
  }
  change(s: HubSide, to: Half): void {
    s.fresh = to.items.filter((i) => !s.items.includes(i)).map((i) => i.uid);
    s.taken = [...s.taken, ...s.items.filter((i) => !to.items.includes(i))].filter((i) => !to.items.includes(i));
    s.coinsWere = to.coins === s.coins ? undefined : s.coins;
    const top = Math.max(s.coinsTop ?? 0, s.coins);
    s.coinsTop = top > to.coins ? top : undefined;
    this.warn = [...this.warn.filter((w) => w.kind !== 'coins_down'), ...(this.they.coinsTop ? [{ kind: 'coins_down', was: this.they.coinsTop, now: this.they.coins } as const] : [])];
    Object.assign(s, to);
    this.renew();
  }
  private renew(): void {
    this.no += 1;
    this.readyFrom = Date.now() + HUB_TRADE.waitMs;
    this.lockedAt = 0;
    for (const s of [this.you, this.they]) s.ready = s.confirmed = false;
    this.send();
  }
  ready(s: HubSide, on: boolean): void {
    if (!on && this.lockedAt) return this.renew();
    s.ready = on;
    if (this.you.ready && this.they.ready) this.lockedAt = Date.now();
    this.send();
  }
  sure(s: HubSide): void {
    s.confirmed = true;
    this.send();
    const [gave, got] = [this.you, this.they].map(({ items, coins }) => ({ items, coins }));
    if (this.you.confirmed && this.they.confirmed) this.tell({ type: 'hub-trade-end', id: 1, why: 'done', by: 'server', trade: 1, gave, got, coins: this.purse });
  }
  say(from: 'you' | 'they', phrase: HubPhrase): void { this.tell({ type: 'hub-trade-say', id: 1, from, phrase }); }

  take(m: HubClientMessage): void {
    if (m.type === 'hub-offer') this.change(this.you, { items: m.items.map((u) => this.mine.find((i) => i.uid === u)!), coins: m.coins });
    else if (m.type === 'hub-ready') this.ready(this.you, m.on);
    else if (m.type === 'hub-confirm') this.sure(this.you);
    else if (m.type === 'hub-say') this.say('you', m.phrase);
    else if (m.type === 'hub-close') this.tell({ type: 'hub-trade-end', id: 1, why: 'closed', by: 'you' });
    else if (m.type === 'hub-wish') {
      this.they.wished = m.on ? [...this.they.wished, m.uid] : this.they.wished.filter((u) => u !== m.uid);
      this.send();
    }
    this.after(m);
  }
}
