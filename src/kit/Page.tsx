import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalStack } from '../deck-core';
import { CAN_FOCUS, focusIn, keepIn } from './focus';
import { kitSfx } from './sfx';
import { Slab } from './Slab';

// Every screen but home: Back, a big word, something at the right, the rest below.
export function Page({ title, onBack, right, children, className = '', backLabel = 'Back' }: {
  title: ReactNode; onBack?: () => void; right?: ReactNode; children: ReactNode; className?: string; backLabel?: string;
}) {
  const isTop = useModalStack();
  const root = useRef<HTMLDivElement>(null);
  const name = useId();
  const back = useRef(onBack);
  useEffect(() => { back.current = onBack; }, [onBack]);
  useEffect(() => {
    focusIn(root.current);
    if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !isTop() || !back.current) return;
      e.preventDefault();
      kitSfx.back();
      back.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTop]);
  return (
    <div ref={root} role='dialog' aria-labelledby={name} className={`k-page ${className}`} tabIndex={-1} style={{ outline: 'none' }}>
      <header className='k-top'>
        {onBack && <Slab sym='back' sound='back' onClick={onBack}>{backLabel}</Slab>}
        <h1 id={name} className='k-big k-x'>{title}</h1>
        {right}
      </header>
      {children}
    </div>
  );
}

// A question is drawn outside its page: the class that gives the page its colors
// (a match's) goes along with this.
export const PageColors = createContext('');

// A question on top of everything. Focus stays inside; Esc answers "no".
export function Ask({ title, children, actions, onClose, className = '' }: { title: ReactNode; children?: ReactNode; actions?: ReactNode; onClose: () => void; className?: string }) {
  const isTop = useModalStack(true);
  const colors = useContext(PageColors);
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = root.current?.querySelector<HTMLElement>('[data-first]') ?? root.current?.querySelector<HTMLElement>(CAN_FOCUS);
    first?.focus({ preventScroll: true });
    kitSfx.open();
    const onKey = (e: KeyboardEvent) => {
      if (!isTop() || !root.current) return;
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        kitSfx.back();
        close.current();
      } else keepIn(e, root.current);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [isTop]);
  return createPortal(
    <div className={`k k-ask ${colors} ${className}`} role='dialog' aria-modal='true' ref={root} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h2 className='k-big k-x'>{title}</h2>
        {children}
        {actions && <div className='k-acts'>{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
