import type { CSSProperties, ReactNode } from 'react';
import { Slab } from './Slab';
import { Sym } from './symbols';

const nf = new Intl.NumberFormat('en');

// Coins: always the number and the coin, never the word. `value` is set from
// outside, so whoever animates it only changes the number it is given. What you
// gained has a plus and the coin after it.
export function Coins({ value, gain, short, anchor }: { value: number; gain?: boolean; short?: boolean; anchor?: string }) {
  const coin = <img src='/ui/coin.svg' alt='' draggable={false} />;
  return (
    <span className={`k-coins ${gain ? 'is-gain' : ''} ${short ? 'is-short' : ''}`} data-anchor={anchor} aria-label={`${gain ? 'plus ' : ''}${value} coins`}>
      {!gain && coin}
      <span aria-hidden='true'>{gain ? '+' : ''}{nf.format(Math.round(value))}</span>
      {gain && coin}
    </span>
  );
}

// 0..1, set from outside.
export function Bar({ at, anchor, label, className = '' }: { at: number; anchor?: string; label?: string; className?: string }) {
  const v = Math.max(0, Math.min(1, at));
  return (
    <span className={`k-bar ${className}`} data-anchor={anchor} role='progressbar' aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <b style={{ transform: `scaleX(${v})` }} />
    </span>
  );
}

export function Level({ level, at }: { level: number; at: number }) {
  return (
    <span className='k-level' data-anchor='level'>
      <span>Level {level}</span>
      <Bar at={at} anchor='xp' label={`Level ${level}`} />
    </span>
  );
}

// Something waits behind this button: how many, on its corner.
export function Ready({ n }: { n: number }) {
  return n > 0 ? <span className='k-ready' data-anchor='ready' aria-label={`${n} ready`}>{n}</span> : null;
}

// Level and coins, the same everywhere they show. With `onLevel` the level is a
// button like the others.
export function Status({ level, at, coins, onLevel, ready = 0, children }: { level: number; at: number; coins: number; onLevel?: () => void; ready?: number; children?: ReactNode }) {
  return (
    <div className='k-status k-x'>
      {onLevel ? <Slab small className='k-level-go' data-to='progress' onClick={onLevel}><Level level={level} at={at} /><Ready n={ready} /></Slab> : <Level level={level} at={at} />}
      <Coins value={coins} anchor='coins' />
      {children}
    </div>
  );
}

// The case meter: matches until the next free case.
export function Pips({ have, of, label }: { have: number; of: number; label?: string }) {
  return (
    <span className='k-pips' data-anchor='pips' role='img' aria-label={label ?? `${have} of ${of}`}>
      {Array.from({ length: of }, (_, i) => <span key={i} className={i < have ? 'on' : ''}><Sym name='crate' /></span>)}
    </span>
  );
}

// A robot's head. Flat in the player's color until (or unless) there is a picture.
export function Head({ color, src, className = '', style }: { color: string; src?: string | null; className?: string; style?: CSSProperties }) {
  return (
    <span className={`k-head ${className}`} style={style} aria-hidden='true'>
      {src ? <img src={src} alt='' draggable={false} decoding='async' /> : (
        <svg viewBox='0 0 104 96'>
          <path fill={color} d='M6 84 0 48Q2 2 52 0q50 2 52 48l-6 36q-2 12-16 12H22Q8 96 6 84z' />
          <rect x='6' y='36' width='92' height='32' rx='10' fill='#241630' />
        </svg>
      )}
    </span>
  );
}
