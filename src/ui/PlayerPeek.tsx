// The small card: press a player on a board or in the results and theirs comes up
// beside the pointer. Any element with data-player={id} inside the match opens it,
// so a new board needs that attribute and nothing else. (Loaded with the match.)
import './player-peek.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReplayStar } from '../game/types';
import { Slab } from '../kit/Slab';
import { CardArt, Drawn, Pins, Plate } from './player-plate';

type Peek = { id: string; star: ReplayStar; x: number; y: number; from: HTMLElement | null }; // from: opened with a key, which gets the focus back
export type PeekSource = (id: string) => { star: ReplayStar; bust: Promise<HTMLCanvasElement | null> } | null;

export default function PlayerPeek({ of, calm, onReport }: { of: PeekSource; calm: boolean; onReport?: (id: string, name: string) => void }) {
  const [peek, setPeek] = useState<Peek | null>(null);
  const [bust, setBust] = useState<HTMLCanvasElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const from = useRef(of);
  const shut = useRef(() => {});
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    from.current = of;
  });

  useEffect(() => {
    let token = 0;
    let open: string | null = null;
    let watch = 0;
    const close = () => {
      token++;
      window.clearInterval(watch);
      open = null;
      setPeek(null);
      setBust(null);
    };
    shut.current = close;
    const show = (row: Element, x: number, y: number, byKey = false) => {
      const id = row.getAttribute('data-player')!;
      const asker = byKey && row instanceof HTMLElement ? row : null;
      const again = open === id;
      close();
      const card = again ? null : from.current(id);
      if (!card) return;
      open = id;
      const mine = token;
      setPeek({ id, star: card.star, x, y, from: asker });
      watch = window.setInterval(() => !row.isConnected && close(), 120); // (it goes with its board)
      void card.bust.then((b) => mine === token && setBust(b));
    };
    const rowOf = (e: Event) => (e.target instanceof Element ? e.target.closest('[data-player]') : null);
    const click = (e: MouseEvent) => {
      if (e.target instanceof Node && box.current?.contains(e.target)) return;
      const row = rowOf(e);
      if (row && !(e.target as Element).closest('button, a, input')) show(row, e.clientX, e.clientY);
      else if (open) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        e.stopPropagation();
        if (box.current?.contains(document.activeElement)) back.current?.focus();
        close();
      } else if (e.key === 'Enter' && rowOf(e) === e.target) {
        const r = (e.target as Element).getBoundingClientRect();
        show(e.target as Element, r.left + Math.min(r.width / 2, 260), r.top + r.height / 2, true);
        e.preventDefault(); // or the same press goes on to Report, which has the focus now
        e.stopImmediatePropagation(); // not "play again" as well
      }
    };
    document.addEventListener('click', click);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('click', click);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', close);
      close();
    };
  }, []);

  // Beside the pointer, all of it on the page.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !peek) return;
    back.current = peek.from;
    if (peek.from) el.querySelector<HTMLElement>('.pk-report')?.focus();
    const { offsetWidth: w, offsetHeight: h } = el;
    const gap = 28;
    const right = peek.x + gap + w <= window.innerWidth - gap;
    const left = right ? peek.x + gap : Math.max(gap, peek.x - gap - w);
    el.style.left = `${left}px`;
    el.style.top = `${Math.max(gap, Math.min(window.innerHeight - h - gap, peek.y - h / 2))}px`;
  }, [peek]);

  if (!peek) return null;
  return (
    <div ref={box} key={peek.id} className='k pk' data-calm={calm || undefined} role='dialog' aria-label={peek.star.card.name}>
      <div className='pk-art'>
        <CardArt card={peek.star.card} color={peek.star.color} around='card' />
        <Pins card={peek.star.card} />
      </div>
      {bust && (
        <div className='pk-body'>
          <Drawn of={bust} />
        </div>
      )}
      <Plate star={peek.star} />
      {onReport && !peek.star.bot && peek.star.id !== 'you' && <Slab small sym='flag' className='pk-report' onClick={() => { shut.current(); onReport(peek.id, peek.star.card.name); }}>Report</Slab>}
    </div>
  );
}
