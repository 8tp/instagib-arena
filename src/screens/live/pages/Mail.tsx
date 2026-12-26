// Mail: letters from us, a field for a code, and what's new in the game. Who isn't
// signed in has no letters and sees only the last of these.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { toast } from '../../../deck-core';
import { econ, reasonText, type Granted, type InboxResp } from '../../../economy/api';
import type { InboxMessageWire } from '../../../game/items/types';
import { LETTER_GO, type LetterGo } from '../../../game/letters';
import { claimable, summarize } from '../../../inbox/reward';
import { flyCoins } from '../../../juice/coins';
import { collected, unfold } from '../../../juice/menu/mail';
import { bump } from '../../../juice/moves';
import { sound } from '../../../juice/sound';
import { Ask, Coins, Page, Slab, Tabs, TextField } from '../../../kit';
import { byKeys } from '../../../kit/focus';
import { forgetShop } from '../../case/ahead';
import { Nothing } from '../../Ladder';
import { Got, letterTitle, LetterInside, LetterLine } from '../Letter';
import type { PageProps } from '../Menu';
import { News } from '../News';
import { newsDue, newsSeen } from '../news-seen';

type Tab = 'letters' | 'news';
const CODE = /^[A-Z0-9-]{3,32}$/;

// Whoever goes by keys keeps their place: when the button they pressed is gone, the
// first of these that is there has the focus.
const TAB = '.ml-page [role=tab][aria-selected=true]';
const NEXT = ['.k-ask .k-acts button', '.ml-list button', '#letters button', TAB];
function useKept(next: readonly string[]) {
  const came = useRef(false); // where to begin is the page's business
  useEffect(() => {
    const first = !came.current;
    came.current = true;
    if (first || !byKeys() || document.activeElement !== document.body) return;
    for (const s of next) {
      const el = document.querySelector<HTMLElement>(s);
      if (el) return el.focus({ preventScroll: true });
    }
  });
}
const ON_TAB = [TAB];

export default function MailPage({ auth, name, you, me, lobby, what, onSpot, onBack, go, play }: PageProps) {
  const account = !!auth.account;
  const [tab, setTab] = useState<Tab>(!account || what === 'news' || (!what && !me.mail.waiting && newsDue()) ? 'news' : 'letters');
  useEffect(() => { if (tab === 'news') newsSeen(); }, [tab]);
  useEffect(() => onSpot(tab === 'news' ? { stand: null } : { stand: '.mk-stand', turns: true }), [onSpot, tab]);
  useKept(ON_TAB);
  const lead = (to: LetterGo) => (to === 'play' ? play() : to === 'news' ? setTab('news') : go(to));
  return (
    <Page title={account ? 'Mail' : 'What’s new'} onBack={onBack} className={`p-page mk-page ml-page ${account ? '' : 'is-out'}`}
      right={account && <span className='mk-coins k-x'><Coins value={me.cases?.credits ?? me.profile?.credits ?? 0} anchor='coins' /></span>}>
      {account && (
        <div className='p-tabs'>
          <Tabs label='Mail' value={tab} onChange={setTab} controls={tab}
            tabs={[{ id: 'letters', label: 'Letters', sym: 'mail', count: me.mail.waiting || undefined }, { id: 'news', label: 'What’s new', sym: 'flag', isNew: tab !== 'news' && newsDue() }]} />
        </div>
      )}
      {tab === 'news' ? <News /> : <Letters name={name} you={you} me={me} looking={lobby.looking} lead={lead} />}
    </Page>
  );
}

function Letters({ name, you, me, looking, lead }: Pick<PageProps, 'name' | 'you' | 'me'> & { looking: boolean; lead: (to: LetterGo) => void }) {
  const [got, setGot] = useState<InboxResp['messages'] | 'loading' | 'away'>('loading');
  const [open, setOpen] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | 'code' | 'all' | null>(null);
  const [won, setWon] = useState<Granted | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { refresh, hearMail } = me;
  const who = { name, you, level: me.profile?.level ?? 0 };
  const put = useCallback((list: InboxMessageWire[]) => {
    setGot(list);
    hearMail(summarize(list));
  }, [hearMail]);
  const load = useCallback(() => {
    void econ.inbox().then((r) => {
      setNow(Date.now());
      if (r.ok) put(r.messages);
      else setGot('away');
    });
  }, [put]);
  useEffect(load, [load]);

  // One came while this is open.
  const list = typeof got === 'string' ? null : got;
  const newest = list ? Math.max(0, ...list.map((m) => m.id)) : Infinity;
  useEffect(() => { if (me.mail.newest > newest) load(); }, [me.mail.newest, newest, load]);

  useKept(NEXT);
  const letter = list?.find((m) => m.id === open);
  // Collect goes, and the next button stands in its place: a double click isn't meant for that one.
  const took = useRef(0);
  const meant = (f: () => void) => () => { if (performance.now() - took.current > 600) f(); };
  useLayoutEffect(() => { if (open !== null) unfold(document.querySelector('.ml-ask > div')); }, [open]);
  const waiting = list?.filter((m) => claimable(m, now)) ?? [];
  const show = (m: InboxMessageWire) => {
    setOpen(m.id);
    if (m.readAt || !list) return;
    void econ.inboxRead(m.id);
    put(list.map((x) => (x.id === m.id ? { ...x, readAt: Date.now() } : x)));
  };
  // What is on the open sheet is yours now: its coins fly to the others, up in the corner.
  const paid = (coins: number) => {
    const sheet = document.querySelector('.k-ask');
    const from = sheet?.querySelector('.mk-bits .k-coins'), purse = sheet?.querySelector<HTMLElement>('.ml-purse img');
    collected(sheet);
    if (!from || !purse) return refresh();
    flyCoins(from, purse, coins, { coin: (i) => {
      if (i === 0) refresh(); // the number is the server's
      sound('coinIn', i);
      bump(purse.parentElement);
    } });
  };
  const opened = (sum: Granted) => {
    flushSync(() => setWon(sum)); // the sheet is there
    paid(sum.credits);
  };
  const take = async (m: InboxMessageWire) => {
    if (!list) return;
    setBusy(m.id);
    const r = await econ.inboxClaim(m.id);
    setBusy(null);
    if (!r.ok) {
      load(); // it may have been collected in another tab
      refresh();
      return void toast(reasonText(r, 'inbox'), { tone: 'err' });
    }
    forgetShop();
    took.current = performance.now();
    put(list.map((x) => (x.id === m.id ? r.message : x)));
    paid(r.granted.credits);
  };
  const takeAll = async () => {
    if (!list) return;
    setBusy('all');
    const sum: Granted = { credits: 0, rolls: 0, items: [] };
    let after = list;
    for (const m of waiting) {
      const r = await econ.inboxClaim(m.id);
      if (!r.ok) {
        toast(reasonText(r, 'inbox'), { tone: 'err' });
        continue;
      }
      sum.credits += r.granted.credits;
      sum.rolls += r.granted.rolls;
      sum.items.push(...r.granted.items);
      after = after.map((x) => (x.id === m.id ? r.message : x));
    }
    setBusy(null);
    if (after === list) return;
    forgetShop();
    put(after);
    opened(sum);
  };
  const redeem = async (e?: FormEvent) => {
    e?.preventDefault();
    const it = code.trim().toUpperCase();
    if (!it || busy) return;
    if (!CODE.test(it)) return setWrong(reasonText({ status: 400, reason: 'bad_code' }, 'code'));
    setBusy('code');
    const r = await econ.redeem(it);
    setBusy(null);
    if (!r.ok) return setWrong(reasonText(r, 'code'));
    forgetShop();
    setCode('');
    load();
    opened(r.granted);
  };
  const { go } = letter ?? {};
  const has = !!letter && claimable(letter, now);
  const purse = <span className='ml-purse k-x' aria-hidden='true'><Coins value={me.cases?.credits ?? me.profile?.credits ?? 0} /></span>;
  return (
    <>
      <i className='mk-stand' />
      <div className='p-main' id='letters'>
        {typeof got === 'string' ? <Nothing state={got} onRetry={() => { setGot('loading'); load(); }} /> : !got.length ? <Nothing state='none' word='No mail' /> : (
          <div className='mk-scroll p-scroll'>
            {waiting.length > 1 && <Slab tone='yellow' small sym='gift' sound='equip' className='ml-all' busy={busy === 'all'} onClick={() => void takeAll()}>Collect all</Slab>}
            <ul className='ml-list'>{got.map((m) => <LetterLine key={m.id} m={m} now={now} onOpen={() => show(m)} />)}</ul>
          </div>
        )}
      </div>
      <form className='mk-code' onSubmit={(e) => void redeem(e)}>
        <TextField label='Code' hideLabel placeholder='Got a code?' value={code} onChange={(v) => { setCode(v); setWrong(null); }} wrong={wrong} maxLength={32} autoComplete='off' autoCapitalize='characters' spellCheck={false}
          action={<Slab small tone={code.trim() ? 'yellow' : 'plum'} disabled={!code.trim()} busy={busy === 'code'} onClick={() => void redeem()}>Use</Slab>} />
      </form>
      {letter && (
        <Ask title={letterTitle(letter)} className='ml-ask' onClose={() => setOpen(null)} actions={<>
          {has && <Slab tone='yellow' mid sound='equip' data-first busy={busy === letter.id} onClick={() => void take(letter)}>Collect</Slab>}
          {go && <Slab tone={has ? 'plum' : 'yellow'} mid sound={go === 'play' ? 'go' : 'press'} busy={go === 'play' && looking} onClick={meant(() => lead(go))}>{LETTER_GO[go]}</Slab>}
          <Slab mid sound='back' onClick={meant(() => setOpen(null))}>Close</Slab>
        </>}>
          <LetterInside m={letter} now={now} {...who} />
          {!!letter.reward?.credits && purse}
        </Ask>
      )}
      {won && <Ask title='You got' onClose={() => setWon(null)} actions={<Slab tone='yellow' mid onClick={() => setWon(null)}>OK</Slab>}><Got items={won.items} coins={won.credits} cases={won.rolls} {...who} />{won.credits > 0 && purse}</Ask>}
    </>
  );
}
