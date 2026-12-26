// The show of your own case battle, over the lot: the sums over both your heads, what came
// out, how many rounds, and who takes it all. The cases, the reels and the things themselves
// are in the room, and so are their sounds (src/game/hub/battle-show.ts); both go by the same clock.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { beatAt, knownAt, cuesOf, type Beat, type Cue } from '../../game/hub/battle-beats';
import type { BattleChecked } from '../../game/hub/battle-check';
import { reelsOf } from '../../game/hub/battle-reel';
import type { Fight, HubBattle } from '../../game/hub/battle-talk';
import { TIER_META } from '../../game/items/types';
import { prepareCaseSounds, sound } from '../../juice/sound';
import { Ask, focusIn, kitSfx, Slab, Sym } from '../../kit';
import { LIP } from '../locker-data';
import { freshHands } from './fresh-hands';
import { Stand, type Who } from './Stand';
import type { plazaSpots } from './spots';
import { goodOf } from './things';
import './trade.css';
import './meet.css';
import './battle.css';

const LATE = 400; // ms: later than this a sound says nothing any more
const STAYS = 7_500; // ms after the last round is known: long enough to see what you got

function play({ what }: Pick<Cue, 'what'>, { won }: Fight): void {
  if (what === 'call') sound(won === 'you' ? 'youWon' : 'stamp');
  else if (what === 'arrive' && won !== 'both') sound('coinIn', 2);
}

// When a reel has stopped and its thing is out: the two of a round, a moment apart.
const outAt = (fight: Fight, round: number, s: 'you' | 'they'): number =>
  knownAt(fight.startAt, round) + reelsOf(fight.battle, round)[(s === 'you') === fight.first ? 'a' : 'b'].out;

// Where the show is. Renders when something happens, not in between.
function useBeat(talk: HubBattle, fight: Fight, jump: number): Beat {
  const [, tick] = useState(0);
  useEffect(() => {
    const outs = fight.rounds.flatMap((_, round) => (['you', 'they'] as const).map((s) => ({ at: outAt(fight, round, s), what: 'known' as const, round })));
    const cues = [...cuesOf(fight.startAt, fight.rounds.length), ...outs].sort((a, b) => a.at - b.at);
    let t = 0;
    const next = () => {
      const now = talk.time();
      while (cues.length && cues[0].at <= now) {
        const cue = cues.shift()!;
        if (now - cue.at < LATE) play(cue, fight);
      }
      tick((n) => n + 1);
      if (cues.length) t = window.setTimeout(next, cues[0].at - now + 4);
    };
    next();
    return () => window.clearTimeout(t);
  }, [talk, fight, jump]);
  return beatAt(fight.startAt, fight.rounds.length, talk.time());
}

const NO: BattleChecked = { terms: false, hash: false, yours: false, rounds: false };
function Fair({ fight, onClose }: { fight: Fight; onClose: () => void }) {
  const [is, setIs] = useState<BattleChecked | null>(null);
  useEffect(() => {
    void import('../../game/hub/battle-check').then(({ checkBattle }) => (fight.agreed ? checkBattle(fight, fight.agreed) : NO)).then(setIs, () => setIs(NO));
  }, [fight]);
  const line = (ok: boolean | undefined, words: string) => <li className={ok === undefined ? '' : ok ? 'is-ok' : 'is-off'}><Sym name={ok === undefined ? 'watch' : ok ? 'check' : 'close'} />{words}</li>;
  return (
    <Ask title='Worked out again' onClose={onClose} actions={<Slab tone='yellow' data-first sound='back' onClick={onClose}>Close</Slab>}>
      <ul className='bs-checks' aria-live='polite'>
        {line(is?.terms, 'The battle you agreed to')}
        {line(is?.hash, 'The number promised before that')}
        {line(is?.yours, 'Your own number is in it')}
        {line(is?.rounds, 'Every case follows from the numbers')}
      </ul>
    </Ask>
  );
}

export function Show({ talk, who, them, Over }: { talk: HubBattle; who: Who; them: Who; Over: (p: { of: keyof typeof plazaSpots; children: ReactNode }) => ReactNode }) {
  const now = useSyncExternalStore(talk.watch, talk.get);
  const fight = now.fight!;
  const { rounds, won } = fight;
  const beat = useBeat(talk, fight, now.jump);
  const [fair, setFair] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const { called } = beat;
  const sums = useMemo(() => {
    const of = (s: 'you' | 'they') => rounds.slice(0, beat.counted).reduce((n, r) => n + r[s].value, 0);
    return { you: of('you'), they: of('they') };
  }, [rounds, beat.counted]);
  const yours = won === 'they' ? [] : rounds.flatMap((r) => (won === 'you' ? [r.you, r.they] : [r.you]));

  const end = won === 'you' ? 'You win' : won === 'they' ? `${fight.with.name} wins` : 'Equal';

  const last = useRef(called);
  const checks = useRef(fair);
  useEffect(() => { last.current = called; checks.current = fair; });
  const further = () => {
    if (!last.current) return talk.skip();
    talk.leave();
  };
  const press = useRef(further);
  useEffect(() => { press.current = further; });
  useLayoutEffect(() => freshHands(), []);
  useEffect(() => prepareCaseSounds(), []);
  useEffect(() => focusIn(page.current), [called]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat || checks.current) return;
      e.preventDefault();
      kitSfx.back();
      press.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // It closes by itself, but not while you check it.
  useEffect(() => {
    if (fair) return;
    const ms = knownAt(fight.startAt, rounds.length - 1) + STAYS - talk.time();
    const t = window.setTimeout(() => talk.leave(), Math.max(1_500, ms));
    return () => window.clearTimeout(t);
  }, [talk, fight, rounds, now.jump, fair]);

  return (
    <div ref={page} className={`k bs ${called ? `is-${won === 'you' ? 'won' : won === 'they' ? 'lost' : 'even'}` : ''}`} role='dialog' aria-label={`Case battle with ${fight.with.name}`}>
      {(['you', 'they'] as const).map((s) => (
        <Over key={s} of={s}>{sums[s] > 0 && <span key={sums[s]} className={`bs-sum ${sums[s] > sums[s === 'you' ? 'they' : 'you'] ? 'is-ahead' : ''}`}>{sums[s].toLocaleString('en-US')}</span>}</Over>
      ))}
      {(['you', 'they'] as const).map((s) => {
        const d = !called && talk.time() >= outAt(fight, beat.round, s) ? rounds[beat.round][s] : null;
        const good = d && goodOf(d.item);
        return (
          <Over key={s} of={`${s}Case`}>
            {good && <p key={beat.round} className='bs-drop' style={{ '--lip': LIP[good.t.tier] ?? TIER_META[good.t.tier].color } as CSSProperties}><b>{d.value.toLocaleString('en-US')}</b>{good.t.name}</p>}
          </Over>
        );
      })}
      {called ? <h2 className='k-big' role='status' style={{ '--n': end.length } as CSSProperties}>{end}</h2> : (
        <ol className='bs-pips' aria-label={`Round ${beat.round + 1} of ${rounds.length}`}>
          {rounds.map((_, i) => <li key={i} className={i < beat.known ? 'is-done' : i === beat.round ? 'is-on' : ''}><Sym name='crate' /></li>)}
        </ol>
      )}
      {called && yours.length > 0 && (
        <div className={`pd-got ${yours.length > 6 ? 'is-ten' : ''}`}>
          <p><Sym name='locker' />{won === 'you' ? 'All yours' : 'Yours'}</p>
          {yours.map((d) => <Stand key={d.item.uid} good={goodOf(d.item)} who={who} />)}
        </div>
      )}
      <footer className='bs-acts'>
        {called && <Slab small sym='search' onClick={() => setFair(true)}>Check</Slab>}
        <Slab data-first data-pad='out' tone={called ? 'yellow' : 'plum'} sym={called ? undefined : 'after'} sound='back' onClick={() => press.current()}>{called ? 'Close' : 'Skip'}</Slab>
      </footer>
      {fair && <Fair fight={fight} onClose={() => setFair(false)} />}
      <span className='pz-hide'>{them.name}</span>
    </div>
  );
}
