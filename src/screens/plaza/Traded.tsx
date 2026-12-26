// It is done: both robots shake hands (the 3D loop does that), what was traded flies
// over between them, and what is yours now stands below for a moment.
import type { CSSProperties } from 'react';
import type { Half } from '../../game/hub/talk';
import { Coins, Sym } from '../../kit';
import { Heap, Stand, ThingPic, type Who } from './Stand';
import { goodOf } from './things';
import './trade.css';
import './meet.css';

const TIME = 1100; // yours go over the heads, theirs under the hands
export type Spot = { x: number; y: number }; // on the screen, 0..1

export function Traded({ gave, got, who, from, to }: { gave: Half; got: Half; who: Who; from: Spot; to: Spot }) {
  const flights = [gave, got].flatMap((half, s) => {
    const things = [...half.items.map((i) => ({ key: i.uid, pic: <ThingPic t={goodOf(i).t} {...who} /> })), ...(half.coins ? [{ key: `coins${s}`, pic: <Heap coins={half.coins} /> }] : [])];
    const [a, b] = s ? [to, from] : [from, to];
    return things.map((f, i) => ({ ...f, a, far: b.x - a.x, wait: i * 230 + s * 115, high: s ? -5 - i * 3 : 26 + i * 2, turn: (s ? -1 : 1) * 24 }));
  });
  return (
    <div className='k pd' role='status' aria-label='Traded'>
      <h2 className='k-big'>Traded</h2>
      {flights.map((f) => (
        <span key={f.key} className='pd-fly' style={{ '--x0': f.a.x, '--y0': f.a.y, '--far': f.far, '--high': f.high, '--turn': `${f.turn}deg`, '--t': `${TIME}ms`, '--wait': `${f.wait}ms` } as CSSProperties}><span>{f.pic}</span></span>
      ))}
      {(got.items.length > 0 || got.coins > 0) && (
        <div className='pd-got'>
          <p><Sym name='locker' />Yours now</p>
          {got.items.map((i) => <Stand key={i.uid} good={goodOf(i)} who={who} />)}
          {got.coins > 0 && <span className='pz-thing'><span className='pz-pic'><Heap coins={got.coins} /></span><span className='pz-face'><Coins value={got.coins} gain /></span></span>}
        </div>
      )}
    </div>
  );
}
