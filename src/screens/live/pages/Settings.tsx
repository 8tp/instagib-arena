import { lazy, Suspense, useState } from 'react';
import LiveSettings from '../LiveSettings';
import type { PageProps } from '../Menu';

const DeleteAccount = lazy(() => import('../DeleteAccount').then((m) => ({ default: m.DeleteAccount })));
const Staff = lazy(() => import('../Staff').then((m) => ({ default: m.Staff })));

export default function SettingsPage({ settings, onSettings, auth, onBack, go }: PageProps) {
  const [admin, setAdmin] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const account = auth.account;
  return (
    <>
      <LiveSettings settings={settings} onChange={onSettings} guest={!auth.account} onBack={onBack}
        onSignIn={auth.account?.wavedash ? undefined : () => go('signin')}
        onLogOut={auth.account && !auth.account.wavedash ? () => { void auth.logout(); onBack(); } : undefined}
        onMail={auth.account ? () => go('mail', 'letters') : undefined}
        onAdmin={auth.account?.isAdmin ? () => setAdmin(true) : undefined}
        onDelete={account && account.hasPassword !== undefined ? () => setLeaving(true) : undefined} />
      {leaving && account && <Suspense fallback={null}><DeleteAccount name={account.username} hasPassword={!!account.hasPassword} onClose={() => setLeaving(false)} /></Suspense>}
      {admin && <Suspense fallback={null}><Staff onClose={() => setAdmin(false)} /></Suspense>}
    </>
  );
}
