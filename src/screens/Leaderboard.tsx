// The leaderboard: the best three on the podium, everybody in the list, you at
// the bottom when you are further down.
import type { ReactNode } from 'react';
import { bestAccuracy, BOARD_FLOOR } from '../game/card-stats';
import { Page, Tabs, type TabDef } from '../kit';
import { Ladder, Nothing, type LadderHead, type LadderRow } from './Ladder';
import type { RobotLook } from './look';
import { Podium } from './Podium';

export type BoardWindow = 'all' | 'week' | 'day' | 'ranked';
export type BoardSort = 'kills' | 'wins' | 'accuracy' | 'kd';
export type BoardPlayer = {
  id: string; name: string; label?: ReactNode; look?: RobotLook | null; me?: boolean; place: number; // 0: none, as below BOARD_FLOOR
  kills?: number; wins: number; accuracy?: number | null; deaths?: number; games?: number; // kills and so on: not in ranked
  rating?: number; losses?: number;
};

const WINDOWS: readonly TabDef<BoardWindow>[] = [
  { id: 'all', label: 'All time' },
  { id: 'week', label: 'This week' },
  { id: 'day', label: 'Today' },
  { id: 'ranked', label: 'Ranked', sym: 'ranked' },
];
const nf = new Intl.NumberFormat('en');
const kd = (p: BoardPlayer) => ((p.kills ?? 0) / Math.max(1, p.deaths ?? 0)).toFixed(2);

export const rankedHeads: readonly LadderHead[] = [{ label: 'Rating', wide: 110, small: 62 }, { label: 'Wins', wide: 90, small: 48 }, { label: 'Losses', wide: 90, small: 54 }];
const rating = (p: BoardPlayer) => (p.rating === undefined ? '–' : nf.format(p.rating)); // none before the placement matches are played
export const rankedRow = (p: BoardPlayer): LadderRow => ({ ...p, cells: [rating(p), p.wins, p.losses ?? 0] });

export function Leaderboard({ window: when, onWindow, sort, onSort, players, mine, onBack, onRetry }: {
  window: BoardWindow; onWindow: (w: BoardWindow) => void;
  sort: BoardSort; onSort: (s: BoardSort) => void;
  players: readonly BoardPlayer[] | 'loading' | 'away';
  mine?: BoardPlayer | null; // only when you are not in `players`
  onBack: () => void; onRetry: () => void;
}) {
  const ranked = when === 'ranked';
  const heads: readonly LadderHead[] = ranked ? rankedHeads : [
    { label: 'Kills', wide: 112, small: 74, on: sort === 'kills', onPick: () => onSort('kills') },
    { label: 'Wins', wide: 104, small: 74, on: sort === 'wins', onPick: () => onSort('wins') },
    { label: 'K/D', wide: 96, small: 74, on: sort === 'kd', onPick: () => onSort('kd') },
    { label: 'Accuracy', wide: 124, small: 74, on: sort === 'accuracy', onPick: () => onSort('accuracy') },
  ];
  const floor = ranked || sort === 'kills' || sort === 'wins' ? null : BOARD_FLOOR[sort];
  const far = (p: BoardPlayer) => {
    const has = floor ? p[floor.stat] ?? 0 : 0;
    return floor && !p.place && has < floor.least ? `${has} / ${floor.least} ${floor.stat === 'games' ? 'matches' : 'kills'}` : undefined;
  };
  const row = (p: BoardPlayer): LadderRow => (ranked ? rankedRow(p) : { ...p, note: far(p), cells: [nf.format(p.kills ?? 0), nf.format(p.wins), kd(p), bestAccuracy(p.accuracy)] });
  const big = (p: BoardPlayer) => (ranked ? rating(p) : sort === 'kills' ? nf.format(p.kills ?? 0) : sort === 'wins' ? nf.format(p.wins) : sort === 'kd' ? kd(p) : bestAccuracy(p.accuracy));
  const list = typeof players === 'string' ? null : players;
  return (
    <Page title='Leaderboard' onBack={onBack} className='p-page p-leaders'>
      <Podium top={(list ?? []).slice(0, 3).map((p) => ({ name: p.name, big: big(p), look: p.look ?? null }))} className='p-podium-floor' />
      <div className='p-main'>
        <Tabs label='When' tabs={WINDOWS} value={when} onChange={onWindow} controls='leaders' />
        <div id='leaders' role='tabpanel' className='p-under'>
          <Ladder label='Leaderboard' heads={heads} rows={(list ?? []).map(row)} mine={mine && row(mine)}
            empty={list?.length ? null : <Nothing state={typeof players === 'string' ? players : 'none'} word='Nobody yet' onRetry={onRetry} />} />
        </div>
      </div>
    </Page>
  );
}
