// What the server saw when somebody was reported, next to how they usually play, and
// who else they may be. Shared by the queue and a player's page.
import { Sym } from '../kit';
import { mapName } from '../screens/live/map-names';
import type { ActionView, CareerFacts, ChatLine, MatchFacts, MaybeSame, PersonView, ReportView } from './people';
import { useDesk } from './desk-core';
import { modeWord } from './game-words';
import { minutes, share } from './numbers';
import { Who, Why } from './parts';
import { ACTION, REASON, REASON_SYM } from './people-words';
import { takeBack } from './Act';
import { ago, at, clock, old, until } from './when';

const ratio = (a: number, b: number): string => (b ? (a / b).toFixed(2) : a ? String(a) : '–');
type Usual = { career?: CareerFacts; recent: PersonView['recent'] };
type Line = { word: string; how: string; of: (m: MatchFacts) => string; usual?: (u: Usual) => string };
const LINES: Line[] = [
  { word: 'Kills and deaths', how: 'Against people only, bots don’t count.', of: (m) => `${m.kills} and ${m.deaths}`, usual: ({ career }) => (career ? `${ratio(career.kills, career.deaths)} kills a death` : '–') },
  { word: 'Kills a minute', how: 'Usually: their last 30 matches against people.', of: (m) => (m.secs > 20 ? (m.kills / (m.secs / 60)).toFixed(1) : '–'), usual: ({ recent }) => recent?.perMinute.toFixed(1) ?? '–' },
  { word: 'Shots that hit', how: 'Of all shots, at people and bots.', of: (m) => (m.shots ? `${share(m.hits / m.shots)} of ${m.shots}` : '–'), usual: ({ career, recent }) => { const a = recent?.accuracy ?? career?.accuracy; return a === null || a === undefined ? '–' : share(a); } },
  { word: 'Headshots', how: 'Of their kills.', of: (m) => (m.kills ? `${share(m.headshots / m.kills)}` : '–'), usual: ({ career }) => (career?.kills ? share(career.headshots / career.kills) : '–') },
  { word: 'From sight to shot', how: 'From the moment they could see somebody to the shot that hit, the middle one. Good players need about 200 ms or more; much less, many times, is not a person.', of: (m) => (m.sight ? `${m.sight.ms} ms in ${m.sight.n} ${m.sight.n === 1 ? 'kill' : 'kills'}` : '–') },
  { word: 'Controller', how: 'They say they play with a controller, but three matches in a row something else turned the view. It can be a program that makes a controller out of a mouse, a changed page, or a controller we don’t know. In those matches they lost the aim assist and the controller beside their name, nothing else.', of: (m) => (m.odd ? 'Didn’t fit three times' : '–') },
  { word: 'Best run', how: 'Kills in a row without dying.', of: (m) => String(m.streak) },
  { word: 'Ping', how: 'How long a message to the server and back takes.', of: (m) => `${m.ping} ms` },
  { word: 'Stood still', how: 'Seconds without moving or shooting when the report came in.', of: (m) => (m.idle >= 10 ? `${m.idle} s` : '–') },
  { word: 'Left early', how: 'Quit, or the line broke, before the match was over. Usually: of their last 30.', of: (m) => (m.left === 'quit' ? 'Quit' : m.left === 'dropped' ? 'Line broke' : 'No'), usual: ({ recent }) => (recent ? `${recent.left} of ${recent.n}` : '–') },
];
const SEVERAL = 3;

// One column for each match they were reported in, and "usually" at the end.
export function MatchTable({ reports, career, recent }: { reports: ReportView[]; career?: CareerFacts; recent: PersonView['recent'] }) {
  const byMatch = new Map<string, { m: MatchFacts; at: number }>();
  for (const r of reports) if (r.facts.match) { const k = `${r.facts.match.began}`; const had = byMatch.get(k); if (!had || had.at < r.at) byMatch.set(k, { m: r.facts.match, at: r.at }); } // the later one saw more
  const list = [...byMatch.values()].sort((a, b) => b.at - a.at).slice(0, SEVERAL);
  if (list.length === 0) return null;
  const lines = LINES.filter((l) => list.some(({ m }) => !['–', 'No'].includes(l.of(m))));
  const same = list.some(({ m }) => m.sameNet);
  return (
    <>
      <table className='d-facts'>
        <thead><tr><td />{list.map(({ m, at: t }) => <th key={m.began} scope='col'><b>{m.ranked ? 'Ranked' : modeWord(m.mode)}</b>{mapName(m.map)}, {minutes(m.secs * 1000)} in<span>{at(t)}</span></th>)}<th scope='col' className='is-usual'><b>Usually</b>{career?.games ?? 0} matches</th></tr></thead>
        <tbody>
          {lines.map((l) => <tr key={l.word}><th scope='row'><Why says={l.how}>{l.word}</Why></th>{list.map(({ m }) => <td key={m.began}>{l.of(m)}</td>)}<td className='is-usual'>{l.usual?.({ career, recent }) ?? ''}</td></tr>)}
        </tbody>
      </table>
      {byMatch.size > SEVERAL && <p className='d-dim'>And {byMatch.size - SEVERAL} more matches.</p>}
      {same && <p className='d-note'><Sym name='eye' />Somebody who reported them plays from the same address. That can be a fight at home.</p>}
    </>
  );
}

export function Reports({ list }: { list: ReportView[] }) {
  return (
    <ul className='d-reports'>
      {list.map((r) => (
        <li key={r.id}>
          <Sym name={REASON_SYM[r.reason]} /><b>{REASON[r.reason]}</b>
          <span className='d-by'>by <Who id={r.by.id} name={r.by.name} />{r.by.made > 1 && <span className='d-dim'>{r.by.made} reports so far, {r.by.useful || 'none'} of them right</span>}</span>
          <span className='d-dim' title={at(r.at)}>{r.outcome ? (r.outcome === 'acted' ? 'Something was done' : 'Nothing wrong') : ago(r.at)}</span>
        </li>
      ))}
    </ul>
  );
}

// What they wrote around the report, each line once.
export function Said({ lines: all }: { lines: ChatLine[] }) {
  const lines = [...new Map(all.map((l) => [`${l.at}${l.text}`, l])).values()].sort((a, b) => a.at - b.at);
  if (lines.length === 0) return null;
  return (
    <section>
      <h3>What they wrote</h3>
      <ul className='d-said'>{lines.map((l) => <li key={`${l.at}${l.text}`}><span className='d-dim'>{clock(l.at)}{l.menu && ', menu'}</span>{l.text}</li>)}</ul>
    </section>
  );
}

export function Maybe({ list }: { list: MaybeSame[] }) {
  if (list.length === 0) return null;
  return (
    <section>
      <h3><Why says='Accounts that played from the same address. A family, a school or a phone network looks the same, so this proves nothing and stops nobody.'>Maybe the same person</Why></h3>
      <ul className='d-maybe'>
        {list.map((m) => (
          <li key={m.id}><Who id={m.id} name={m.name} />{m.suspended ? <i className='d-mark is-bad'>Suspended</i> : m.muted && <i className='d-mark is-bad'>Muted</i>}
            <span className='d-dim'>{old(m.since)}, last there {ago(m.last)}, {m.behind} {m.behind === 1 ? 'account' : 'accounts'} behind that address</span></li>
        ))}
      </ul>
    </section>
  );
}

// What was done before, newest first; what still counts can be taken back.
export function Before({ name, list }: { name: string; list: ActionView[] }) {
  const { did } = useDesk();
  if (list.length === 0) return null;
  return (
    <section>
      <h3>What we did</h3>
      <ul className='d-before'>
        {list.map((a) => (
          <li key={a.id} data-off={a.undoneAt || !a.on ? '' : undefined}>
            <Sym name={ACTION[a.kind].sym} />
            <b>{ACTION[a.kind].word}{(a.kind === 'mute' || a.kind === 'suspend') && a.on && !a.undoneAt && `, ${until(a.until)}`}</b>
            <span>{[a.reason && REASON[a.reason], a.old && `was ${a.old}`, a.note].filter(Boolean).join('. ')}</span>
            <span className='d-dim'>{a.undoneAt ? `Taken back by ${a.undoneBy}, ${ago(a.undoneAt)}` : `${a.by}, ${ago(a.at)}`}</span>
            {!a.undoneAt && a.on && a.kind !== 'note' && <button type='button' className='d-link' onClick={() => void takeBack(a.id).then((ok) => did(ok ? `Taken back for ${name}` : 'That couldn’t be taken back'))}>Take back</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Marks({ p }: { p: Pick<PersonView, 'guest' | 'admin' | 'verified' | 'standing'> }) {
  return (
    <>
      {p.admin && <i className='d-mark is-staff'>Staff</i>}
      {p.verified && <i className='d-mark'>Checked</i>}
      {p.guest && <i className='d-mark'>Guest</i>}
      {p.standing.suspended !== null && <i className='d-mark is-bad'>Suspended {until(p.standing.suspended)}</i>}
      {p.standing.muted !== null && p.standing.suspended === null && <i className='d-mark is-bad'>Muted {until(p.standing.muted)}</i>}
      {p.standing.offBoards && <i className='d-mark is-bad'>Off the boards</i>}
    </>
  );
}
