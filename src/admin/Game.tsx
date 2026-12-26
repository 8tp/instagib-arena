// Game: which maps and modes people pick, finish and leave, how close it gets, how ranked
// finds two for a match, practice and the weekly challenge.
import { Sym } from '../kit';
import { mapName } from '../screens/live/map-names';
import { Aims } from './Aims';
import type { MatchRow, OneSidedPair } from './api';
import { Columns } from './charts';
import { RATING_STEPS, WAIT_STEPS } from '../game/count-groups';
import type { Day, Days, Totals } from './desk';
import { useKept } from './desk-core';
import { compact, dayLabel, fmt } from './format';
import { modeSym, modeWord } from './game-words';
import { minutes, NUMBERS, share } from './numbers';
import { Box, Csv, dayName, Nothing, Why, Who } from './parts';
import { DaysPage, fair, Figure, GroupBox, Sheet, stepsOf, type Col, type Group, type Many } from './several';
import { Weekly } from './Weekly';
import { ago } from './when';

const n = (t: Totals, key: string): number => t[key] ?? 0;
const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const MODES = ['ffa', 'duel', 'tdm', 'hill', 'ranked'];
const every = (t: Totals, key: string): number => MODES.reduce((sum, m) => sum + n(t, `mode.${m}.${key}`), 0);

const LEFT = 'Went before the end, out of everybody who sat down. Being moved to another match doesn’t count.';
const CLOSE = 'The winner was ahead by 15% or less of what it takes to win: 4 kills in a match to 25. Matches somebody left don’t count.';
const SOON = 'Shot again in the first two seconds after the protection was over, out of all deaths.';
const FIGURES: Many[] = [
  { ...NUMBERS.played, word: 'Matches a day', daily: true },
  { word: 'Usual length', how: 'From the start to the end, for everybody who played to the end. The average.', show: minutes, part: true, of: (t) => ratio(n(t, 'long.ms'), n(t, 'long.n')) },
  { word: 'Left early', how: LEFT, show: share, part: true, good: 'down', of: (t) => ratio(n(t, 'left'), n(t, 'played')) },
  { word: 'Close finish', how: CLOSE, show: share, part: true, fresh: true, good: 'up', of: (t) => ratio(every(t, 'close'), every(t, 'close') + every(t, 'near') + every(t, 'far')) },
  { word: 'Shot right after spawning', how: SOON, show: share, part: true, fresh: true, good: 'down', of: (t) => ratio(every(t, 'soon'), every(t, 'deaths')) },
];

export function Game() {
  return (
    <DaysPage fresh='Maps, votes, close finishes and searches: counted'>
      {(d, when) => (
        <>
          <div className='d-tiles'>{FIGURES.map((f) => <Figure key={f.word} num={f} d={d} when={when} />)}</div>
          <ByMode d={d} />
          <Modes d={d} />
          <Maps d={d} />
          <Aims d={d} />
          <div className='d-two'>
            <GroupBox title='Ranked: how long the search takes' name='ranked-waiting' list={stepsOf(d, 'ranked.wait', WAITS)} why='From Search to the match, for each of the two.' empty='Once two people find each other in ranked, how long they waited shows up here.' />
            <GroupBox title='Ranked: how far apart they are' name='ranked-ratings' list={stepsOf(d, 'ranked.apart', APART)} why='The difference between the two ratings before the match.' empty='The difference between the two ratings shows up here, for every ranked match.' />
          </div>
          <div className='d-two'>
            <Ranked d={d} />
            <GroupBox title='Practice' name='practice' list={alone(d)} why='How often each kind was started, alone against bots or targets.' empty='Training, solo matches and weekly tries show up here.' />
          </div>
          <Weekly />
          <Last />
        </>
      )}
    </DaysPage>
  );
}
const between = (steps: readonly number[], say: (n: number) => string, first: string, last: string): string[] => [first, ...steps.slice(1).map((s, i) => `${say(steps[i])} to ${say(s)}`), last];
const time = (s: number): string => (s < 60 ? `${s} s` : `${s / 60} min`);
const WAITS = between(WAIT_STEPS, time, `Under ${time(WAIT_STEPS[0])}`, `Over ${time(WAIT_STEPS[3])}`);
const APART = between(RATING_STEPS, String, `Under ${RATING_STEPS[0]}`, `${RATING_STEPS[3]} or more`);
const alone = (d: Days): Group[] => ([['training', 'Training'], ['solo', 'Solo against bots'], ['challenge', 'Weekly challenge'], ['other', 'Something else']] as const).flatMap(([id, w]) => {
  const now = n(d.now.sum, `alone.${id}`), was = n(d.before.sum, `alone.${id}`);
  return id === 'other' && !now ? [] : [{ id, word: w, n: now, was: fair(d) ? was : null }];
});

// ── Modes ────────────────────────────────────────────────────────────────────
const COLOR: Record<string, string> = { ffa: '#3987e5', duel: '#d95926', tdm: '#199e70', ranked: '#c98500', hill: '#9085e9' }; // checked next to each other in this order
const ORDER = ['ffa', 'duel', 'tdm', 'ranked', 'hill'];
function ByMode({ d }: { d: Days }) {
  const days = d.days.slice(d.back), there = ORDER.filter((m) => n(d.now.sum, `played.${m}`) > 0);
  if (there.length === 0) return <Box title='Matches a day, by mode'><Nothing title='No day is over yet'>Tomorrow the first column stands here: how much was played, and which mode.</Nothing></Box>;
  const of = (x: Day, m: string): number => (x.totals ? n(x.totals, `played.${m}`) : 0);
  return (
    <Box title='Matches a day, by mode' why={NUMBERS.played.how} right={<><span className='d-key'>{there.map((m) => <span key={m} className='d-key'><i className='is-box' style={{ background: COLOR[m] }} />{modeWord(m)}</span>)}</span><Csv name='matches-by-mode' rows={() => [['day', ...there.map(modeWord)], ...days.map((x) => [new Date(x.day * 86_400_000).toISOString().slice(0, 10), ...there.map((m) => (x.totals ? of(x, m) : null))])]} /></>}>
      <Columns height={210} labels={days.map((x) => String(x.day))} xLabel={(s) => dayName(Number(s))} series={there.map((m) => ({ key: m, label: modeWord(m), color: COLOR[m] }))} rows={days.map((x) => Object.fromEntries(there.map((m) => [m, of(x, m)])))} />
    </Box>
  );
}
type Of = (r: Row) => number | null;
// A number of a row and, in gray, what it was. `was` null: nothing fair to compare with.
const pair = (now: number | null, was: number | null, show: (x: number) => string) => <>{now === null ? '–' : show(now)}{was !== null && <i className='d-was'>{show(was)}</i>}</>;
// Marked red when it is well off the rest: enough of them, and half as much again.
const off = (of: Of, all: Row, enough: (r: Row) => number) => (r: Row): boolean => r !== all && enough(r) >= 20 && (of(r) ?? 0) > 1.5 * (of(all) ?? Infinity);
// What is counted the same for a map and for a mode.
type Row = { id: string; t: Totals; was: Totals | null };
const rowsOf = (d: Days, kind: 'map' | 'mode', ids: string[]): Row[] => {
  const cut = (t: Totals, id: string): Totals => Object.fromEntries(Object.entries(t).flatMap(([k, v]) => (k.startsWith(`${kind}.${id}.`) ? [[k.slice(kind.length + id.length + 2), v]] : [])));
  return ids.map((id) => ({ id, t: cut(d.now.sum, id), was: fair(d, true) ? cut(d.before.sum, id) : null }));
};
const plus = (list: (Totals | null)[]): Totals => list.reduce<Totals>((sum, t) => { for (const [k, v] of Object.entries(t ?? {})) sum[k] = (sum[k] ?? 0) + v; return sum; }, {});
const together = (rows: Row[], d: Days): Row => ({ id: 'all', t: plus(rows.map((r) => r.t)), was: fair(d, true) ? plus(rows.map((r) => r.was)) : null });
const close = (t: Totals | null) => t && ratio(n(t, 'close'), n(t, 'close') + n(t, 'near') + n(t, 'far'));
const soon = (t: Totals | null) => t && ratio(n(t, 'soon'), n(t, 'deaths'));
const played = (all: Row): Col<Row>[] => [
  { id: 'close', word: 'Close finish', how: CLOSE, raw: (r) => close(r.t), of: (r) => pair(close(r.t), close(r.was), share) },
  { id: 'soon', word: 'Shot after spawning', how: `${SOON} Red: much more than the rest.`, raw: (r) => soon(r.t), of: (r) => pair(soon(r.t), soon(r.was), share), hot: off((r) => soon(r.t), all, (r) => n(r.t, 'deaths')) },
];
const GRAY = (d: Days): string => (fair(d) || fair(d, true) ? `Gray = the ${d.back} days before` : '');
function Modes({ d }: { d: Days }) {
  const rows = rowsOf(d, 'mode', MODES).filter((r) => n(d.now.sum, `played.${r.id}`) > 0);
  const all = together(rows, d);
  const name = (r: Row) => (r === all ? 'All modes' : modeWord(r.id));
  // From the log, so older days know it too.
  const log = (key: string, r: Row, t = d.now.sum): number => n(t, r === all ? key : key.endsWith('.n') || key.endsWith('.ms') ? key.replace('.', `.${r.id}.`) : `${key}.${r.id}`);
  const old = (of: (t: Totals) => number | null): number | null => (fair(d) ? of(d.before.sum) : null);
  const some = (r: Row, t = d.now.sum) => log('played', r, t);
  const long = (r: Row, t = d.now.sum) => ratio(log('long.ms', r, t), log('long.n', r, t));
  const left = (r: Row, t = d.now.sum) => ratio(log('left', r, t), log('played', r, t));
  const part = (r: Row, t = d.now.sum) => (r === all ? null : ratio(some(r, t), n(t, 'played')));
  const cols: Col<Row>[] = [
    { id: 'name', word: 'Mode', raw: name, of: (r) => <>{r !== all && <Sym name={modeSym(r.id)} />}{name(r)}</> },
    { id: 'some', word: 'Matches', how: NUMBERS.played.how, raw: (r) => some(r), of: (r) => pair(some(r), old((t) => some(r, t)), compact) },
    { id: 'part', word: 'Of all', how: 'Out of all matches, how many were this.', raw: (r) => part(r), of: (r) => (r === all ? '' : pair(part(r), old((t) => part(r, t)), share)) },
    { id: 'long', word: 'Length', how: 'From the start to the end, the average.', raw: (r) => long(r), of: (r) => pair(long(r), old((t) => long(r, t)), minutes) },
    { id: 'left', word: 'Left early', how: `${LEFT} Red: much more than the rest.`, raw: (r) => left(r), of: (r) => pair(left(r), old((t) => left(r, t)), share), hot: off((r) => left(r), all, (r) => some(r)) },
    ...played(all),
  ];
  return <Sheet title='Modes' why='Online matches.' note={GRAY(d)} name='modes' cols={cols} rows={rows} top={all} keyOf={(r) => r.id} first='some' empty='Every mode somebody plays gets a row here.' />;
}

// ── Maps ─────────────────────────────────────────────────────────────────────
function Maps({ d }: { d: Days }) {
  const ids = [...new Set([...Object.keys(d.now.sum), ...Object.keys(d.before.sum)].flatMap((k) => (k.startsWith('map.') ? [k.split('.')[1]] : [])))];
  const rows = rowsOf(d, 'map', ids);
  const all = together(rows, d);
  const name = (r: Row) => (r === all ? 'All maps' : mapName(r.id));
  const picked = (t: Totals | null) => t && ratio(n(t, 'picked'), n(t, 'offered'));
  const long = (t: Totals) => ratio(n(t, 'ms'), n(t, 'n'));
  const left = (t: Totals | null) => t && ratio(n(t, 'left'), n(t, 'seats'));
  const cols: Col<Row>[] = [
    { id: 'name', word: 'Map', raw: name, of: name },
    { id: 'picked', word: 'Voted for', how: 'Of the votes given while this map was one of the choices. With three to choose from, 33% is as good as the rest.', raw: (r) => picked(r.t), of: (r) => pair(picked(r.t), picked(r.was), share) },
    { id: 'n', word: 'Played', how: 'Whole matches to the end, a duel is one. Not the ones with only bots.', raw: (r) => n(r.t, 'n'), of: (r) => pair(n(r.t, 'n'), r.was && n(r.was, 'n'), compact) },
    { id: 'ms', word: 'Length', how: 'From the start to the end, the average.', raw: (r) => long(r.t), of: (r) => pair(long(r.t), null, minutes) },
    { id: 'left', word: 'Left early', how: `${LEFT} Red: much more than the rest.`, raw: (r) => left(r.t), of: (r) => pair(left(r.t), left(r.was), share), hot: off((r) => left(r.t), all, (r) => n(r.t, 'seats')) },
    ...played(all),
  ];
  return <Sheet title='Maps' why='Online matches with people in them.' note={fair(d, true) ? GRAY(d) : ''} name='maps' cols={cols} rows={rows} top={all} keyOf={(r) => r.id} first='n' empty='Every map somebody plays a match on gets a row here: how often, how long, who leaves, how close.' />;
}

// ── Ranked ───────────────────────────────────────────────────────────────────
function Ranked({ d }: { d: Days }) {
  const pairs = useKept<{ pairs: OneSidedPair[] }>('/api/admin/metrics/ranked-pairs', 5 * 60_000).data?.pairs ?? [];
  const fact = (of: (t: Totals) => number | null, show: (x: number) => string, fresh = false) => { const now = of(d.now.sum), was = fair(d, fresh) ? of(d.before.sum) : null; return <dd>{now === null ? '–' : show(now)}{was !== null && <i className='d-was'>{show(was)}</i>}</dd>; };
  return (
    <Box title='Ranked' right={<span className='d-key'>{GRAY(d)}</span>}>
      <dl className='d-nums is-three'>
        <div><dt>Matches</dt>{fact((t) => n(t, 'ranked'), compact)}</div>
        <div><dt><Why says='Around 60 to 75% is fair: the ratings mean something, and nobody is safe.'>The better one won</Why></dt>{fact((t) => ratio(n(t, 'ranked.expected'), n(t, 'ranked.expected') + n(t, 'ranked.upset')), share)}</div>
        <div><dt><Why says='Searched and stopped before somebody was found, out of all searches.'>Gave up looking</Why></dt>{fact((t) => { const met = [0, 1, 2, 3, 4].reduce((sum, i) => sum + n(t, `ranked.wait.${i}`), 0); return ratio(n(t, 'ranked.gaveup'), met + n(t, 'ranked.gaveup')); }, share, true)}</div>
      </dl>
      <h3><Why says='Six matches or more in 30 days, nine of ten won by the same one. Maybe friends, maybe one lets the other win. Repeats already count for little.'>Always the same winner</Why></h3>
      {pairs.length === 0 && <p className='d-dim'>No two like that in the last 30 days.</p>}
      {pairs.length > 0 && <ul className='d-rows'>{pairs.map((p) => <li key={p.winnerId + p.loserId}><Who id={p.winnerId} name={p.winner} /><span className='d-dim'>won {p.wins} of {p.games} against</span><Who id={p.loserId} name={p.loser} /><span className='d-dim'>{dayLabel(p.lastDay)}</span></li>)}</ul>}
    </Box>
  );
}

// ── The last matches ─────────────────────────────────────────────────────────
function Last() {
  const { data } = useKept<{ matches: MatchRow[] }>('/api/admin/metrics/matches-by-time?limit=100');
  if (!data) return null;
  const mode = (m: MatchRow) => (m.offline ? 'Practice' : modeWord(m.mode ?? ''));
  return (
    <Sheet<MatchRow> title='The last matches' why='The last hundred, one row for each person in each match.' name='last-matches' rows={data.matches} keyOf={(m) => String(m.id)} className='is-long' empty='Every match somebody plays shows up here, the newest first.'
      cols={[
        { id: 'who', word: 'Player', raw: (m) => m.playerName, of: (m) => <><Who id={m.playerId} name={m.playerName} />{m.won && <i className='d-mark is-staff'>Won</i>}{m.partial && <i className='d-mark is-bad'>Left early</i>}</> },
        { id: 'mode', word: 'Mode', raw: mode, of: mode },
        { id: 'kills', word: 'Kills', raw: (m) => m.kills, of: (m) => fmt(m.kills) },
        { id: 'deaths', word: 'Deaths', raw: (m) => m.deaths, of: (m) => fmt(m.deaths) },
        { id: 'hits', word: 'Hits', raw: (m) => m.accuracy, of: (m) => `${Math.round(m.accuracy)}%` },
        { id: 'ms', word: 'Time', raw: (m) => m.durationMs ?? null, of: (m) => (m.durationMs ? minutes(m.durationMs) : '–') },
        { id: 'coins', word: 'Coins', raw: (m) => m.credits ?? null, of: (m) => (m.credits ? fmt(m.credits) : '–') },
        { id: 'at', word: 'When', raw: (m) => new Date(m.ts).toISOString(), of: (m) => ago(m.ts) },
      ]} />
  );
}
