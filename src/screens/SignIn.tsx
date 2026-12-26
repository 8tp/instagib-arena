// Sign in and register, over whatever is behind. One sheet, two sets of fields.
import { useRef, useState, type FormEvent } from 'react';
import { toast } from '../deck-core';
import { cleanEmail } from '../game/email-address';
import { EmailField } from './EmailField';
import { ForgotPassword, type ForgotApi } from './ForgotPassword';
import { signInSays } from './signin-words';
import { useWrongField } from './wrong-field';
import { Ask, Slab, Sym, TextField } from '../kit';
import { PRIVACY_URL } from '../links';
import './signin.css';

export type SignInError = 'bad_email' | 'bad_username' | 'bad_password' | 'taken' | 'reserved' | 'profane' | 'invalid' | 'rate_limited' | 'network';
export type SignInFields = { name: string; password: string; email: string };

const NAME = /^[a-zA-Z0-9_]{3,20}$/;

// Stands wherever playing as a guest starts.
export const Privacy = () => <p className='i-note k-x'><a href={PRIVACY_URL} target='_blank' rel='noreferrer'>Privacy</a></p>;

// The same where a name is typed for the first time.
export function GuestNote() {
  return (
    <p className='i-note k-x'>
      We store your name, IP address, items, stats, weekly runs and a cookie. <a href={PRIVACY_URL} target='_blank' rel='noreferrer'>Privacy</a>
    </p>
  );
}

export function SignIn({ register = false, name: first = '', onSubmit, onGuest, forgot, onClose }: {
  register?: boolean; // open on Register
  name?: string; // filled in already
  onSubmit: (what: 'signin' | 'register', fields: SignInFields) => Promise<SignInError | null>; // null: done
  onGuest?: () => void;
  forgot?: ForgotApi; // where a lost password can be asked for
  onClose: () => void;
}) {
  const [making, setMaking] = useState(register);
  const [name, setName] = useState(first);
  const [password, setPassword] = useState('');
  const [twice, setTwice] = useState('');
  const [email, setEmail] = useState('');
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<SignInError | 'differ' | null>(null);
  const [lost, setLost] = useState(false);
  const [title, setTitle] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const [at, words] = wrong ? signInSays(wrong) : [null, null];
  useWrongField(form, wrong);
  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    setWrong(null);
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!NAME.test(name)) return setWrong('bad_username');
    if (password.length < 6) return setWrong('bad_password');
    if (making && twice !== password) return setWrong('differ');
    if (making && email.trim() && !cleanEmail(email)) return setWrong('bad_email');
    setBusy(true);
    const error = await onSubmit(making ? 'register' : 'signin', { name, password, email: email.trim() }).catch((): SignInError => 'network');
    setBusy(false);
    if (error && signInSays(error)[0] === 'all') toast(signInSays(error)[1], { tone: 'err' });
    else setWrong(error);
  };
  if (lost && forgot) {
    return (
      <Ask key='lost' title={title} onClose={onClose} className='i-sheet'>
        <ForgotPassword api={forgot} name={name} onTitle={setTitle} onBack={() => setLost(false)} />
        <Slab small sym='close' className='i-close' sound='back' aria-label='Close' onClick={onClose} />
      </Ask>
    );
  }
  return (
    <Ask title={making ? 'Register' : 'Sign in'} onClose={onClose} className='i-sheet'>
      <form ref={form} className='i-form' noValidate onSubmit={(e) => void send(e)}>
        <TextField label='Name' value={name} onChange={change(setName)} wrong={at === 'name' ? words : null} data-first='' name='username' autoComplete='username' autoCapitalize='none' spellCheck={false} maxLength={20} />
        <TextField label='Password' value={password} onChange={change(setPassword)} wrong={at === 'password' ? words : null} name='password' type={seen ? 'text' : 'password'} autoComplete={making ? 'new-password' : 'current-password'} maxLength={200}
          action={<button type='button' className='i-eye' aria-label='Show password' aria-pressed={seen} onClick={() => setSeen(!seen)}><Sym name='eye' /></button>} />
        {making && <TextField label='Password again' value={twice} onChange={change(setTwice)} wrong={at === 'again' ? words : null} name='password-again' type={seen ? 'text' : 'password'} autoComplete='new-password' maxLength={200} />}
        {!making && forgot && <button type='button' className='x-forgot k-x' onClick={() => setLost(true)}>Forgot password?</button>}
        {making && <EmailField label='Email, if you want' value={email} onChange={change(setEmail)} wrong={at === 'email' ? words : null} />}
        <input type='submit' hidden />
        <div className='k-acts'>
          <Slab tone='yellow' mid className='i-main' busy={busy} onClick={() => form.current?.requestSubmit()}>{making ? 'Register' : 'Sign in'}</Slab>
          <Slab mid className='i-other' onClick={() => { setMaking(!making); setWrong(null); }}>{making ? 'Sign in' : 'Register'}</Slab>
        </div>
      </form>
      {onGuest && (
        <div className='i-guest'>
          <Slab sym='robot' onClick={onGuest}>Play as guest</Slab>
          {making ? <GuestNote /> : <Privacy />}
        </div>
      )}
      <Slab small sym='close' className='i-close' sound='back' aria-label='Close' onClick={onClose} />
    </Ask>
  );
}
