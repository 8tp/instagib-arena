// Mouse, controller, and controller with its aim assist, next to each other for people who
// have played about as much (server/aim-counts.ts). The assist is meant to stay so small
// that a mouse is still clearly better: this is where we see whether it does.
import { AIM_LEVELS } from '../game/count-groups';
import { compact } from './format';
import type { Days, Totals } from './desk';
import { share } from './numbers';
import { Sheet, type Col } from './several';

const WITH = [['keys', 'Mouse'], ['pad', 'Controller, no assist'], ['help', 'Controller, aim assist'], ['gyro', 'Controller, gyro'], ['touch', 'Touch']] as const;
const LEVELS = ['All levels', `Level 1 to ${AIM_LEVELS[0] - 1}`, ...AIM_LEVELS.slice(1).map((l, i) => `${AIM_LEVELS[i]} to ${l - 1}`), `${AIM_LEVELS[AIM_LEVELS.length - 1]} and up`];
type What = 'n' | 'ms' | 'shots' | 'hits' | 'kills' | 'deaths';
type Row = { id: string; word: string; level: number } & Record<What, number>;
const rowsOf = (t: Totals): Row[] => LEVELS.flatMap((_, level) => WITH.flatMap(([id, word]): Row[] => {
  const of = (what: What): number => LEVELS.slice(1).reduce((sum, _l, i) => sum + (level === 0 || level === i + 1 ? t[`aim.${id}.${i}.${what}`] ?? 0 : 0), 0);
  const row = { id: `${id}${level}`, word, level, n: of('n'), ms: of('ms'), shots: of('shots'), hits: of('hits'), kills: of('kills'), deaths: of('deaths') };
  return row.n ? [row] : [];
}));
const by = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const one = (v: number | null): string => (v === null ? '–' : v.toFixed(v < 10 ? 2 : 1));
const minute = (what: What) => (r: Row): number | null => by(r[what], r.ms / 60_000);
const COLS: Col<Row>[] = [
  { id: 'with', word: 'Aims with', raw: (r) => r.word, of: (r) => r.word },
  { id: 'level', word: 'Level', how: 'How much they have played. Not how good they are: that is what the rest says.', raw: (r) => LEVELS[r.level], of: (r) => LEVELS[r.level] },
  { id: 'n', word: 'Matches', how: 'Below a hundred or so the numbers are mostly luck.', raw: (r) => r.n, of: (r) => compact(r.n) },
  { id: 'hits', word: 'Hits a minute', raw: minute('hits'), of: (r) => one(minute('hits')(r)) },
  { id: 'accuracy', word: 'Shots that hit', raw: (r) => by(r.hits, r.shots), of: (r) => { const v = by(r.hits, r.shots); return v === null ? '–' : share(v); } },
  { id: 'kills', word: 'Kills a minute', raw: minute('kills'), of: (r) => one(minute('kills')(r)) },
  { id: 'kd', word: 'K/D', raw: (r) => by(r.kills, r.deaths), of: (r) => one(by(r.kills, r.deaths)) },
];
export function Aims({ d }: { d: Days }) {
  const { sum } = d.now, odd = sum['aim.odd'] ?? 0;
  return (
    <Sheet title='What they aim with' name='aims' cols={COLS} rows={rowsOf(sum)} keyOf={(r) => r.id}
      why='Online matches with people in them, without ranked: there is no aim assist there. Whoever changed in between is left out.'
      note={odd ? `${compact(odd)} left out: the view didn’t turn like their stick` : ''}
      empty='Once somebody finishes a match with a controller or a mouse, how it went shows up here, with and without aim assist.' />
  );
}
