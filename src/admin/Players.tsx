// Everybody with an account, sixty at a time, sorted by whatever is pressed.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Slab, TextField } from '../kit';
import { getJSON } from './api';
import type { PlayerList, PlayerSort } from '../game/staff-lists';
import type { PlayerLine, Players as Page } from './desk';
import { useDesk } from './desk-core';
import { compact, fmt } from './format';
import { share } from './numbers';
import { Csv, Nothing, Why, Wrong } from './parts';
import { Chips } from './Act';
import { ago, old } from './when';

const LISTS: (readonly [PlayerList, string])[] = [['all', 'All'], ['new', 'New this week'], ['reported', 'Reported'], ['stopped', 'Stopped'], ['staff', 'Staff'], ['guests', 'Guests']];
const EMPTY: Record<PlayerList, string> = {
  all: 'Accounts show up here once somebody makes one.', new: 'Nobody made an account in the last seven days.', reported: 'Players somebody reported show up here.',
  stopped: 'Players who are muted, suspended or off the leaderboards show up here.', staff: 'Accounts with the admin role show up here.', guests: 'Guests who own something show up here.',
};
type Col = { id: PlayerSort; word: string; how?: string; of: (p: PlayerLine) => string };
const kd = (p: PlayerLine): string => (p.kills + p.deaths ? (p.kills / Math.max(1, p.deaths)).toFixed(2) : '–');
const COLS: Col[] = [
  { id: 'level', word: 'Level', of: (p) => String(p.level) },
  { id: 'games', word: 'Matches', of: (p) => fmt(p.games) },
  { id: 'kd', word: 'K/D', how: 'Kills for each death. Sorted, it leaves out who has fewer than 5 matches.', of: kd },
  { id: 'accuracy', word: 'Hits', how: 'Of all their shots, the ones that hit. Sorted, it leaves out who has fired fewer than 100.', of: (p) => (p.accuracy === null ? '–' : share(p.accuracy)) },
  { id: 'rating', word: 'Rating', how: 'Ranked. A dash: never played it.', of: (p) => (p.rating === null ? '–' : fmt(p.rating)) },
  { id: 'coins', word: 'Coins', of: (p) => compact(p.coins) },
  { id: 'reports', word: 'Reports', how: 'The ones still open.', of: (p) => (p.reports ? String(p.reports) : '') },
  { id: 'new', word: 'Made', of: (p) => old(p.made).replace(/ old$|^made /, '') },
  { id: 'seen', word: 'Seen', how: 'The last time something of theirs changed: a match, a case, a login.', of: (p) => ago(p.seen) },
];

export function Players() {
  const { open, changed } = useDesk();
  const [list, setList] = useState<PlayerList>('all');
  const [sort, setSort] = useState<PlayerSort>('seen');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 160);
    return () => window.clearTimeout(t);
  }, [text]);
  const url = useMemo(() => `/api/admin/players?${new URLSearchParams({ list, sort, q })}`, [list, sort, q]);
  const [got, setGot] = useState<{ url: string; page: Page } | null>(null);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    void getJSON<Page>(url).then((r) => {
      if (!on) return;
      setWrong(r.ok ? '' : r.message);
      if (r.ok) setGot({ url, page: r.data });
    });
    return () => { on = false; };
  }, [url, again, changed]);
  const more = useCallback(async () => {
    if (!got || busy) return;
    setBusy(true);
    const r = await getJSON<Page>(`${got.url}&from=${got.page.players.length}`);
    setBusy(false);
    if (r.ok) setGot((g) => (g?.url === got.url ? { url: g.url, page: { all: r.data.all, players: [...g.page.players, ...r.data.players.filter((p) => !g.page.players.some((o) => o.id === p.id))] } } : g));
  }, [got, busy]);
  const people = got?.page.players ?? [];

  return (
    <div className='d-players'>
      <div className='d-bar'>
        <TextField label='Name' hideLabel value={text} onChange={setText} placeholder='Name' autoComplete='off' spellCheck={false} maxLength={40} autoFocus />
        <Chips label='Show' value={list} of={LISTS} onChange={setList} />
        <span className='d-dim'>{got ? `${fmt(got.page.all)} ${got.page.all === 1 ? 'player' : 'players'}` : ''}</span>
        <Csv name={`players-${list}`} rows={() => [
          ['name', 'id', 'level', 'matches', 'kills', 'deaths', 'accuracy', 'rating', 'coins', 'open reports', 'made', 'seen'],
          ...people.map((p) => [p.name, p.id, p.level, p.games, p.kills, p.deaths, p.accuracy, p.rating, p.coins, p.reports, new Date(p.made).toISOString(), new Date(p.seen).toISOString()]),
        ]} />
      </div>
      {wrong && !people.length && <Wrong says={wrong} again={() => setAgain((n) => n + 1)} />}
      {got && !people.length && <Nothing sym='people' title={q ? `Nobody is called “${q}”` : 'Nobody here'}>{q ? 'Part of a name is enough.' : EMPTY[list]}</Nothing>}
      {people.length > 0 && (
        <div className='d-scroll k-more'>
          <table className='d-table'>
            <thead>
              <tr>
                <th scope='col'>Player</th>
                {COLS.map((c) => (
                  <th key={c.id} scope='col' className='is-num' aria-sort={sort === c.id ? 'descending' : undefined}>
                    <button type='button' onClick={() => setSort(c.id)}>{c.how ? <Why says={c.how} side='right'>{c.word}</Why> : c.word}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} onClick={() => open(p.id)}>
                  <th scope='row'>
                    <button type='button' className='d-who'>{p.name}</button>
                    {p.admin && <i className='d-mark is-staff'>Staff</i>}{p.verified && <i className='d-mark'>Checked</i>}{p.guest && list !== 'guests' && <i className='d-mark'>Guest</i>}
                    {p.suspended && <i className='d-mark is-bad'>Suspended</i>}{p.muted && <i className='d-mark is-bad'>Muted</i>}{p.offBoards && <i className='d-mark is-bad'>Off the boards</i>}
                  </th>
                  {COLS.map((c) => <td key={c.id} className={c.id === 'reports' && p.reports ? 'is-hot' : c.id === sort ? 'is-sorted' : ''}>{c.of(p)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {got && got.page.all > people.length && <Slab small busy={busy} onClick={() => void more()}>{Math.min(60, got.page.all - people.length)} more</Slab>}
        </div>
      )}
    </div>
  );
}
