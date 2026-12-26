// /reset#<token>. The token leaves the address bar at once, so it isn't in the
// history or in a copied address; a reload still finds it, in this tab only.
import { useCallback, useEffect, useState } from 'react';
import '../../kit';
import { ResetPassword, type ResetState } from '../ResetPassword';
import { forgotApi, linkName, newPassword } from './passwords';

const KEY = 'resetLink';
type Kept = Record<string, unknown> | null;
function takeToken(): string {
  const kept = window.history.state as Kept;
  const token = window.location.hash.slice(1) || (typeof kept?.[KEY] === 'string' ? kept[KEY] : '');
  window.history.replaceState({ ...kept, [KEY]: token }, '', '/reset');
  return token;
}
const forget = () => window.history.replaceState({ ...(window.history.state as Kept), [KEY]: undefined }, '', '/reset');

export default function ResetPage() {
  const [token, setToken] = useState(takeToken);
  const [state, setState] = useState<ResetState>(token ? 'looking' : 'none');
  const [name, setName] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    document.title = 'New password | Instagib Arena';
    // Another link opened in this same tab: only what is after the # changes.
    const onHash = () => { if (window.location.hash.length > 1) { setState('looking'); setToken(takeToken()); } };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!token) return;
    let here = true;
    void linkName(token).then((who) => {
      if (!here) return;
      if (who === '') forget();
      setName(who ?? '');
      setState(who === null ? 'away' : who ? 'ready' : 'old');
    });
    return () => { here = false; };
  }, [token, tries]);
  const retry = useCallback(() => { setState('looking'); setTries((n) => n + 1); }, []);
  return (
    <ResetPassword key={token} state={state} name={name} forgot={forgotApi} onRetry={retry}
      onSave={async (password) => {
        const error = await newPassword(token, password);
        if (!error || error === 'link_old') {
          forget();
          setState(error ? 'old' : 'done');
          return null;
        }
        return error;
      }} />
  );
}
