// Before a trade. The mouse is caught, so nothing here is a slab: keys only.
// Near: somebody is in reach and looked at.
// Asked: somebody would like to trade with you; at the right edge, gone after a while.
import type { CSSProperties, ReactNode } from 'react';
import type { HubAskKind } from '../../game/hub/protocol';
import type { ReplayStar } from '../../game/types';
import { Cap, Sym } from '../../kit';
import type { PadSign } from '../../pad/now';
import { CardArt, Pins, Plate } from '../../ui/player-plate';
import type { RobotLook } from '../look';
import { usePicture } from '../pictures';
import './meet.css';

const Card = ({ star, children }: { star: ReplayStar; children?: ReactNode }) => (
  <div className='pm-card'>
    <div className='pm-art'><CardArt card={star.card} color={star.color} around='card' /><Pins card={star.card} /></div>
    {children}
    <Plate star={star} />
  </div>
);

// What you can do with them, one key each, side by side.
export type NearDo = { word: string; code: string; pad: PadSign };
export function Near({ star, does, waiting }: { star: ReplayStar; does: readonly NearDo[]; waiting?: HubAskKind }) {
  return (
    <div className='k pm is-near' role='group' aria-label={star.card.name}>
      <Card star={star} />
      <p className='pm-do'>
        {waiting ? <><Sym name={waiting === 'battle' ? 'duel' : 'trades'} /><b>Asked</b></> : does.map((d) => <span key={d.word}><Cap pad={d.pad} code={d.code}>{d.code.replace(/^(Key|Digit)/, '')}</Cap><b>{d.word}</b></span>)}
      </p>
    </div>
  );
}

export function Asked({ star, look, ms, friend, kind = 'trade' }: { star: ReplayStar; look: RobotLook; ms: number; friend?: boolean; kind?: HubAskKind }) {
  const bust = usePicture({ kind: 'robot', look, taunt: 'emote.wave', at: 0.9, turn: -0.35 });
  return (
    <div className='k pm is-asked' role='alert' aria-label={`${star.card.name} would like ${kind === 'battle' ? 'a case battle' : 'to trade'}`} style={{ '--ms': `${ms}ms` } as CSSProperties}>
      <Card star={star}>{bust && <span className='pm-who'><img src={bust.src} alt='' draggable={false} /></span>}</Card>
      <p className='pm-do'><Sym name={kind === 'battle' ? 'duel' : friend ? 'people' : 'trades'} /><b>{kind === 'battle' ? 'Battle?' : 'Trade?'}</b><span><Cap>1</Cap><Sym name='check' className='is-yes' /></span><span><Cap>2</Cap><Sym name='close' className='is-no' /></span></p>
      <i className='pm-run k-run' />
    </div>
  );
}

// What somebody says, over their robot.
export const Bubble = ({ children, ok }: { children: ReactNode; ok?: boolean }) => <span className={`k pm-says ${ok ? 'is-ok' : ''}`} role='status'>{children}</span>;
