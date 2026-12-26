// Settings > Account > Email, on the real server. Nothing to see where an email is
// for nothing (Wavedash, admins), or while the server hasn't answered. One that is
// stored can always be taken off.
import { useEffect, useState } from 'react';
import { AccountEmail } from '../AccountEmail';
import { accountMail, saveEmail, showSaved, type AccountMail as Mail } from './passwords';

export function AccountMail() {
  const [mail, setMail] = useState<Mail | null>(null);
  useEffect(() => {
    let here = true;
    void accountMail().then((m) => { if (here) setMail(m); });
    return () => { here = false; };
  }, []);
  if (!mail || !(mail.reset || mail.email)) return null;
  return (
    <AccountEmail email={mail.email} onSave={async (email, password) => {
      const r = await saveEmail(email, password);
      if (typeof r === 'string') return r;
      setMail(r);
      if (email) showSaved(email);
      return null;
    }} />
  );
}
