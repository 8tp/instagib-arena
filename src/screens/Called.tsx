// What stands at the right edge whatever you are doing: a friend asks for a
// duel, you wait for a friend, you are looking for a ranked match. While the
// mouse is caught it can't be pressed and says so: Esc.
import type { CSSProperties, ReactNode } from 'react';
import { Cap, Seconds, Slab, Sym } from '../kit';
import './match/theme.css';
import './found.css';

function Panel({ over, className, label, children, ms }: { over: boolean; className: string; label: string; children: ReactNode; ms?: number }) {
  return (
    <div className={`k fd is-small ${over ? 'is-match' : ''} ${className}`} role='group' aria-label={label} style={ms === undefined ? undefined : { '--ms': `${ms}ms` } as CSSProperties}>
      {children}
      {ms !== undefined && <i className='fd-run k-run' />}
    </div>
  );
}
const Freed = ({ children }: { children: string }) => <p className='fd-esc'><Cap>Esc</Cap>{children}</p>;

export function DuelAsked({ name, endsAt, ms, over, caught, onYes, onNo }: { name: string; endsAt: number; ms: number; over: boolean; caught: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Panel over={over} className='is-asked' label={`${name} asks for a duel`} ms={ms}>
      <header role='status'><Sym name='duel' /><b>{name}</b><span>Duel?</span><b className='k-big'><Seconds until={endsAt} /></b></header>
      {caught ? <Freed>to answer</Freed> : <footer><Slab tone='yellow' sound='go' onClick={onYes}>Play</Slab><Slab sound='back' onClick={onNo}>Decline</Slab></footer>}
    </Panel>
  );
}

export function DuelWaiting({ name, endsAt, over, caught, onCancel }: { name: string; endsAt: number; over: boolean; caught: boolean; onCancel: () => void }) {
  return (
    <Panel over={over} className='is-waiting' label={`Waiting for ${name}`}>
      <header><Sym name='duel' /><b>{name}</b><span>Waiting</span><b className='k-big'><Seconds until={endsAt} /></b></header>
      {!caught && <footer><Slab sound='back' onClick={onCancel}>Cancel</Slab></footer>}
    </Panel>
  );
}

// Only over a match: in the menu the Ranked button says it.
export function Looking({ since, caught, onCancel }: { since: number; caught: boolean; onCancel: () => void }) {
  return (
    <Panel over className='is-looking' label='Looking for a ranked match'>
      <header><Sym name='ranked' /><b>Ranked</b><b className='k-big'><Seconds since={since} /></b></header>
      {!caught && <footer><Slab sound='back' onClick={onCancel}>Cancel</Slab></footer>}
    </Panel>
  );
}
