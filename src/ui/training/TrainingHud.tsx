// The training range on the screen: clock and score while a drill runs, a mark for
// the side a miss went by, the list of drills, and the page after a drill. Its own
// file and its own CSS, loaded with the range.
import { memo } from 'react';
import './training.css';
import { COLOR } from '../../game/training/colors';
import { DRILLS, type DrillId } from '../../game/training/drills';
import type { Medal, TrainingHud as Hud, TrainingResult, WeeklyHud, WeeklyId, WeeklyLine, WeeklyNews, WeeklyNext } from '../../game/training/hud';
import { SECOND, SYMBOLS } from '../../game/training/symbols';
import type { Settings } from '../../app-types';
import { useHudSlice, shallowEqual } from '../../hud-store';
import { WEEKLY_MEDAL_CREDITS } from '../../game/economy-numbers';
import { Cap, Coins } from '../../kit';
import { usePad } from '../../pad/use';
import { keyName } from '../../screens/keys';
import { ordinal } from '../../screens/match/match-data';
import { CHALLENGES, MEDAL_WORDS, scoreWord } from '../../screens/weekly-words';
import { runSeconds } from '../../screens/words';
import { MedalDot } from './MedalDot';
import { MissPicture } from './MissPicture';

const NAME: Record<DrillId, string> = {
  warmup: 'Warm-up', flick: 'Flick', strafe: 'Strafe', air: 'Air', doors: 'Doors', behind: 'Behind', heads: 'Heads', duel: 'Duel', course: 'Course',
};
const PART: Record<string, string> = { hop: 'Hop', corner: 'Corner', dash: 'Dash', boost: 'Boost', walls: 'Walls', all: 'All' };
const show = (id: DrillId, score: number) => (id === 'course' ? runSeconds(score) : String(score));

const Symbol = ({ id }: { id: DrillId }) => (
  <svg className='tr-sym' viewBox='0 0 24 24' style={id === 'warmup' ? undefined : { color: COLOR[id] }} aria-hidden>
    <path d={SYMBOLS[id]} fillRule='evenodd' />
    {SECOND[id] && <path className='is-two' d={SECOND[id]} fillRule='evenodd' />}
  </svg>
);

export default function TrainingHud({ settings }: { settings: Settings }) {
  const s = useHudSlice(
    (h) => {
      const t = h.training;
      return t && {
        drill: t.drill, phase: t.phase, left: t.left === null ? null : Math.ceil(t.left), clock: t.time === null ? null : Math.floor(t.time * 10) / 10, score: t.score, against: t.against, level: t.level, split: t.split, down: t.down, list: t.list, at: t.at ?? 0, result: t.result, miss: t.miss, first: t.first, bests: t.list && !t.weekly ? t.bests : null,
        week: t.weekly?.id ?? null, lives: t.weekly?.lives ?? null, news: t.weekly?.news ?? null, board: t.weekly?.board ?? null, nextWho: t.weekly?.next?.who ?? null, nextName: t.weekly?.next?.name ?? '', nextMedal: t.weekly?.next?.medal ?? 0, nextScore: t.weekly?.next?.score ?? 0,
      };
    },
    shallowEqual,
  );
  const pad = usePad();
  if (!s) return null;
  const keys = settings.keybinds;
  const list = keyName(keys.scoreboard);
  const again = keyName(keys.restart);
  const running = s.drill && s.phase !== 'done';
  return (
    <div className='tr'>
      {running && s.drill && (
        <div className='tr-now'>
          <Symbol id={s.drill} />
          {s.drill === 'duel' && !s.week ? <b>{s.score}<i>:</i>{s.against}</b> : s.drill === 'course' ? <b>{(s.clock ?? 0).toFixed(1)}</b> : <b>{s.score}</b>}
          {s.left !== null && <span>{s.left}</span>}
          {s.drill === 'duel' && !s.week && <span>{s.level}</span>}
          {s.lives !== null && <Strikes lost={3 - s.lives} />}
          {s.split !== null && <span key={s.split} className={s.split <= 0 ? 'is-good' : 'is-bad'}>{s.split <= 0 ? '−' : '+'}{Math.abs(s.split).toFixed(2)}</span>}
        </div>
      )}
      {running && s.week && (
        <div className='tr-goal'>
          {s.news?.is === 'old game' ? <OldGame news={s.news} /> : s.phase === 'ready' ? CHALLENGES[s.week].how : s.nextWho && <Goal week={s.week} score={s.score} next={{ who: s.nextWho, name: s.nextName, medal: s.nextMedal, score: s.nextScore }} />}
        </div>
      )}
      {running && s.miss && <i key={s.miss.n} className='tr-side' style={{ transform: `rotate(${(Math.atan2(-s.miss.up, s.miss.side) * 180) / Math.PI}deg)` }} />}
      {!s.drill && !s.list && !s.result && <div className='tr-hint'>{s.first ? <><Cap>Enter</Cap>Play</> : <><Cap pad='scores'>{list}</Cap>Drills</>}</div>}
      {s.list ? (s.week ? <Board week={s.week} lines={s.board ?? []} /> : <List bests={s.bests ?? {}} at={pad ? s.at : null} />) : s.result && <Result r={s.result} again={again} list={list} week={s.week} news={s.news} />}
    </div>
  );
}

// `at`: the line a pad is on. It has no digits.
const List = memo(function List({ bests, at }: { bests: Hud['bests']; at: number | null }) {
  const row = (id: DrillId, i: number) => {
    const b = bests[id];
    return (
      <li key={id} className={id === 'warmup' ? 'is-first' : undefined} data-at={at === i || undefined}>
        {at === null ? <Cap>{String(i + 1)}</Cap> : at === i && <i className='tr-take'><Cap pad='yes'>{String(i + 1)}</Cap></i>}
        <Symbol id={id} />
        <b>{NAME[id]}</b>
        {b && <span>{show(id, b.score)}</span>}
        {b && b.medal > 0 && <MedalDot of={b.medal} on />}
      </li>
    );
  };
  return (
    <div className='tr-panel tr-list'>
      <ol>{DRILLS.map(row)}</ol>
    </div>
  );
});

const Result = memo(function Result({ r, again, list, week, news }: { r: TrainingResult; again: string; list: string; week: WeeklyId | null; news: WeeklyNews | null }) {
  const course = r.drill === 'course';
  const duel = r.drill === 'duel' && !week;
  const cover = r.marks.filter((m) => m.wall).length;
  const isBest = r.isBest && (!week || news?.is === 'saving' || news?.is === 'saved'); // else it didn't count
  return (
    <div className='tr-panel tr-result' key={r.key}>
      <div className='tr-picture'>{course ? <Splits r={r} /> : <MissPicture drill={r.drill} marks={r.marks} />}</div>
      <div className='tr-facts'>
        <h2><Symbol id={r.drill} />{week ? CHALLENGES[week].name : NAME[r.drill]}{duel && <> {r.level}</>}</h2>
        <strong>{duel ? <>{r.score}<i>:</i>{r.against}</> : show(r.drill, r.score)}</strong>
        {duel ? r.next !== null && <p className={r.score > r.against ? 'is-good' : 'is-bad'}>Level <b>{r.next}</b></p> : isBest ? <p className='is-best'>New best</p> : r.best !== null && <p>Best <b>{show(r.drill, r.best)}</b></p>}
        <ul className='tr-medals'>
          {([1, 2, 3, 4] as Medal[]).map((m) => <li key={m}><MedalDot of={m} on={r.medal >= m} /><small>{r.limits[m - 1]}</small></li>)}
        </ul>
        {week && <Standing news={news} medal={r.medal} />}
        {!course && r.shots > 0 && <p>Accuracy <b>{Math.round((100 * r.landed) / r.shots)}%</b></p>}
        {cover > 0 && <p>Hit cover <b>{cover}</b></p>}
        {r.perHit !== null && <p>Per hit <b>{r.perHit.toFixed(2)} s</b></p>}
        {course && r.falls > 0 && <p>Falls <b>{r.falls}</b></p>}
      </div>
      {r.tip !== null && (
        <div className='tr-tip'>
          Sensitivity <b>{r.tip > 0 ? '+' : '−'}{Math.abs(Math.round(r.tip * 100))}%</b>
          <span><Cap>Enter</Cap>{r.tried ? 'Undo' : 'Try'}</span>
        </div>
      )}
      <footer>
        {r.drill === 'warmup' && <span className='is-play'><Cap>Enter</Cap>Play</span>}
        <span><Cap pad='chat'>{again}</Cap>Again</span>
        <span><Cap pad='scores'>{list}</Cap>{week ? 'Leaderboard' : 'Drills'}</span>
        {week && news && 'guest' in news && news.guest && <span className='is-play is-late'><Cap>Enter</Cap>Register</span>}
      </footer>
    </div>
  );
});

// ── The weekly challenge ────────────────────────────────────────────────────
const Strikes = ({ lost }: { lost: number }) => (
  <span className='tr-strikes' role='img' aria-label={`${3 - lost} left`}>
    {[0, 1, 2].map((i) => <svg key={i} viewBox='0 0 20 20' data-on={i < lost || undefined}><path d='M3 6.200 6.200 3 10 6.800 13.800 3 17 6.200 13.200 10 17 13.800 13.800 17 10 13.200 6.200 17 3 13.800 6.800 10z' /></svg>)}
  </span>
);

// What stands right above you, and how far it is.
function Goal({ week, score, next }: { week: WeeklyId; score: number; next: WeeklyNext }) {
  const who = next.who === 'medal' ? <><MedalDot of={next.medal} on />{MEDAL_WORDS[next.medal]}</> : next.who === 'you' ? 'Your best' : <em>{next.name}</em>;
  if (week === 'course') return <><b>{runSeconds(next.score)}</b>{who}</>;
  return <><b>{next.score - score + (next.who === 'medal' ? 0 : 1)}</b>to {next.who === 'you' ? 'your best' : who}</>;
}

const OldGame = ({ news }: { news: Extract<WeeklyNews, { is: 'old game' }> }) => (
  <>New version, this run can’t count{news.reload && <span className='is-play'><Cap>Enter</Cap>Reload</span>}</>
);

// What became of the run on the server.
function Standing({ news, medal }: { news: WeeklyNews | null; medal: Medal }) {
  if (!news) return null;
  if (news.is === 'saving') return <p className='tr-news'>Saving<span className='k-busy' aria-hidden='true'><i /><i /><i /></span></p>;
  if (news.is === 'old game') return <p className='tr-news is-bad'><OldGame news={news} /></p>;
  if (news.is === 'away') return <p className='tr-news is-bad'>No connection, not saved</p>;
  if (news.is === 'refused') return <p className='tr-news is-bad'>This run didn’t count</p>;
  const place = `${news.place}${ordinal(news.place)}`;
  const coins = news.guest ? WEEKLY_MEDAL_CREDITS[medal] : news.paid;
  return (
    <p className='tr-news'>
      <b>{news.over ? `Last week: ${place}` : news.guest ? `You’d be ${place}` : place}</b>
      {coins > 0 && <Coins value={coins} gain />}
    </p>
  );
}

// The board, on the key that shows the scores in a match.
const Board = memo(function Board({ week, lines }: { week: WeeklyHud['id']; lines: readonly WeeklyLine[] }) {
  return (
    <div className='tr-panel tr-list tr-board'>
      <ol>
        {lines.map((l) => <li key={l.place + l.name} className={l.me ? 'is-me' : undefined}><span>{l.place}</span><b>{l.name}</b><span>{scoreWord(week, l.score)}</span></li>)}
        {!lines.length && <li><b>Nobody yet</b></li>}
      </ol>
    </div>
  );
});

// The course: each part's time, and what it was in your best run.
function Splits({ r }: { r: TrainingResult }) {
  const most = Math.max(...r.splits.map((s) => Math.max(s.time || 0, s.best ?? 0)), 1);
  return (
    <ol className='tr-splits'>
      {r.splits.map((s) => (
        <li key={s.part}>
          <b>{PART[s.part] ?? s.part}</b>
          <span className='tr-bar'>
            <i style={{ width: `${(100 * s.time) / most}%` }} className={s.best === null ? undefined : s.time <= s.best ? 'is-good' : 'is-bad'} />
            {s.best !== null && <u style={{ left: `${(100 * s.best) / most}%` }} />}
          </span>
          <span>{s.time.toFixed(2)}</span>
        </li>
      ))}
    </ol>
  );
}
