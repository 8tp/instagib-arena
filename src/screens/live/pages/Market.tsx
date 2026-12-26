// What other players sell, what you could sell, and what you have on sale.
// Your robot at the left has on what you picked.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../../deck-core';
import { econ, reasonText, type InventoryResp, type Listing, type MarketQuery } from '../../../economy/api';
import { TIERS, type ItemInstanceWire, type ItemSlot, type Quality, type Tier } from '../../../game/items/types';
import { Ask, Coins, Page, Select, Slab, Tabs, TextField, type Choice } from '../../../kit';
import { forgetShop } from '../../case/ahead';
import { useFilm } from '../../film';
import { Nothing } from '../../Ladder';
import { isPrecious, TIER_WORD, tryOn } from '../../locker-data';
import type { PageProps } from '../Menu';
import { forgetSales, lastLike, lastSales, usePrice } from '../price';
import { thingOf } from '../shelves';
import { shelfItem, shelfOrder, shelfRows, TopShelf, type ShelfRow } from '../TopShelf';
import { SureSlab, Ware } from '../Ware';

type Tab = 'buy' | 'sell' | 'mine' | 'shelf';
const KINDS: readonly Choice<ItemSlot | ''>[] = [
  { id: '', label: 'Everything' }, { id: 'hat', label: 'Hats' }, { id: 'face', label: 'Faces' }, { id: 'back', label: 'Backs' }, { id: 'dye', label: 'Colors' }, { id: 'finish', label: 'Guns' },
  { id: 'beam', label: 'Beams' }, { id: 'finisher', label: 'Finishers' }, { id: 'spawn', label: 'Spawns' }, { id: 'emote', label: 'Taunts' }, { id: 'intro', label: 'Intros' }, { id: 'parting', label: 'Parting Shots' },
];
const RARE: readonly Choice<string>[] = [
  { id: '', label: 'Any rarity' }, ...TIERS.filter((t) => t !== 'unobtainable').map((t) => ({ id: t, label: TIER_WORD[t] })),
  ...([['unusual', 'Anomalous'], ['strange', 'Tracked'], ['killstreak', 'Hot Streak'], ['professional', 'Blazing Streak'], ['festive', 'Lights']] as const).map(([q, label]) => ({ id: `q:${q}`, label })),
];
const ORDER: readonly Choice<NonNullable<MarketQuery['sort']>>[] = [{ id: 'newest', label: 'Newest' }, { id: 'price_asc', label: 'Lowest price' }, { id: 'price_desc', label: 'Highest price' }];
const SURE_FROM = 800; // coins, as in the Locker
const TYPED_MS = 260;

function LastSold({ i }: { i: ItemInstanceWire }) {
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => {
    let here = true;
    void lastSales(i.def).then((r) => here && setLast(r && lastLike(r, i)));
    return () => { here = false; };
  }, [i]);
  return last === null ? null : <span className='l-note mk-last'>Last sold <Coins value={last} /></span>;
}

// For how much? What it costs to put up, and what comes back when it sells.
function Sell({ i, you, name, coins, onClose, onListed }: Pick<PageProps, 'you' | 'name'> & { i: ItemInstanceWire; coins: number; onClose: () => void; onListed: (coins: number) => void }) {
  const t = thingOf(i);
  const { text, type, n, wrong, typed, usual, toUsual, last, fee, net } = usePrice(i, coins);
  const [busy, setBusy] = useState(false);
  const sell = async () => {
    if (busy || wrong) return;
    setBusy(true);
    const r = await econ.list(i.uid, n);
    setBusy(false);
    if (r.ok) onListed(r.credits);
    else toast(reasonText(r), { tone: 'err' });
  };
  return (
    <Ask title='Sell' onClose={onClose} actions={<><Slab tone='yellow' mid busy={busy} disabled={!!wrong} onClick={() => void sell()}>Sell</Slab><Slab mid sound='back' onClick={onClose}>Cancel</Slab></>}>
      <div className='mk-sell'>
        <Ware t={t} you={you} name={name} />
        <div>
          <TextField label='Price' value={text} onChange={type} inputMode='numeric' autoComplete='off' data-first wrong={typed ? wrong : null} onKeyDown={(e) => e.key === 'Enter' && void sell()}
            action={<img src='/ui/coin.svg' alt='coins' width={24} height={24} />} />
          {usual !== null && usual !== n && <Slab small className='mk-usually' onClick={toUsual}>Usual price {usual.toLocaleString('en-US')}</Slab>}
          <dl className='mk-sum k-x'>
            {last !== null && <><dt>Last sold</dt><dd><Coins value={last} /></dd></>}
            <dt>Fee now</dt><dd><Coins value={fee} /></dd>
            <dt className='is-sum'>You get</dt><dd className='is-sum'><Coins value={net} gain /></dd>
          </dl>
        </div>
      </div>
    </Ask>
  );
}

export default function MarketPage({ auth, name, you, what, stage, onSpot, go }: PageProps) {
  const mine = auth.account ? name : null;
  const [tab, setTab] = useState<Tab>(what === 'shelf' ? 'shelf' : what ? 'sell' : 'buy');
  const [inv, setInv] = useState<InventoryResp | null>(null);
  const [selling, setSelling] = useState<string | null>(what ?? null);
  const [listed, setListed] = useState<Listing[] | 'loading' | 'away'>('loading');
  const [ask, setAsk] = useState<MarketQuery & { rare: string }>({ slot: '', rare: '', sort: 'newest', q: '', page: 0 });
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ all: Listing[]; total: number } | 'loading' | 'away'>('loading');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [n, again] = useState(0);
  const [shelf, setShelf] = useState<readonly ShelfRow[] | 'loading' | 'away'>('loading');
  const coins = inv?.credits ?? 0;

  useEffect(() => {
    let here = true;
    void econ.inventory().then((r) => here && r.ok && setInv(r));
    void econ.myListings().then((r) => here && setListed(r.ok ? r.listings : 'away'));
    // What is new keeps its mark until the page is left.
    void econ.shelf().then((r) => here && setShelf((old) => (r.ok ? shelfOrder(shelfRows(r.list, typeof old === 'string' ? [] : old)) : 'away')));
    return () => { here = false; };
  }, [n]);
  useEffect(() => {
    const t = window.setTimeout(() => setAsk((a) => (a.q === text ? a : { ...a, q: text, page: 0 })), TYPED_MS);
    return () => window.clearTimeout(t);
  }, [text]);
  const turn = useRef(0);
  useEffect(() => {
    const mineNow = ++turn.current;
    const { rare, ...q } = ask;
    const of = rare.startsWith('q:') ? { quality: rare.slice(2) as Quality } : { tier: rare as Tier | '' };
    void econ.market({ ...q, ...of }).then((r) => {
      if (mineNow !== turn.current) return;
      setFound((f) => (!r.ok ? 'away' : { all: ask.page && typeof f !== 'string' ? [...f.all, ...r.listings] : r.listings, total: r.total }));
    });
  }, [ask, n]);
  const change = (p: Partial<typeof ask>) => { setPicked(null); setAsk((a) => ({ ...a, ...p, page: 0 })); };

  const owned = useMemo(() => (inv?.items ?? []).filter((i) => i.state === 'owned' && i.tradable), [inv]);
  const shown = useMemo(() => (tab === 'sell' ? owned : tab === 'mine' ? (typeof listed === 'string' ? [] : listed.map((l) => l.item)) : typeof found === 'string' ? [] : found.all.map((l) => l.item)), [tab, owned, listed, found]);
  const news = typeof shelf === 'string' ? 0 : shelf.filter((r) => r.fresh && !r.own).length;
  const looks = tab === 'shelf' && news > 0;
  useEffect(() => { if (looks) void econ.shelfSeen(); }, [looks]);
  const stands = tab === 'shelf' && typeof shelf !== 'string' ? shelf.find((r) => r.id === picked) : undefined;
  const on = useMemo(() => { if (stands) return shelfItem(stands); const i = shown.find((x) => x.uid === picked); return i ? thingOf(i) : null; }, [shown, picked, stands]);
  const tried = useMemo(() => (on ? tryOn(you, on) : you), [on, you]);
  useFilm(stage, on, you, name);
  useEffect(() => onSpot({ stand: '.mk-stand', you: tried, turns: true }), [tried, onSpot]);
  const pick = (uid: string) => setPicked((p) => (p === uid ? null : uid));

  const drop = (l: Listing) => {
    setPicked(null);
    setFound((f) => (typeof f === 'string' ? f : { all: f.all.filter((x) => x.id !== l.id), total: f.total - 1 }));
    setListed((all) => (typeof all === 'string' ? all : all.filter((x) => x.id !== l.id)));
  };
  const done = useCallback((r: { ok: true } | { ok: false; status: number; reason?: string }): r is { ok: true } => {
    setBusy(false);
    if (r.ok) forgetShop();
    else toast(reasonText(r), { tone: 'err' });
    return r.ok;
  }, []);
  const buy = async (l: Listing) => {
    setBusy(true);
    const r = await econ.buy(l.id);
    if (!done(r)) {
      if (!r.ok && r.reason === 'not_active') drop(l);
      return;
    }
    if (r.ok) setInv((i) => i && { ...i, credits: r.credits, items: [...i.items, r.item] });
    forgetSales(l.item.def);
    toast(`${thingOf(l.item).name} is yours`, { tone: 'ok', sound: 'purchase' });
    drop(l);
  };
  const takeBack = async (l: Listing) => {
    setBusy(true);
    const r = await econ.unlist(l.id);
    if (!done(r)) return;
    setInv((i) => i && { ...i, items: i.items.map((x) => (x.uid === l.item.uid ? { ...x, state: 'owned' } : x)) });
    drop(l);
  };

  const buyOff = async (r: ShelfRow) => {
    setBusy(true);
    const got = await econ.shelfBuy(r.id);
    if (!done(got) || !got.ok) return;
    setInv((i) => i && { ...i, credits: got.credits, items: [...i.items, got.item] });
    setShelf((all) => (typeof all === 'string' ? all : all.map((x) => (x.id === r.id ? { ...x, own: true } : x)))); // it stays where it stood
    toast(`${shelfItem(r).name} is yours`, { tone: 'ok', sound: 'purchase' });
  };

  const listing = (l: Listing) => {
    const t = thingOf(l.item);
    const own = l.seller === mine;
    const poor = coins < l.price;
    return (
      <Ware key={l.id} t={t} you={you} name={name} on={picked === l.item.uid} play={picked !== l.item.uid} onPick={() => pick(l.item.uid)} say={`${l.price} coins`}
        line={picked === l.item.uid ? (
          <>
            <span className='l-note mk-from'><span>{own ? 'Yours' : l.seller}</span></span>
            <LastSold i={l.item} />
          </>
        ) : <span className='l-note l-price'><Coins value={l.price} /></span>}>
        {own ? <Slab small mid wide busy={busy} onClick={() => void takeBack(l)}>Take back</Slab> : !mine ? <Slab small mid wide onClick={() => go('signin')}>Sign in</Slab> : (
          <SureSlab wide tone={poor ? 'plum' : 'yellow'} busy={busy} ask={!poor && (l.price >= SURE_FROM || isPrecious(t.tier))} sure={`Buy for ${l.price.toLocaleString('en-US')}?`} aria-label={`Buy for ${l.price} coins`} onSure={() => (poor ? toast('Not enough coins', { tone: 'warn', sound: 'uiError' }) : void buy(l))}>
            <span className='l-buy'>Buy</span><Coins value={l.price} />
          </SureSlab>
        )}
      </Ware>
    );
  };
  const sold = owned.find((i) => i.uid === selling);
  const out = typeof listed === 'string' ? 0 : listed.length;
  const narrow = !!(ask.slot || ask.rare || ask.q);
  return (
    <Page title='Market' onBack={() => go('locker')} className='p-page mk-page' right={<span className='mk-coins k-x'>{inv && <Coins value={coins} anchor='coins' />}</span>}>
      <div className='p-tabs'>
        <Tabs side label='Market' value={tab} onChange={(t) => { setPicked(null); setTab(t); }} tabs={[{ id: 'buy', label: 'Buy', sym: 'tag' }, { id: 'sell', label: 'Sell', sym: 'plus' }, { id: 'mine', label: 'On sale', sym: 'watch', count: out || undefined }, { id: 'shelf', label: 'Top Shelf', sym: 'crown', gap: true, isNew: news > 0 && tab !== 'shelf' }]} />
      </div>
      <i className='mk-stand' />
      <div className='p-main'>
        {tab === 'buy' && (
          <>
            <div className='mk-filter' role='search'>
              <TextField label='Search' hideLabel placeholder='Search' value={text} onChange={setText} autoComplete='off' spellCheck={false} />
              <Select label='Kind' value={ask.slot ?? ''} choices={KINDS} onChange={(slot) => change({ slot })} />
              <Select label='Rarity' value={ask.rare} choices={RARE} onChange={(rare) => change({ rare })} />
              <Select label='Order' value={ask.sort ?? 'newest'} choices={ORDER} onChange={(sort) => change({ sort })} />
            </div>
            {typeof found === 'string' ? <Nothing state={found} onRetry={() => { setFound('loading'); again((x) => x + 1); }} /> : !found.all.length ? (
              <Nothing state='none' word={narrow ? 'Nothing found' : 'Nothing on sale'}>
                {narrow ? <Slab two sym='redo' onClick={() => { setText(''); change({ slot: '', rare: '', q: '' }); }}>Show all</Slab> : <Slab two tone='yellow' sym='plus' onClick={() => setTab('sell')}>Sell</Slab>}
              </Nothing>
            ) : (
              <div className='mk-scroll p-scroll'>
                <div className='l-shelf'>{found.all.map(listing)}</div>
                {found.all.length < found.total && <Slab small className='mk-more' onClick={() => setAsk((a) => ({ ...a, page: (a.page ?? 0) + 1 }))}>More</Slab>}
              </div>
            )}
          </>
        )}
        {tab === 'sell' && (!inv ? <Nothing state='loading' /> : !owned.length ? <Nothing state='none' word='Nothing to sell'><Slab two tone='yellow' sym='crate' onClick={() => go('cases')}>Open a case</Slab></Nothing> : (
          <div className='mk-scroll p-scroll'>
            <div className='l-shelf'>
              {owned.map((i) => (
                <Ware key={i.uid} t={thingOf(i)} you={you} name={name} on={picked === i.uid} play={picked !== i.uid} onPick={() => pick(i.uid)}>
                  <Slab small mid wide tone='yellow' onClick={() => setSelling(i.uid)}>Sell</Slab>
                </Ware>
              ))}
            </div>
          </div>
        ))}
        {tab === 'mine' && (typeof listed === 'string' ? <Nothing state={listed} onRetry={() => again((x) => x + 1)} /> : !listed.length ? <Nothing state='none' word='Nothing on sale'><Slab two tone='yellow' sym='plus' onClick={() => setTab('sell')}>Sell</Slab></Nothing> : (
          <div className='mk-scroll p-scroll'><div className='l-shelf'>{listed.map((l) => listing({ ...l, seller: mine ?? l.seller }))}</div></div>
        ))}
        {tab === 'shelf' && (typeof shelf === 'string' ? <Nothing state={shelf} onRetry={() => { setShelf('loading'); again((x) => x + 1); }} /> : (
          <div className='mk-scroll p-scroll'>
            <TopShelf rows={shelf} you={you} name={name} coins={coins} picked={picked} busy={busy} onPick={pick} onPoor={() => toast('Not enough coins', { tone: 'err' })}
              onBuy={(r) => (mine ? void buyOff(r) : go('signin'))} />
          </div>
        ))}
      </div>
      {sold && <Sell i={sold} you={you} name={name} coins={coins} onClose={() => setSelling(null)} onListed={() => {
        forgetShop();
        toast(`${thingOf(sold).name} is on sale`, { tone: 'ok', sound: 'purchase' });
        setSelling(null);
        setPicked(null);
        setTab('mine');
        again((x) => x + 1);
      }} />}
    </Page>
  );
}
