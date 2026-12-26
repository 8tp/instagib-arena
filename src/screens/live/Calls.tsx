// What can come up over anything, the menu, a match, training or watching:
// an opponent for ranked, a friend who asks for a duel, and the wait for either.
// Whoever has the mouse caught gets a panel at the edge: nothing takes the focus
// or a click, the keys are use-ranked.ts's.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Settings } from '../../app-types';
import { toast } from '../../deck-core';
import type { DuelWhy } from '../../game/friend-duel';
import { rankedLine, type RankedNow } from '../../game/ranked-line';
import { isCaught, onPad, padNow } from '../../pad/now';
import type { RankedProfile } from '../../panels/shared';
import { mapStill } from '../../ui/map-stills';
import { pressReady, useFriendDuel, useRanked } from '../../use-ranked';
import { DuelAsked, DuelWaiting, Looking } from '../Called';
import { RankedFound } from '../RankedFound';
import { get } from './ask';
import { mapName } from './map-names';
import { robotOf } from './you';

const RANKED: Record<NonNullable<RankedNow['why']>, string> = { account: 'Sign in to play ranked', 'in-match': 'You are already in a match', 'not-ready': 'You weren’t ready' };
// 'late' is also a friend who appears offline: it says no more than this.
const DUEL: Record<DuelWhy, string> = { no: 'Not now', late: 'No answer', gone: 'The duel is off', often: 'Slow down' };

const heard = (fn: () => void) => {
  document.addEventListener('pointerlockchange', fn);
  const off = onPad(fn);
  return () => {
    off();
    document.removeEventListener('pointerlockchange', fn);
  };
};

// Says it when it is new, not again when this comes back.
function useSaid(what: string | null): void {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (what && what !== last.current) toast(what, { tone: 'warn', sound: 'none' });
    last.current = what;
  }, [what]);
}

export default function Calls({ settings, name, playing }: { settings: Settings; name: string; playing: boolean }) {
  const { searching, found, going, off, why } = useRanked();
  const { waiting, asked, why: no } = useFriendDuel();
  const caught = useSyncExternalStore(heard, isCaught);
  const you = useMemo(() => robotOf(name, settings.looks), [name, settings.looks]);

  // Your rating, for beside theirs. Asked when the search begins.
  const looking = !!searching;
  const [mine, setMine] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!looking) return;
    let here = true;
    void get<{ me?: RankedProfile | null }>('/api/ranked/leaderboard').then((r) => { if (here && r) setMine(r.me && !r.me.provisional ? r.me.rating : null); });
    return () => { here = false; };
  }, [looking]);

  // How it comes up it stays, whatever the mouse does meanwhile.
  const [at, setAt] = useState<{ id: string; small: boolean; who: string } | null>(null);
  if (found && at?.id !== found.id) setAt({ id: found.id, small: isCaught(), who: found.opponent.name });
  useSaid(off === 'they' ? `${at?.who ?? 'They'} wasn’t ready` : null);
  useSaid(why && RANKED[why]);
  useSaid(no && DUEL[no]);

  const ask = asked[0];
  const [first, setFirst] = useState<{ id: string; ms: number } | null>(null); // the bar runs from when it came up
  if (ask && first?.id !== ask.id) setFirst({ id: ask.id, ms: Math.max(0, ask.endsAt - Date.now()) });

  if (found) {
    const { opponent, maps, strike, endsAt, counts, placement } = found;
    return (
      <RankedFound
        key={found.id} small={at?.small} endsAt={endsAt} counts={counts} placement={placement} strike={strike} going={going?.mapId}
        you={{ name, look: you, rating: placement ? null : mine, ready: found.you, aim: padNow.on ? 'pad' : 'keys' }}
        them={{ name: opponent.name, look: robotOf(opponent.name, opponent.looks), rating: opponent.rating, ready: found.they, aim: opponent.aim }}
        maps={maps.map((id) => ({ id, name: mapName(id), picture: mapStill(id, 'card') ?? '' }))}
        onReady={pressReady} onStrike={(id) => rankedLine.strike(id)} onCancel={() => rankedLine.cancel()}
      />
    );
  }
  if (ask) return <DuelAsked key={ask.id} name={ask.name} endsAt={ask.endsAt} ms={first?.ms ?? 0} over={playing} caught={caught} onYes={() => rankedLine.duel.reply(ask.id, true)} onNo={() => rankedLine.duel.reply(ask.id, false)} />;
  if (waiting) return <DuelWaiting key={waiting.id} name={waiting.name} endsAt={waiting.endsAt} over={playing} caught={caught} onCancel={() => rankedLine.duel.cancel()} />;
  if (searching && playing) return <Looking since={searching.since} caught={caught} onCancel={() => rankedLine.cancel()} />;
  return null;
}
