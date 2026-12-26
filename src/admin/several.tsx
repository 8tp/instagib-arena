// What Growth, Game, Economy and Tech share: which days, a number for all of them next
// to the same number of days before, groups as bars, and a table that sorts and saves.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { SPANS } from '../game/staff-lists';
import type { Days, Span } from './desk';
import { useKept, type Kept } from './desk-core';
import { Chips } from './Act';
import { compact } from './format';
import { showNum, share, type Num } from './numbers';
import { Against, Box, Csv, Nothing, Why, Wrong } from './parts';

export type Back = (typeof SPANS)[number];
// ── Which days ───────────────────────────────────────────────────────────────
const WORDS = SPANS.map((s) => [String(s), `${s} days`] as const);
let last: Back = 30; // the same on the next page
function useDays(fresh: string): { back: Back; pick: ReactNode; got: Kept<Days> } {
  const [back, setBack] = useState<Back>(last);
  const got = useKept<Days>(`/api/admin/days?back=${back}`, 5 * 60_000);
  const { reload } = got, filling = !!got.data?.filling;
  useEffect(() => {
    if (!filling) return;
    const t = window.setInterval(() => void reload(), 3000);
    return () => window.clearInterval(t);
  }, [filling, reload]);
  const pick = <div className='d-bar'><Chips label='Days' value={String(back)} of={WORDS} onChange={(v) => { last = Number(v) as Back; setBack(last); }} /><span className='d-dim'>{got.data && against(got.data, fresh)}</span></div>;
  return { back, pick, got };
}
// What the numbers stand next to, said once. `fresh`: what on this page is only counted
// since the release (server/day-totals.ts).
const date = (day: number): string => new Date(day * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
function against(d: Days, fresh: string): string {
  if (d.filling) return 'Older days are being added up…';
  const from = (first: number): string => date(first + Math.ceil(1.8 * d.back)); // see fair()
  const first = d.days.find((x) => x.totals)?.day;
  const old = fair(d) ? `Next to the ${d.back} days before` : first === undefined ? 'The first day is over at midnight, London time' : `Compares from ${from(first)}`;
  return !fresh || fair(d, true) ? old : `${old}. ${fresh} ${d.now.counted ? 'since' : 'from'} ${date(d.since)}, compared from ${from(d.since)}`;
}
// A page made of days: the choice on top, and what is made of them once they are here.
export function DaysPage({ fresh, children }: { fresh: string; children: (d: Days, when: string) => ReactNode }) {
  const { back, pick, got } = useDays(fresh);
  const [d, setD] = useState<Days | null>(null); // stays until the other days are here
  if (got.data && got.data !== d) setD(got.data);
  return (
    <div className='d-days'>
      {pick}
      {!got.data && got.wrong && <Wrong says={got.wrong} again={() => void got.reload()} />}
      {d && !got.wrong && <div className='d-days-in' aria-busy={d.back !== back}>{children(d, `in the ${d.back} days before`)}</div>}
    </div>
  );
}
// Fewer days than now: there is nothing fair to compare with. `fresh`: for what is only
// counted since the release.
export const fair = (d: Days, fresh = false): boolean => (fresh ? d.before.counted >= d.now.counted * 0.8 && d.before.counted > 0 : d.before.known >= d.now.known * 0.8 && d.before.known > 0);
// For what is about everybody: guests are in it on both sides, or on neither.
export const alike = (d: Days): boolean => (d.now.counted ? fair(d, true) && d.before.counted === d.before.known : fair(d));

// ── One number over all of them ──────────────────────────────────────────────
// daily: said per day. fresh: counted since the release. all: about everybody.
export type Many = Num & { daily?: true; fresh?: true; all?: true };
const aDay = (n: number): string => (n < 10 ? n.toFixed(1).replace('.0', '') : compact(n));
const over = (num: Many, s: Span): number | null => {
  const days = num.fresh ? s.counted : s.known;
  if (days === 0) return null;
  const v = num.of(s.sum);
  return v === null ? null : num.daily ? v / days : v;
};
export function Figure({ num: given, d, when }: { num: Many; d: Days; when: string }) {
  const num = given.daily && !given.show ? { ...given, show: aDay } : given;
  const now = over(num, d.now);
  return (
    <div className='d-tile'>
      <h2><Why says={num.how}>{num.word}</Why></h2>
      <b className='k-big'>{showNum(num, now)}</b>
      <Against now={now} was={(num.all ? alike(d) : fair(d, num.fresh)) ? over(num, d.before) : null} num={num} when={when} />
    </div>
  );
}

// ── Groups as bars ───────────────────────────────────────────────────────────
export type Group = { id: string; word: string; n: number; was?: number | null; how?: string; mark?: string; color?: string; more?: string };
// A bar is a share of all of them. `show`: the numbers themselves, and the longest bar
// fills the row. `more`: what stands at the end instead of what it was before.
export function Groups({ list, show, empty }: { list: Group[]; show?: (n: number) => string; empty: string }) {
  const all = list.reduce((n, g) => n + g.n, 0);
  if (all <= 0) return <Nothing title='Nothing counted yet'>{empty}</Nothing>;
  const most = show ? Math.max(...list.map((g) => g.n)) : all;
  const wasAll = list.reduce((n, g) => n + (g.was ?? 0), 0);
  return (
    <ul className='d-groups'>
      {list.map((g) => {
        const was = g.was === null || g.was === undefined || wasAll <= 0 ? null : show ? show(g.was) : share(g.was / wasAll);
        return (
          <li key={g.id}>
            <span>{g.how ? <Why says={g.how}>{g.word}</Why> : g.word}{g.mark && <i className='d-mark is-bad'>{g.mark}</i>}</span>
            <i><i style={{ width: `${Math.max(g.n ? 0.6 : 0, (g.n / Math.max(1e-9, most)) * 100)}%`, background: g.color }} />{was !== null && !show && <i className='is-was' style={{ left: `${Math.min(100, ((g.was ?? 0) / wasAll) * 100)}%` }} />}</i>
            <b>{show ? show(g.n) : share(g.n / all)}</b>
            <span className='d-dim'>{g.more ?? (was === null ? '' : `was ${was}`)}</span>
          </li>
        );
      })}
    </ul>
  );
}
const groupsCsv = (list: Group[]) => () => [['group', 'now', 'before'], ...list.map((g) => [g.word, g.n, g.was ?? ''])];
// The groups `key.0`, `key.1` … of a total, with their words.
export const stepsOf = (d: Days, key: string, words: readonly string[], compare = fair(d, true)): Group[] =>
  words.map((word, i) => ({ id: String(i), word, n: d.now.sum[`${key}.${i}`] ?? 0, was: compare ? d.before.sum[`${key}.${i}`] ?? 0 : null }));
export function GroupBox({ title, why, list, show, empty, name }: { title: string; why: string; list: Group[]; show?: (n: number) => string; empty: string; name: string }) {
  return <Box title={title} why={why} right={list.some((g) => g.n > 0) && <Csv name={name} rows={groupsCsv(list)} />}><Groups list={list} show={show} empty={empty} /></Box>;
}

// ── A table ──────────────────────────────────────────────────────────────────
export type Col<T> = { id: string; word: string; how?: string; of: (row: T) => ReactNode; raw: (row: T) => string | number | null; hot?: (row: T) => boolean };
// The first column names the row; the others sort at a press. `top`: a row that stays on
// top, like all of them together.
export function Sheet<T>({ title, why, note, name, cols, rows, top, keyOf, first, empty, className }: { title: string; why?: string; note?: string; name: string; cols: Col<T>[]; rows: T[]; top?: T; keyOf: (row: T) => string; first?: string; empty: string; className?: string }) {
  const [by, setBy] = useState(first ?? '');
  const sorted = useMemo(() => {
    const col = cols.find((c) => c.id === by);
    const v = (r: T): number => { const x = col?.raw(r); return typeof x === 'number' ? x : -Infinity; };
    return col ? [...rows].sort((a, b) => v(b) - v(a)) : rows;
  }, [rows, cols, by]);
  return (
    <Box title={title} why={why} className={className} right={rows.length > 0 && <>{note && <span className='d-key'>{note}</span>}<Csv name={name} rows={() => [cols.map((c) => c.word), ...(top ? [top, ...sorted] : sorted).map((r) => cols.map((c) => c.raw(r)))]} /></>}>
      {rows.length === 0 && <Nothing title='Nothing yet'>{empty}</Nothing>}
      {rows.length > 0 && (
        <div className='d-wide'>
          <table className='d-table is-tight'>
            <thead><tr>{cols.map((c, i) => (
              <th key={c.id} scope='col' className={i ? 'is-num' : ''} aria-sort={by === c.id ? 'descending' : undefined}>
                {i ? <button type='button' onClick={() => setBy(c.id)}>{c.how ? <Why says={c.how} side='right'>{c.word}</Why> : c.word}</button> : c.word}
              </th>
            ))}</tr></thead>
            <tbody>{(top ? [top, ...sorted] : sorted).map((r) => (
              <tr key={keyOf(r)} className={r === top ? 'is-all' : undefined}>{cols.map((c, i) => (i ? <td key={c.id} className={c.hot?.(r) ? 'is-hot' : by === c.id ? 'is-sorted' : ''}>{c.of(r)}</td> : <th key={c.id} scope='row'>{c.of(r)}</th>))}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Box>
  );
}
