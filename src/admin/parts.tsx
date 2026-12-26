// The small parts of the staff page: a box with a heading, a number next to the one
// it is compared with, somebody's name, what a word means.
import { useState, type ReactNode } from 'react';
import { Slab, Sym, type SymbolName } from '../kit';
import { saveCsv, useDesk } from './desk-core';
import type { Day, Totals } from './desk';
import { showNum, type Num } from './numbers';

const DAY = 86_400_000;
export const dayName = (day: number, long = false): string => new Date(day * DAY).toLocaleDateString('en-US', { weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric', timeZone: 'UTC' });
export const weekday = (day: number): string => new Date(day * DAY).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

// A box. `why`: how it is counted, on hover.
export function Box({ title, why, right, children, className = '' }: { title?: ReactNode; why?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`d-box ${className}`}>
      {(title || right) && <header>{title && <h2>{why ? <Why says={why}>{title}</Why> : title}</h2>}{right}</header>}
      {children}
    </section>
  );
}

// A word that explains itself when the pointer or the focus is on it.
export function Why({ says, children, side = 'left' }: { says: string; children: ReactNode; side?: 'left' | 'right' }) {
  return <span className={`d-why is-${side}`} tabIndex={0} data-says={says}>{children}<span className='sr-only'>. {says}</span></span>;
}

// Up or down against what it is compared with, in words.
export function Against({ now, was, num, when }: { now: number | null; was: number | null; num: Num; when: string }) {
  if (now === null || was === null) return null;
  const few = !num.part && Math.abs(now) < 20 && Math.abs(was) < 20; // one more or less says nothing
  const same = showNum(num, now) === showNum(num, was);
  const up = now > was;
  const mood = same || !num.good ? 'same' : up === (num.good === 'up') ? 'good' : 'bad';
  return (
    <span className='d-against'>
      {!same && !few && <i className={`is-${mood}`} aria-label={up ? 'up' : 'down'}>{up ? '▲' : '▼'}</i>}
      {same ? `The same ${when}` : `${showNum(num, was)} ${when}`}
    </span>
  );
}

// One number of today, what it was a week ago, and the last two weeks as bars.
export function Tile({ num, soFar, before, days, when }: { num: Num; soFar: Totals; before: Totals; days: Day[]; when: string }) {
  const now = num.of(soFar), was = num.of(before);
  const today = days.length ? days[days.length - 1].day + 1 : 0;
  const bars = [...days.map((d) => ({ day: d.day, v: d.totals && num.of(d.totals) })), { day: today, v: now }];
  const most = Math.max(1e-9, ...bars.map((b) => b.v ?? 0));
  const [on, setOn] = useState<number | null>(null);
  const shown = on === null ? null : bars[on];
  return (
    <div className='d-tile'>
      <h2><Why says={num.how}>{num.word}</Why></h2>
      <b className='k-big'>{showNum(num, now)}</b>
      {shown && shown.day !== today ? <span className='d-against'>{dayName(shown.day)}: {showNum(num, shown.v)}</span> : was === null ? <span className='d-against'>&nbsp;</span> : <Against now={now} was={was} num={num} when={when} />}
      <div className='d-bars' onPointerLeave={() => setOn(null)} aria-hidden='true'>
        {bars.map((b, i) => (
          <span key={b.day} onPointerEnter={() => setOn(i)} data-same={(today - b.day) % 7 === 0 && b.day !== today ? '' : undefined} data-now={b.day === today ? '' : undefined}>
            <i style={{ height: b.v ? `${Math.max(4, (b.v / most) * 100)}%` : 0 }} />
          </span>
        ))}
      </div>
    </div>
  );
}

// Somebody: a press opens their page.
export function Who({ id, name, children }: { id: string; name: string; children?: ReactNode }) {
  const { open } = useDesk();
  if (!id) return <span className='d-who is-nobody'>{name || 'A guest'}</span>;
  return <button type='button' className='d-who' onClick={(e) => { e.stopPropagation(); open(id); }}>{name}{children}</button>;
}

// The table next to it as a file.
export function Csv({ name, rows }: { name: string; rows: () => Parameters<typeof saveCsv>[1] }) {
  const { did } = useDesk();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (!(await saveCsv(name, rows()))) did('The file couldn’t be saved');
    setBusy(false);
  };
  return <Slab small sym='down' busy={busy} className='d-csv' onClick={() => void save()}>CSV</Slab>;
}

// Nothing here: what would be.
export function Nothing({ sym, title, children }: { sym?: SymbolName; title: string; children?: ReactNode }) {
  return <div className='d-nothing'>{sym && <Sym name={sym} />}<b>{title}</b>{children && <span>{children}</span>}</div>;
}

export function Wrong({ says, again }: { says: string; again: () => void }) {
  return <div className='d-nothing' role='alert'><b>That didn’t load</b><span>{says}</span><Slab small sym='redo' onClick={again}>Try again</Slab></div>;
}
