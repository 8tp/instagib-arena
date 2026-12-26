import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Slab } from './Slab';
import type { SymbolName } from './symbols';

export type TabDef<T extends string> = { id: T; label: ReactNode; sym?: SymbolName; count?: ReactNode; gap?: boolean; isNew?: boolean };

// Arrow keys move, Home/End jump. `controls` is the id of the panel they change.
export function Tabs<T extends string>({ tabs, value, onChange, label, side, controls }: {
  tabs: readonly TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  side?: boolean; // stacked at the side instead of in a row
  controls?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>('[role=tab]') ?? [])];
    const here = tabs.map((t, n) => ({ id: t.id, el: all[n] })).filter((t) => t.el?.getClientRects().length); // a page can hide one
    const i = here.findIndex((t) => t.id === value);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = here[step ? (i + step + here.length) % here.length : e.key === 'Home' ? 0 : e.key === 'End' ? here.length - 1 : -1];
    if (!to) return;
    e.preventDefault();
    onChange(to.id);
    to.el.focus();
  };
  return (
    <div ref={box} className={`k-tabs ${side ? 'is-down-the-side' : ''}`} role='tablist' aria-label={label} aria-orientation={side ? 'vertical' : 'horizontal'} onKeyDown={onKey}>
      {tabs.map((t) => (
        <Slab
          key={t.id}
          role='tab'
          small
          tone={t.id === value ? 'paper' : 'plum'}
          aria-selected={t.id === value}
          aria-controls={controls}
          tabIndex={t.id === value ? 0 : -1}
          sym={t.sym}
          count={t.count}
          mid={!side}
          className={t.gap ? 'has-gap' : ''}
          sound={t.id === value ? 'none' : 'tab'}
          onClick={() => t.id !== value && onChange(t.id)}
        >
          {t.label}
          {t.isNew && <i className='k-dot' role='img' aria-label='New' />}
        </Slab>
      ))}
    </div>
  );
}
