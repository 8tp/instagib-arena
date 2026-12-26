// The weekly challenge: its name and Play with the best three on it, and everybody's
// best run. What a medal takes stands in the list between the players.
import type { ReactNode } from 'react';
import type { Medal } from '../game/training/hud';
import { Coins, Page, Slab } from '../kit';
import { MedalDot } from '../ui/training/MedalDot';
import { Ladder, Nothing, type LadderHead, type LadderRow } from './Ladder';
import type { RobotLook } from './look';
import { Podium } from './Podium';
import { Privacy } from './SignIn';
import { MEDAL_WORDS } from './weekly-words';
import './weekly.css';

export type WeeklyRun = {
  id: string; name: string; label?: ReactNode; look?: RobotLook | null; me?: boolean; place: number;
  score: string;
  kills?: number; // "First to 20" only
};
// A line in the list that is nobody: what a medal takes, or (medal 0) what you did when
// this challenge was last on. coins: still to earn. after: under this many players.
export type WeeklyMark = { medal: Medal; score: string; coins: number; after: number };
export type WeeklyShown = {
  name: string; how: string; counts: string; picture: string | null;
  when: string; // "2 days left", or the days of a week that is over
  over: boolean;
};

export function Weekly({ what, runs, marks = [], mine, guest, stranger, onPlay, onSignUp, onOlder, onBack, onRetry }: {
  what: WeeklyShown;
  runs: readonly WeeklyRun[] | 'loading' | 'away';
  marks?: readonly WeeklyMark[]; // the hardest first
  mine?: WeeklyRun | null; // you, further down than the list goes, or a guest
  guest?: { coins: number } | null; // your run counts once you sign up
  stranger?: boolean; // the server has nothing of you yet
  onPlay: () => void; onSignUp: () => void; onOlder?: () => void; onBack: () => void; onRetry: () => void;
}) {
  const race = typeof runs !== 'string' && runs.some((r) => r.kills !== undefined);
  const heads: LadderHead[] = [{ label: what.counts, wide: 130, small: 78 }, ...(race ? [{ label: 'Kills', wide: 84, small: 0 }] : [])];
  const row = (r: WeeklyRun): LadderRow => ({ ...r, cells: race ? [r.score, r.kills] : [r.score] });
  const list = typeof runs === 'string' ? [] : runs;
  const line = (id: string, label: ReactNode, score: string): LadderRow => ({ id, place: 0, name: '', mark: true, label, cells: [score] });
  const rows: LadderRow[] = [];
  for (let i = 0; i <= list.length; i++) {
    for (const m of marks) if (m.after === i) rows.push(line(`medal${m.medal}`, m.medal ? <><MedalDot of={m.medal} on />{MEDAL_WORDS[m.medal]}{m.coins > 0 && <Coins value={m.coins} gain />}</> : 'You, last time', m.score));
    if (i < list.length) rows.push(row(list[i]));
  }
  const top = list.filter((r) => r.score !== '–').slice(0, 3).map((r) => ({ name: r.name, big: r.score, look: r.look ?? null }));
  return (
    <Page title='Weekly challenge' onBack={onBack} className={`p-page p-weekly ${stranger ? 'is-stranger' : ''}`}
      right={<div className='w-when'><span className='k-x'>{what.when}</span>{onOlder && <Slab small onClick={onOlder}>{what.over ? 'Week before' : 'Last week'}</Slab>}</div>}>
      {what.over ? (
        <>
          <div className='p-rating w-name'><h2 className='k-big k-x'>{what.name}</h2><p className='k-x'>{what.how}</p></div>
          <Podium top={top} className='p-podium-floor' />
        </>
      ) : (
        <Slab tone='yellow' className='p-go has-map' sound='go' onClick={onPlay} aria-label={`Play ${what.name}. ${what.how}`} object={<Podium top={top} />}>
          <span className='p-word'>Play</span>
          {what.picture && <img src={what.picture} alt='' draggable={false} />}
          <span className='p-foot w-foot'><b>{what.name}</b>{what.how}</span>
        </Slab>
      )}
      {stranger && !what.over && <Privacy />}
      <div className='p-main'>
        {typeof runs === 'string' ? <Nothing state={runs} onRetry={onRetry} />
          : <Ladder label='Weekly challenge' heads={heads} rows={rows} act={guest ? 184 : undefined}
              mine={mine && { ...row(mine), ...(guest && { act: <Slab small tone='yellow' className='w-signup' onClick={onSignUp}>Register{guest.coins > 0 && <Coins value={guest.coins} gain />}</Slab> }) }} />}
      </div>
    </Page>
  );
}
