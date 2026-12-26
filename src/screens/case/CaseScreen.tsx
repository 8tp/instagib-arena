// Opening cases: the case beside your robot, one button, then the item on it.
// The page gives it what the server said; it never decides or guesses a result.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useModalStack } from '../../deck-core';
import { byKeys, Coins, focusIn, Slab, Tabs, type SymbolName } from '../../kit';
import { CoinCounter } from '../../juice/coins';
import { popIn, slideIn } from '../../juice/moves';
import { kitFontReady } from '../../juice/kit-font';
import { prepareCaseSounds } from '../../juice/sound';
import { quietMusic } from '../../music/signals';
import { tween } from '../../juice/timeline';
import type { ActorLook } from '../../juice/stage/actor';
import { Street, type StageHost } from '../../juice/stage/street';
import { prepareScenery } from '../../game/world/prebaked';
import { instFullName, instLook, instSlot, instTier } from '../../economy/display';
import { lookKey } from '../../economy/look';
import { inTurns, pause } from '../../game/warm';
import { decalWork } from '../../game/decals';
import { getFxContext } from '../../game/fx-pool';
import { level } from '../../juice/level';
import { itemDef } from '../../game/items/catalog';
import { TIER_META, type CaseId, type ItemInstanceWire, type ItemSlot } from '../../game/items/types';
import { CaseStage, type Got, type Opening } from './stage';
import { drawDeck, type Card, type CaseLike } from './deck';
import { Chances } from './Chances';
import './case.css';

export type CaseResult = {
  item: ItemInstanceWire;
  coins: number; // balance after it
  waiting: number; // cases of this kind left to open
  repeat?: number | null; // already owned: paid out as this many coins
};
export type CaseKind = { id: CaseId; name: string; sym?: SymbolName; waiting: number };
export type CaseScreenProps = {
  caseId: CaseId;
  // More than one to choose from: tabs instead of the title. `odds`, `price` and
  // `waiting` are always those of `caseId`.
  kinds?: readonly CaseKind[];
  onKind?: (id: CaseId) => void;
  title: string;
  odds: CaseLike;
  me: ActorLook;
  coins: number;
  waiting: number; // free ones; 0 = the next one costs `price`
  price: number;
  low?: boolean;
  host?: StageHost | null; // the menu's stage; without one the screen makes its own
  open: () => Promise<CaseResult | null>;
  openAll?: () => Promise<CaseResult[]>;
  onEquip: (item: ItemInstanceWire) => void;
  onBack: () => void;
  onDone?: () => void; // the button after opening all goes to the Locker; without it, back
  closing?: boolean; // the page has to go: at once, or when what is being opened has been seen
  onStage?: (s: CaseStage) => void; // it stands there
  // On the first visit: one case and on. `note` stands under the button until it is open.
  first?: { next: () => void; note?: ReactNode };
};

const DECK = 22;
const FAST_FROM = 3; // the third in a row goes fast

const gotOf = (r: CaseResult): Got => {
  const look = instLook(r.item);
  return { card: { key: lookKey(look), def: itemDef(r.item.def)!, tier: instTier(r.item) }, look, slot: instSlot(r.item), repeat: r.repeat, odd: r.item.quality.includes('unusual') };
};
const within = (p: Promise<unknown>, ms: number): Promise<unknown> => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

type Phase = 'wait' | 'busy' | 'shown' | 'shelf';

// Esc goes back, unless something is open over the page. (The first visit has its own.)
function Escape({ to }: { to: () => void }) {
  const isTop = useModalStack(true); // it all belongs to the case: news waits
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !isTop()) return;
      e.preventDefault();
      to();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [isTop, to]);
  return null;
}

export default function CaseScreen(p: CaseScreenProps) {
  const { caseId, odds, me, onStage } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const purse = useRef<HTMLSpanElement>(null);
  const counter = useRef<CoinCounter | null>(null);
  const stage = useRef<CaseStage | null>(null);
  const coming = useRef<Promise<void>>(Promise.resolve()); // the stage: a click before it is there waits for it
  const [up, setUp] = useState(false);
  const deck = useRef<Card[]>([]);
  const playing = useRef<Opening | null>(null);
  const streak = useRef(0);
  const [phase, setPhase] = useState<Phase>('wait');
  const opens = phase === 'busy';
  useEffect(() => (opens ? quietMusic(0.2) : undefined), [opens]);
  const [got, setGot] = useState<CaseResult | null>(null);
  const [all, setAll] = useState<CaseResult[]>([]);
  const [spots, setSpots] = useState<{ x: number; y: number }[]>([]);
  const [left, setLeft] = useState(p.waiting);
  const [told, setTold] = useState(p.waiting);
  if (told !== p.waiting && phase !== 'busy') { // the server knew better
    setTold(p.waiting);
    setLeft(p.waiting);
  }
  const [equipped, setEquipped] = useState(false);
  const first = useRef({ me, host: p.host, low: !!p.low, onStage });
  const kind = useRef(caseId);

  const newDeck = useCallback(() => {
    const s = stage.current;
    const cards = (deck.current = drawDeck(odds, DECK));
    if (!s) return;
    const first = !s.warmed;
    void s.pics.loadAll(cards.map((c) => c.key)).then(() => (first ? s.warm(cards) : undefined));
    if (first) void s.warm(cards);
  }, [odds]);

  useEffect(() => {
    const f = first.current;
    let own: Street | null = null;
    let gone = false;
    prepareCaseSounds();
    void kitFontReady();
    let made: CaseStage | null = null;
    const here = () => !gone;
    const build = async () => {
      // The first time, the street's light is a download and its pictures are drawn.
      if (!f.host) await prepareScenery('nuketown', here);
      if (gone) return;
      if (!f.host && !(own = await Street.inPieces(canvas.current!, f.low, here))) return;
      const stand = f.host ?? own!;
      await inTurns(decalWork(), here);
      if (gone) return;
      getFxContext(stand.scene);
      await pause();
      if (gone) return;
      const s = (made = new CaseStage(stand, f.me));
      await pause();
      if (gone) return;
      const first = kind.current;
      void s.bring(first);
      if (!(await s.begin())) return;
      stage.current = s;
      setUp(true);
      deal.current();
      if (kind.current !== first) void s.bring(kind.current);
      f.onStage?.(s);
    };
    coming.current = build().catch(() => undefined);
    return () => {
      gone = true;
      playing.current?.skip();
      made?.dispose();
      own?.dispose();
      stage.current = null;
    };
  }, []);

  // Another kind of case: it falls in where the last one stood.
  const deal = useRef(newDeck);
  useLayoutEffect(() => {
    deal.current = newDeck;
    if (kind.current === caseId) return;
    kind.current = caseId;
    playing.current?.skip();
    newDeck();
    void stage.current?.bring(caseId);
  }, [caseId, newDeck]);
  const pick = (id: CaseId) => {
    if (phase === 'busy') return;
    stage.current?.clearShelf();
    if (words.current) words.current.style.visibility = 'hidden';
    setPhase('wait');
    setLeft(p.kinds?.find((k) => k.id === id)?.waiting ?? 0);
    p.onKind?.(id);
  };

  const { closing, onBack } = p;
  useEffect(() => {
    if (!closing || phase === 'busy') return;
    const t = window.setTimeout(onBack, phase === 'wait' ? 0 : 2200);
    return () => window.clearTimeout(t);
  }, [closing, phase, onBack]);

  useEffect(() => {
    const text = purse.current?.querySelector<HTMLElement>('[aria-hidden]');
    if (text && purse.current) counter.current = new CoinCounter(text, p.coins, purse.current, purse.current.querySelector('img') ?? purse.current);
    // The counter owns the number from here on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const show = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.visibility = 'visible';
    for (const [i, c] of ([...el.children] as HTMLElement[]).entries()) tween(320, (k) => (i ? slideIn(c, k, -20) : popIn(c, k)), (k) => k);
  };

  // The next one is asked for while the last one is still being put on: that one ends here and
  // says nothing any more, or its buttons would come back while the next one turns.
  const cut = () => {
    const last = playing.current;
    if (!last) return;
    playing.current = null;
    last.skip();
    newDeck();
  };

  const [failed, setFailed] = useState(false);
  const openOne = async () => {
    if (phase === 'busy') return;
    cut();
    const again = phase !== 'wait';
    setPhase('busy');
    await coming.current;
    const s = stage.current;
    if (!s) return setPhase('wait');
    setEquipped(false);
    if (words.current) words.current.style.visibility = 'hidden';
    s.clearShelf();
    const purseHas = counter.current?.value ?? p.coins; // shown again if it comes to nothing
    const costs = left <= 0;
    const short = costs && purseHas < p.price; // no coins fly: the server says no
    const asked = p.open();
    const fell = again ? s.bring(caseId) : Promise.resolve();
    if (costs && !short && counter.current) void counter.current.spend(p.price, s.casePlace(), () => s.knock());
    else if (!again && !short) s.knock();
    const r = await asked;
    setFailed(!r);
    if (!r) {
      setPhase('wait');
      counter.current?.sync(purseHas);
      counter.current?.refuse();
      return;
    }
    const g = gotOf(r);
    // The pictures first: nothing pops in half way.
    await Promise.all([fell, within(s.pics.loadAll([g.card.key, ...deck.current.map((c) => c.key)]), 1600)]);
    await s.pics.load(g.card.key);
    if (level() !== 'off') await within(s.pics.film(g.card.key).catch(() => undefined), 700);
    await within(s.warmItem(g.slot, g.look), 700);
    streak.current++;
    setGot(r);
    setLeft(r.waiting);
    const o = s.open(g, deck.current, {
      fast: streak.current >= FAST_FROM,
      first: !!p.first,
      landed: () => canvas.current?.parentElement?.style.setProperty('--tier', TIER_META[g.card.tier].color),
      named: () => {
        setPhase('shown');
        show(words.current);
      },
      coins: (from) => void counter.current?.earn(r.repeat ?? 0, from, r.coins),
    });
    playing.current = o;
    await o.done;
    if (playing.current !== o) return; // the next one is already on its way
    playing.current = null;
    counter.current?.sync(r.coins);
    setPhase('shown');
    newDeck();
  };

  const openEvery = async () => {
    if (!p.openAll || phase === 'busy') return;
    cut();
    setPhase('busy');
    await coming.current;
    const s = stage.current;
    if (!s) return setPhase('wait');
    if (words.current) words.current.style.visibility = 'hidden';
    const list = await p.openAll();
    if (!list.length) return setPhase('wait');
    const gots = list.map(gotOf);
    await within(s.pics.loadAll([...gots.map((g) => g.card.key), ...deck.current.map((c) => c.key)]), 4000);
    setAll(list);
    setLeft(list[list.length - 1].waiting);
    // What each repeat pays lands on the counter one after another, ending on the server's number.
    const due = list.reduce((a, r) => a + (r.repeat ?? 0), 0);
    let sum = list[list.length - 1].coins - due;
    const o = s.openAll(caseId, gots, deck.current, {
      coins: (i, from) => {
        sum += list[i].repeat ?? 0;
        void counter.current?.earn(list[i].repeat ?? 0, from, sum);
      },
    });
    playing.current = o;
    await o.done;
    counter.current?.sync(list[list.length - 1].coins);
    await new Promise((r) => setTimeout(r, 0));
    setSpots(s.shelf.spots.map((v) => s.onPage(v.clone().setY(0.5).setZ(19))));
    setPhase('shelf');
  };

  const skip = () => playing.current?.skip();
  const equip = () => {
    if (!got) return;
    stage.current?.keep(instSlot(got.item) as ItemSlot, instLook(got.item));
    setEquipped(true);
    p.onEquip(got.item);
  };
  // While a case opens the page itself listens: Enter or Space skips. After it
  // whoever uses the keyboard is at the main button, on the first visit everybody.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = page.current?.querySelector<HTMLElement>('.cs-acts .k-yellow');
    if (phase === 'busy') page.current?.focus({ preventScroll: true });
    else if (p.first || (byKeys() && phase !== 'wait')) main?.focus({ preventScroll: true });
    else focusIn(page.current);
  }, [p.first, phase, equipped]);
  const tier = got ? TIER_META[instTier(got.item)] : null;

  return (
    <div
      ref={page} tabIndex={-1} style={{ outline: 'none' }} className='cs-page' role='dialog' aria-label={p.title}
      onPointerDown={(e) => !(e.target as HTMLElement).closest('button') && skip()}
      onKeyDown={(e) => phase === 'busy' && (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), skip())}
    >
      {!p.first && <Escape to={p.onBack} />}
      {!p.host && <canvas ref={canvas} className={up ? 'cs-canvas is-up' : 'cs-canvas'} />}
      <div className='cs-shade' />
      <header className='cs-top'>
        <Slab sym='back' sound='back' onClick={p.onBack}>Back</Slab>
        {(p.kinds || phase === 'wait') && <h1 className='k-big k-x'>{p.title}</h1>}
        <span ref={purse} className='cs-purse k-x' hidden={!!p.first}><Coins value={p.coins} anchor='coins' /></span>
      </header>
      {p.kinds && <div className='cs-kinds' inert={phase === 'busy'}><Tabs tabs={p.kinds.map((k) => ({ id: k.id, label: k.name, sym: k.sym }))} value={caseId} onChange={pick} label={p.title} /></div>}
      <div ref={words} className='cs-words k-x' style={{ visibility: 'hidden' }} aria-live='polite'>
        {got && tier && phase !== 'shelf' && (
          <>
            <h1>{instFullName(got.item)}</h1>
            <span className='cs-tier' style={{ color: tier.color }}>{tier.label}</span>
            {!!got.repeat && <span className='cs-repeat'>You have it: <Coins value={got.repeat} gain /></span>}
          </>
        )}
      </div>
      {phase === 'shelf' && all.map((r, i) => spots[i] && (
        <span key={r.item.uid} className='cs-spot k-x' style={{ left: spots[i].x, top: spots[i].y }}>{r.repeat ? <Coins value={r.repeat} gain /> : itemDef(r.item.def)?.name}</span>
      ))}
      <div className='cs-acts'>
        {p.first && phase !== 'busy' ? (
          <>
            {phase === 'wait'
              ? <Slab tone='yellow' data-first anchor='open' onClick={openOne} className='cs-main'>{failed ? 'Try again' : 'Open'}</Slab>
              : equipped ? <Slab tone='yellow' sound='go' onClick={p.first.next} className='cs-main'>Next</Slab>
                : <Slab tone='yellow' onClick={equip} className='cs-main'>Equip</Slab>}
            {!equipped && <Slab onClick={p.first.next}>Skip</Slab>}
            <Chances odds={odds} />
            {phase === 'wait' && p.first.note && <div className='cs-note'>{p.first.note}</div>}
          </>
        ) : phase === 'busy' ? null : phase === 'wait' ? (
          <>
            <Slab tone='yellow' data-first anchor='open' onClick={openOne} className='cs-main'>Open{left <= 0 && <> <Coins value={p.price} /></>}</Slab>
            {left > 1 && p.openAll && <Slab onClick={openEvery} count={left}>Open all</Slab>}
          </>
        ) : phase === 'shelf' ? (
          <Slab tone='yellow' onClick={p.onDone ?? p.onBack} className='cs-main'>{p.onDone ? 'Locker' : 'Back'}</Slab>
        ) : (
          <>
            {!got?.repeat && <Slab tone={equipped ? 'paper' : 'yellow'} sym={equipped ? 'check' : undefined} onClick={equip} className='cs-main'>{equipped ? 'Equipped' : 'Equip'}</Slab>}
            <Slab tone={got?.repeat ? 'yellow' : 'plum'} anchor='again' onClick={openOne} count={left > 0 ? left : undefined}>Open another{left <= 0 && <> <Coins value={p.price} /></>}</Slab>
            {left > 1 && p.openAll && <Slab onClick={openEvery}>Open all</Slab>}
          </>
        )}
        {phase !== 'busy' && !p.first && <Chances odds={odds} />}
      </div>
    </div>
  );
}

