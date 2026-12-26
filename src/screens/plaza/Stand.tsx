// A thing on its slab, small: in an offer, on the shelf, on the last page. The whole of it
// is one button; without `onPress` it is only a picture. What is special about it colors
// the light behind it and its slab, so the same hat without that is another thing at a glance.
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { ItemSlot } from '../../game/items/types';
import { Coins, Head, Sym } from '../../kit';
import { FlatArt, isFlat } from '../live/ItemArt';
import { useSeen } from '../locker-art';
import { LIP, TIER_WORD, type Thing } from '../locker-data';
import { lookColor, slabColor, type RobotLook } from '../look';
import { usePicture } from '../pictures';
import { specOf } from './spec';
import { KINDS, type Good } from './things';

export type Who = { you: RobotLook; name: string }; // whose it is shown on

export function ThingPic({ t, you, name, seen = true, wait }: Who & { t: Thing; seen?: boolean; wait?: ReactNode }) {
  const flat = isFlat(t.part);
  const pic = usePicture(flat || !seen ? null : specOf(t.part as ItemSlot, t.look ?? { d: t.id }, you));
  if (flat) return <FlatArt slot={t.part} id={t.id} name={t.name} you={name} />;
  return pic ? <img src={pic.src} alt='' draggable={false} /> : wait;
}

export function Stand({ good: { t, kind, glow }, who, was, count, price, tone = 'plum', mark, state = '', say, first, tab, onPress, onLook }: {
  good: Good;
  who: Who;
  was?: Good; // a better one of these lay here before
  count?: number; // so many of them
  price?: number;
  tone?: 'plum' | 'paper';
  mark?: ReactNode; // on the corner of the slab
  state?: string;
  say?: string; // what pressing it does, read out
  first?: boolean; // keys and the pad begin here
  tab?: number; // tabindex, on a shelf that goes with the arrow keys
  onPress?: () => void;
  onLook?: (on: boolean) => void;
}) {
  const [pic, seen] = useSeen<HTMLSpanElement>();
  // Gone while it was looked at: a browser sends no 'leave' for that.
  const looked = useRef<typeof onLook>(undefined);
  useEffect(() => () => looked.current?.(false), []);
  const look = (on: boolean) => {
    looked.current = on ? onLook : undefined;
    onLook?.(on);
  };
  const lost = was && (was.t.note ?? TIER_WORD[was.t.tier]);
  const sym = KINDS.find((k) => k.id === kind)!.sym;
  const inner = (
    <>
      <span ref={pic} className='pz-pic'><ThingPic t={t} {...who} seen={seen} wait={<Sym name={sym} className='pz-none' />} /></span>
      <span className={`pz-face k-${tone}`}><b>{t.name}{lost ? <s>{lost}</s> : t.note && <em>{t.note}</em>}</b>{price !== undefined && <Coins value={price} />}{mark}</span>
      {!!count && count > 1 && <span className='pz-count'>{count}</span>}
    </>
  );
  const cls = `pz-thing ${glow ? 'has-glow' : ''} ${was ? 'is-lesser' : ''} ${state}`;
  const style = { '--lip': LIP[t.tier] ?? 'var(--l)', '--q': glow } as CSSProperties;
  if (!onPress) return <span className={cls} style={style}>{inner}</span>;
  const words = [t.name, lost ? `without ${lost}` : t.note, TIER_WORD[t.tier], !!count && count > 1 && `${count} of them`, price !== undefined && `${price} coins`, say];
  return (
    <button type='button' data-first={first || undefined} tabIndex={tab} className={cls} style={style} aria-label={words.filter(Boolean).join(', ')}
      onClick={onPress} onPointerEnter={() => look(true)} onPointerLeave={() => look(false)} onFocus={() => look(true)} onBlur={() => look(false)}>
      {inner}
    </button>
  );
}

// A heap of coins: more of them, a higher heap.
const HEAP: readonly [number, number][] = [[0, 0], [-19, 2], [18, 1], [-9, 13], [10, 14], [0, 26]];
export function Heap({ coins }: { coins: number }) {
  const n = coins <= 0 ? 0 : coins < 50 ? 1 : coins < 150 ? 3 : coins < 400 ? 5 : 6;
  return <span className='pz-heap' aria-hidden='true'>{HEAP.slice(0, n).map(([x, y]) => <img key={`${x}${y}`} src='/ui/coin.svg' alt='' draggable={false} style={{ '--x': x, '--y': y } as CSSProperties} />)}</span>;
}

export const Crossed = () => <Sym name='close' className='pz-x' />;

// Whose half it is: their head, and what it means for you.
export function Title({ of: { you, name }, children }: { of: Who; children: ReactNode }) {
  const pic = usePicture({ kind: 'head', look: you });
  return (
    <h3 className='pz-title k-big'>
      <span className='pz-whose'>{pic ? <img src={pic.src} alt={name} draggable={false} style={{ height: `${pic.h * 100}%` }} /> : <Head color={slabColor(lookColor(you))} />}</span>
      {children}
    </h3>
  );
}
