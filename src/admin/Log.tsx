// What staff did, as sentences, newest first. A player's page shows their own rows
// the same way.
import { useCallback, useEffect, useState } from 'react';
import { Slab } from '../kit';
import { itemDef } from '../game/items/catalog';
import { CASES } from '../game/items/types';
import { getJSON } from './api';
import { useDesk } from './desk-core';
import type { Log as Page, LogLine } from './desk';
import { fmt } from './format';
import { Csv, Nothing, Who, Wrong } from './parts';
import type { ActionKind, Length } from '../game/staff-lists';
import { ACTION, LENGTH, MAIL_WORD, REASON } from './people-words';
import { dayName } from './parts';
import { at } from './when';

type D = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
const coins = (v: unknown): string => `${fmt(num(v))} coins`;
const item = (v: unknown): string => itemDef(text(v))?.name ?? (text(v) || 'something');
const why = (d: D): string => [d.length && d.length !== 'good' ? (LENGTH[d.length as Length] ?? '').toLowerCase() : d.length === 'good' ? 'for good' : '', d.reason ? (REASON[d.reason as keyof typeof REASON] ?? '').toLowerCase() : ''].filter(Boolean).join(', ');
// What happened; `rest` is said after the name of who it happened to.
type Say = (d: D) => { did: string; rest?: string };
const acted = (did: string): Say => (d) => ({ did, rest: why(d) });
const SAY: Record<string, Say> = {
  'admin.warn': acted('warned'), 'admin.mute': acted('muted'), 'admin.suspend': acted('suspended'), 'admin.name': acted('gave a new name to'),
  'admin.boards': acted('took off the leaderboards:'), 'admin.rating': acted('started the rating again of'), 'admin.note': () => ({ did: 'wrote a note about' }),
  'admin.undo': (d) => ({ did: `took back “${ACTION[d.was as ActionKind]?.word ?? text(d.was)}” for` }),
  'admin.report_close': (d) => ({ did: d.outcome === 'acted' ? 'closed as dealt with: reports about' : 'found nothing wrong with' }),
  'admin.report_reopen': () => ({ did: 'opened again: reports about' }),
  'admin.name_ok': (d) => ({ did: 'found the name fine of', rest: text(d.name) }),
  'admin.mail_seen': (d) => ({ did: `has seen the stopped mail (${MAIL_WORD(text(d.kind))}, ${dayName(num(d.day))})` }),
  'admin.look': (d) => ({ did: 'opened the page of', rest: num(d.lines) ? `${num(d.lines)} chat ${num(d.lines) === 1 ? 'line' : 'lines'} on it` : '' }),
  'admin.export': (d) => ({ did: 'saved a table as a file', rest: `${text(d.what).replaceAll('-', ' ')}, ${fmt(num(d.rows))} rows` }),
  'admin.verify': () => ({ did: 'gave the check mark to' }), 'admin.unverify': () => ({ did: 'took the check mark from' }),
  'admin.grant': () => ({ did: 'made an admin of' }), 'admin.revoke': () => ({ did: 'took the admin role from' }),
  'admin.grant_econ': (d) => ({ did: 'gave', rest: [num(d.credits) && coins(d.credits), num(d.rolls) && `${num(d.rolls)} free cases`].filter(Boolean).join(' and ') }),
  'admin.event': (d) => ({ did: `put on ${text(d.name)},`, rest: text(d.when) }), 'admin.event_stop': (d) => ({ did: 'stopped', rest: text(d.name) }),
  'admin.letter': (d) => ({ did: d.to === 'one' ? 'sent a letter to' : `sent a letter to ${d.to === 'active' ? `everybody who played in ${num(d.days)} days` : 'everybody'}:`, rest: text(d.title) }),
  'admin.letter_stop': () => ({ did: 'stopped a letter' }), 'admin.now': (d) => (d.text ? { did: 'told everybody who was here:', rest: text(d.text) } : { did: 'took back the line for everybody' }),
  'admin.gift': (d) => ({ did: 'sent a gift to', rest: text(d.title) }), 'admin.mint': (d) => ({ did: 'made an item for', rest: item(d.def) }),
  'admin.revoke_item': (d) => ({ did: 'took an item from', rest: item(d.def) }),
  'admin.code_create': (d) => ({ did: 'made the code', rest: text(d.code) }), 'admin.code_active': (d) => ({ did: d.active ? 'switched on the code' : 'switched off the code', rest: text(d.code) }),
  'admin.feedback_status': (d) => ({ did: `set feedback ${text(d.id)} to ${text(d.status)}` }),
  'admin.weekly_hide': () => ({ did: 'took a weekly run off the board of' }), 'admin.weekly_show': () => ({ did: 'put a weekly run back for' }),
  register: () => ({ did: 'made the account' }), login: () => ({ did: 'signed in' }), guest: () => ({ did: 'came as a guest' }),
  'case.open': (d) => ({ did: `opened a case: ${item(d.def)}` }), 'item.buy': (d) => ({ did: `bought ${item(d.def)} for ${coins(d.price)}` }),
  'item.salvage': (d) => ({ did: `turned ${num(d.n) || 1} ${num(d.n) === 1 ? 'item' : 'items'} into ${coins(d.gained)}` }),
  'market.list': (d) => ({ did: `put something up for ${coins(d.price)}` }), 'market.sale': (d) => ({ did: `sold for ${coins(d.price)} to` }), 'trade.accept': () => ({ did: 'traded with' }),
  battle: (d) => {
    const [a, b] = Array.isArray(d.sums) ? d.sums.map(num) : [0, 0];
    return { did: a > b ? 'won a case battle against' : a < b ? 'lost a case battle to' : 'drew a case battle with', rest: `${fmt(a)} to ${fmt(b)}, ${text(d.rounds)} × ${CASES.find((c) => c.id === d.case)?.name ?? 'case'}, ${coins(d.cost)} each` };
  },
  'market.unlist': () => ({ did: 'took something off the market' }), 'trade.offer': () => ({ did: 'offered a trade to' }), 'feedback.submitted': (d) => ({ did: `sent feedback: ${text(d.title)}` }), 'password.reset': () => ({ did: 'chose a new password' }),
  'econ.onboard': (d) => ({ did: 'set up the new things for', rest: [num(d.credits) && coins(d.credits), num(d.rolls) && `${num(d.rolls)} free cases`].filter(Boolean).join(' and ') }),
  'achievements.catchup': (d) => ({ did: 'counted the old matches for', rest: `${num(d.n)} achievements` }), 'road.moved': () => ({ did: 'gave what the new levels hold to' }), 'aim.outlier': (d) => ({ did: `hit ${Math.round(num(d.hitRate) * 100)}% of ${num(d.shots)} shots` }),
  'code.redeem': (d) => ({ did: `used the code ${text(d.code)}${num(d.credits) ? ` for ${coins(d.credits)}` : ''}` }), 'inbox.claim': (d) => ({ did: `took a gift${num(d.credits) ? ` of ${coins(d.credits)}` : ''}` }),
  'weekly.medal': () => ({ did: 'got a weekly medal' }), 'ranked.match': () => ({ did: 'played ranked against' }),
};
const say = (l: LogLine): { did: string; rest?: string } => SAY[l.event]?.(l.detail) ?? { did: l.event.replace(/^admin\./, '').replaceAll(/[._]/g, ' ') };

// `of`: on their own page, where their name says nothing new.
export function LogLines({ lines, of }: { lines: LogLine[]; of?: string }) {
  return (
    <ul className='d-log'>
      {lines.map((l) => {
        const s = say(l);
        return (
          <li key={l.id} title={l.event}>
            <span className='d-dim'>{at(l.at)}</span>
            <span>
              {l.by.id !== of && <><Who id={l.by.id} name={l.by.name || 'The server'} /> </>}
              {s.did}
              {l.to && l.to.id !== l.by.id && (l.to.id === of ? ' them' : <> <Who id={l.to.id} name={l.to.name} /></>)}
              {s.rest && <span className='d-rest'>{l.to ? ', ' : ' '}{s.rest}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const KIND = (k: string): string => ACTION[k as ActionKind]?.word ?? { undo: 'Taken back', report_close: 'Closed reports', report_reopen: 'Opened reports', name_ok: 'Fine names', mail_seen: 'Seen mail', verify: 'Check mark given', unverify: 'Check mark taken', grant: 'Admin given', revoke: 'Admin taken', grant_econ: 'Coins', letter: 'Letters', letter_stop: 'Stopped letters', now: 'Right now', gift: 'Gifts', mint: 'Items made', revoke_item: 'Items taken', code_create: 'Codes made', code_active: 'Codes on and off', feedback_status: 'Feedback', weekly_hide: 'Weekly hidden', casino_open: 'Games hall opened', casino_close: 'Games hall closed', weekly_show: 'Weekly shown', look: 'Opened pages', export: 'Saved files' }[k] ?? k.replaceAll('_', ' ');

export function Log() {
  const { changed } = useDesk();
  const [by, setBy] = useState('');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState<Page | null>(null);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (before = 0) => {
    setBusy(true);
    const r = await getJSON<Page>(`/api/admin/log?${new URLSearchParams({ by, kind, before: String(before) })}`);
    setBusy(false);
    if (!r.ok) return setWrong(r.message);
    setWrong('');
    setPage((had) => (before && had ? { ...r.data, lines: [...had.lines, ...r.data.lines] } : r.data));
  }, [by, kind]);
  useEffect(() => { void load(); }, [load, changed]);
  if (!page) return wrong ? <Wrong says={wrong} again={() => void load()} /> : null;
  return (
    <div className='d-players'>
      <div className='d-bar'>
        <label className='d-pick'>Who<select value={by} onChange={(e) => setBy(e.target.value)}><option value=''>Everybody</option>{page.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className='d-pick'>What<select value={kind} onChange={(e) => setKind(e.target.value)}><option value=''>What was done</option><option value='all'>And who looked at whom</option>{page.kinds.map((k) => <option key={k} value={k}>{KIND(k)}</option>)}</select></label>
        <Csv name='log' rows={() => [['when', 'who', 'what', 'about', 'more'], ...page.lines.map((l) => { const s = say(l); return [new Date(l.at).toISOString(), l.by.name, s.did, l.to?.name ?? '', s.rest ?? '']; })]} />
      </div>
      {page.lines.length === 0 && <Nothing sym='news' title='Nothing yet'>Everything staff do shows up here, with who did it and when.</Nothing>}
      <div className='d-scroll k-more'>
        <LogLines lines={page.lines} />
        {page.more && <Slab small busy={busy} onClick={() => void load(page.lines[page.lines.length - 1].id)}>Older ones</Slab>}
      </div>
    </div>
  );
}
