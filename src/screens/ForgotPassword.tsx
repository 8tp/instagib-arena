// "Forgot password?": a name or an email, then a mail with a link. Whoever has no
// email on the account, and a server that can't send mail, get the support address.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Slab, TextField } from '../kit';
import './signin.css';
import './password.css';

export type ForgotError = 'rate_limited' | 'no_mail' | 'network';
export type ForgotApi = {
  ready: () => Promise<{ mail: boolean; support: string } | null>; // null: no answer
  ask: (who: string) => Promise<ForgotError | null>; // null: on its way, if there is such an account
};
const SUPPORT = 'support@instagib.win'; // until the server has said

export const Support = ({ address = SUPPORT }: { address?: string }) => <a className='x-support' href={`mailto:${address}`}>{address}</a>;

// The title belongs to whatever this stands in.
export function ForgotPassword({ api, name = '', onTitle, onBack }: { api: ForgotApi; name?: string; onTitle: (title: string) => void; onBack?: () => void }) {
  const [who, setWho] = useState(name);
  const [state, setState] = useState<'form' | 'busy' | 'sent' | 'no-mail'>('form');
  const [support, setSupport] = useState(SUPPORT);
  const [wrong, setWrong] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = state === 'sent' ? 'Check your email' : 'Forgot password?';
  useEffect(() => onTitle(title), [onTitle, title]);
  useEffect(() => {
    let here = true;
    void api.ready().then((r) => {
      if (!here || !r) return;
      setSupport(r.support);
      if (!r.mail) setState('no-mail');
    });
    return () => { here = false; };
  }, [api]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (state !== 'form') return;
    if (!who.trim()) return setWrong('Name or email');
    setState('busy');
    const error = await api.ask(who.trim());
    if (error === 'no_mail') return setState('no-mail');
    setWrong(error && (error === 'network' ? 'No connection' : 'Too many tries. Wait an hour.'));
    setState(error ? 'form' : 'sent');
  };
  if (state === 'sent' || state === 'no-mail') {
    return (
      <div className='i-form'>
        <p className='i-note k-x'>{state === 'sent' ? 'Nothing there?' : 'Write to'} <Support address={support} /></p>
        {onBack && <div className='k-acts'><Slab tone='yellow' mid data-first='' className='i-main' sound='back' onClick={onBack}>Back</Slab></div>}
      </div>
    );
  }
  return (
    <form ref={form} className='i-form' noValidate onSubmit={(e) => void send(e)}>
      <TextField label='Name or email' value={who} onChange={(v) => { setWho(v); setWrong(null); }} wrong={wrong} data-first='' autoFocus name='username' autoComplete='username' autoCapitalize='none' spellCheck={false} maxLength={254} />
      <input type='submit' hidden />
      <div className='k-acts'>
        <Slab tone='yellow' mid className='i-main' busy={state === 'busy'} onClick={() => form.current?.requestSubmit()}>Send link</Slab>
        {onBack && <Slab mid sound='back' onClick={onBack}>Back</Slab>}
      </div>
    </form>
  );
}
