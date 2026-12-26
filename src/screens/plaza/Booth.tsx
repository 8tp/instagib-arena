// The window at a car (docs/hub.md, "Your car is your booth"): at the bottom, like the trade
// window, with the open trunk above it. At somebody's it has what they sell, and you at the
// right with it on. At your own: what you sell, what you could, and which car it is.
// Everything on sale is on sale in the Market, and stays there when you drive off.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { toast } from '../../deck-core';
import { econ, reasonText, type InventoryResp } from '../../economy/api';
import { equipNow } from '../../economy/equip-bus';
import { CARS, DEFAULT_CAR } from '../../game/hub/cars';
import { carOf, type HubCarsTalk } from '../../game/hub/cars-talk';
import type { HubCar, HubForSale } from '../../game/hub/protocol';
import { HUB_CARS } from '../../game/hub/protocol';
import type { HubTalk } from '../../game/hub/talk';
import type { ItemInstanceWire } from '../../game/items/types';
import { Coins, focusIn, kitSfx, Slab, Sym, Tabs, TextField } from '../../kit';
import { forgetShop } from '../case/ahead';
import { forgetSales, usePrice } from '../live/price';
import { SureSlab } from '../live/Ware';
import { LIP, TIER_WORD, tryOn } from '../locker-data';
import { lookOf } from '../results/from-match';
import { usePicture } from '../pictures';
import { Shelf } from './Bag';
import { forgetFacts } from './facts';
import { freshHands } from './fresh-hands';
import { Stand, ThingPic, Title, type Who } from './Stand';
import { goodOf, pilesOf, type Good } from './things';
import { gateNo } from './words';
import './trade.css';
import './booth.css';

type Bag = { inv: InventoryResp | null; again: () => void };
function useBag(cars: HubCarsTalk): Bag {
  const [inv, setInv] = useState<InventoryResp | null>(null);
  const here = useRef(true);
  const again = useCallback(() => void econ.inventory().then((r) => { if (here.current && r.ok) setInv(r); }), []);
  useEffect(() => {
    here.current = true;
    again();
    const off = cars.on((e) => { if (e.kind === 'sold' && e.sold.got !== undefined) again(); });
    return () => { here.current = false; off(); };
  }, [cars, again]);
  return { inv, again };
}

export function Booth({ cars, talk, you }: { cars: HubCarsTalk; talk: HubTalk; you: Who }) {
  const now = useSyncExternalStore(cars.watch, cars.get);
  const { place, things } = now.look!;
  const car = now.cars.get(place)!;
  const mine = now.mine === place;
  const page = useRef<HTMLDivElement>(null);
  const bag = useBag(cars);
  const person = useSyncExternalStore(talk.watch, talk.get).people.get(car.who);
  const name = person?.name ?? '';

  useLayoutEffect(() => {
    kitSfx.open();
    return freshHands(); // nothing here takes a key that was already down
  }, []);
  const there = things !== null && (!mine || bag.inv !== null);
  useEffect(() => {
    if (!there) return;
    // (A controller may have picked "Leave" while there was nothing else.)
    const at = document.activeElement;
    if (at instanceof HTMLElement && at.closest('.pz-acts')) at.blur();
    focusIn(page.current);
  }, [there]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
      e.preventDefault();
      kitSfx.back();
      cars.open(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cars]);

  return (
    <div ref={page} className={`k pz pb is-${mine ? 'yours' : 'theirs'}`} role='dialog' aria-label={mine ? 'Your car' : `${name}’s car`}>
      {mine ? there && <Yours cars={cars} car={car} things={things} bag={bag} you={you} /> : <Theirs cars={cars} talk={talk} car={car} things={things} bag={bag} you={you} them={{ name, you: lookOf(name, person?.looks) }} />}
    </div>
  );
}

const Leave = ({ cars }: { cars: HubCarsTalk }) => <Slab sym='leave' sound='back' data-pad='out' onClick={() => cars.open(null)}>Leave</Slab>;

// ── What somebody sells ──
function Theirs({ cars, talk, car, things, bag: { inv, again }, you, them }: { cars: HubCarsTalk; talk: HubTalk; car: HubCar; things: readonly HubForSale[] | null; bag: Bag; you: Who; them: Who }) {
  const [uid, pick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const one = things?.find((x) => x.item.uid === uid) ?? things?.[0];
  const no = gateNo();
  const p = talk.now.people.get(car.who);
  const asked = talk.now.asked.some((a) => a.to === car.who);
  // Somebody was faster, or the owner took it back: said once, and never about what you just
  // bought. A new price takes it off for a moment, so it waits a little. (With a new price it is
  // another listing: the button asks again, and the server doesn't know the old one any more.)
  const seen = useRef<HubForSale | undefined>(undefined);
  const mine = useRef('');
  useEffect(() => {
    const was = seen.current;
    seen.current = one;
    if (!was || !things || things.some((x) => x.item.uid === was.item.uid)) return;
    window.setTimeout(() => {
      const left = cars.get().look?.things;
      if (left && was.item.uid !== mine.current && !left.some((x) => x.item.uid === was.item.uid)) toast(`${goodOf(was.item).t.name} is gone`, { tone: 'err' });
    }, 600);
  }, [cars, things, one]);
  const buy = async (x: HubForSale) => {
    setBusy(true);
    mine.current = x.item.uid;
    const r = await econ.buy(x.id);
    setBusy(false);
    if (!r.ok) {
      window.setTimeout(() => { mine.current = ''; }, 1000); // (if it was gone, that has been said)
      return toast(reasonText(r), { tone: 'err' });
    }
    toast(`${goodOf(x.item).t.name} is yours`, { tone: 'ok', sound: 'purchase' });
    forgetShop();
    forgetSales(x.item.def);
    forgetFacts([x.item.uid]);
    again();
  };
  return (
    <>
      <section className='pb-side'>
        <header>
          <Title of={them}>{them.name}</Title>
          {inv && <Coins value={inv.credits} anchor='coins' />}
        </header>
        <div className='pz-bag'>
          <Shelf key={things ? 'there' : ''} empty={things && !things.length ? 'Nothing on sale' : null}>
            {things?.map((x, n) => (
              <Stand key={x.item.uid} good={goodOf(x.item)} who={you} price={x.price} first={!n} tab={n ? -1 : 0} tone={x === one ? 'paper' : 'plum'} say='try it on' onPress={() => { kitSfx.equip(); pick(x.item.uid); }} />
            ))}
          </Shelf>
        </div>
        <footer className='pz-acts'>
          {p?.trades && !no && <Slab sym={asked ? 'check' : 'trades'} disabled={asked || p.busy} onClick={() => talk.ask(car.who, 'trade', car.place)}>{asked ? 'Asked' : 'Ask for a trade'}</Slab>}
          <Leave cars={cars} />
        </footer>
      </section>
      {one && (
        <One good={goodOf(one.item)} you={you} worn>
          {one.usual !== null && <p className='pb-line'>Usual price<Coins value={one.usual} /></p>}
          {no ? <p className='pb-no'>{no}</p> : inv && (inv.credits < one.price ? <Slab disabled mid wide>Buy<Coins value={one.price} /></Slab> : (
            <SureSlab key={one.id} wide tone='yellow' className='pb-buy' busy={busy} ask sure={`Buy for ${one.price.toLocaleString('en-US')}?`} aria-label={`Buy for ${one.price} coins`} onSure={() => void buy(one)}>Buy<Coins value={one.price} /></SureSlab>
          ))}
        </One>
      )}
    </>
  );
}

// The thing that is chosen: its name, what one can do with it, and how it looks on you.
function One({ good: { t, glow }, you, worn, children }: { good: Good; you: Who; worn?: boolean; children: ReactNode }) {
  const lip = LIP[t.tier] ?? 'var(--k-paper-lip)';
  return (
    <aside className='pb-one' style={{ '--lip': lip, '--q': glow ?? lip } as CSSProperties}>
      {worn && <On key={t.key} good={{ t }} you={you} />}
      <div>
        <h3>{t.name}</h3>
        <p className='pz-tier'>{TIER_WORD[t.tier]}{t.note && <em>{t.note}</em>}</p>
        {children}
      </div>
    </aside>
  );
}
function On({ good: { t }, you }: { good: Pick<Good, 't'>; you: Who }) {
  const look = tryOn(you.you, t);
  const pic = usePicture(look === you.you ? null : { kind: 'robot', look });
  if (look === you.you) return <span className='pb-on is-thing'><ThingPic t={t} {...you} /></span>;
  return <span className='pb-on'>{pic && <img src={pic.src} alt='' draggable={false} />}</span>;
}

// ── What you sell ──
type Tab = 'sale' | 'bag' | 'car';
function Yours({ cars, car, things, bag, you }: { cars: HubCarsTalk; car: HubCar; things: readonly HubForSale[]; bag: Bag; you: Who }) {
  const inv = bag.inv!;
  const [tab, setTab] = useState<Tab>(things.length ? 'sale' : 'bag');
  const [uid, pick] = useState<string | null>(null);
  const [own] = useState(() => new Set(Object.values(inv.equipped)));
  const garage = CARS.flatMap((c) => {
    const token = c.id === DEFAULT_CAR ? `def:${c.id}` : inv.items.find((i) => i.def === c.id && i.state === 'owned')?.uid;
    return token ? [{ ...c, token }] : [];
  });
  const listed = new Set(things.map((x) => x.item.uid));
  const piles = pilesOf(inv.items.filter((i) => !listed.has(i.uid)), own);
  const shown = car.show.map((x) => x.item.uid);
  const sale = tab === 'sale' ? things.find((x) => x.item.uid === uid) ?? things[0] : undefined;
  const pile = tab === 'bag' ? piles.find((p) => p.uid === uid) ?? piles[0] : undefined;
  const item = sale?.item ?? pile?.copies[0];
  const drive = async (c: (typeof garage)[number]) => {
    if (c.id === carOf(car)) return;
    kitSfx.equip();
    await equipNow('car', c.token, undefined, (r) => toast(reasonText(r), { tone: 'err' }));
  };
  return (
    <>
      <section className='pb-side'>
        <header>
          <Tabs label='Your car' value={tab} onChange={(t) => { pick(null); setTab(t); }} controls='pz-shelf' tabs={[
            { id: 'sale', label: things.length ? `On sale ${things.length}` : 'On sale', sym: 'tag' }, { id: 'bag', label: 'Sell', sym: 'plus' }, ...(garage.length > 1 ? [{ id: 'car', label: 'Car', sym: 'car' } as const] : []),
          ]} />
          <Coins value={inv.credits} anchor='coins' />
        </header>
        <div className='pz-bag'>
          <Shelf key={tab} empty={tab === 'sale' && !things.length ? 'Nothing on sale' : tab === 'bag' && !piles.length ? 'Nothing to sell' : null}>
            {tab === 'sale' && things.map((x, n) => (
              <Stand key={x.item.uid} good={goodOf(x.item)} who={you} price={x.price} first={!n} tab={n ? -1 : 0} tone={x === sale ? 'paper' : 'plum'} say={shown.includes(x.item.uid) ? 'stands on the car' : undefined}
                mark={shown.includes(x.item.uid) && things.length > HUB_CARS.show && <Sym name='car' />} onPress={() => { kitSfx.press(); pick(x.item.uid); }} />
            ))}
            {tab === 'bag' && piles.map((p, n) => <Stand key={p.uid} good={p} who={you} count={p.copies.length} first={!n} tab={n ? -1 : 0} tone={p === pile ? 'paper' : 'plum'} onPress={() => { kitSfx.press(); pick(p.uid); }} />)}
            {tab === 'car' && garage.map((c, n) => {
              const on = c.id === carOf(car);
              return <Stand key={c.id} good={carGood(c)} who={you} first={!n} tab={n ? -1 : 0} tone={on ? 'paper' : 'plum'} mark={on && <Sym name='check' />} say={on ? 'this one' : 'drive it'} onPress={() => void drive(c)} />;
            })}
          </Shelf>
        </div>
        <footer className='pz-acts'>
          {sale && things.length > HUB_CARS.show && !shown.includes(sale.item.uid) && <Slab sym='car' sound='equip' onClick={() => cars.show([sale.item.uid, ...shown])}>Put it on the car</Slab>}
          <Slab sound='back' onClick={() => { cars.open(null); cars.leave(); }}>Drive off</Slab>
          <Leave cars={cars} />
        </footer>
      </section>
      {item && <Price key={`${item.uid} ${sale?.price}`} item={item} sale={sale} coins={inv.credits} you={you} onDone={() => { pick(null); bag.again(); }} />}
    </>
  );
}
const carGood = (c: { id: string; name: string; tier: HubForSale['tier'] }): Good => ({ uid: c.id, kind: 'more', mint: 0, t: { key: c.id, part: 'car', id: c.id, name: c.name, tier: c.tier, own: true, on: false } });

// For how much. Another price is taking it off and putting it up again, so it costs the fee again.
function Price({ item, sale, coins, you, onDone }: { item: ItemInstanceWire; sale?: HubForSale; coins: number; you: Who; onDone: () => void }) {
  const { text, type, n, wrong, typed, usual, toUsual, fee, net } = usePrice(item, coins, sale?.price);
  const [busy, setBusy] = useState(false);
  const good = goodOf(item);
  const same = sale?.price === n;
  const put = async () => {
    if (busy || wrong || same) return;
    setBusy(true);
    const off = sale ? await econ.unlist(sale.id) : null;
    const r = off && !off.ok ? off : await econ.list(item.uid, n);
    setBusy(false);
    forgetShop();
    if (r.ok) toast(`${good.t.name} is on sale`, { tone: 'ok', sound: 'purchase' });
    else toast(reasonText(r), { tone: 'err' });
    onDone();
  };
  const back = async () => {
    setBusy(true);
    const r = await econ.unlist(sale!.id);
    setBusy(false);
    forgetShop();
    if (!r.ok) toast(reasonText(r), { tone: 'err' });
    onDone();
  };
  return (
    <One good={good} you={you}>
      <TextField label='Price' value={text} onChange={type} inputMode='numeric' autoComplete='off' wrong={typed ? wrong : null} onKeyDown={(e) => e.key === 'Enter' && void put()} action={<img src='/ui/coin.svg' alt='coins' width={24} height={24} />} />
      {typed && wrong ? null : usual !== null && usual !== n ? <Slab small className='pb-usual' onClick={toUsual}>Usual price {usual.toLocaleString('en-US')}</Slab> : null}
      <dl className='k-x'>
        {!same && <div><dt>Fee now</dt><dd><Coins value={fee} /></dd></div>}
        <div><dt>You get</dt><dd><Coins value={net} gain /></dd></div>
      </dl>
      {same ? <Slab mid wide sound='back' busy={busy} onClick={() => void back()}>Take back</Slab> : <Slab tone='yellow' mid wide busy={busy} disabled={!!wrong} onClick={() => void put()}>{sale ? 'New price' : 'Put on sale'}</Slab>}
    </One>
  );
}
