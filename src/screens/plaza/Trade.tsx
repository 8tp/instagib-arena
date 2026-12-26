// The trade window, over a Plaza that goes on: what each of you gives, your things below
// it, and the last page. The parts know nothing of where they stand: that is trade.css.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from '../../deck-core';
import type { HubTalk } from '../../game/hub/talk';
import { TRADE, type ItemInstanceWire } from '../../game/items/types';
import { focusIn, kitSfx, Slab } from '../../kit';
import { ReadySlab, Say } from './Acts';
import { Bag, type Part, type Whose } from './Bag';
import { usePurse } from './coins';
import { CoinField, Counter } from './Counter';
import { freshHands } from './fresh-hands';
import { Look, Out } from './Look';
import type { Who } from './Stand';
import { Sure, Warns } from './Sure';
import { lesser, worst, type Good, type Pile } from './things';
import { useWaiting } from './use-waiting';
import './trade.css';

const writing = (e: Event) => e.target instanceof HTMLInputElement && e.target.type === 'text' && e.target.inputMode !== 'numeric';

export function Trade({ talk, who, them, yours, theirs }: {
  talk: HubTalk; // with a trade open
  who: Who; // you: everything is shown as it looks on you
  them: Who;
  yours: readonly Pile[] | null; // null: on their way
  theirs: readonly Pile[] | null;
}) {
  const now = useSyncExternalStore(talk.watch, talk.get);
  const trade = now.trade!;
  const { you, they, no, locked } = trade;
  const { name } = trade.with;
  const page = useRef<HTMLDivElement>(null);
  const number = useRef<HTMLInputElement>(null);
  const [whose, setWhose] = useState<Whose>('yours');
  const [part, setPart] = useState<Part>('all');
  const [look, setLook] = useState<Good | null>(null); // the pointer or the focus is on it
  const [off, setOff] = useState(0); // how often they took Ready back
  const purse = usePurse(talk);

  const half = now.mine ?? you; // as you left it, a step ahead of the server
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the moment itself: a new offer, a new wait
  const from = useMemo(() => talk.readyFrom(), [talk, no]);
  const waiting = useWaiting(from);
  const some = half.items.length + they.items.length + half.coins + they.coins > 0;
  const inIt = useMemo(() => new Set([...half.items, ...they.items].map((i) => i.uid)), [half.items, they.items]);
  const wished = useMemo(() => new Set(whose === 'yours' ? you.wished : they.wished), [whose, you.wished, they.wished]);
  const better = useMemo(() => lesser(trade), [trade]);
  const tricks = worst(trade.warn).filter((w) => w.kind === 'swapped' || w.kind === 'coins_down');
  // They took something back: large, for as long as nobody can be ready.
  const out = waiting && !now.mine && (now.fell || now.out.length > 0);

  const toCoins = () => { setWhose('yours'); setPart('coins'); };
  const live = { locked, ready: you.ready, can: some && !waiting && !now.mine, toCoins };
  const last = useRef(live);
  useEffect(() => { last.current = live; });

  // A new page: nothing on it takes a key that was already down.
  useLayoutEffect(() => freshHands(), [locked]);
  const there = yours !== null;
  useEffect(() => { if (locked || there) focusIn(page.current); }, [locked, there]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const l = last.current;
      talk.awake();
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        kitSfx.back();
        if (l.locked) talk.ready(false);
        else talk.leave();
      } else if (l.locked || writing(e)) return;
      else if (e.code === 'KeyR') { // in the number, too: there are no letters in it
        e.preventDefault();
        if (!l.can && !l.ready) return;
        kitSfx[l.ready ? 'back' : 'go']();
        talk.ready(!l.ready);
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        l.toCoins();
        number.current?.focus();
      }
    };
    const awake = () => talk.awake();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', awake);
    window.addEventListener('focusin', awake); // a pad
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', awake);
      window.removeEventListener('focusin', awake);
    };
  }, [talk]);
  // What they do is heard, too: you may be looking at your own things.
  useEffect(() => talk.on((e) => {
    if (e.kind === 'locked') {
      setPart('all'); // back from there it begins with your things
      return kitSfx.open();
    }
    if (e.kind !== 'theirs') return;
    if (e.what === 'unready') setOff((n) => n + 1);
    kitSfx[({ in: 'equip', out: 'no', more: 'toggle', less: 'no', ready: 'go', unready: 'back', confirmed: 'toggle' } as const)[e.what]]();
  }), [talk]);

  const put = (i: ItemInstanceWire) => {
    if (talk.put(i)) return kitSfx.equip();
    kitSfx.no();
    if (half.items.length >= TRADE.maxItemsPerSide) toast(`${TRADE.maxItemsPerSide} things at most`, { sound: 'none' });
  };
  const take = (uid: string) => { if (talk.take(uid)) kitSfx.back(); };

  return (
    <div ref={page} className={`k pz is-${locked ? 'sure' : 'offer'}`} role='dialog' aria-label={`Trade with ${name}`}>
      {locked ? <Sure trade={trade} who={who} them={them} onBack={() => talk.ready(false)} onSure={(n) => talk.confirm(n)} /> : (
        <>
          {out ? <Out item={now.out.at(-1)} coins={now.fell ? [they.coinsTop ?? 0, they.coins] : undefined} who={who} /> : look && <Look of={look} who={who} />}
          {tricks.length > 0 && !out && <Warns all={tricks} trade={trade} who={who} />}
          <div className='pz-counters'>
            <Counter title='You give' of={who} items={half.items} coins={half.coins} ready={you.ready} who={who} onLook={setLook} onTake={take} field={<CoinField ref={number} purse={purse} onOpen={toCoins} />} />
            <Counter title='You get' of={them} items={they.items} coins={they.coins} was={they.coinsTop} fell={now.fell && waiting} ready={they.ready} taken={they.taken} fresh={they.fresh} better={better} who={who} off={off} onLook={setLook} />
          </div>
          <Bag whose={whose} part={part} onWhose={(w) => { setWhose(w); setPart('all'); }} onPart={setPart} name={name} piles={whose === 'yours' ? yours : theirs}
            inIt={inIt} wished={wished} purse={purse} who={who} onLook={setLook} onPut={put} onTake={take} onWish={(uid) => { kitSfx.toggle(); talk.wish(uid); }} />
          <footer className='pz-acts'>
            <ReadySlab ready={you.ready} until={waiting || now.mine ? from : null} can={some} onReady={(on) => talk.ready(on)} />
            <Say onSay={(p) => { if (!talk.say(p)) kitSfx.no(); }} />
            <Slab sym='leave' sound='back' data-pad='out' onClick={() => talk.leave()}>Leave</Slab>
          </footer>
        </>
      )}
    </div>
  );
}
