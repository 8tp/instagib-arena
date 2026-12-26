// The vote for the next map. Heads of those who voted stand on the map they
// want; yours stands first and hops over when you change your mind.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Slab, Sym } from '../kit';
import type { RobotLook } from './look';
import { Hops } from '../juice/menu/hops';
import { crown } from '../juice/menu/winner';
import { MODES, type ModeId } from './match/modes';
import { usePicture } from './pictures';
import './vote.css';

export type VoteMap = {
  id: string;
  name: string;
  picture: string;
  mode?: ModeId; // only when the maps come with different modes
  votes: number;
  voters: { id: string; look: RobotLook }[]; // the others who can be shown
};

function Voter({ look, at, who, me }: { look: RobotLook; at: number; who: string; me?: boolean }) {
  const pic = usePicture({ kind: 'head', look });
  return (
    <span className={`v-head ${me ? 'is-me' : ''}`} data-who={who} style={{ '--at': at } as CSSProperties}>
      {pic && <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 100}%` }} />}
    </span>
  );
}

export function Vote({ maps, you, mine, endsAt, winner, onVote }: {
  maps: readonly VoteMap[];
  you: RobotLook;
  mine: string | null;
  endsAt: number; // Date.now() clock: end of the vote, or start of the match once there is a winner
  winner?: string;
  onVote: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));

  // Heads hop to the map they change to.
  const box = useRef<HTMLDivElement>(null);
  const hops = useRef(new Hops());
  useLayoutEffect(() => { if (!winner) hops.current.look(box.current); }, [maps, mine, winner]);
  // The winner takes the middle.
  useLayoutEffect(() => (winner ? crown(box.current?.parentElement ?? null, box.current?.querySelector('.is-next') ?? null) : undefined), [winner]);

  return (
    <div className='v-page' role='group' aria-label='Next map'>
      <header>
        <h1 className='k-big k-x'>Next map</h1>
        <div className='k-x v-left' role='timer' aria-label={`${left} seconds`}><b className='k-big'>{left}</b> {left === 1 ? 'second' : 'seconds'}</div>
      </header>
      <div className='v-maps' ref={box}>
        {maps.map((m) => {
          const on = m.id === mine;
          const heads = m.voters.length + (on ? 1 : 0);
          // Room for five; more stand closer together.
          const step = Math.min(82, (434 - 100) / Math.max(1, heads - 1));
          const first = on ? 1 : 0;
          return (
            <div key={m.id} className={`v-map ${winner ? (winner === m.id ? 'is-next' : 'is-out') : ''}`} style={{ '--step': `calc(${step.toFixed(1)} * var(--u))` } as CSSProperties}>
              <span className='v-heads' aria-hidden='true'>
                {on && <Voter key='me' who='me' look={you} at={0} me />}
                {m.voters.map((v, i) => <Voter key={v.id} who={v.id} look={v.look} at={i + first} />)}
              </span>
              <Slab tone={on ? 'you' : 'plum'} aria-pressed={on} disabled={!!winner} className='v-slab' data-does='Vote' sound={on ? 'none' : 'press'} onClick={() => !on && onVote(m.id)} aria-label={`${m.name}${m.mode ? `, ${MODES[m.mode][1]}` : ''}, ${m.votes} ${m.votes === 1 ? 'vote' : 'votes'}`}>
                <img src={m.picture} alt='' draggable={false} />
                <span className='v-name'>{m.name}</span>
                {m.mode && <span className='v-mode'><Sym name={MODES[m.mode][0]} />{MODES[m.mode][1]}</span>}
                <span className='v-votes k-big'>{m.votes > 0 ? m.votes : ''}</span>
              </Slab>
            </div>
          );
        })}
      </div>
    </div>
  );
}
