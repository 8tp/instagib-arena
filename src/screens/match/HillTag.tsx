// King of the Hill, on both sides of the clock: whose it is (nothing while it is
// nobody's) and how long it stays where it is. The line under the name is the
// line on the floor: one color, or two while they fight over it.
// HillPointer is the chip that says which way it is while you can't see it, with
// the same line. HillHint is for whoever has never stood on one.
import { memo, type CSSProperties } from 'react';
import { Sym } from '../../kit';
import { hillPointer } from '../../game/hill/pointer';
import './hill.css';

export type HillTagData = {
  holder: string | null; // "You", a name, a team
  color: string; // of the line, as on the floor
  rival: string; // the other half of it; the same color unless contested
  contested: boolean;
  seconds: number;
};

export const HillTag = memo(function HillTag({ holder, color, rival, contested, seconds }: HillTagData) {
  const word = contested ? 'Contested' : holder;
  return (
    <>
      {word && (
        <div className='o-hill is-who' role='status' style={{ '--a': color, '--b': rival } as CSSProperties}>
          <span>{word}</span>
          <i />
        </div>
      )}
      <div className={`o-hill is-time ${seconds <= 10 ? 'is-last' : ''}`} role='timer' aria-label={`Hill moves in ${seconds}`}><Sym name='hill' />{seconds}</div>
    </>
  );
});

const hold = (el: HTMLDivElement | null) => { hillPointer.el = el; };
export const HillPointer = memo(function HillPointer({ color, rival }: { color: string; rival: string }) {
  return (
    <div ref={hold} className='o-way' data-on='0' aria-hidden='true' style={{ '--a': color, '--b': rival } as CSSProperties}>
      <Sym name='hill' />
      <svg viewBox='0 0 24 24'><path d='M12 1.500 21 21l-9-5.200L3 21z' /></svg>
      <b />
      <i />
    </div>
  );
});

export const HillHint = () => <div className='o-hint' role='status'><Sym name='hill' />Stand on the hill</div>;
