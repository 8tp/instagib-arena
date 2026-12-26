// Ranked: somebody is found. Ten seconds to press Ready, and one map each may
// ban. Over the menu it fills the screen; over a match (`small`) it is a
// panel at the right edge, played with the keys, so the mouse stays caught.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useModalStack } from '../deck-core';
import type { AimKind } from '../game/aim-kind';
import { Cap, Head, keepIn, Slab, Sym } from '../kit';
import { NameBadges } from '../ui/badges';
import { lookColor, type RobotLook } from './look';
import { usePicture } from './pictures';
import { WORTH } from './worth';
import './match/theme.css';
import './found.css';

export type Duelist = { name: string; look: RobotLook; rating: number | null | undefined; ready: boolean; aim?: AimKind }; // rating null: still placing, undefined: not known yet
export type FoundMap = { id: string; name: string; picture: string };
export type FoundProps = {
  you: Duelist;
  them: Duelist;
  maps: readonly FoundMap[]; // keys 1 to 4, in this order
  strike: string | null;
  endsAt: number; // Date.now() clock
  counts: 1 | 0.5 | 0.25 | 0; // the same two again count less and less
  placement?: { n: number; of: number };
  going?: string | null; // both are ready: this map it is, for a moment before it starts
  small?: boolean;
  onReady: () => void;
  onStrike: (map: string) => void;
  onCancel: () => void;
};

const nf = new Intl.NumberFormat('en');

function Who({ d, side }: { d: Duelist; side: 'you' | 'them' }) {
  const pic = usePicture({ kind: 'robot', look: d.look, turn: side === 'you' ? 1.1 : -0.5 });
  return (
    <div className={`fd-who is-${side} ${d.ready ? 'is-ready' : ''}`}>
      <span className='fd-robot'>{pic ? <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 150}%` }} /> : <Head color={lookColor(d.look)} />}</span>
      <b className='k-x'>{d.name} <NameBadges aim={d.aim} /></b>
      <span className='fd-rating k-x'>{d.ready ? <><Sym name='check' />Ready</> : d.rating === null ? 'Placement' : d.rating !== undefined && nf.format(d.rating)}</span>
    </div>
  );
}

// The page below doesn't hear Esc meanwhile, and news waits.
function OnTop() {
  useModalStack(true);
  return null;
}

export function RankedFound({ you, them, maps, strike, endsAt, counts, placement, going = null, small = false, onReady, onStrike, onCancel }: FoundProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const [ms] = useState(() => Math.max(0, endsAt - Date.now()));
  const root = useRef<HTMLDivElement>(null);
  const no = useRef(onCancel);
  useEffect(() => { no.current = onCancel; });
  useEffect(() => {
    if (small) return;
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>('.fd-go')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        if (!root.current?.querySelector('.fd-go:disabled')) no.current();
      } else if (root.current) keepIn(e, root.current);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [small]);

  const about = placement ? `Placement ${placement.n} of ${placement.of}` : WORTH[counts];
  const seconds: ReactNode = !going && <b className='k-big' role='timer' aria-label={`${left} seconds`}>{left}</b>;
  return (
    <div ref={root} className={`k fd ${small ? 'is-match is-small' : 'is-full'}`} role={small ? 'group' : 'dialog'} aria-modal={!small || undefined} aria-label={`Ranked, ${them.name}`} style={{ '--ms': `${ms}ms` } as CSSProperties}>
      {!small && <OnTop />}
      {small ? (
        <header><Sym name='ranked' /><b>{them.name} <NameBadges aim={them.aim} /></b><span>{them.rating === null ? 'Placement' : them.rating !== undefined && nf.format(them.rating)}</span>{seconds}</header>
      ) : (
        <>
          <header><h1 className='k-big k-x'>Match found</h1>{!going && <span className='fd-left k-x'>{seconds} {left === 1 ? 'second' : 'seconds'}</span>}</header>
          <Who d={you} side='you' />
          <Who d={them} side='them' />
        </>
      )}
      <div className='fd-maps' role='group' aria-label='Ban one map'>
        <p className='k-x'>{going ? 'Both ready' : 'Ban one map'}</p>
        <ol>
          {maps.map((m, i) => (
            <li key={m.id}>{/* Enter stays Ready after a click here */}
              <Slab small className={`fd-map ${going ? (going === m.id ? 'is-next' : 'is-off') : strike === m.id ? 'is-struck' : ''}`} aria-pressed={strike === m.id} data-does='Ban' disabled={!!going} onClick={() => { onStrike(m.id); if (!small) root.current?.querySelector<HTMLElement>('.fd-go')?.focus({ preventScroll: true }); }}>
                <img src={m.picture} alt='' draggable={false} />
                {!going && strike === m.id && <Sym name='close' className='fd-x' />}
                <span>{m.name}</span>{!going && <Cap>{i + 1}</Cap>}
              </Slab>
            </li>
          ))}
        </ol>
      </div>
      <footer>
        {about && <p className='k-x'>{about}</p>}
        <Slab tone={you.ready ? 'plum' : 'yellow'} className='fd-go' sound='go' disabled={you.ready} onClick={onReady}>
          {going ? maps.find((m) => m.id === going)?.name : you.ready ? `Waiting for ${them.name}` : <>Ready <Cap>Enter</Cap></>}
        </Slab>
        {!small && !you.ready && <Slab sound='back' onClick={onCancel}>Cancel</Slab>}
      </footer>
      {!going && <i className='fd-run k-run' />}
    </div>
  );
}
