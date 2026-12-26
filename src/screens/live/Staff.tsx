// For us only: look a player up, give or take the check mark and the admin
// role, and see what was done last. The server refuses everybody else.
import { useCallback, useState } from 'react';
import { apiFetch } from '../../backend';
import { toast } from '../../deck-core';
import { Ask, Slab, TextField } from '../../kit';
import { get, useAsked } from './ask';
import { Named } from './Named';
import { SureSlab } from './Ware';
import './staff.css';

type Found = { username: string; admin: boolean; verified: boolean };
type Done = { id: number; ts: number; event: string; actor_name: string; detail: string };

const when = (ts: number) => new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function Staff({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, reload] = useAsked<{ events?: Done[] }>('/api/admin/audit?limit=25');

  const find = useCallback(async (who: string) => {
    if (!who.trim()) return;
    setBusy(true);
    const p = await get<Found>(`/api/admin/lookup?username=${encodeURIComponent(who.trim())}`);
    setBusy(false);
    setFound(p);
    setWrong(p ? null : 'Not found');
  }, []);
  const change = async (what: 'verify' | 'grant', body: object) => {
    if (!found) return;
    setBusy(true);
    const ok = await apiFetch(`/api/admin/${what}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ username: found.username, ...body }),
    }).then((r) => r.ok, () => false);
    if (!ok) toast('That didn’t work.', { tone: 'err' });
    await find(found.username);
    reload();
  };

  return (
    <Ask title='Admin' className='z-staff' onClose={onClose} actions={<><a className='k-slab k-paper' href='/admin'>Dashboard</a><Slab sound='back' onClick={onClose}>Close</Slab></>}>
      <form className='z-find' onSubmit={(e) => { e.preventDefault(); void find(name); }}>
        <TextField label='Player' value={name} onChange={(v) => { setName(v); setWrong(null); }} wrong={wrong} maxLength={20} autoComplete='off' spellCheck={false} data-first
          action={<Slab small tone={name.trim() ? 'yellow' : 'plum'} disabled={!name.trim()} busy={busy} onClick={() => void find(name)}>Find</Slab>} />
      </form>
      {found && (
        <div className='z-found'>
          <b className='k-x'><Named name={found.username} admin={found.admin} verified={found.verified} /></b>
          <Slab small tone='plum' disabled={busy} onClick={() => void change('verify', { verified: !found.verified })}>{found.verified ? 'Take check mark' : 'Give check mark'}</Slab>
          <SureSlab key={`${found.username}${found.admin}`} ask sure={found.admin ? 'Remove?' : 'Make admin?'} tone='plum' disabled={busy} onSure={() => void change('grant', { admin: !found.admin })}>{found.admin ? 'Remove admin' : 'Make admin'}</SureSlab>
        </div>
      )}
      <ul className='z-log' aria-label='Done last'>
        {typeof log !== 'string' && log.events?.map((e) => <li key={e.id}><span>{when(e.ts)}</span><b>{e.event}</b><span>{[e.actor_name, e.detail].filter(Boolean).join(', ')}</span></li>)}
      </ul>
    </Ask>
  );
}
