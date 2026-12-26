// Between the menu and a match: the map, how far it is, and one tip. When and
// how long it shows is decided outside (ui/LoadingScreen.tsx has the timing).
import type { ReactNode } from 'react';
import { Bar, bigWord, Sym } from '../kit';
import { MODES, type ModeId } from './match/modes';
import './loading.css';

export function Loading({ map, mode, goal, at, tip, going }: {
  map: { name: string; picture: string | null };
  mode?: ModeId; // left out: not known yet
  goal?: number | null;
  at: number;
  tip?: ReactNode; // or the keys, for somebody new
  going?: boolean; // done: it fades
}) {
  return (
    <div className={`g-page ${going ? 'is-going' : ''}`} role='status' aria-label={`Loading ${map.name}`}>
      {map.picture && <img src={map.picture} alt='' draggable={false} />}
      <div className='k-x'>
        <h1 className={`k-big ${bigWord(map.name)}`}>{map.name}</h1>
        <p>{mode && <><Sym name={MODES[mode][0]} />{MODES[mode][1]}{goal ? `, first to ${goal}` : ''}</>}</p>
        <Bar at={at} label='Loading' />
        {typeof tip === 'string' ? <p className='g-tip' key={tip}>{tip}</p> : tip}
      </div>
    </div>
  );
}
