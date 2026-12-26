// The weekly challenge under Game: how many took part, every run of the week, and taking
// one off the board. What looks odd is only a reason to look.
import { useState } from 'react';
import { Slab } from '../kit';
import { TICK_HZ } from '../game/constants';
import { weekOf, weekStart } from '../game/training/weekly';
import { CHALLENGES, MEDAL_WORDS, scoreWord } from '../screens/weekly-words';
import { postJSON, type WeeklyRun, type WeeklyStats } from './api';
import { useDesk, useKept } from './desk-core';
import { fmt } from './format';
import { Box, Who } from './parts';
import { Sheet } from './several';
import { ago } from './when';

const day = (week: number) => new Date(weekStart(week)).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function Weekly() {
  const { did } = useDesk();
  const [now] = useState(() => weekOf(Date.now()));
  const [week, setWeek] = useState(now);
  const stats = useKept<{ weekly: WeeklyStats }>(`/api/admin/metrics/weekly?week=${week}`, 5 * 60_000);
  const runs = useKept<{ runs: WeeklyRun[] }>(`/api/admin/weekly/runs?week=${week}`, 5 * 60_000);
  const s = stats.data?.weekly;

  const show = async (r: WeeklyRun, hidden: boolean): Promise<boolean> => {
    const ok = !!(await postJSON('/api/admin/weekly/hide', { id: r.id, week, hidden }));
    await Promise.all([runs.reload(), stats.reload()]);
    return ok;
  };
  const turn = async (r: WeeklyRun) => {
    if (await show(r, !r.hidden)) did(r.hidden ? `${r.name} is on the board again` : `${r.name}’s run is off the board`, () => show(r, !!r.hidden));
    else did('That didn’t work');
  };
  const odd = (r: WeeklyRun): string => [r.late > 0 && `${(r.late / 1000).toFixed(1)} s late`, r.parted !== null && `not what the browser saw, from ${(r.parted / TICK_HZ).toFixed(1)} s`].filter(Boolean).join(', ');
  const facts: [string, string, string][] = s ? [
    ['Players', fmt(s.players), `${fmt(s.guests)} guests`],
    ['Runs', fmt(s.runs), `${fmt(s.hidden)} off the board`],
    ['Gold or star', fmt(s.gold + s.star), `${fmt(s.silver)} silver, ${fmt(s.bronze)} bronze`],
    ['Coins for medals', fmt(s.paid), ''],
  ] : [];
  return (
    <>
      <Box title={`Weekly challenge${s ? `: ${CHALLENGES[s.id].name}, from ${day(week)}` : ''}`} className='is-weekly'
        right={<span className='d-turn'><Slab small onClick={() => setWeek(week - 1)}>Week before</Slab>{week < now && <Slab small onClick={() => setWeek(week + 1)}>Week after</Slab>}</span>}>
        <dl className='d-nums is-four'>{facts.map(([k, v, more]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><span className='d-dim'>{more}</span></div>)}</dl>
      </Box>
      {s && runs.data && (
        <Sheet<WeeklyRun> title='Runs of the week' why='The best one of each player. “Odd” is only a reason to look: a slow computer or a bad line does it too.' name='weekly-runs' rows={runs.data.runs} keyOf={(r) => r.id} className='is-long' empty='Everybody who sends a run this week shows up here, the best first.'
          cols={[
            { id: 'name', word: 'Player', raw: (r) => r.name, of: (r) => <><Who id={r.id} name={r.name} />{!!r.guest && <i className='d-mark'>Guest</i>}{!!r.hidden && <i className='d-mark is-bad'>Off the board</i>}</> },
            { id: 'score', word: CHALLENGES[s.id].counts, raw: (r) => r.score, of: (r) => scoreWord(s.id, r.score) },
            { id: 'medal', word: 'Medal', raw: (r) => r.medal, of: (r) => MEDAL_WORDS[r.medal as 0] || '–' },
            { id: 'tries', word: 'Tries', raw: (r) => r.tries, of: (r) => fmt(r.tries) },
            { id: 'odd', word: 'Odd', raw: odd, of: (r) => <span className='d-hot'>{odd(r)}</span> },
            { id: 'at', word: 'When', raw: (r) => new Date(r.at).toISOString(), of: (r) => ago(r.at) },
            { id: 'do', word: '', raw: () => '', of: (r) => <button type='button' className='d-link' onClick={() => void turn(r)}>{r.hidden ? 'Put back' : 'Take off'}</button> },
          ]} />
      )}
    </>
  );
}
