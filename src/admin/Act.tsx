// Doing something about somebody: what, why, for how long, a note. The reason and
// what usually fits are chosen already; every one of them can be taken back.
import { useEffect, useRef, useState } from 'react';
import type { ActionReason } from '../game/moderation';
import { ACTION_REASONS } from '../game/moderation';
import { Cap, Slab, TextField } from '../kit';
import { apiFetch } from '../backend';
import { postJSON } from './api';
import { useDesk } from './desk-core';
import { LENGTHS_OF, type ActionKind, type Length } from '../game/staff-lists';
import type { ActAsk } from './people';
import { ACT_ERROR, ACTION, ACTIONS, LENGTH, REASON, USUAL } from './people-words';

type Done = { ok: true; id: number; name: string };
async function send(ask: ActAsk): Promise<Done | string> {
  const r = await apiFetch('/api/admin/act', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(ask) }).catch(() => null);
  const a = (await r?.json().catch(() => null)) as (Done & { error?: string }) | null;
  return r?.ok && a ? a : ACT_ERROR[a?.error ?? ''] ?? 'That didn’t work.';
}
export async function takeBack(action: number, reports: number[] = []): Promise<boolean> {
  const ok = !!(await postJSON('/api/admin/undo', { id: action }));
  if (ok && reports.length) await postJSON('/api/admin/reports/reopen', { reports });
  return ok;
}

type Who = { id: string; name: string; guest?: boolean; admin?: boolean };
// `reports`: they are closed with it. `keys`: 1 to 7 and Enter work without a click
// (the queue). `only`: some of the actions.
export function Act({ who, reason, reports = [], keys, only = ACTIONS, onDone }: { who: Who; reason?: ActionReason; reports?: number[]; keys?: boolean; only?: ActionKind[]; onDone?: () => void }) {
  const { did } = useDesk();
  const [kind, setKind] = useState<ActionKind | null>(null);
  const can = (k: ActionKind) => k === 'note' || !who.admin;
  const list = only.filter(can);
  const latest = useRef({ list, kind, reason });
  useEffect(() => { latest.current = { list, kind, reason }; });
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [role=dialog]')) return;
      const { list, kind, reason } = latest.current;
      const n = Number(e.key);
      const pressed = e.target instanceof HTMLElement && e.target.closest('button, a');
      if (n >= 1 && n <= list.length) setKind(list[n - 1]);
      else if (e.key === 'Enter' && !pressed && !kind && reason) setKind(USUAL[reason].kind);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys]);

  return (
    <div className='d-act'>
      <div className='d-kinds' role='group' aria-label='What to do'>
        {list.map((k, i) => (
          <Slab key={k} small sym={ACTION[k].sym} tone={k === kind ? 'paper' : 'plum'} aria-pressed={k === kind} onClick={() => setKind(k === kind ? null : k)}>
            {ACTION[k].word}{keys && <Cap>{i + 1}</Cap>}
          </Slab>
        ))}
      </div>
      {who.admin && <p className='d-dim'>Staff: take the admin role away first.</p>}
      {kind && (
        <Form
          key={kind} who={who} kind={kind} reason={reason} reports={reports}
          onClose={() => setKind(null)}
          onDone={(r, text) => { setKind(null); did(text, () => takeBack(r.id, reports)); onDone?.(); }}
        />
      )}
    </div>
  );
}

function Form({ who, kind, reason: first, reports, onClose, onDone }: { who: Who; kind: ActionKind; reason?: ActionReason; reports: number[]; onClose: () => void; onDone: (r: Done, text: string) => void }) {
  const a = ACTION[kind];
  const lengths = LENGTHS_OF[kind];
  const [reason, setReason] = useState<ActionReason | null>(first ?? (kind === 'name' ? 'name' : kind === 'mute' ? 'chat' : null));
  const [length, setLength] = useState<Length>(() => {
    const usual = first && USUAL[first].kind === kind ? USUAL[first].length : 'day';
    return lengths ? (lengths.includes(usual) ? usual : lengths[0]) : 'good';
  });
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => { box.current?.querySelector('input')?.focus(); }, []);
  const ready = kind === 'note' ? !!note.trim() : !!reason;
  const go = async () => {
    if (!ready || busy) return;
    setBusy(true);
    const r = await send({ player: who.id, kind, ...(kind !== 'note' && { reason: reason! }), ...(lengths && { length }), ...(note.trim() && { note: note.trim() }), ...(kind === 'name' && name.trim() && { name: name.trim() }), ...(reports.length && kind !== 'note' && { reports }) });
    setBusy(false);
    if (typeof r === 'string') return setWrong(r);
    onDone(r, a.done(kind === 'name' ? r.name : who.name, length));
  };
  return (
    <form
      ref={box} className='d-form'
      onSubmit={(e) => { e.preventDefault(); void go(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
    >
      <p>{a.does}</p>
      {kind !== 'note' && <Chips label='Why' value={reason} of={ACTION_REASONS.map((r) => [r, REASON[r]])} onChange={setReason} />}
      {lengths && <Chips label='How long' value={length} of={lengths.map((l) => [l, LENGTH[l]])} onChange={setLength} />}
      {kind === 'name' && !who.guest && <TextField label='New name' value={name} onChange={(v) => { setName(v); setWrong(''); }} maxLength={20} placeholder='Empty: Player and a number' autoComplete='off' spellCheck={false} />}
      <TextField label={kind === 'note' ? 'Note' : 'Note for staff'} value={note} onChange={setNote} maxLength={500} placeholder={kind === 'note' ? '' : 'Not needed. The player never sees it.'} autoComplete='off' />
      {wrong && <p className='d-wrong' role='alert'>{wrong}</p>}
      <div className='d-go'>
        <button type='submit' className={`k-slab k-s ${kind === 'suspend' ? 'k-red' : 'k-yellow'}`} disabled={!ready} aria-busy={busy || undefined}><span className='k-name'>{a.button(length)}</span></button>
        <Slab small sound='back' onClick={onClose}>Cancel</Slab>
        {reports.length > 0 && kind !== 'note' && <span className='d-dim'>{reports.length === 1 ? 'Closes the report' : `Closes all ${reports.length} reports`} and thanks who sent {reports.length === 1 ? 'it' : 'them'}.</span>}
      </div>
    </form>
  );
}

export function Chips<T extends string>({ label, value, of, onChange }: { label: string; value: T | null; of: (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className='d-chips' role='radiogroup' aria-label={label}>
      <span>{label}</span>
      <div>{of.map(([id, word]) => <button key={id} type='button' role='radio' aria-checked={id === value} onClick={() => onChange(id)}>{word}</button>)}</div>
    </div>
  );
}
