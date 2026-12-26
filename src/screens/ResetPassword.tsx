// The page behind the link in the mail (/reset): a new password, and in.
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Slab, TextField, type SlabProps } from '../kit';
import { Eye } from './EmailField';
import { ForgotPassword, type ForgotApi } from './ForgotPassword';
import { NOT_THE_SAME } from './signin-words';
import { useWrongField } from './wrong-field';
import './signin.css';
import './password.css';

export type ResetState = 'looking' | 'ready' | 'old' | 'none' | 'away' | 'done'; // none: no link at all; away: no answer
export type ResetError = 'bad_password' | 'link_old' | 'rate_limited' | 'auth_busy' | 'network';

const TITLES: Record<ResetState, string> = { looking: '', ready: 'New password', old: 'Used or too old', none: '', away: 'No connection', done: 'Done' };

// The one thing to do here.
const One = (p: SlabProps) => <div className='i-form'><div className='k-acts'><Slab tone='yellow' mid className='i-main' {...p} /></div></div>;

export function ResetPassword({ state, name, forgot, onSave, onRetry }: {
  state: ResetState;
  name: string; // whose link it is
  forgot: ForgotApi;
  onSave: (password: string) => Promise<ResetError | null>; // null: the page goes on to `done`
  onRetry: () => void;
}) {
  const [password, setPassword] = useState('');
  const [twice, setTwice] = useState('');
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [differ, setDiffer] = useState(false);
  const [again, setAgain] = useState(false); // asking for a new link
  const [title, setTitle] = useState('');
  const form = useRef<HTMLFormElement>(null);
  useWrongField(form, wrong ?? differ);
  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    setWrong(null);
    setDiffer(false);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 6) return setWrong('At least 6 characters');
    if (twice !== password) return setDiffer(true);
    setBusy(true);
    const error = await onSave(password);
    setBusy(false);
    setWrong(!error ? null : error === 'network' ? 'No connection' : error === 'bad_password' ? 'At least 6 characters' : 'Try again in a moment');
  };
  const asking = state === 'none' || (state === 'old' && again);
  const onTitle = useCallback((t: string) => setTitle(t), []);
  return (
    <div className='k x-page'>
      <picture>
        <source media='(max-aspect-ratio: 4/5)' srcSet='/ui/street-tall.webp' />
        <img className='x-street' src='/ui/street.webp' alt='' draggable={false} />
      </picture>
      <a className='x-logo' href='/'><img src='/ui/logo.webp' alt='Instagib Arena' width={760} height={266} draggable={false} /></a>
      <main className='x-box'>
        <h1 className='k-big k-x'>{asking ? title : TITLES[state]}</h1>
        {(state === 'ready' || state === 'done') && <p className='x-name k-x'>{name}</p>}
        {state === 'ready' && (
          <form ref={form} className='i-form' noValidate onSubmit={(e) => void save(e)}>
            <input type='text' name='username' autoComplete='username' value={name} readOnly hidden />
            <TextField label='New password' hideLabel value={password} onChange={change(setPassword)} wrong={wrong} autoFocus name='password' type={seen ? 'text' : 'password'} autoComplete='new-password' maxLength={200}
              action={<Eye open={seen} onChange={setSeen} />} />
            <TextField label='Password again' value={twice} onChange={change(setTwice)} wrong={differ ? NOT_THE_SAME : null} name='password-again' type={seen ? 'text' : 'password'} autoComplete='new-password' maxLength={200} />
            <input type='submit' hidden />
            <div className='k-acts'><Slab tone='yellow' mid className='i-main' busy={busy} onClick={() => form.current?.requestSubmit()}>Save</Slab></div>
          </form>
        )}
        {state === 'done' && <One href='/play'>Play</One>}
        {state === 'old' && !again && <One onClick={() => setAgain(true)}>New link</One>}
        {state === 'away' && <One onClick={onRetry}>Try again</One>}
        {asking && <ForgotPassword api={forgot} onTitle={onTitle} />}
      </main>
    </div>
  );
}
