import { useEffect, useState } from 'react';
import type { RankedSeason } from '../../game/ranked';
import { WEEKLY_MEDAL_CREDITS } from '../../game/economy-numbers';
import type { Medal, WeeklyId } from '../../game/training/hud';
import { MEDALS } from '../../game/training/weekly';
import { Leaderboard, type BoardPlayer, type BoardSort, type BoardWindow } from '../Leaderboard';
import { slabColor } from '../look';
import { Ranked } from '../Ranked';
import { StageView } from '../StageView';
import { Weekly, type WeeklyRun } from '../Weekly';
import { CHALLENGES, scoreWord } from '../weekly-words';
import { nameFace, useNameFaces } from './name-face';
import { LOOKS, robot, YOU } from './sample';

const NAMES: [string, string, string][] = [['mossy', 'block', ''], ['Ozzy_B', 'serif', '#c79bff'], ['pancake', '', ''], ['Kettle', 'wide', '#ffc71f'], ['sir_reginald', 'narrow', ''], ['Juniper', 'script', ''], ['dot', 'pixel', ''], ['plumtree', 'round', ''], ['TheLongestNameEver20', '', ''], ['nine_lives', '', ''], ['Rolo', '', ''], ['Hatch', '', ''], ['moonmilk', '', ''], ['zed', '', ''], ['Tuesday', '', '']];
const looks = Object.values(LOOKS);
const people = (bare: boolean): BoardPlayer[] => NAMES.map(([name, font, color], i) => ({
  id: name, name, place: i + 1, look: bare && i > 2 ? null : looks[i] ?? robot(['#e3bd80', '#8ea878', '#5a86b0'][i % 3]),
  label: font ? <span style={{ ...nameFace(font), color: color || undefined }}>{name}</span> : undefined,
  kills: Math.round(18420 / (1 + i * 0.35)), wins: Math.round(912 / (1 + i * 0.4)), accuracy: 61 - i * 2.1, deaths: Math.round(9000 / (1 + i * 0.28)),
  rating: 1842 - i * 57, losses: 80 + i * 9,
}));

// ?uilab=leaderboard|ranked|weekly &state=loading|away|none &listed (you are in the
// list) &looking &window=ranked &sort=kd &short (not on that board yet) &bare (heads only for the first three)
// ranked: &few=0|1|2 rows &placing &season=3|10 &alone &wait=24
// weekly: &id=climb|course… &few (two players) &guest &stranger &over &race
export default function LadderLab() {
  const q = new URLSearchParams(window.location.search);
  useNameFaces();
  const [when, setWhen] = useState<BoardWindow>((q.get('window') as BoardWindow | null) ?? 'all');
  const [sort, setSort] = useState<BoardSort>((q.get('sort') as BoardSort | null) ?? 'kills');
  const [queue, setQueue] = useState<{ since: number } | null>(q.has('looking') ? { since: Date.now() - 24_000 } : null);
  useEffect(() => { document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color)); }, []);
  const state = q.get('state');
  const page = q.get('uilab');
  const me: BoardPlayer = { id: 'me', name: 'biscuit', place: q.has('listed') ? 5 : q.has('short') ? 0 : 48, look: YOU, me: true, games: 3, kills: q.has('short') ? 64 : 1204, wins: 61, accuracy: 38, deaths: 980, rating: 1284, losses: 18, label: <span style={nameFace('round')}>biscuit</span> };
  const all = people(q.has('bare'));
  const list = state === 'loading' || state === 'away' ? state : state === 'none' ? [] : q.has('listed') ? all.map((p, i) => (i === 4 ? me : p)) : all;
  const few = q.get('few');
  const mine = q.has('listed') || (state && !q.has('short')) ? null : me;
  const back = () => window.location.assign('?uilab=home');
  const week = (q.has('race') ? 'race' : q.get('id') ?? 'flick') as WeeklyId | 'race';
  const score = (i: number) => (week === 'race' ? 41.2 + i * 2.7 : week === 'course' ? 22.84 + i * 2.91 : 34 - i * 2);
  const runs: WeeklyRun[] = (q.has('few') ? all.slice(0, 2) : all).map((p, i) => ({ id: p.id, name: p.name, look: p.look, label: p.label, place: i + 1, score: scoreWord(week, score(i)), kills: week === 'race' ? 20 : undefined }));
  const under = (limit: number) => runs.filter((_, i) => (week === 'course' ? score(i) <= limit : score(i) >= limit)).length;
  const limits = week === 'race' || state === 'loading' || state === 'away' ? [] : ([4, 3, 2, 1] as Medal[]).map((m) => ({ medal: m, score: scoreWord(week, MEDALS[week][m - 1]), coins: m === 4 ? 0 : WEEKLY_MEDAL_CREDITS[m] - (state || q.has('guest') || q.has('stranger') ? 0 : 40), after: state ? 0 : under(MEDALS[week][m - 1]) }));
  return (
    <>
      <StageView place='room' you={page === 'ranked' ? YOU : null} stand={page === 'ranked' ? '.p-on-go' : null} live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} />
      {page === 'ranked' ? (
        <Ranked
          me={state === 'loading' ? null : q.has('placing') ? { rating: 0, place: null, wins: 1, losses: 1, streak: 0, placement: 2 } : { rating: 1284, place: 48, wins: 32, losses: 18, streak: 3 }}
          alone={q.has('alone')} wait={Number(q.get('wait') ?? 0)} onMeanwhile={() => undefined}
          season={q.has('season') ? { name: 'Season 0', games: Number(q.get('season')), titleAt: 10 } as RankedSeason : null} queue={queue}
          duels={state || few ? [] : [{ id: 'a', map: 'Derrick', players: [{ name: 'mossy', kills: 9 }, { name: 'Kettle', kills: 7 }] }, { id: 'b', map: 'Deep End', players: [{ name: 'dot', kills: 2 }, { name: 'TheLongestNameEver20', kills: 4 }] }]}
          ladder={few ? all.slice(0, Number(few)) : list} mine={few ? null : mine} onFind={() => setQueue({ since: Date.now() })} onCancel={() => setQueue(null)} onWatch={() => undefined} onBack={back} onRetry={() => undefined}
        />
      ) : page === 'weekly' ? (
        <Weekly what={{ name: CHALLENGES[week].name, how: CHALLENGES[week].how, counts: CHALLENGES[week].counts, picture: `/src/assets/weekly/${week}.webp`, when: q.has('over') ? '14 Dec to 20 Dec' : '2 days left', over: q.has('over') }}
          runs={state === 'loading' || state === 'away' ? state : state === 'none' ? [] : runs} marks={q.has('over') ? [] : limits}
          mine={state || q.has('stranger') ? null : { ...me, place: q.has('guest') ? 3 : 48, label: q.has('guest') ? 'You’d be 3rd' : me.label, score: scoreWord(week, score(q.has('guest') ? 2 : 8)) }} guest={q.has('guest') ? { coins: 80 } : null} stranger={q.has('stranger')}
          onPlay={() => undefined} onSignUp={() => undefined} onOlder={() => undefined} onBack={back} onRetry={() => undefined} />
      ) : (
        <Leaderboard window={when} onWindow={setWhen} sort={sort} onSort={setSort} players={list} mine={mine} onBack={back} onRetry={() => undefined} />
      )}
    </>
  );
}
