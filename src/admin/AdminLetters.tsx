// Admin, Letters: write one, see it as players will, send it to yourself, then to
// one player, to who played lately, or to everybody; what became of the ones sent
// before; and the line for right now. All of it is here, with its own calls to
// server/letters-routes.ts.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../backend';
import { reasonText } from '../economy/api';
import type { InboxMessageWire, RewardBundle } from '../game/items/types';
import { LETTER_GO, LETTER_LIMITS, LETTER_PICS, type LetterGo, type LetterPic, type LetterTo, type NowNews, type SentLetter } from '../game/letters';
import { Slab } from '../kit';
import { letterTitle, LetterInside, LetterLine } from '../screens/live/Letter';
import { plainRobot } from '../screens/live/you';
import { playerCard, type AdminPlayer } from './api';
import { drawItems } from './item-pictures-late';
import { PlayerPicker, PlayerSummary } from './PlayerPicker';
import { CheckLine, RewardBundleEditor } from './RewardBundleEditor';
import { draftToBundle, emptyBundle, type BundleDraft } from './spec-draft';
import { fmtWhen, fromLocalInput } from './time';
import { Banner, ExpiryField, Field, Plate, Seg, Toggle, type Msg } from './ui';
import { useBundleCheck } from './useBundleCheck';

type No = { ok: false; status: number; error?: string };
type Body = { title: string; body: string; pic: string; go: string; reward?: RewardBundle; expiresAt?: number };
type Who = { to: LetterTo | 'me'; player?: string; days?: number };

async function ask<T>(path: string, body?: object): Promise<({ ok: true } & T) | No> {
  try {
    const r = await apiFetch(`/api/admin/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    return r.ok ? ({ ...d, ok: true } as { ok: true } & T) : { ok: false, status: r.status, error: d.error };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  }
}
const WHY: Record<string, string> = {
  no_player: 'Nobody would get it.', too_long: 'Too long.', bad_days: `Days: 1 to ${LETTER_LIMITS.days}.`, just_sent: 'You sent these words a moment ago.', bad_minutes: `1 to ${LETTER_LIMITS.nowMinutes} minutes.`, not_found: 'It was stopped already.',
};
const why = (r: No): string => WHY[r.error ?? ''] ?? reasonText(r, 'admin');
const many = (n: number): string => `${n.toLocaleString('en-US')} player${n === 1 ? '' : 's'}`;

const Choose = ({ value, onChange, list, field }: { value: string; onChange: (v: string) => void; list: [string, string][]; field: string }) => (
  <select className='adm-input' value={value} onChange={(e) => onChange(e.target.value)} data-field={field}>
    <option value=''>None</option>
    {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select>
);

export function AdminLettersTab({ initialPlayer }: { initialPlayer?: string }) {
  const [to, setTo] = useState<LetterTo>(initialPlayer ? 'one' : 'all');
  const [player, setPlayer] = useState<AdminPlayer | null>(null);
  const [days, setDays] = useState('30');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [pic, setPic] = useState('');
  const [go, setGo] = useState('');
  const [gives, setGives] = useState(false);
  const [bundle, setBundle] = useState<BundleDraft>(emptyBundle);
  const [expires, setExpires] = useState('');
  const [tried, setTried] = useState(''); // the words that went to yourself
  const [sure, setSure] = useState<{ key: string; players: number } | null>(null); // asked: so many get it
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [sent, setSent] = useState<SentLetter[] | null>(null);
  const [now, setNow] = useState<NowNews | null>(null);
  const check = useBundleCheck(bundle, gives);
  const shows = gives && bundle.items.length > 0;
  useEffect(() => { if (shows) void drawItems(); }, [shows]);

  // From Players.
  useEffect(() => {
    if (!initialPlayer) return;
    let here = true;
    void playerCard(initialPlayer).then((p) => { if (here && p) setPlayer(p); });
    return () => { here = false; };
  }, [initialPlayer]);
  const load = useCallback(() => {
    void ask<{ letters: SentLetter[]; now: NowNews | null }>('letters').then((r) => {
      if (!r.ok) return;
      setSent(r.letters);
      setNow(r.now);
    });
  }, []);
  useEffect(load, [load]);

  const expiresAt = fromLocalInput(expires);
  const reward = gives ? draftToBundle(bundle) : {};
  const letter: Body = { title: title.trim(), body: text.trim(), pic, go, reward, expiresAt: expiresAt || undefined };
  const who: Who = { to, player: to === 'one' ? player?.id : undefined, days: to === 'active' ? Number(days) : undefined };
  const words = JSON.stringify(letter);
  const key = JSON.stringify([letter, who]);
  const asked = sure?.key === key ? sure.players : null;
  const wrong = !letter.title ? 'Give it a title.'
    : gives && check.state !== 'ok' ? (check.state === 'err' ? check.text : check.state === 'empty' ? 'Put something in it, or switch that off.' : 'Checking…')
      : to === 'one' && !player ? 'Pick a player.' : null;
  const first = to !== 'one' && tried !== words;

  const send = async (w: Who) => {
    setBusy(true);
    setMsg(null);
    const r = await ask<{ players: number }>('letters', { ...letter, ...w });
    setBusy(false);
    setSure(null);
    if (!r.ok) return setMsg({ tone: 'err', text: why(r) });
    if (w.to === 'me') setTried(words);
    setMsg({ tone: 'ok', text: w.to === 'me' ? 'It is in your mail. Look at it in the game.' : `Sent to ${many(r.players)}.` });
    load();
  };
  const press = async () => {
    if (asked !== null) return send(who);
    setBusy(true);
    const r = await ask<{ players: number }>('letters/count', who);
    setBusy(false);
    if (r.ok) setSure({ key, players: r.players });
    else setMsg({ tone: 'err', text: why(r) });
  };

  const [at] = useState(() => Date.now());
  const m: InboxMessageWire = {
    id: -1, kind: gives ? 'gift' : 'system', title: letter.title || 'Title', body: letter.body, sender: '', createdAt: at, readAt: 0, claimedAt: 0, expiresAt, reward, granted: [],
    ...(pic ? { pic: pic as LetterPic } : {}), ...(go ? { go: go as LetterGo } : {}),
  };
  const you = plainRobot('Player');
  return (
    <div className='flex flex-col gap-5'>
      <Plate title='Write a letter' sub='It waits in their mail until they open it.'>
        <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]'>
          <div className='flex min-w-0 flex-col gap-5'>
            <Field label='To' as='div'>
              <div className='flex flex-wrap items-center gap-3'>
                <Seg label='To' value={to} onChange={setTo} options={[{ id: 'all', label: 'Everybody' }, { id: 'active', label: 'Played lately' }, { id: 'one', label: 'One player' }]} />
                {to === 'active' && <label className='flex items-center gap-2 text-[14px]'>in the last <input className='adm-input mono w-[72px]' inputMode='numeric' value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))} data-field='letter-days' /> days</label>}
              </div>
            </Field>
            {to === 'one' && (
              <>
                <PlayerPicker value={player} onChange={setPlayer} field='letter-player' label='Player' />
                {player && <PlayerSummary p={player} />}
              </>
            )}
            <Field label='Title' hint={`${title.length} / ${LETTER_LIMITS.title}`}>
              <input className='adm-input' maxLength={LETTER_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} data-field='letter-title' />
            </Field>
            <Field label='Text' hint={`${text.length} / ${LETTER_LIMITS.text}`}>
              <textarea className='adm-input min-h-[96px] resize-y' maxLength={LETTER_LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} data-field='letter-text' />
            </Field>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Field label='Picture'><Choose value={pic} onChange={setPic} list={Object.entries(LETTER_PICS).map(([id, [name]]) => [id, name])} field='letter-pic' /></Field>
              <Field label='Button'><Choose value={go} onChange={setGo} list={Object.entries(LETTER_GO)} field='letter-go' /></Field>
            </div>
            <div className='flex flex-col gap-3 border-t border-[var(--adm-line)] pt-4'>
              <Toggle checked={gives} onChange={setGives} field='letter-gives'>Something in it</Toggle>
              {gives && (
                <>
                  <RewardBundleEditor value={bundle} onChange={setBundle} />
                  <CheckLine check={check} emptyText='Coins, free cases or an item.' />
                </>
              )}
            </div>
            <div className='sm:max-w-lg'><ExpiryField value={expires} onChange={setExpires} label='Ends' /></div>
            <div className='flex flex-wrap items-center gap-3'>
              <button type='button' className={`adm-btn ${first ? 'primary' : ''}`} disabled={!!wrong && wrong !== 'Pick a player.' || busy} onClick={() => void send({ to: 'me' })} data-action='letter-me'>Send to me</button>
              <button type='button' className={`adm-btn ${asked !== null ? 'warn' : first ? '' : 'primary'}`} disabled={!!wrong || first || busy} onClick={() => void press()} data-action='letter-send'>
                {asked !== null ? `Yes, send to ${many(asked)}` : 'Send'}
              </button>
              {asked !== null && <button type='button' className='adm-btn' onClick={() => setSure(null)}>Cancel</button>}
              <span className='text-[14px] text-[var(--adm-ink-3)]'>{wrong ?? (first ? 'To yourself first.' : '')}</span>
            </div>
            <Banner msg={msg} onClose={() => setMsg(null)} />
          </div>
          <aside className='flex flex-col gap-2 lg:sticky lg:top-[120px] lg:self-start'>
            <span className='adm-section-label'>As they see it</span>
            <div className='k ml-view' data-letter-preview inert>
              <ul className='ml-list'><LetterLine m={m} now={at} /></ul>
              <div>
                <h2 className='k-big k-x'>{letterTitle(m)}</h2>
                <LetterInside m={m} now={at} you={you} name='Player' level={12} />
                <div className='k-acts'>
                  {gives && <Slab tone='yellow' mid>Collect</Slab>}
                  {go && <Slab tone={gives ? 'plum' : 'yellow'} mid>{LETTER_GO[go as LetterGo]}</Slab>}
                  <Slab mid>Close</Slab>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </Plate>
      <NowPlate now={now} onChange={setNow} />
      <SentPlate sent={sent} reload={load} />
    </div>
  );
}

// One line for everybody who is here, for ten minutes at most.
function NowPlate({ now, onChange }: { now: NowNews | null; onChange: (n: NowNews | null) => void }) {
  const [text, setText] = useState('');
  const [minutes, setMinutes] = useState(String(LETTER_LIMITS.nowMinutes));
  const [msg, setMsg] = useState<Msg>(null);
  const say = async (line: string) => {
    const r = await ask<{ line: NowNews | null }>('now', { text: line, minutes: Number(minutes) });
    if (!r.ok) return setMsg({ tone: 'err', text: why(r) });
    setMsg(null);
    setText('');
    onChange(r.line);
  };
  return (
    <Plate title='Right now' sub='One line in the menu, on the results and in the pause menu. Never over the arena.'>
      <div className='flex flex-col gap-3'>
        {now ? (
          <div className='flex flex-wrap items-center gap-3'>
            <b data-now>“{now.text}”</b>
            <span className='text-[14px] text-[var(--adm-ink-3)]'>until {fmtWhen(Date.now() + now.left)}</span>
            <button type='button' className='adm-btn' onClick={() => void say('')} data-action='now-off'>Take it back</button>
          </div>
        ) : (
          <div className='flex flex-wrap items-end gap-3'>
            <Field label='Line' hint={`${text.length} / ${LETTER_LIMITS.now}`} className='min-w-[280px] flex-1'>
              <input className='adm-input' maxLength={LETTER_LIMITS.now} value={text} onChange={(e) => setText(e.target.value)} placeholder='Update in 5 minutes' data-field='now-text' />
            </Field>
            <Field label='Minutes'>
              <input className='adm-input mono w-[72px]' type='number' min={1} max={LETTER_LIMITS.nowMinutes} value={minutes} onChange={(e) => setMinutes(e.target.value)} data-field='now-minutes' />
            </Field>
            <button type='button' className='adm-btn primary' disabled={!text.trim()} onClick={() => void say(text)} data-action='now-on'>Show it</button>
          </div>
        )}
        <Banner msg={msg} onClose={() => setMsg(null)} />
      </div>
    </Plate>
  );
}

const forWhom = (l: SentLetter): ReactNode => (l.to === 'one' ? l.player : l.to === 'active' ? `Played in ${l.days} days` : 'Everybody');

function SentPlate({ sent, reload }: { sent: SentLetter[] | null; reload: () => void }) {
  const [sure, setSure] = useState<number | null>(null);
  if (!sent?.length) return null;
  const stop = async (id: number) => {
    if (sure !== id) return setSure(id);
    setSure(null);
    await ask(`letters/${id}/stop`, {});
    reload();
  };
  return (
    <Plate title='Sent' flush>
      <div className='adm-scroll'>
        <table className='adm-table' data-sent>
          <thead><tr><th>Title</th><th>To</th><th>When</th><th className='num'>Delivered</th><th className='num'>Read</th><th className='num'>Collected</th><th /></tr></thead>
          <tbody>
            {sent.map((l) => (
              <tr key={l.id}>
                <td className='strong'>{l.title}</td>
                <td>{forWhom(l)}</td>
                <td>{fmtWhen(l.sentAt)}{l.by && `, ${l.by}`}</td>
                <td className='num'>{l.delivered.toLocaleString('en-US')}</td>
                <td className='num'>{l.read.toLocaleString('en-US')}</td>
                <td className='num'>{l.gives ? l.collected.toLocaleString('en-US') : ''}</td>
                <td className='num'>
                  {l.stoppedAt ? 'Stopped' : l.expiresAt && l.expiresAt <= Date.now() ? 'Over' : (
                    <button type='button' className={`adm-btn sm ${sure === l.id ? 'warn' : ''}`} onClick={() => void stop(l.id)} data-action='letter-stop'>{sure === l.id ? 'Sure?' : 'Stop'}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Plate>
  );
}
