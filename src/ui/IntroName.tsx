// The name at the end of an intro: it comes down on the picture like a stamp.
import type { CSSProperties } from 'react';
import './intro-name.css';

export function IntroName({ name, side }: { name: string; side: 'left' | 'right' }) {
  const long = Math.max(5, [...name].length);
  return (
    <div className='in' data-side={side} style={{ '--n': long } as CSSProperties}>
      <span className='in-of'>Play of the game</span>
      <span className='in-name'>{name}</span>
    </div>
  );
}
