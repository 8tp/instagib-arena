// Growth: how far people get who are new, where visits come from, how many play and how
// long they stay.
import { LineChart } from './charts';
import { SITS } from '../game/count-groups';
import type { Day, Days, Totals } from './desk';
import { fmt } from './format';
import { NUMBERS, share, type Num } from './numbers';
import { Box, Csv, dayName, Nothing, Why } from './parts';
import { alike, DaysPage, fair, Figure, GroupBox, stepsOf, type Group, type Many } from './several';

const n = (t: Totals, key: string): number => t[key] ?? 0;
// Until guests are in every day that is shown: those with an account.
const PEOPLE: Many = { ...NUMBERS.people, word: 'People a day', daily: true, all: true };
const PLAYERS: Many = { ...NUMBERS.players, word: 'Players with an account a day', daily: true };
const everybody = (d: Days): boolean => d.now.counted > 0 && d.now.counted === d.now.known;
const FIGURES: Many[] = [
  { ...NUMBERS.accounts, word: 'New accounts a day', daily: true },
  { word: 'Time per person', how: 'In online matches, on a day they were there.', all: true, part: true, good: 'up', show: (m) => `${Math.round(m)} min`, of: (t) => { const p = n(t, 'players') + n(t, 'guests'); return p ? n(t, 'ms.who') / 60_000 / p : null; } },
  { word: 'Matches in a row', how: 'Matches with less than half an hour between them, practice too. The average.', all: true, part: true, good: 'up', show: (m) => m.toFixed(1), of: (t) => (t.sits ? n(t, 'sat') / t.sits : null) },
];
const SIT_WORDS = ['1', `${SITS[0]} to ${SITS[1] - 1}`, `${SITS[1]} to ${SITS[2] - 1}`, `${SITS[2]} or more`].map((w) => (w === '1' ? '1 match' : `${w} matches`));

export function Growth() {
  return (
    <DaysPage fresh='Guests and where visits come from: counted'>
      {(d, when) => (
        <>
          <div className='d-tiles'>{[everybody(d) ? PEOPLE : PLAYERS, ...FIGURES].map((f) => <Figure key={f.word} num={f} d={d} when={when} />)}</div>
          <div className='d-two is-wide-left'>
            <NewPeople d={d} />
            <GroupBox title='Where visits come from' name='visits' list={sources(d)} empty='Every page somebody opens from outside shows up here, by where it came from.'
              why='Each time somebody opens our site from somewhere else, and each time the game opens on Wavedash. We count the word, never the address.' />
          </div>
          <div className='d-two is-wide-left'>
            <PeopleChart d={d} />
            <GroupBox title='How long they stay' name='sittings' list={stepsOf(d, 'sits', SIT_WORDS, alike(d))} empty='Matches played in one go show up here.' why='Of all sittings: how many matches somebody plays in a row, with less than half an hour between them.' />
          </div>
        </>
      )}
    </DaysPage>
  );
}

// ── How far they get ─────────────────────────────────────────────────────────
type Step = { id: string; word: string; how: string; key: string; chain?: true };
const STEPS: Step[] = [
  { id: 'n', word: 'Picked a robot', how: 'New people: a robot of their own, as a guest or with an account. Everything below is a share of them.', key: 'first.n', chain: true },
  { id: 'case', word: 'Opened a case', how: 'On their first day or the one after.', key: 'first.case' },
  { id: 'match', word: 'Played a match', how: 'Practice counts. On their first day or the one after.', key: 'first.match', chain: true },
  { id: 'second', word: 'Played a second one', how: 'On their first day or the one after.', key: 'first.second', chain: true },
  { id: 'named', word: 'Made an account', how: 'A name and a password, so it is there on every computer.', key: 'first.named' },
  { id: 'next', word: 'Back the next day', how: 'The day after their first one, by the clock in London.', key: 'first.next', chain: true },
  { id: 'week', word: 'Back within a week', how: 'On any of the seven days after the first. Known once those are over, so this counts older days.', key: 'first.week', chain: true },
];
// Only days on which the step is known already count, for the step and for what it is a share of.
function reached(days: Day[], key: string): { n: number; of: number } {
  const known = days.flatMap((x) => (x.totals && key in x.totals ? [x.totals] : []));
  return { n: known.reduce((a, t) => a + t[key], 0), of: known.reduce((a, t) => a + n(t, 'first.n'), 0) };
}
function NewPeople({ d }: { d: Days }) {
  const [older, newer] = [d.days.slice(0, d.back), d.days.slice(d.back)];
  const rows = STEPS.map((s) => ({ s, now: reached(newer, s.key), was: reached(older, s.key) }));
  if (!rows[0].now.n) return <Box title='How far new people get'><Nothing sym='people' title='Nobody new yet'>Everybody who gets their first robot shows up here two days later: whether they played, came back, made an account.</Nothing></Box>;
  // Of those who came to a step, the smallest part that went on: that is where they leave.
  const chain = rows.filter((r) => r.s.chain);
  const kept = chain.slice(1, -1).map((r, i) => ({ id: r.s.id, part: share01(r.now) / Math.max(1e-9, share01(chain[i].now)) }));
  const worst = [...kept].sort((a, b) => a.part - b.part)[0];
  const looked = n(d.now.sum, 'step.new.web') + n(d.now.sum, 'step.new.wavedash');
  return (
    <Box
      title='How far new people get' why='People who came for the first time in these days. The thin line in a bar is the days before.'
      right={<Csv name='new-people' rows={() => [['step', 'people', 'of', 'share', 'share before'], ...rows.map(({ s, now, was }) => [s.word, now.n, now.of, share01(now), alike(d) ? share01(was) : ''])]} />}
    >
      <ul className='d-groups is-steps'>
        {rows.map(({ s, now, was }) => (
          <li key={s.id}>
            <span><Why says={s.how}>{s.word}</Why>{worst?.id === s.id && <i className='d-mark is-bad'>Most stop here</i>}</span>
            <i><i style={{ width: `${share01(now) * 100}%` }} />{alike(d) && was.of > 0 && s.id !== 'n' && <i className='is-was' style={{ left: `${Math.min(99.6, share01(was) * 100)}%` }} />}</i>
            <b>{now.of ? (s.id === 'n' ? fmt(now.n) : share(share01(now))) : '–'}</b>
            <span className='d-dim'>{!now.of ? 'not known yet' : s.id === 'n' ? '' : alike(d) && was.of > 0 ? `was ${share(share01(was))}` : `${fmt(now.n)} of ${fmt(now.of)}`}</span>
          </li>
        ))}
      </ul>
      {!everybody(d) && <p className='d-dim'>Before {dayName(d.since)} only people who made an account are known.</p>}
      {looked > 0 && <p className='d-dim'><Why says='Each time the menu opens for somebody without a robot. Whoever goes and comes back counts again, so these are visits, not people.'>{fmt(looked)} visits by people who hadn’t picked one yet</Why></p>}
    </Box>
  );
}
const share01 = (r: { n: number; of: number }): number => (r.of ? r.n / r.of : 0);

// ── Where from ───────────────────────────────────────────────────────────────
const FROM: [string, string, string][] = [
  ['from.wavedash', 'Wavedash', 'The game was opened there, or a link there leads to us.'],
  ['from.search', 'Search', 'Google, Bing, DuckDuckGo and the like.'],
  ['from.link', 'Another website', 'A forum, a list of games, a chat in the browser.'],
  ['from.invite', 'Invite', 'A link somebody copied out of the game.'],
  ['from.direct', 'Direct', 'Typed in, a bookmark, or an app that doesn’t say where the link was.'],
];
const sources = (d: Days): Group[] => FROM.map(([key, word, how]) => ({ id: key, word, how, n: n(d.now.sum, key), was: fair(d, true) ? n(d.before.sum, key) : null })).sort((a, b) => b.n - a.n);

// ── Day by day ───────────────────────────────────────────────────────────────
function PeopleChart({ d }: { d: Days }) {
  const line = (days: Day[], num: Num): (number | null)[] => days.map((x) => x.totals && num.of(x.totals));
  const [older, newer] = [d.days.slice(0, d.back), d.days.slice(d.back)];
  if (!d.now.known) return <Box title='People, day by day'><Nothing title='No day is over yet'>Tomorrow the first point stands here: how many people played.</Nothing></Box>;
  const people = line(newer, NUMBERS.people), players = line(newer, NUMBERS.players), from = people.findIndex((p) => p !== null);
  const main = from < 0 ? null : { key: 'now', label: 'Everybody', color: '#ffc71f', points: people };
  const before = alike(d) && { key: 'before', label: `${d.back} days before`, color: '#a898b0', points: line(older, main ? NUMBERS.people : NUMBERS.players), soft: true };
  return (
    <Box className='is-chart' title='People, day by day' why={`${NUMBERS.people.how}${before ? ` Gray: the ${d.back} days before.` : ''}`}
      right={<><span className='d-key'>{main && <><i className='is-now' />Everybody</>}<i className='is-part' />With an account{before && <><i />Before</>}</span><Csv name='people' rows={() => [['day', 'everybody', 'with an account', 'new accounts', 'matches'], ...newer.map((x, i) => [new Date(x.day * 86_400_000).toISOString().slice(0, 10), people[i], players[i], x.totals?.accounts ?? null, x.totals?.played ?? null])]} /></>}>
      <LineChart height='fill' labels={newer.map((x) => String(x.day))} xLabel={(s) => dayName(Number(s))} mark={from > 0 ? { at: from, word: 'Guests counted from here' } : undefined}
        series={[...(before ? [before] : []), { key: 'players', label: 'With an account', color: '#3987e5', points: players, thin: true }, ...(main ? [main] : [])]} />
    </Box>
  );
}
