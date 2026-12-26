// Admin, Send, Events: what is on and what comes, a new one with its sign as players
// will see it, stopping one, and whether the last ones brought anybody.
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../backend';
import { EVENT_KINDS, EVENT_LIMITS, eventName, type EventKind, type EventPast, type EventsNow, type GameEvent } from '../game/events';
import { Slab } from '../kit';
import { EventTab, eventSays, TwiceSign } from '../screens/Event';
import { mapName } from '../screens/live/map-names';
import { mapFull, ONLINE_MAP_POOL } from '../game/arena-data';
import { fmtWhen, fromLocalInput, toLocalInput } from './time';
import { Banner, Field, Plate, Seg, type Msg } from './ui';

type All = EventsNow & { past: EventPast[] };
async function ask<T>(path: string, body?: object): Promise<T | string> {
  try {
    const r = await apiFetch(`/api/admin/events${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const d = (await r.json().catch(() => ({}))) as T & { error?: string };
    return r.ok ? d : d.error ?? String(r.status);
  } catch {
    return 'network';
  }
}
const WHY: Record<string, string> = {
  bad_time: 'From half an hour up to the longest it may be, in the next 60 days.', at_once: 'One like it is on then already.', bad_map: 'Pick a map.', not_found: 'It is over already.', network: 'No connection.', read_only: 'This key can only read.',
};
const why = (e: string): string => WHY[e] ?? 'That didn’t work.';

const HOUR = 3_600_000;
const KINDS = (['xp', 'coins', 'map', 'hill'] as const).map((id) => ({ id, label: EVENT_KINDS[id].name }));
const LONG: Record<EventKind, number> = { xp: 54, rush: 1, coins: 24, map: 168, hill: 4 }; // hours, to begin with
const n1 = (n: number | null): string => (n === null ? '' : n.toFixed(1));
const named = (e: GameEvent): string => eventName(e) + (e.map ? `, ${mapName(e.map)}` : '');
const fmtDay = (at: number): string => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const utc = (at: number): string => new Date(at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const days = (n: number): string => (n === 1 ? 'a day' : `${n} days`);

export function AdminEventsTab() {
  const [all, setAll] = useState<All | null>(null);
  const load = useCallback(() => void ask<All>('').then((r) => typeof r !== 'string' && setAll(r)), []);
  useEffect(load, [load]);
  return (
    <div className='flex flex-col gap-5'>
      <Calendar all={all} reload={load} />
      <NewEvent now={all?.now ?? 0} reload={load} />
      <Past past={all?.past ?? []} />
    </div>
  );
}

const Sign = ({ e }: { e: GameEvent }) => {
  const { twice } = EVENT_KINDS[e.kind];
  return <span className='d-event'>{twice ? <TwiceSign of={{ [twice]: true }} /> : null}{named(e)}</span>;
};

// Of the hour that is there every day, only the next.
function Calendar({ all, reload }: { all: All | null; reload: () => void }) {
  const [sure, setSure] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  if (!all) return null;
  const list = all.events.filter((e, i) => e.kind !== 'rush' || all.events.findIndex((x) => x.kind === 'rush') === i);
  const stop = async (id: string) => {
    if (sure !== id) return setSure(id);
    setSure('');
    const r = await ask(`/${id}/stop`, {});
    setMsg(typeof r === 'string' ? { tone: 'err', text: why(r) } : null);
    reload();
  };
  return (
    <Plate title='Calendar' sub='In your time. Rush hour is there every day, double XP every second weekend.' flush>
      <Banner msg={msg} onClose={() => setMsg(null)} />
      <div className='adm-scroll'>
        <table className='adm-table' data-events>
          <thead><tr><th>Event</th><th>From</th><th>Until</th><th>UTC</th><th>Set by</th><th /></tr></thead>
          <tbody>
            {list.map((e) => {
              const on = e.from <= all.now;
              return (
                <tr key={e.id}>
                  <td className='strong'><Sign e={e} /></td>
                  <td>{on ? <b className='d-on'>On now</b> : fmtWhen(e.from)}</td>
                  <td>{fmtWhen(e.to)}</td>
                  <td>{utc(e.from)} to {utc(e.to)}</td>
                  <td>{/-\d{4}-/.test(e.id) ? 'The calendar' : 'Staff'}</td>
                  <td className='num'><button type='button' className={`adm-btn sm ${sure === e.id ? 'warn' : ''}`} onClick={() => void stop(e.id)} data-action='event-stop'>{sure === e.id ? 'Sure?' : on ? 'Stop' : 'Skip'}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Plate>
  );
}

function NewEvent({ now, reload }: { now: number; reload: () => void }) {
  const [kind, setKind] = useState<'xp' | 'coins' | 'map' | 'hill'>('coins');
  const [map, setMap] = useState(ONLINE_MAP_POOL[0]);
  const [begin] = useState(() => Math.ceil(Date.now() / HOUR) * HOUR + 24 * HOUR);
  const [from, setFrom] = useState(() => toLocalInput(begin));
  const [until, setUntil] = useState(() => toLocalInput(begin + LONG.coins * HOUR));
  const [sure, setSure] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [a, b] = [fromLocalInput(from), fromLocalInput(until)];
  const e: GameEvent = { id: 'new', kind, from: a, to: b, ...(kind === 'map' && { map }) };
  const words = JSON.stringify(e);
  const wrong = !(a && b > a) ? 'It ends before it begins.' : b - a > EVENT_LIMITS.days[kind] * 24 * HOUR + HOUR ? `At most ${days(EVENT_LIMITS.days[kind])}.` : '';
  const change = (put: () => void) => { put(); setMsg(null); };
  const put = async () => {
    if (sure !== words) return setSure(words);
    setBusy(true);
    const r = await ask('', { kind, from: a, to: b, map });
    setBusy(false);
    setSure('');
    setMsg(typeof r === 'string' ? { tone: 'err', text: why(r) } : { tone: 'ok', text: 'It is in the calendar.' });
    reload();
  };
  return (
    <Plate title='Put one on'>
      <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]'>
        <div className='flex min-w-0 flex-col gap-5'>
          <Field label='What' as='div'><Seg label='What' value={kind} options={KINDS} onChange={(k) => change(() => { setKind(k); if (a) setUntil(toLocalInput(a + LONG[k] * HOUR)); })} /></Field>
          {kind === 'map' && <Field label='Map'><select className='adm-input' value={map} onChange={(x) => setMap(x.target.value)} data-field='event-map'>{ONLINE_MAP_POOL.map((id) => <option key={id} value={id}>{mapName(id)}{mapFull(id) < 8 ? `, best for up to ${mapFull(id)}` : ''}</option>)}</select></Field>}
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='From' hint={a ? `${utc(a)} UTC` : ''}><input type='datetime-local' className='adm-input' value={from} onChange={(x) => change(() => setFrom(x.target.value))} data-field='event-from' /></Field>
            <Field label='Until' hint={b ? `${utc(b)} UTC` : ''}><input type='datetime-local' className='adm-input' value={until} onChange={(x) => change(() => setUntil(x.target.value))} data-field='event-until' /></Field>
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <button type='button' className={`adm-btn ${sure === words ? 'warn' : 'primary'}`} disabled={!!wrong || busy} onClick={() => void put()} data-action='event-add'>{sure === words ? 'Yes, for everybody' : 'Put it on'}</button>
            {sure === words && <button type='button' className='adm-btn' onClick={() => setSure('')}>Cancel</button>}
            <span className='text-[14px] text-[var(--adm-ink-3)]'>{wrong}</span>
          </div>
          <Banner msg={msg} onClose={() => setMsg(null)} />
        </div>
        <aside className='flex flex-col gap-2'>
          <span className='adm-section-label'>As they see it</span>
          <div className='k d-event-view' inert>
            {!wrong && ([['Before', Math.min(now, a - 1)], ['While it is on', a]] as const).map(([word, at]) => {
              const says = eventSays([e], at, mapName);
              return says && <figure key={word}><Slab tone='yellow'><EventTab says={says} /><span className='k-big d-event-play'>Play</span></Slab><figcaption>{word}</figcaption></figure>;
            })}
          </div>
        </aside>
      </div>
    </Plate>
  );
}

function Past({ past }: { past: EventPast[] }) {
  if (!past.length) return null;
  return (
    <Plate title='Did it bring anybody' sub='People here on average while it was on, and in the same hours of the weeks before there were events.' flush>
      <div className='adm-scroll'>
        <table className='adm-table' data-events-past>
          <thead><tr><th>Event</th><th>When</th><th className='num'>Here</th><th className='num'>Usual</th><th className='num'>Matches it paid in</th><th className='num'>On top</th></tr></thead>
          <tbody>
            {past.map((e) => (
              <tr key={e.id}>
                <td className='strong'><Sign e={e} /></td>
                <td>{e.times > 1 ? `${e.times} times since ${fmtDay(e.from)}` : fmtWhen(e.from)}</td>
                <td className='num'>{n1(e.online)}</td>
                <td className='num'>{n1(e.usual)}</td>
                <td className='num'>{e.matches?.toLocaleString('en-US')}</td>
                <td className='num'>{e.more ? `${e.more.toLocaleString('en-US')} ${EVENT_KINDS[e.kind].twice === 'xp' ? 'XP' : 'coins'}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Plate>
  );
}
