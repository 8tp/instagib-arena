// A button that has to be held: with the mouse, Enter, Space, or a controller's button
// (data-pad=hold: src/pad/menu.ts holds Enter down). It fills up; let go and it runs back.
// `wait`: ms it can't be held yet, because something has just changed.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { kitSfx } from '../../kit';

export function Hold({ ms, tone = 'yellow', done, wait = 0, onDone, children }: { ms: number; tone?: 'yellow' | 'red'; done?: boolean; wait?: number; onDone: () => void; children: ReactNode }) {
  const [on, setOn] = useState(false);
  const last = useRef(onDone);
  useEffect(() => { last.current = onDone; }, [onDone]);
  useEffect(() => {
    if (!on || done) return;
    const t = window.setTimeout(() => {
      setOn(false);
      kitSfx.go();
      last.current();
    }, ms);
    return () => window.clearTimeout(t);
  }, [on, done, ms]);
  const down = () => { if (!done && !on && !wait) { kitSfx.press(); setOn(true); } };
  const up = () => setOn(false);
  const isKey = (k: string) => k === 'Enter' || k === ' ';
  return (
    <button type='button' data-first data-pad='hold' className={`k-slab k-mid k-${done ? 'paper' : wait ? 'plum' : tone} pz-hold ${on ? 'is-down' : ''}`} aria-pressed={done || undefined} aria-disabled={!!wait || undefined}
      style={{ '--ms': `${ms}ms`, '--wait': `${wait}ms` } as CSSProperties}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); down(); }} onPointerUp={up} onPointerCancel={up} onBlur={up} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (isKey(e.key)) { e.preventDefault(); if (!e.repeat) down(); } }} onKeyUp={(e) => { if (isKey(e.key)) { e.preventDefault(); up(); } }}>
      <i className={wait ? 'pz-wait' : 'pz-fill'} aria-hidden='true' />
      <span className='k-name'>{children}</span>
    </button>
  );
}
