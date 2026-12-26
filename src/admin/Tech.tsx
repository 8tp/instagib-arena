// Tech: how the game runs for players, what breaks in their browsers, and how the server
// is doing. Counts and groups, nobody singled out.
import { FPS_STEPS, LOAD_STEPS } from '../game/count-groups';
import type { BrowserError, Days, Tech as Now, Totals } from './desk';
import { useKept } from './desk-core';
import { compact, fmt } from './format';
import { share } from './numbers';
import { Box, dayName, Why, Wrong } from './parts';
import { DaysPage, fair, Figure, GroupBox, Sheet, stepsOf, type Group, type Many } from './several';

const n = (t: Totals, key: string): number => t[key] ?? 0;
const all = (t: Totals, key: string, from: number, to: number): number => { let x = 0; for (let i = from; i < to; i++) x += n(t, `${key}.${i}`); return x; };
const part = (key: string, from: number, steps: number) => (t: Totals): number | null => { const x = all(t, key, 0, steps); return x ? all(t, key, from, steps) / x : null; };
const until = (key: string, to: number, steps: number) => (t: Totals): number | null => { const x = all(t, key, 0, steps); return x ? all(t, key, 0, to) / x : null; };
const FPS = FPS_STEPS.length + 1, LOADS = LOAD_STEPS.length + 1;

const FIGURES: Many[] = [
  { word: 'Runs smooth', how: `${FPS_STEPS[1]} frames a second or more, out of all matches that told us, after 45 seconds of play.`, show: share, part: true, fresh: true, good: 'up', of: part('fps', 2, FPS) },
  { word: 'Menu in 4 seconds', how: 'From opening the page to a menu that can be used, out of all visits.', show: share, part: true, fresh: true, good: 'up', of: until('menuload', 3, LOADS) },
  { word: 'Broke in a browser, a day', how: 'Times something in the game stopped with an error. One person can count more than once.', daily: true, fresh: true, good: 'down', of: (t) => n(t, 'tech.crash') },
  { word: 'Server hitches, a day', how: 'Times the server was more than 50 ms late with a step. From about 60 ms on, players feel it.', daily: true, fresh: true, good: 'down', of: (t) => n(t, 'tech.slow') },
  { word: 'Server errors, a day', how: 'Times the server answered that something went wrong on our side.', daily: true, fresh: true, good: 'down', of: (t) => n(t, 'tech.errors') },
];
const steps = (list: readonly number[], say: (n: number) => string, first: string, last: string): string[] => [first, ...list.slice(1).map((s, i) => `${say(list[i])} to ${say(s)}`), last];
const FPS_WORDS = steps(FPS_STEPS, String, `Under ${FPS_STEPS[0]}`, `${FPS_STEPS[3]} and more`);
const sec = (ms: number): string => `${ms / 1000}`;
const LOAD_WORDS = steps(LOAD_STEPS, sec, 'Under 1 s', 'Over 15 s').map((w) => (/ to /.test(w) ? `${w} s` : w));
const BROWSERS: [string, string][] = [['chrome', 'Chrome'], ['edge', 'Edge'], ['firefox', 'Firefox'], ['safari', 'Safari'], ['opera', 'Opera'], ['samsung', 'Samsung Internet'], ['other', 'Something else']];
const SYSTEMS: [string, string][] = [['windows', 'Windows'], ['mac', 'Mac'], ['linux', 'Linux'], ['chromeos', 'Chromebook'], ['android', 'Android'], ['ios', 'iPhone and iPad'], ['other', 'Something else']];
const kinds = (d: Days, key: string, words: [string, string][]): Group[] => words.map(([id, word]) => ({ id, word, n: n(d.now.sum, `${key}.${id}`), was: fair(d, true) ? n(d.before.sum, `${key}.${id}`) : null })).filter((g) => g.n > 0 || (g.was ?? 0) > 0).sort((a, b) => b.n - a.n);
const looks = (d: Days): Group[] => ([['full', 'Everything on'], ['own', 'Some of it off'], ['fast', 'Fast mode']] as const).map(([id, word]) => {
  const x = n(d.now.sum, `look.${id}`), slow = n(d.now.sum, `look.${id}.slow`);
  return { id, word, n: x, was: fair(d, true) ? n(d.before.sum, `look.${id}`) : null, how: x ? `${share(slow / x)} of them run under ${FPS_STEPS[1]} frames a second.` : undefined };
});

export function Tech() {
  return (
    <DaysPage fresh='Everything here but the server: counted'>
      {(d, when) => (
        <>
          <div className='d-tiles'>{FIGURES.map((f) => <Figure key={f.word} num={f} d={d} when={when} />)}</div>
          <Right back={d.back} />
          <div className='d-three'>
            <GroupBox title='Frames a second' name='fps' list={stepsOf(d, 'fps', FPS_WORDS)} why='The usual one of each match, after 45 seconds of play.' empty='After 45 seconds of a match every game says once how fast it runs.' />
            <GroupBox title='In the slowest seconds' name='fps-low' list={stepsOf(d, 'fpslow', FPS_WORDS)} why='The third slowest of the same 45 seconds: what a big fight feels like.' empty='The slowest seconds of the same matches show up here.' />
            <GroupBox title='Graphics' name='graphics' list={looks(d)} why='What they have set. Fast mode comes on by itself on a slow computer.' empty='How many play with everything on, and how many in Fast mode.' />
          </div>
          <div className='d-two'>
            <GroupBox title='Until the menu is there' name='menu-loading' list={stepsOf(d, 'menuload', LOAD_WORDS)} why='From opening the page to a menu that can be used.' empty='Each visit says once how long the menu took.' />
            <GroupBox title='Until a match is there' name='match-loading' list={stepsOf(d, 'matchload', LOAD_WORDS)} why='The map and everything in it, for the first match of a visit.' empty='Each visit says once how long its first match took to load.' />
          </div>
          <div className='d-two'>
            <GroupBox title='Browsers' name='browsers' list={kinds(d, 'browser', BROWSERS)} why='Counted once a visit, when the menu is there.' empty='Which browsers people play in.' />
            <GroupBox title='Computers' name='systems' list={kinds(d, 'system', SYSTEMS)} why='Counted once a visit, when the menu is there.' empty='Windows, Mac, Linux, phones.' />
          </div>
        </>
      )}
    </DaysPage>
  );
}

// ── The server and what broke ────────────────────────────────────────────────
const size = (b: number): string => (b < 1e6 ? `${fmt(b / 1000)} KB` : b < 1e9 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB` : `${(b / 1e9).toFixed(1)} GB`);
const upFor = (ms: number): string => { const h = ms / 3_600_000; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} hours` : `${Math.floor(h / 24)} days`; };
function Right({ back }: { back: number }) {
  const { data: t, wrong, reload } = useKept<Now>(`/api/admin/tech?back=${back}`, 60_000);
  if (!t) return wrong ? <Wrong says={wrong} again={() => void reload()} /> : null;
  const first = t.download.reduce((sum, f) => sum + f.bytes, 0);
  const facts: [string, string, string, string?][] = [
    ['On now', `${fmt(t.live.online)}`, `in ${fmt(t.live.rooms)} ${t.live.rooms === 1 ? 'match' : 'matches'}`],
    ['Behind', `${t.live.loopLagMs.toFixed(1)} ms`, `at worst ${fmt(t.live.loopLagMaxMs)} ms`, 'How late the server is with its next step, right now. Under 5 ms nobody notices.'],
    ['Memory', size(t.memory.now), `at most ${size(t.memory.most)}`, 'What the server uses, and the most since it started.'],
    ['Running for', upFor(t.up), 'since the last start'],
    ['Database', size(t.database), t.disk ? `${size(t.disk.free)} free` : '', 'Everything we keep, on the server’s disk.'],
    ['First download', first ? size(first) : '–', t.download[0] ? `most of it ${t.download[0].name}` : 'no build here', `What a first visit loads before the menu, packed: ${t.download.map((f) => `${f.name} ${size(f.bytes)}`).join(', ')}.`],
  ];
  return (
    <>
      <Box title='The server now'>
        <dl className='d-nums is-six'>{facts.map(([k, v, more, how]) => <div key={k}><dt>{how ? <Why says={how}>{k}</Why> : k}</dt><dd>{v}</dd><span className='d-dim'>{more}</span></div>)}</dl>
      </Box>
      <Sheet<BrowserError> title='What broke in browsers' why={`In the last ${Math.min(back, 30)} days. Addresses, numbers and names are cut out before anything is kept.`} name='browser-errors' first='n' rows={t.errors} keyOf={(e) => `${e.what} ${e.place}`} empty='When the game stops with an error in somebody’s browser, the words show up here with how often. Nothing about whose it was.'
        cols={[
          { id: 'what', word: 'What', raw: (e) => e.what, of: (e) => <code>{e.what}</code> },
          { id: 'place', word: 'Where', raw: (e) => e.place, of: (e) => e.place || '–' },
          { id: 'n', word: 'Times', raw: (e) => e.n, of: (e) => compact(e.n) },
          { id: 'first', word: 'First', raw: (e) => e.first, of: (e) => dayName(e.first) },
          { id: 'last', word: 'Last', raw: (e) => e.last, of: (e) => dayName(e.last) },
        ]} />
    </>
  );
}
