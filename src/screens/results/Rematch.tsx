// Ranked: the same two once more, for a quarter of a minute. A yellow button
// like the vote's, and the maps to ban over it.
import { Seconds, Slab, Sym } from '../../kit';
import type { FoundMap } from '../RankedFound';

export type Rematch = {
  name: string; // of the other one
  maps: readonly FoundMap[];
  strike: string | null;
  you: boolean;
  they: boolean;
  off: 'you' | 'they' | null; // it isn't happening
  endsAt: number;
  worth: string; // "Half rating today", or nothing: stands under the rating
  going: string | null; // both want it: this map
  onReady: () => void;
  onStrike: (map: string) => void;
};

export function RematchGo({ r }: { r: Rematch }) {
  const map = r.going && r.maps.find((m) => m.id === r.going)?.name;
  const say = r.off ? 'No rematch' : map || (r.you ? 'Waiting' : 'Rematch');
  return (
    <div className='r-re'>
      {!r.off && (
        <div className='r-ban' role='group' aria-label='Ban one map'>
          <p className='k-x'><b>{r.going ? 'Both ready' : r.they ? <><Sym name='check' />{r.name} wants a rematch</> : 'Ban one map'}</b></p>
          {r.maps.map((m) => (
            <Slab key={m.id} small className={r.going ? (r.going === m.id ? 'is-next' : 'is-off') : r.strike === m.id ? 'is-struck' : ''} aria-pressed={r.strike === m.id} disabled={!!r.going} onClick={() => r.onStrike(m.id)}>
              <img src={m.picture} alt='' draggable={false} />{!r.going && r.strike === m.id && <Sym name='close' />}<span>{m.name}</span>
            </Slab>
          ))}
        </div>
      )}
      <Slab tone={r.off || r.you ? 'plum' : 'yellow'} className='r-vote is-again' data-first={r.off || r.you ? undefined : ''} sound='go' disabled={!!r.off || r.you} onClick={r.onReady} anchor='rematch'>
        <span className='k-big r-word'>{say}</span>
        {!r.off && !r.going && <span className='k-big r-secs'><Seconds until={r.endsAt} /></span>}
      </Slab>
    </div>
  );
}
