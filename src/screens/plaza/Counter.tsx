// One side's counter: the coins, what is on it, its free places.
import { useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { TRADE, type ItemInstanceWire } from '../../game/items/types';
import { Coins, Sym } from '../../kit';
import { BIG, STEP, wheelStep, type Purse } from './coins';
import { Crossed, Heap, Stand, Title, type Who } from './Stand';
import { goodOf, shadowsOf, type Good } from './things';

export const FEW = 4; // so many places are always there
const digits = (v: string) => Number(v.replace(/[^0-9]/g, '').slice(0, 6));
const nf = (n: number) => n.toLocaleString('en-US');

export function Counter({ title, of, items, coins, was, fell, ready, taken = [], fresh = [], better, who, field, off = 0, onLook, onTake }: {
  title: string;
  of: Who; // whose things they are: their head beside the title, wherever they stand in the picture
  items: readonly ItemInstanceWire[];
  coins: number;
  was?: number; // coins: so many they have been, and are not now
  fell?: boolean; // … just now
  ready: boolean;
  taken?: readonly ItemInstanceWire[]; // their shadows stay
  fresh?: readonly string[];
  better?: ReadonlyMap<string, ItemInstanceWire>; // by uid: what lay there before it
  who: Who;
  field?: ReactNode; // yours: the number can be set
  off?: number; // counts up when Ready is taken back
  onLook: (g: Good | null) => void;
  onTake?: (uid: string) => void;
}) {
  const room = Math.min(TRADE.maxItemsPerSide - items.length, Math.max(2, FEW - items.length));
  const shadows = shadowsOf(taken, room);
  const n = items.length + shadows.length;
  const tone = ready ? 'paper' : 'plum';
  return (
    <section className={`pz-side ${onTake ? 'is-mine' : 'is-theirs'} ${ready ? 'is-ready' : ''} ${n > FEW ? 'is-many' : ''}`} aria-label={title}>
      <div className='pz-coins'>
        <Title of={of}>{title}{ready && <Sym name='check' />}</Title>
        <Heap coins={coins} />
        {field && !ready ? field : (
          <span className={`pz-face k-${tone} is-sum ${was ? 'is-less' : ''} ${fell ? 'is-fell' : ''}`}>{was && <s>{nf(was)}</s>}<Coins value={coins} /></span>
        )}
      </div>
      {items.map((i) => {
        const g = goodOf(i);
        const old = better?.get(i.uid);
        return (
          <Stand key={i.uid} good={g} who={who} tone={tone} was={old && goodOf(old)} state={fresh.includes(i.uid) ? 'is-fresh' : ''} say={onTake ? 'take it out' : 'look at it'}
            onPress={() => onTake?.(i.uid)} onLook={(on) => onLook(on ? g : null)} />
        );
      })}
      {shadows.map((i) => <Stand key={`${i.uid}!`} good={goodOf(i)} who={who} state='is-gone' mark={<Crossed />} />)}
      {Array.from({ length: Math.max(0, FEW - n) }, (_, i) => <i key={i} className='pz-free' />)}
      {off > 0 && <i key={off} className='pz-flash' />}
    </section>
  );
}

// Your number: type it, turn the wheel over it, or press the arrows.
export function CoinField({ purse: { now, most, why, bump, set, add }, onOpen, ref }: { purse: Purse; onOpen: () => void; ref?: Ref<HTMLInputElement> }) {
  const [text, setText] = useState<string | null>(null);
  const kept = useRef({ by: 0 });
  const step = (by: number) => { setText(null); add(by); };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const by = { ArrowUp: e.shiftKey ? BIG : STEP, ArrowDown: e.shiftKey ? -BIG : -STEP, PageUp: BIG, PageDown: -BIG }[e.key];
    if (by) step(by);
    else if (e.key !== 'Enter' && e.key !== 'Escape') return;
    else e.currentTarget.blur();
    e.preventDefault();
    e.stopPropagation();
  };
  const full = most > 0 && now >= most;
  return (
    <label className={`pz-face k-plum is-field ${full ? 'is-full' : ''}`} onWheel={(e) => step(wheelStep(kept.current, e.deltaY))}>
      {full && <small key={bump} className={bump ? 'is-bump' : ''}>{why}</small>}
      <input ref={ref} aria-label='Coins you give' inputMode='numeric' autoComplete='off' placeholder='0' value={text ?? (now ? nf(now) : '')}
        onPointerDown={onOpen} onFocus={(e) => e.currentTarget.select()} onBlur={() => setText(null)}
        onChange={(e) => {
          if (/^\D+$/.test(e.target.value)) return; // a letter over all of it: not 0
          const n = digits(e.target.value);
          setText(n ? nf(Math.min(n, most)) : '');
          set(n);
        }}
        onKeyDown={onKey} />
      <img src='/ui/coin.svg' alt='' />
    </label>
  );
}
