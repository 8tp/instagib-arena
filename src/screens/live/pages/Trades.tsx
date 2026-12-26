// Offers between two players: the ones waiting, the last ones, and a new one.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from '../../../deck-core';
import { econ, reasonText, type InventoryResp, type PlayerInvResp, type Trade, type TradesResp } from '../../../economy/api';
import { TRADE, type ItemInstanceWire } from '../../../game/items/types';
import { Coins, Page, Slab, Sym, Tabs, TextField } from '../../../kit';
import { forgetShop } from '../../case/ahead';
import { Nothing } from '../../Ladder';
import type { RobotLook } from '../../look';
import { timeLeft } from '../../words';
import type { PageProps } from '../Menu';
import { thingOf } from '../shelves';
import { Bit, SureSlab, Ware } from '../Ware';

type Tab = 'offers' | 'new';
type Lot = { items: ItemInstanceWire[]; credits: number };
const DONE: Record<Trade['state'], string> = { pending: '', accepted: 'Done', declined: 'Declined', cancelled: 'Taken back', expired: 'Ran out' };
const PAST = 8;
const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 7);

function Side({ label, lot, you, name }: { label: string; lot: Lot; you: RobotLook; name: string }) {
  return (
    <div className='mk-side' role='group' aria-label={label}>
      <small>{label}</small>
      <div className='mk-bits'>
        {lot.items.map((i) => <Bit key={i.uid} t={thingOf(i)} you={you} name={name} />)}
        {lot.credits > 0 && <Coins value={lot.credits} />}
        {!lot.items.length && !lot.credits && <span>Nothing</span>}
      </div>
    </div>
  );
}

function Offer({ t, me, you, coins, now, busy, act }: { t: Trade; me: string; you: RobotLook; coins: number; now: number; busy: boolean; act: (t: Trade, a: 'accept' | 'decline' | 'cancel') => void }) {
  const mine = t.from === me;
  const [gets, gives] = mine ? [t.get, t.give] : [t.give, t.get];
  const open = t.state === 'pending';
  return (
    <li className={open ? '' : 'is-past'}>
      <div><h2>{mine ? t.to : t.from}</h2>{t.note && <small>{t.note}</small>}</div>
      <span className='mk-when'>{open ? timeLeft(t.expiresAt - now) : DONE[t.state]}</span>
      <div className='mk-swap'>
        <Side label='You get' lot={gets} you={you} name={me} />
        <Sym name='trades' />
        <Side label='You give' lot={gives} you={you} name={me} />
      </div>
      {open && (
        <div className='k-acts'>
          {mine ? <Slab small mid busy={busy} onClick={() => act(t, 'cancel')}>Take back</Slab> : (
            <>
              <SureSlab ask sure='Trade?' tone='yellow' busy={busy} disabled={gives.credits > coins} onSure={() => act(t, 'accept')}>Accept</SureSlab>
              <Slab small mid busy={busy} onClick={() => act(t, 'decline')}>Decline</Slab>
            </>
          )}
        </div>
      )}
    </li>
  );
}

// One side of a new offer: what is in it, and coins.
function Half({ title, items, picked, onPick, coins, onCoins, you, name, word }: {
  title: string; items: readonly ItemInstanceWire[] | null; picked: readonly string[]; onPick: (uid: string) => void; coins: string; onCoins: (v: string) => void; you: RobotLook; name: string; word: string;
}) {
  return (
    <section className='mk-half' aria-label={title}>
      <header>
        <h2 className='k-x'>{title}</h2>
        <span className='k-field is-num'><input aria-label={`${title}, coins`} inputMode='numeric' placeholder='0' value={coins} onChange={(e) => onCoins(digits(e.target.value))} /><img src='/ui/coin.svg' alt='' /></span>
      </header>
      {items && (items.length ? (
        <div className='mk-scroll p-scroll'>
          <div className='l-shelf'>
            {items.map((i) => <Ware key={i.uid} t={thingOf(i)} you={you} name={name} on={picked.includes(i.uid)} onPick={() => onPick(i.uid)} />)}
          </div>
        </div>
      ) : <Nothing state='none' word={word} />)}
    </section>
  );
}

function NewOffer({ inv, first, you, name, wait, onSent }: { inv: InventoryResp | null; first?: string; you: RobotLook; name: string; wait: string | null; onSent: () => void }) {
  const [who, setWho] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [them, setThem] = useState<PlayerInvResp | null>(null);
  const [gives, setGives] = useState<string[]>(first ? [first] : []);
  const [gets, setGets] = useState<string[]>([]);
  const [giveCoins, setGiveCoins] = useState('');
  const [getCoins, setGetCoins] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = useMemo(() => {
    const all = (inv?.items ?? []).filter((i) => i.state === 'owned' && i.tradable);
    return first ? all.sort((a, b) => Number(b.uid === first) - Number(a.uid === first)) : all;
  }, [inv, first]);

  const find = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!who.trim() || busy) return;
    setBusy(true);
    const r = await econ.playerInventory(who.trim());
    setBusy(false);
    setGets([]);
    setThem(r.ok ? r : null);
    setWrong(r.ok ? (r.canTrade ? null : 'Can’t trade yet') : r.status === 404 ? 'Nobody has that name' : reasonText(r));
  };
  const pick = (put: typeof setGives) => (uid: string) => put((all) => {
    if (all.includes(uid)) return all.filter((u) => u !== uid);
    return all.length < TRADE.maxItemsPerSide ? [...all, uid] : all;
  });
  const give = Number(giveCoins);
  const get = Number(getCoins);
  const poor = give > (inv?.credits ?? 0);
  const much = Math.max(give, get) > TRADE.maxCreditsPerDay;
  const why = wait ?? (poor ? 'Not enough coins' : much ? `At most ${TRADE.maxCreditsPerDay.toLocaleString('en-US')} coins a day` : null);
  const ready = !!them?.canTrade && !why && gives.length + gets.length + give + get > 0;
  const send = async () => {
    if (!them || busy) return;
    setBusy(true);
    const r = await econ.offer({ to: them.name, giveItems: gives, giveCredits: give, getItems: gets, getCredits: get, note: note.trim() || undefined });
    setBusy(false);
    if (!r.ok) return void toast(reasonText(r), { tone: 'err' });
    toast(`Sent to ${them.name}`, { tone: 'ok', sound: 'purchase' });
    onSent();
  };
  return (
    <>
      <div className='mk-with'>
        <form onSubmit={(e) => void find(e)}>
          <TextField label='Trade with' placeholder='Name' value={who} onChange={(v) => { setWho(v); setWrong(null); }} wrong={wrong} maxLength={20} autoComplete='off' autoCapitalize='none' spellCheck={false} action={<Slab small sym='search' aria-label='Find' busy={busy && !them} onClick={() => void find()} />} />
        </form>
        <TextField label='Message' value={note} onChange={setNote} maxLength={TRADE.maxNote} autoComplete='off' />
        {why && <p className='k-x' role='status'>{why}</p>}
      </div>
      <Slab tone='yellow' className='p-go' sound='go' disabled={!ready} busy={busy && !!them} onClick={() => void send()}><span className='p-word'>Send</span></Slab>
      <div className='p-main'>
        <div className='mk-halves'>
          <Half title='You give' items={inv && mine} picked={gives} onPick={pick(setGives)} coins={giveCoins} onCoins={setGiveCoins} you={you} name={name} word='Nothing to trade' />
          <Half title={them ? `${them.name} gives` : 'You get'} items={them && them.items} picked={gets} onPick={pick(setGets)} coins={getCoins} onCoins={setGetCoins} you={you} name={name} word='Nothing to trade' />
        </div>
      </div>
    </>
  );
}

export default function TradesPage({ name, you, what, onSpot, go }: PageProps) {
  const [tab, setTab] = useState<Tab>(what ? 'new' : 'offers');
  const [first, setFirst] = useState(what);
  const [got, setGot] = useState<TradesResp | 'loading' | 'away'>('loading');
  const [inv, setInv] = useState<InventoryResp | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const [n, setN] = useState(0);
  const again = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    let here = true;
    void econ.trades().then((r) => here && setGot(r.ok ? r : 'away'));
    void econ.inventory().then((r) => here && r.ok && setInv(r));
    return () => { here = false; };
  }, [n]);
  useEffect(() => onSpot({ stand: tab === 'offers' ? '.mk-stand' : null, turns: true }), [tab, onSpot]);

  const act = (t: Trade, a: 'accept' | 'decline' | 'cancel') => {
    setBusy(true);
    void econ.tradeAct(t.id, a).then((r) => {
      setBusy(false);
      if (!r.ok) toast(reasonText(r), { tone: 'err' });
      else if (a === 'accept') {
        forgetShop();
        toast('Traded', { tone: 'ok', sound: 'purchase' });
      }
      again();
    });
  };
  const open = typeof got === 'string' ? [] : [...got.incoming, ...got.outgoing];
  const all = typeof got === 'string' ? [] : [...open, ...got.history.slice(0, PAST)];
  const wait = typeof got === 'string' || got.gate.ok ? null : reasonText({ status: 403, reason: got.gate.reason, need: got.gate.need });
  return (
    <Page title='Trades' onBack={() => go('locker')} className='p-page mk-page' right={<span className='mk-coins k-x'>{inv && <Coins value={inv.credits} anchor='coins' />}</span>}>
      <div className='p-tabs'>
        <Tabs side label='Trades' value={tab} onChange={setTab} tabs={[{ id: 'offers', label: 'Offers', sym: 'trades', count: typeof got === 'string' ? undefined : got.incoming.length || undefined }, { id: 'new', label: 'New offer', sym: 'plus' }]} />
      </div>
      {tab === 'offers' ? (
        <>
          <i className='mk-stand' />
          <div className='p-main'>
            {typeof got === 'string' ? <Nothing state={got} onRetry={() => { setGot('loading'); again(); }} /> : !all.length ? <Nothing state='none' word='No offers' /> : (
              <div className='mk-scroll p-scroll'>
                <ul className='mk-list'>{all.map((t) => <Offer key={t.id} t={t} me={name} you={you} coins={inv?.credits ?? 0} now={now} busy={busy} act={act} />)}</ul>
              </div>
            )}
          </div>
        </>
      ) : <NewOffer inv={inv} first={first} you={you} name={name} wait={wait} onSent={() => { setFirst(undefined); setTab('offers'); again(); }} />}
    </Page>
  );
}
