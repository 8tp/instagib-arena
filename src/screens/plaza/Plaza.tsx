// Everything of the Plaza that is about you and one other person, over the game: their card
// when you look at them, a request at the edge, the trade window, the handshake.
//
// It reads HubTalk (src/game/hub/talk.ts), which the game's connection feeds. Where people
// are on the screen only the 3D loop knows: it moves what is in `plazaSpots`.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from '../../deck-core';
import { econ } from '../../economy/api';
import { guide } from '../../game/hub/guide';
import { HUB_PHRASES, type HubAsk, type HubPerson } from '../../game/hub/protocol';
import { hubBattle, type HubBattle } from '../../game/hub/battle-talk';
import type { Half, HubTalk, Said } from '../../game/hub/talk';
import type { ItemInstanceWire } from '../../game/items/types';
import type { CardPayload, HubHud, ReplayStar } from '../../game/types';
import { kitSfx, Sym } from '../../kit';
import { forgetShop } from '../case/ahead';
import { lookColor } from '../look';
import { lookOf } from '../results/from-match';
import { Battle } from './Battle';
import { forgetFacts } from './facts';
import { Asked, Bubble, Near, type NearDo } from './Meet';
import { Show } from './Show';
import type { Who } from './Stand';
import { pilesOf, type Pile } from './things';
import { Trade } from './Trade';
import { Traded, type Spot } from './Traded';
import { plazaSpots } from './spots';
import { Way } from './Way';
import { askNo, battleEnded, battleNo, ended, tradeNo } from './words';

const DONE = 4_600; // ms the handshake is up
const SAYS = 3_200; // … a phrase
const HANDS = { from: { x: 0.36, y: 0.52 }, to: { x: 0.64, y: 0.52 } };

const cards = new Map<string, Promise<CardPayload | null>>();
const cardOf = (name: string): Promise<CardPayload | null> => {
  let c = cards.get(name);
  if (!c) {
    c = econ.playerCard(name).then((r) => (r.ok ? r.card : null));
    cards.set(name, c);
    window.setTimeout(() => cards.delete(name), 60_000); // they may change it here
  }
  return c;
};
const starOf = (id: string, name: string, card: CardPayload | null, p?: HubPerson): ReplayStar => {
  const plain = { name, level: 0, stats: [], admin: p?.admin, verified: p?.verified, aim: p?.aim } as unknown as CardPayload;
  return { id, name, color: lookColor(lookOf(name, p?.looks)), bot: false, kills: 0, card: { ...plain, ...card, name } };
};

type Things = { yours: Pile[] | null; theirs: Pile[] | null };
function useThings(talk: HubTalk, id: number | null, name: string): Things {
  const [yours, setYours] = useState<{ id: number; piles: Pile[] } | null>(null);
  const [theirs, setTheirs] = useState<{ id: number; piles: Pile[] } | null>(null);
  useEffect(() => {
    if (id === null) return;
    let on = true;
    const mine = () => void econ.inventory().then((r) => { if (on && r.ok) setYours({ id, piles: pilesOf(r.items, new Set(Object.values(r.equipped))) }); });
    const them = () => void econ.playerInventory(name).then((r) => { if (on && r.ok) setTheirs({ id, piles: pilesOf(r.items) }); });
    mine();
    them();
    // Something isn't there any more: sold from another window meanwhile.
    const off = talk.on((e) => { if (e.kind === 'no' && e.no.why === 'item_unavailable') (e.no.whose === 'they' ? them : mine)(); });
    return () => { on = false; off(); };
  }, [talk, id, name]);
  return { yours: yours && yours.id === id ? yours.piles : null, theirs: theirs && theirs.id === id ? theirs.piles : null };
}

const Over = ({ of, children }: { of: keyof typeof plazaSpots; children: ReactNode }) => (
  <div className={`pm-spot is-${of}`} ref={(el) => { plazaSpots[of] = el; return () => { plazaSpots[of] = null; }; }}>{children}</div>
);

// One phrase, for a moment.
function Words({ said }: { said: Said }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setOn(false), SAYS);
    return () => window.clearTimeout(t);
  }, []);
  return on ? <Bubble>{HUB_PHRASES.find((p) => p.id === said.phrase)!.text}</Bubble> : null;
}

function AskBox({ ask, talk }: { ask: HubAsk; talk: HubTalk }) {
  const { from } = ask;
  const p = talk.now.people.get(from.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- how long is left when it comes up
  const ms = useMemo(() => Math.max(0, talk.here(ask.until) - Date.now()), [ask.id]);
  return <Asked star={starOf(from.id, from.name, from.card, p)} look={lookOf(from.name, p?.looks)} ms={ms} friend={from.friend} kind={ask.kind} />;
}

function NearBox({ who: { id, name }, talk, askKey, fightKey }: { who: { id: string; name: string }; talk: HubTalk; askKey: string; fightKey: string | null }) {
  const [card, setCard] = useState<CardPayload | null>(null);
  const p = talk.now.people.get(id);
  useEffect(() => {
    let on = true;
    if (!p?.guest) void cardOf(name).then((c) => { if (on) setCard(c); });
    return () => { on = false; };
  }, [name, p?.guest]);
  const does: NearDo[] = [{ word: 'Trade', code: askKey, pad: 'inspect' }, ...(fightKey && !p?.noBattles ? [{ word: 'Battle', code: fightKey, pad: 'center' } as const] : [])];
  return <Near star={starOf(id, name, card, p)} does={p?.trades && !p.busy ? does : []} waiting={talk.now.asked.find((a) => a.to === id)?.kind ?? (talk.now.asked.some((a) => a.to === id) ? 'trade' : undefined)} />;
}

export default function Plaza({ talk, battle = hubBattle, facing, you, playing, askKey = 'KeyE', fightKey = null, onTrade, hands, things: given }: {
  talk: HubTalk;
  battle?: HubBattle;
  facing: HubHud['facing'];
  you: Who;
  playing: boolean; // nobody types and no menu is up: the keys are for this
  askKey?: string; // KeyboardEvent.code
  fightKey?: string | null; // … for a case battle; null: there are none now
  onTrade?: (open: boolean) => void; // the mouse is needed for it, or not any more (the game sees to that itself)
  hands?: () => { from: Spot; to: Spot } | null; // where the two will shake hands on the screen
  things?: Things | null; // the lab's
}) {
  const now = useSyncExternalStore(talk.watch, talk.get);
  const { trade, asks, said } = now;
  const { terms, fight } = useSyncExternalStore(battle.watch, battle.get);
  const id = trade?.id ?? null;
  const open = trade !== null || terms !== null || fight !== null;
  const [done, setDone] = useState<{ gave: Half; got: Half; from: Spot; to: Spot } | null>(null);
  const asked = useThings(talk, given ? null : id, trade?.with.name ?? '');
  const things = given ?? asked;
  const { id: withId, name: withName } = (trade ?? terms ?? fight)?.with ?? { id: '', name: '' };
  const looks = now.people.get(withId)?.looks;
  const them = useMemo(() => ({ name: withName, you: lookOf(withName, looks) }), [withName, looks]);

  const last = useRef({ facing, onTrade, hands });
  useEffect(() => { last.current = { facing, onTrade, hands }; });
  useEffect(() => {
    if (!open) return;
    last.current.onTrade?.(true);
    return () => last.current.onTrade?.(false);
  }, [open]);
  useEffect(() => talk.on((e) => {
    const nameOf = (to: string) => talk.now.people.get(to)?.name ?? 'They';
    if (e.kind === 'ask' || e.kind === 'open') kitSfx.open();
    if (e.kind === 'open') setDone(null);
    if (e.kind === 'ask-no' && !(e.no.why === 'far' && guide.id === e.no.to)) toast(askNo(e.no, nameOf(e.no.to), e.no.until ? talk.here(e.no.until) - Date.now() : 0), { sound: 'uiError' });
    if (e.kind === 'ask-end' && e.yours && (e.why === 'no' || e.why === 'late')) toast(e.why === 'no' ? `${e.name}: no thanks` : `${e.name} didn’t answer`);
    if (e.kind === 'no') toast(tradeNo(e.no, talk.now.trade?.with.name ?? ''), { sound: 'uiError' });
    if (e.kind !== 'end') return;
    if (e.end.why !== 'done') return toast(ended(e.end, e.trade.with.name));
    const half = (h: { items: ItemInstanceWire[]; coins: number } | undefined): Half => h ?? { items: [], coins: 0 };
    const [gave, got] = [half(e.end.gave), half(e.end.got)];
    setDone({ gave, got, ...(last.current.hands?.() ?? HANDS) });
    toast(`Traded with ${e.trade.with.name}`, { tone: 'ok', sound: 'purchase' });
    forgetFacts([...gave.items, ...got.items].map((i) => i.uid));
    forgetShop();
  }), [talk]);
  useEffect(() => battle.on((e) => {
    if (e.kind === 'open') {
      kitSfx.open();
      setDone(null);
    } else if (e.kind === 'no') toast(battleNo(e.no, battle.now.terms?.with.name ?? ''), { sound: 'uiError' });
    else if (e.kind === 'end') toast(battleEnded(e.end, e.name));
    else if (e.kind === 'show' || e.kind === 'got') forgetShop();
  }), [battle]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(null), DONE);
    return () => window.clearTimeout(t);
  }, [done]);

  // E asks for a trade, B for a battle, 1 and 2 answer. The mouse is caught, so there is nothing to click.
  const keys = playing && !open;
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      const { facing: f } = last.current;
      const p = f && !f.bot ? talk.now.people.get(f.id) : undefined;
      const [first] = talk.now.asks;
      if ((e.code === askKey || e.code === fightKey) && p?.trades && !p.busy) {
        if (talk.now.asked.some((a) => a.to === p.id) || (e.code === fightKey && p.noBattles)) return;
        kitSfx.press();
        talk.ask(p.id, e.code === fightKey ? 'battle' : 'trade');
      } else if (first && (e.code === 'Digit1' || e.code === 'Digit2')) {
        const yes = e.code === 'Digit1';
        kitSfx[yes ? 'go' : 'back']();
        talk.answer(first.id, yes);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys, talk, askKey, fightKey]);

  return (
    <>
      {!open && !done && facing && !facing.bot && <Over of='near'><NearBox key={facing.id} who={facing} talk={talk} askKey={askKey} fightKey={fightKey} /></Over>}
      {!open && playing && <Way talk={talk} />}
      {!open && asks[0] && <AskBox key={asks[0].id} ask={asks[0]} talk={talk} />}
      {trade && (
        <>
          {(['you', 'they'] as const).map((s) => (
            <Over key={s} of={s}>{trade[s].ready && !trade.locked ? <Bubble ok><Sym name='check' /></Bubble> : said[s] && !trade.locked && <Words key={said[s].n} said={said[s]} />}</Over>
          ))}
          <Trade key={trade.id} talk={talk} who={you} them={them} yours={things.yours} theirs={things.theirs} />
        </>
      )}
      {terms && <Battle key={terms.id} talk={battle} who={you} them={them} />}
      {fight && <Show key={fight.id} talk={battle} who={you} them={them} Over={Over} />}
      {done && <Traded {...done} who={you} />}
    </>
  );
}
