// The Locker: your robot at the left wearing what you clicked, one tab per kind
// of thing, and the things standing on their slabs. A slab says what it is by
// its color: yours plum, chosen paper, equipped your own color. Its lip is
// the rarity.

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Ask, Coins, Page, Slab, Sym, Tabs, type SymbolName } from '../kit';
import { slabColor } from './look';
import { inOrder, isPrecious, LIP, TIER_WORD, tryOn, type LockerData, type LockerTab, type Shape, type Shelf, type Thing } from './locker-data';
import { plays, useFilm } from './film';
import { KillGun } from './KillGun';
import { Art, specOf, topsOf, useSeen } from './locker-art';
import { drawAhead, usePicture, type PictureSpec } from './pictures';
import type { StageHandle } from './StageView';
import { level } from '../juice/level';
import { popLetters, sweepCard } from '../juice/menu/letters';
import type { RobotLook } from './look';
import './locker.css';

const TABS: readonly { id: LockerTab; label: string; sym: SymbolName; gap?: boolean }[] = [
  { id: 'robot', label: 'Robot', sym: 'robot' },
  { id: 'name', label: 'Name', sym: 'name' },
  { id: 'card', label: 'Card', sym: 'card' },
  { id: 'hat', label: 'Hat', sym: 'hat', gap: true },
  { id: 'face', label: 'Face', sym: 'face' },
  { id: 'back', label: 'Back', sym: 'wings' },
  { id: 'gun', label: 'Gun', sym: 'gun', gap: true },
  { id: 'beam', label: 'Beam', sym: 'beam' },
  { id: 'finisher', label: 'Finisher', sym: 'finisher' },
  { id: 'spawn', label: 'Spawn', sym: 'spawn', gap: true },
  { id: 'taunt', label: 'Taunt', sym: 'taunt' },
  { id: 'intro', label: 'Intro', sym: 'intro' },
  { id: 'parting', label: 'Parting', sym: 'parting' },
  { id: 'car', label: 'Car', sym: 'car' },
  { id: 'voice', label: 'Voice', sym: 'sound' },
];

const isNew = (t: Thing): boolean => !!t.fresh && !t.on;
const SURE_FROM = 800; // coins; below it Buy buys at once
const SURE_MS = 3000;

export type LockerProps = {
  data: LockerData;
  at?: LockerTab;
  onBack: () => void;
  go: (door: 'cases' | 'market' | 'trades', what?: string) => void;
  equip: (t: Thing) => void;
  takeOff: (t: Thing) => void;
  buy: (t: Thing) => Promise<boolean> | boolean;
  sell?: (t: Thing) => void;
  trade?: (t: Thing) => void; // start a trade with this in it
  salvage: (t: Thing) => void; // one copy into coins
  salvageSpares: () => void;
  seenAll?: () => void; // nothing is new any more
  hear?: (t: Thing) => void; // play a voice
  onTry: (look: RobotLook) => void; // what the robot on the stage wears now
  stage?: { current: StageHandle | null };
  face: (font: string | undefined) => CSSProperties; // a name font as a style
  card?: (tried: Thing | null) => ReactNode; // the player's card with this on it
  sheet?: (t: Thing) => ReactNode; // a piece of a card
  corner?: ReactNode; // left of the coins, where the spares are otherwise
};

/* ── One thing ──────────────────────────────────────────────────────────── */

// Your gun up close, with these marks on it.
function Marks({ t, you }: { t: Thing; you: RobotLook }) {
  const pic = usePicture(specOf(t, you));
  return <span className='l-marks'>{pic && <img src={pic.src} alt='' draggable={false} />}</span>;
}

type ItemProps = {
  t: Thing;
  shape: Shape;
  you: RobotLook;
  stand: SymbolName;
  chosen: boolean;
  coins: number;
  say: string; // what a name slab says
  face: LockerProps['face'];
  sheet: LockerProps['sheet'];
  pick: () => void;
  equip: () => void;
  takeOff: () => void;
  buy: () => void;
  sell?: () => void;
  trade?: () => void;
  salvage: () => void;
};

function Item({ t, shape, you, stand, chosen, coins, say, face, sheet, pick, equip, takeOff, buy, sell, trade, salvage }: ItemProps) {
  const [el, seen] = useSeen();
  const [sure, setSure] = useState<'buy' | 'salvage' | null>(null);
  const [was, setWas] = useState(t.on);
  const [fresh, setFresh] = useState(false); // just put on: the color slides in
  if (was !== t.on) {
    setWas(t.on);
    setFresh(t.on);
  }
  useEffect(() => {
    if (!sure) return;
    const id = window.setTimeout(() => setSure(null), SURE_MS);
    return () => window.clearTimeout(id);
  }, [sure]);
  const forSale = !t.own && t.price !== undefined;
  const open = chosen && !(t.on && t.keep);
  useEffect(() => { // its buttons stand clear of the fade
    if (open) el.current?.scrollIntoView({ block: 'nearest', behavior: level() === 'off' ? 'auto' : 'smooth' });
  }, [open, el]);
  const tone = open ? 'paper' : t.on ? 'you' : 'plum';
  const lip = LIP[t.tier];
  const style = { ...(lip ? { '--l': lip } : {}), ...(shape === 'paint' ? { '--b': slabColor(t.color ?? '#ffffff'), '--h': slabColor(t.color ?? '#ffffff'), '--c': 'var(--k-ink)', '--l': `color-mix(in srgb, ${t.color}, #241630 28%)`, '--ac': 'var(--k-ink)' } : {}) } as CSSProperties;
  const action = !open ? null : t.on ? (
    <Slab small mid wide onClick={takeOff}>Take off</Slab>
  ) : t.own ? (
    <Slab small mid wide tone='yellow' sound='equip' onClick={equip}>Equip</Slab>
  ) : forSale ? (
    <Slab small mid wide tone={coins >= (t.price ?? 0) ? 'yellow' : 'plum'} sound={coins >= (t.price ?? 0) ? 'press' : 'no'} aria-label={`Buy for ${t.price} coins`} onClick={() => {
      if ((t.price ?? 0) >= SURE_FROM && coins >= (t.price ?? 0) && sure !== 'buy') setSure('buy');
      else {
        setSure(null);
        buy();
      }
    }}>{sure === 'buy' ? `Buy for ${(t.price ?? 0).toLocaleString('en-US')}?` : <><span className='l-buy'>Buy</span><Coins value={t.price ?? 0} /></>}</Slab>
  ) : null;
  // Coins for a copy. The last one and anything precious is asked about first.
  const last = (t.copies ?? 1) < 2;
  const small = open && t.own && !t.on && !['flat', 'paint', 'wide'].includes(shape) && (
    <span className='l-small'>
      {sell && t.sell && <Slab small className='k-reset' sym='tag' onClick={sell}>Sell</Slab>}
      {trade && t.sell && <Slab small className='k-reset' sym='trades' aria-label='Trade it' title='Trade' onClick={trade} />}
      {t.salvage !== undefined && (
        <Slab
          small mid tone={sure === 'salvage' ? 'red' : 'plum'} className={`k-reset l-coin-in ${sure === 'salvage' ? 'is-sure' : ''}`} sound='press' aria-label={sure === 'salvage' ? undefined : `Turn into ${t.salvage} coins`} title='Turn into coins'
          onClick={() => {
            if ((last || isPrecious(t.tier)) && sure !== 'salvage') return setSure('salvage');
            setSure(null);
            salvage();
          }}
        >
          {sure === 'salvage' && (last ? 'Last one?' : 'Sure?')} <Coins value={t.salvage} gain />
        </Slab>
      )}
    </span>
  );
  const bare = shape === 'flat' || shape === 'paint' || shape === 'wide'; // nothing stands on it
  const how = t.ranks ? (t.ranks.next ?? '') : !t.own && !forSale && (t.lock ?? '');
  const words = shape === 'flat' && t.part === 'nameFont' ? <span className='l-name'><span style={face(t.id)}>{say}</span></span> : <span className='l-name'>{t.name}</span>;
  return (
    <div ref={el} className={`l-item is-${shape} ${open ? 'is-open' : ''} ${t.own ? '' : 'is-locked'} ${fresh ? 'is-fresh' : ''}`}>
      {shape === 'sheet' ? <span className='l-art'>{seen && sheet?.(t)}</span> : !bare && <Art t={t} shape={shape} you={you} seen={seen} stand={stand} play={plays(t)} />}
      <div className={`l-slab k-${tone}`} style={style}>
        <button
          type='button'
          className='l-hit'
          aria-pressed={chosen}
          aria-label={[t.name, plays(t) ? 'play it' : '', t.on ? 'equipped' : t.own ? '' : forSale ? `${t.price} coins` : t.lock, TIER_WORD[t.tier]].filter(Boolean).join(', ')}
          onClick={pick}
          onDoubleClick={() => t.own && !t.on && equip()}
        />
        {t.part === 'mark' && <Marks t={t} you={you} />}
        <span className='l-line'>
          {words}
          {(t.copies ?? 1) > 1 && <span className='l-copies'>x{t.copies}</span>}
          {t.on && !open && <Sym name='check' />}
          {isNew(t) && !open && <span className='l-new'>New</span>}
        </span>
        {t.ranks && (
          <span className='l-ranks'>
            {t.ranks.list.map((r, i) => <i key={r.name} className={i < (t.ranks?.have ?? 0) ? 'on' : ''} style={{ '--rank': r.color } as CSSProperties} />)}
            {t.ranks.have > 0 && <span>{t.ranks.list[t.ranks.have - 1].name}</span>}
          </span>
        )}
        {open && !bare && t.part !== 'body' && <span className='l-note'><span>{t.note ?? TIER_WORD[t.tier]}</span></span>}
        {!open && t.own && t.note && <span className='l-note'><span>{t.note}</span></span>}
        {how ? <span className='l-note l-how'><Sym name='lock' /><span>{how}</span></span> : null}
        {!open && forSale && <span className='l-note l-price'><Coins value={t.price ?? 0} /><Sym name='lock' /></span>}
        {action}
        {small}
      </div>
    </div>
  );
}

// One of the free colors: a click and you wear it.
function Dot({ t, wear }: { t: Thing; wear: () => void }) {
  return (
    <Slab small mid className='l-dot' sound='equip' aria-label={t.name} title={t.name} aria-pressed={t.on} style={{ '--b': t.color, '--h': t.color, '--l': `color-mix(in srgb, ${t.color}, #241630 34%)` } as CSSProperties} onClick={() => !t.on && wear()}>
      {t.on ? <Sym name='check' /> : null}
    </Slab>
  );
}

/* ── How a name looks in a match ────────────────────────────────────────── */

function InMatch({ you, name, style }: { you: RobotLook; name: string; style: CSSProperties }) {
  const pic = usePicture({ kind: 'robot', look: you, turn: -0.35 });
  return (
    <div className='l-match' aria-hidden='true'>
      <img className='l-street' src='/ui/street.webp' alt='' draggable={false} />
      {pic && <img className='l-you' src={pic.src} alt='' draggable={false} />}
      <span className='l-over k-x'><span style={style}>{name}</span></span>
      <span className='l-kill k-x'><span style={style}>{name}</span><KillGun />Kettle</span>
    </div>
  );
}

/* ── The page ───────────────────────────────────────────────────────────── */

// Arrow keys go to the nearest thing that way.
function arrows(e: KeyboardEvent<HTMLElement>) {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const here = document.activeElement;
  if (!way || !here?.classList.contains('l-hit')) return;
  const mid = (x: Element) => {
    const r = x.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + 20] as const;
  };
  const [x, y] = mid(here);
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const b of e.currentTarget.querySelectorAll<HTMLElement>('.l-hit')) {
    const [bx, by] = mid(b);
    const along = (bx - x) * way[0] + (by - y) * way[1];
    const off = Math.abs((bx - x) * way[1]) + Math.abs((by - y) * way[0]);
    if (b === here || along < 8 || (way[0] && off > 30)) continue;
    const far = along + off * 2;
    if (far < least) [best, least] = [b, far];
  }
  e.preventDefault();
  best?.focus();
  best?.scrollIntoView({ block: 'nearest' });
}

export function Locker({ data, at = 'hat', onBack, go, equip, takeOff, buy, sell, trade, salvage, salvageSpares, seenAll, hear, onTry, stage, face, card, sheet, corner }: LockerProps) {
  const [tab, setTab] = useState<LockerTab>(at);
  const [chosen, setChosen] = useState<Thing | null>(null);
  const [part, setPart] = useState<string | null>(null); // the open shelf, where they are shown one at a time
  const [asking, setAsking] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const panel = useId();
  const all = data.shelves[tab];
  const labelled = all.filter((s) => s.label);
  const shown: readonly Shelf[] = labelled.length > 1 ? [labelled.find((s) => s.id === part) ?? labelled[0]] : all;
  // Sorted when the tab opens; equipping or buying doesn't move things about.
  const place = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of all) (s.asIs ? s.things : inOrder(s.things)).forEach((t, i) => m.set(t.key, i));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const sorted = (s: Shelf) => [...s.things].sort((a, b) => (place.get(a.key) ?? 999) - (place.get(b.key) ?? 999));
  // The chosen thing as it is now: it may just have been bought or put on.
  const now = chosen && (all.flatMap((s) => s.things).find((t) => t.key === chosen.key) ?? null);

  const look = JSON.stringify(tryOn(data.you, now));
  const film = useFilm(stage, now, data.you, data.name);
  const tell = useRef(onTry);
  useEffect(() => { tell.current = onTry; });
  useEffect(() => tell.current(JSON.parse(look) as RobotLook), [look]);

  // The top of every tab is drawn while this one is looked at.
  const tops = JSON.stringify(topsOf(data, TABS.map((t) => t.id)));
  useEffect(() => drawAhead(JSON.parse(tops) as PictureSpec[]), [tops]);

  const openTab = (t: LockerTab) => {
    setTab(t);
    setChosen(null);
    setPart(null);
    list.current?.scrollTo(0, 0);
  };
  const pick = (t: Thing) => {
    setChosen(t);
    if (now?.key === t.key) film();
    if (t.part === 'emote') stage?.current?.taunt(t.id);
    else if (t.part === 'beam' || t.part === 'finisher' || t.part === 'spawn' || t.part === 'trail') stage?.current?.play(t.part, t.id, t.look);
    else if (t.part === 'announcer') hear?.(t);
  };
  const poor = () => {
    const el = document.querySelector('.l-coins');
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([0, -3, 3, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 200 });
  };
  const pay = async (t: Thing) => {
    if (data.coins < (t.price ?? 0)) return poor();
    await buy(t);
  };

  const nameStyle: CSSProperties = {
    ...face(now?.part === 'nameFont' ? now.id : data.nameFont),
    color: now?.part === 'nameColor' ? now.color : data.nameColor,
  };
  const sym = TABS.find((x) => x.id === tab)?.sym ?? 'hat';

  // A new font or color goes through the letters, a new part over the card.
  const tag = useRef<HTMLSpanElement>(null);
  const written = JSON.stringify(nameStyle);
  const was = useRef(written);
  useEffect(() => {
    if (was.current !== written) popLetters(tag.current);
    was.current = written;
  }, [written]);
  const cardPart = tab === 'card' && now && ['card', 'cardBorder', 'cardFx', 'emblem', 'title'].includes(now.part) ? now.key : '';
  useEffect(() => { if (cardPart) sweepCard(document.querySelector('.l-card > *')); }, [cardPart]);

  return (
    <Page
      title='Locker'
      onBack={onBack}
      className='l-page'
      right={
        <>
          <div className='l-doors'>
            <Slab sym='crate' data-to='cases' onClick={() => go('cases')}>Cases</Slab>
            {data.market && <Slab sym='tag' data-to='market' onClick={() => go('market', data.news || !data.trades ? 'shelf' : undefined)}>Market{!!data.news && <i className='k-dot' role='img' aria-label='New' />}</Slab>}
            {data.trades && <Slab sym='trades' data-to='trades' onClick={() => go('trades')}>Trades</Slab>}
          </div>
          {corner ? <div className='l-corner'>{corner}</div> : data.spares && <Slab small className='l-spares' aria-label={`Turn ${data.spares.count} spares into ${data.spares.coins} coins`} onClick={() => setAsking(true)}>Spares <Coins value={data.spares.coins} gain /></Slab>}
          <div className='l-coins k-x'><Coins value={data.coins} anchor='coins' /></div>
        </>
      }
    >
      <div className='l-you-side' data-anchor='robot'>
        <Slab className='l-tag' aria-label={`Your name: ${data.name}`} onClick={() => openTab('name')}>
          <span ref={tag} style={nameStyle}>{data.name}</span><Sym name='pencil' />
        </Slab>
        <i className='l-stand' />
      </div>
      {seenAll && Object.values(data.shelves).some((all) => all.some((s) => s.things.some(isNew))) && <Slab small mid className='l-seen' onClick={seenAll}>Mark all seen</Slab>}
      <div className='l-tabs'>
        <Tabs side label='Locker' controls={panel} value={tab} onChange={openTab} tabs={TABS.filter((x) => data.shelves[x.id].length).map((x) => ({ ...x, isNew: data.shelves[x.id].some((s) => s.things.some(isNew)) }))} />
      </div>
      <div className={`l-list k-more is-${tab}`} ref={list} id={panel} role='tabpanel' aria-label={TABS.find((x) => x.id === tab)?.label} onKeyDown={arrows} key={tab}>
        {tab === 'card' && (
          <div className='l-card'>
            {card?.(now)}
            {labelled.length > 1 && <Tabs label='Card' value={shown[0].id} onChange={(id) => { setPart(id); setChosen(null); }} tabs={labelled.map((s) => ({ id: s.id, label: s.label }))} />}
          </div>
        )}
        {shown.map((s) => (
          <div key={s.id} className={`l-shelf is-${s.shape}`}>
            {sorted(s).map((t) => s.shape === 'dot' ? (
              <Dot key={t.key} t={t} wear={() => { setChosen(null); equip(t); stage?.current?.react(t.part); }} />
            ) : (
              <Item
                key={t.key}
                t={t}
                shape={s.shape}
                you={data.you}
                stand={sym}
                chosen={now?.key === t.key}
                coins={data.coins}
                say={data.name}
                face={face}
                sheet={sheet}
                pick={() => pick(t)}
                equip={() => { equip(t); stage?.current?.react(t.part); }}
                takeOff={() => takeOff(t)}
                buy={() => void pay(t)}
                sell={sell && data.trades ? () => sell(t) : undefined}
                trade={trade && data.trades ? () => trade(t) : undefined}
                salvage={() => salvage(t)}
              />
            ))}
            {s.box && (
              <div className={`l-item is-${s.shape}`}>
                <span className='l-art'><img className='is-own' src={`/ui/crate${s.box.id === 'hat' ? '' : `-${s.box.id}`}.webp`} alt='' draggable={false} /></span>
                <div className='l-slab k-plum'>
                  <button type='button' className='l-hit' aria-label={`${s.box.name}, ${s.box.price} coins`} onClick={() => go('cases', s.box?.id)} />
                  <span className='l-line'><span className='l-name'>{s.box.name}</span></span>
                  <span className='l-note l-price'><Coins value={s.box.price} /></span>
                </div>
              </div>
            )}
          </div>
        ))}
        {tab === 'name' && <InMatch you={data.you} name={data.name} style={nameStyle} />}
      </div>
      {asking && data.spares && (
        <Ask
          className='l-ask'
          title={<Coins value={data.spares.coins} gain />}
          onClose={() => setAsking(false)}
          actions={(
            <>
              <Slab tone='yellow' onClick={() => { setAsking(false); salvageSpares(); }}>Turn in {data.spares.count} {data.spares.count === 1 ? 'spare' : 'spares'}</Slab>
              <Slab data-first='' onClick={() => setAsking(false)} sound='back'>Cancel</Slab>
            </>
          )}
        >
          <p className='k-x'>{data.spares.tiers.map(([t, n]) => <span key={t} style={{ '--lip': LIP[t] ?? 'var(--k-cream)' } as CSSProperties}>{n} {TIER_WORD[t]}</span>)}</p>
        </Ask>
      )}
    </Page>
  );
}
