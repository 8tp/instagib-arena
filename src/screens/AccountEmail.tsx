// The email on the account, in Settings: seen shortened, changed with the password.
import { useRef, useState, type FormEvent } from 'react';
import { cleanEmail } from '../game/email-address';
import { Ask, Slab, TextField } from '../kit';
import { EmailField, Eye } from './EmailField';
import { useWrongField } from './wrong-field';
import './signin.css';
import './password.css';

export type EmailError = 'wrong_password' | 'bad_email' | 'rate_limited' | 'auth_busy' | 'login_required' | 'network';
const SAYS: Partial<Record<EmailError, string>> = {
  wrong_password: 'Wrong password', rate_limited: 'Too many tries. Wait 10 minutes.', login_required: 'Sign in again', network: 'No connection',
};

// `email`: as the server shows it ("h…@g….com"), null: none. `onSave('')` removes it.
export function AccountEmail({ email, onSave }: { email: string | null; onSave: (email: string, password: string) => Promise<EmailError | null> }) {
  const [ask, setAsk] = useState<'set' | 'remove' | null>(null);
  return (
    <div className='x-row'>
      <span className='k-x'>Email</span>
      <span className='x-now k-x'>{email ?? 'None'}</span>
      {!email && <p className='x-why i-note k-x'>The only way back in if you forget your password.</p>}
      <div className='s-acts'>
        <Slab small onClick={() => setAsk('set')}>{email ? 'Change' : 'Add'}</Slab>
        {email && <Slab small onClick={() => setAsk('remove')}>Remove</Slab>}
      </div>
      {ask && <EmailAsk remove={ask === 'remove'} onSave={onSave} onClose={() => setAsk(null)} />}
    </div>
  );
}

function EmailAsk({ remove, onSave, onClose }: { remove: boolean; onSave: (email: string, password: string) => Promise<EmailError | null>; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ at: 'email' | 'password'; words: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const change = (set: (v: string) => void) => (v: string) => { set(v); setWrong(null); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const address = remove ? '' : cleanEmail(email);
    if (address === null) return setWrong({ at: 'email', words: 'Check the address' });
    if (!password) return setWrong({ at: 'password', words: 'Your password' });
    setBusy(true);
    const error = await onSave(address, password);
    setBusy(false);
    if (!error) return onClose();
    setWrong(error === 'bad_email' ? { at: 'email', words: 'Check the address' } : { at: 'password', words: SAYS[error] ?? 'Try again in a moment' });
  };
  useWrongField(form, wrong);
  const at = (where: 'email' | 'password') => (wrong?.at === where ? wrong.words : null);
  return (
    <Ask title={remove ? 'Remove email?' : 'Email'} onClose={onClose} className='i-sheet'>
      <form ref={form} className='i-form' noValidate onSubmit={(e) => void save(e)}>
        {!remove && <EmailField label='New email' first value={email} onChange={change(setEmail)} wrong={at('email')} />}
        <TextField label='Password' value={password} onChange={change(setPassword)} wrong={at('password')} data-first={remove ? '' : undefined} name='password' type={seen ? 'text' : 'password'} autoComplete='current-password' maxLength={200}
          action={<Eye open={seen} onChange={setSeen} />} />
        <input type='submit' hidden />
        <div className='k-acts'>
          <Slab tone={remove ? 'red' : 'yellow'} mid className='i-main' busy={busy} onClick={() => form.current?.requestSubmit()}>{remove ? 'Remove' : 'Save'}</Slab>
          <Slab mid sound='back' onClick={onClose}>Cancel</Slab>
        </div>
      </form>
    </Ask>
  );
}
