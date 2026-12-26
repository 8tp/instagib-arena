// Delete my account, for good (POST /api/auth/delete).
import { useState } from 'react';
import { apiFetch } from '../../backend';
import { Ask, Slab, TextField } from '../../kit';
import { wavedashBuild, wavedashCredentials } from '../../wavedash';

const WRONG: Record<string, string> = {
  wrong_password: 'Wrong password', login_required: 'Sign in again', last_admin: 'Make somebody else an admin first',
  invalid_wavedash: 'Open the game from Wavedash again', rate_limited: 'Too many tries. Wait 10 minutes.', network: 'No connection. Try again.',
};

async function remove(proof: object): Promise<string | null> {
  try {
    const r = await apiFetch('/api/auth/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(proof) });
    return r.ok ? null : ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'failed';
  } catch {
    return 'network';
  }
}

export function DeleteAccount({ name, hasPassword, onClose }: { name: string; hasPassword: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'ask' | 'busy' | 'gone'>('ask');
  const [wrong, setWrong] = useState<string | null>(null);
  const go = async () => {
    if (state !== 'ask' || (hasPassword && !password)) return;
    setState('busy');
    setWrong(null);
    const why = await remove(hasPassword ? { password } : { token: (await wavedashCredentials().catch(() => null))?.token });
    if (why) {
      setWrong(WRONG[why] ?? 'Try again in a moment');
      setState('ask');
    } else if (wavedashBuild) setState('gone'); // loading the game would sign them up again
    else window.location.assign('/');
  };
  if (state === 'gone') return <Ask title='Account deleted' onClose={() => undefined}><p className='k-x'>You can close the game.</p></Ask>;
  return (
    <Ask title={`Delete ${name}?`} onClose={() => state === 'ask' && onClose()} actions={<><Slab tone='red' busy={state === 'busy'} disabled={hasPassword && !password} onClick={() => void go()}>Delete</Slab><Slab data-first={hasPassword ? undefined : ''} disabled={state === 'busy'} onClick={onClose} sound='back'>Cancel</Slab></>}>
      <p className='k-x'>Your items, coins, stats and friends are gone for good. Nobody can take the name for 30 days.</p>
      {hasPassword ? (
        <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <TextField label='Password' value={password} onChange={(v) => { setPassword(v); setWrong(null); }} wrong={wrong} data-first='' name='password' type='password' autoComplete='current-password' maxLength={200} />
        </form>
      ) : wrong && <span className='k-wrong k-x' role='alert'>{wrong}</span>}
    </Ask>
  );
}
