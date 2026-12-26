// The picture of a thing as it stands on its slab.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { ItemSlot } from '../game/items/types';
import { Sym, type SymbolName } from '../kit';
import { lookColor, type RobotLook } from './look';
import { inOrder, type LockerData, type LockerTab, type Shape, type Thing } from './locker-data';
import { usePicture, type Picture, type PictureSpec } from './pictures';

// How big a whole frame of the studio is on the page, and the most a thing may
// take, in units.
const FRAME: Partial<Record<string, readonly [number, number]>> = {
  face: [290, 290], finish: [196, 98], beam: [196, 98], finisher: [187, 150], spawn: [187, 150], emote: [187, 150],
  body: [327, 327], dye: [192, 115], intro: [174, 98], parting: [174, 98], car: [186, 116],
};
const MOST: Record<Shape, readonly [number, number]> = { stand: [176, 98], tall: [184, 210], bust: [150, 84], sheet: [184, 80], flat: [0, 0], paint: [0, 0], dot: [0, 0], wide: [0, 0] };

function fit(t: Thing, shape: Shape, pic: Picture): CSSProperties {
  const [fw, fh] = FRAME[t.part] ?? [170, 170];
  const w = pic.w * fw;
  const h = pic.h * fh;
  const k = Math.min(1, MOST[shape][0] / w, MOST[shape][1] / h);
  return { width: `calc(${(w * k).toFixed(1)} * var(--u))`, height: `calc(${(h * k).toFixed(1)} * var(--u))` };
}

export function specOf(t: Thing, you: RobotLook): PictureSpec | null {
  if (t.art) return null;
  const { finish, dye } = you.items;
  if (t.part === 'body') return { kind: 'robot', look: { color: you.color, body: t.id, items: { ...(finish ? { finish } : {}), ...(dye ? { dye } : {}) } } };
  if (t.part === 'dye') return { kind: 'bust', look: { color: you.color, body: you.body, items: { dye: { d: t.id } } } };
  return { kind: 'item', slot: t.part as ItemSlot, look: t.look ?? { d: t.id }, color: lookColor(you), ...(t.part === 'mark' && finish ? { on: finish.d } : {}) };
}

// The pictures at the top of these tabs, in the order they are shown.
const DRAWN: ReadonlySet<Shape> = new Set(['stand', 'tall', 'bust']);
export const topsOf = (data: LockerData, tabs: readonly LockerTab[]): PictureSpec[] => tabs
  .flatMap((tab) => data.shelves[tab].filter((s) => DRAWN.has(s.shape)))
  .flatMap((s) => (s.asIs ? s.things : inOrder(s.things)).slice(0, s.shape === 'tall' ? 8 : 20))
  .flatMap((t) => specOf(t, data.you) ?? []);

// Only what is on screen (or nearly) is drawn.
export function useSeen<T extends HTMLElement = HTMLDivElement>(): [RefObject<T | null>, boolean] {
  const el = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el.current || seen) return;
    const w = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: '160px' });
    w.observe(el.current);
    return () => w.disconnect();
  }, [seen]);
  return [el, seen];
}

// `play`: a press on it plays it.
export function Art({ t, shape, you, seen, stand, play }: { t: Thing; shape: Shape; you: RobotLook; seen: boolean; stand: SymbolName; play?: boolean }) {
  const pic = usePicture(seen ? specOf(t, you) : null);
  if (t.art) return <span className='l-art'><img className='is-own' src={t.art} alt='' draggable={false} /></span>;
  return (
    <span className='l-art'>
      {pic ? <img className={t.part === 'intro' || t.part === 'parting' ? 'is-film' : undefined} src={pic.src} style={fit(t, shape, pic)} alt='' draggable={false} decoding='async' /> : <Sym name={stand} />}
      {play && <i className='l-play'><Sym name='play' /></i>}
    </span>
  );
}
