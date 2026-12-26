// Today on one screen: how it goes against the same day last week, who is on, what
// waits, and whether something is broken.
import { HUB_NAME } from '../game/hub/protocol';
import { Slab, Sym, type SymbolName } from '../kit';
import { mapName } from '../screens/live/map-names';
import { LineChart } from './charts';
import type { Check, Desk, Here, Today as Now } from './desk';
import { useDesk, useKept } from './desk-core';
import { modeWord } from './game-words';
import { NUMBERS, type NumId } from './numbers';
import { Box, dayName, Tile, weekday, Who, Wrong } from './parts';
import { MAIL_WORD, REASON } from './people-words';
import { clock } from './when';

const TILES: NumId[] = ['people', 'accounts', 'played', 'time', 'cases'];

export function Today() {
  const { data, wrong, reload } = useKept<Now>('/api/admin/today');
  if (!data) return wrong ? <Wrong says={wrong} again={() => void reload()} /> : <div className='d-today is-empty' />;
  const day = Math.floor(data.at / 86_400_000);
  const when = `last ${weekday(day)} by now`;
  return (
    <div className='d-today'>
      <div className='d-tiles'>
        {TILES.map((id) => (id === 'people' && data.before.guests === undefined ? 'players' : id)).map((id) => <Tile key={id} num={NUMBERS[id]} soFar={data.soFar} before={data.before} days={data.days} when={when} />)}
      </div>
      <Online d={data} />
      <Broken checks={data.checks} />
      <On d={data} />
      <Waiting />
    </div>
  );
}

function Online({ d }: { d: Now }) {
  const { from, step, now, before } = d.online;
  const labels = now.map((_, i) => String(from + i * step));
  return (
    <Box
      className='is-online'
      title='Online, last 24 hours'
      why='The most people at once in each half hour, guests too. The gray line is a week before.'
      right={<span className='d-key'><i className='is-now' />Now<i />A week before</span>}
    >
      <LineChart
        labels={labels} height='fill' what='every half hour for a day' xLabel={(s) => clock(Number(s))}
        series={[
          { key: 'before', label: 'A week before', color: '#a898b0', points: before, soft: true },
          { key: 'now', label: 'Online', color: '#ffc71f', points: now },
        ]}
      />
    </Box>
  );
}

const STATE: Record<Check['state'], SymbolName> = { bad: 'close', look: 'eye', good: 'check' };
const WORST = { bad: 0, look: 1, good: 2 };
function Broken({ checks }: { checks: Check[] }) {
  const list = [...checks].sort((a, b) => WORST[a.state] - WORST[b.state]);
  const n = list.filter((c) => c.state !== 'good').length;
  return (
    <Box title={n ? `${n === 1 ? 'One thing' : `${n} things`} to look at` : 'All works'} className='is-checks'>
      <ul className='d-checks'>
        {list.map((c) => (
          <li key={c.id} className={`is-${c.state}`} title={c.state === 'good' ? c.more : undefined}><Sym name={STATE[c.state]} /><b>{c.what}</b>{c.more && c.state !== 'good' && <span>{c.more}</span>}</li>
        ))}
      </ul>
    </Box>
  );
}

const where = (h: Here): string => (h.at === 'menu' ? 'In the menu' : h.at === 'hub' ? `At the ${HUB_NAME}` : `${mapName(h.map)}, ${h.at === 'watching' ? 'watching ' : ''}${(h.ranked ? 'Ranked' : modeWord(h.mode)).toLowerCase()}`);
function On({ d }: { d: Now }) {
  const named = d.here.filter((h) => h.id);
  const guests = d.live.online - named.length - d.live.hidden;
  const rest = [guests > 0 && `${guests} ${guests === 1 ? 'guest' : 'guests'}`, d.live.hidden > 0 && `${d.live.hidden} who hide`].filter(Boolean).join(' and ');
  return (
    <Box
      className='is-on'
      title={d.live.online ? `${d.live.online} on now` : 'Nobody on now'}
      right={d.live.online > 0 && <span className='d-dim'>{d.live.inMatch} playing in {d.live.rooms} {d.live.rooms === 1 ? 'match' : 'matches'}{d.live.bots > 0 && `, ${d.live.bots} bots`}</span>}
    >
      {named.length > 0 && (
        <ul className='d-on'>
          {named.map((h) => <li key={h.id}><Who id={h.id} name={h.name} /><span>{where(h)}</span></li>)}
        </ul>
      )}
      {named.length === 0 && <p className='d-dim'>{d.live.online ? 'Only guests. ' : ''}People with an account show up here, with what they play.</p>}
      {rest && named.length > 0 && <p className='d-dim'>And {rest}.</p>}
    </Box>
  );
}

const some = <T,>(list: T[], say: (x: T) => string): string => list.slice(0, 2).map(say).join(', ') + (list.length > 2 ? ` and ${list.length - 2} more` : '');
const rows = (d: Desk): { id: string; sym: SymbolName; word: string; n: number; first: string }[] => [
  { id: 'report', sym: 'flag', word: 'Reports', n: d.reports.length, first: some(d.reports, (c) => `${c.player.name} (${REASON[c.reports[0].reason].toLowerCase()})`) },
  { id: 'name', sym: 'name', word: 'Names', n: d.names.length, first: some(d.names, (x) => x.name) },
  { id: 'mail', sym: 'news', word: 'Stopped mail', n: d.mail.length, first: some(d.mail, (m) => `${MAIL_WORD(m.kind)}, ${dayName(m.day)}`) },
  { id: 'feedback', sym: 'chat', word: 'Feedback', n: d.feedback.length, first: some(d.feedback, (f) => f.title) },
];
function Waiting() {
  const { queue, go } = useDesk();
  const d = queue.data;
  if (!d) return <Box title='Waiting' className='is-waiting'>{queue.wrong && <Wrong says={queue.wrong} again={() => void queue.reload()} />}</Box>;
  const list = rows(d).filter((r) => r.n > 0);
  return (
    <Box title={d.waiting ? `${d.waiting} waiting` : 'Nothing waits'} className='is-waiting' right={d.waiting > 0 && <Slab small tone='yellow' sym='next' onClick={() => go('queue')}>Queue</Slab>}>
      {list.length === 0 && <p className='d-dim'>Reports, feedback, odd names and mail that came back show up here.</p>}
      <ul className='d-waits'>
        {list.map((r) => (
          <li key={r.id}><button type='button' onClick={() => go('queue', r.id)}><Sym name={r.sym} /><b>{r.word}</b><i>{r.n}</i><span>{r.first}</span></button></li>
        ))}
      </ul>
    </Box>
  );
}
