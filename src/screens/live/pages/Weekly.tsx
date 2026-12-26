import { useEffect, useMemo, useState } from 'react';
import { WEEKLY_MEDAL_CREDITS } from '../../../game/economy-numbers';
import type { Medal } from '../../../game/training/hud';
import { MEDALS, WEEK_MS, medalOf, weekStart, type RaceBoard, type WeeklyBoard, type WeeklyRow } from '../../../game/training/weekly';
import { ordinal } from '../../match/match-data';
import { Weekly, type WeeklyMark, type WeeklyRun } from '../../Weekly';
import { CHALLENGES, scoreWord } from '../../weekly-words';
import { runTime, timeLeft } from '../../words';
import { useAsked } from '../ask';
import type { PageProps } from '../Menu';
import { Named } from '../Named';
import { trainingRange } from '../starts';
import { robotOf } from '../you';

const PICTURES = import.meta.glob<string>('../../../assets/weekly/*.webp', { eager: true, query: '?url', import: 'default' });
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const days = (week: number) => `${day(weekStart(week))} to ${day(weekStart(week + 1) - WEEK_MS / 7)}`;

export default function WeeklyPage({ name, you, auth, me, settings, onSpot, onBack, go, start }: PageProps) {
  // A week that is over, or this one. A week of "First to 20" has its own answer.
  const [past, setPast] = useState<{ week: number; race: boolean } | null>(null);
  const [got, again] = useAsked<WeeklyBoard | RaceBoard>(!past ? '/api/weekly' : `/api/weekly${past.race ? '/race' : ''}?week=${past.week}`);
  useEffect(() => onSpot({ stand: null }), [onSpot]);
  const answer = typeof got === 'string' && !past ? me.weekly ?? got : got; // Home has asked already
  const mine = auth.account ? name : null;
  const now = typeof answer !== 'string' && 'ends' in answer && !past ? answer : null;
  const left = now && now.ends - now.now;
  useEffect(() => {
    if (left === null) return;
    const t = window.setTimeout(again, left + 1500); // Monday, with the page open
    return () => window.clearTimeout(t);
  }, [left, again]);

  const shown = useMemo(() => {
    const look = (r: Pick<WeeklyRow, 'name' | 'looks'>) => (r.name === mine ? you : robotOf(r.name, r.looks));
    const label = (r: { name: string; admin: number; verified: number }) => <Named name={r.name} admin={!!r.admin} verified={!!r.verified} />;
    if (typeof answer === 'string') return { runs: answer };
    if (!('ends' in answer)) {
      const run = (r: RaceBoard['board'][number]): WeeklyRun => ({ id: r.id, name: r.name, label: label(r), look: look(r), me: r.name === mine, place: r.place, score: r.ms === null ? '–' : runTime(r.ms), kills: r.kills });
      return { runs: answer.board.map(run), mine: answer.me && answer.me.place > answer.board.length ? run(answer.me) : null };
    }
    const { id, board, me: best, before } = answer;
    const runs = board.map((r, i): WeeklyRun => ({ id: r.id, name: r.name, label: label(r), look: look(r), me: r.name === mine, place: i + 1, score: scoreWord(id, r.score) }));
    const marks: { medal: Medal; score: number }[] = MEDALS[id].map((score, i) => ({ medal: (i + 1) as Medal, score }));
    if (before !== null) marks.push({ medal: 0, score: before });
    marks.sort((a, b) => (id === 'course' ? a.score - b.score : b.score - a.score));
    const under = (score: number) => board.filter((r) => (id === 'course' ? r.score <= score : r.score >= score)).length;
    const paid = best && !best.guest ? WEEKLY_MEDAL_CREDITS[best.medal] : 0;
    const own = best && (best.guest || !runs.some((r) => r.me));
    return {
      runs, id, how: CHALLENGES[id].how,
      marks: marks.map((m): WeeklyMark => ({ medal: m.medal, score: scoreWord(id, m.score), coins: m.medal % 4 ? WEEKLY_MEDAL_CREDITS[m.medal] - paid : 0, after: under(m.score) })), // gold has paid it all
      mine: own ? { id: 'me', name, me: true, look: you, place: best.place, score: scoreWord(id, best.score), label: best.guest ? `You’d be ${best.place}${ordinal(best.place)}` : undefined } : null,
      guest: best?.guest ? { coins: WEEKLY_MEDAL_CREDITS[medalOf(id, best.score)] } : null,
    };
  }, [answer, mine, name, you]);
  const id = past?.race ? 'race' : typeof answer !== 'string' && 'ends' in answer ? answer.id : null;
  const words = id && CHALLENGES[id];
  const older = typeof answer === 'string' || answer.older === null ? null : typeof answer.older === 'number' ? { week: answer.older, race: true } : answer.older;
  return (
    <Weekly what={{ name: words?.name ?? '', how: words?.how ?? '', counts: words?.counts ?? '', picture: (id && PICTURES[`../../../assets/weekly/${id}.webp`]) ?? null, when: past ? days(past.week) : left === null ? '' : timeLeft(left), over: !!past }}
      runs={shown.runs} marks={past ? [] : shown.marks} mine={shown.mine} guest={shown.guest} stranger={!auth.account && !auth.guest}
      onPlay={() => start(trainingRange(settings, false, true))} onSignUp={() => go('signin')} onOlder={older ? () => setPast(older) : undefined}
      onBack={past ? () => setPast(null) : onBack} onRetry={again} />
  );
}
