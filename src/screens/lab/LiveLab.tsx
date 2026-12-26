// ?uilab=live: the guest's way through the new screens on the real server. The
// first visit, then the Locker with what they own, sign in and register. The
// game itself is still at /play; settings go where it reads them.
// &intro: the first visit again. &wavedash: as on Wavedash.
import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../../app-types';
import { useAuth } from '../../auth';
import { onEquipped } from '../../economy/equip-bus';
import { useSavedLook } from '../../economy/use-saved-look';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import { FirstVisit } from '../live/FirstVisit';
import LockerPage from '../live/LockerPage';
import type { LockerTab } from '../locker-data';
import { SignIn, type SignInError } from '../SignIn';
import { Slab } from '../../kit';

const SETTINGS = 'instagib-settings-v2'; // as InstagibClient keeps them
const DONE = 'instagib-onboarded';
const read = (): Settings => {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export default function LiveLab() {
  const q = new URLSearchParams(window.location.search);
  const auth = useAuth();
  const [settings, setSettings] = useState(read);
  const [intro, setIntro] = useState(q.has('intro') || !localStorage.getItem(DONE));
  const [sheet, setSheet] = useState(false);
  const change = useCallback((f: (s: Settings) => Settings) => setSettings((s) => f(s)), []);
  useSavedLook(auth, settings, change);
  useEffect(() => localStorage.setItem(SETTINGS, JSON.stringify(settings)), [settings]);
  const who = auth.account?.username ?? auth.guest?.name ?? (auth.guest ? 'Guest' : '');
  useEffect(() => onEquipped((patch) => setSettings((s) => ({ ...s, ...patch(s) }))), []);
  if (!auth.ready) return null;
  if (intro) {
    return (
      <>
        <FirstVisit auth={auth} settings={settings} onSettings={change} wavedash={q.has('wavedash')} onSignIn={() => setSheet(true)}
          onDone={(where) => {
            localStorage.setItem(DONE, '1');
            (window as unknown as { __went?: string }).__went = where ?? 'skipped';
            setIntro(false);
          }} />
        {sheet && sign()}
      </>
    );
  }
  function sign() {
    return (
      <SignIn register={!!auth.guest} name={auth.guest?.name ?? ''} onClose={() => setSheet(false)}
        onSubmit={async (what, f) => {
          const bad = await (what === 'register' ? auth.register(f.name, f.password, f.email) : auth.login(f.name, f.password));
          if (!bad) {
            setSheet(false);
            localStorage.setItem(DONE, '1');
            setIntro(false);
          }
          return bad as SignInError | null;
        }} />
    );
  }
  return (
    <>
      <LockerPage key={who} me={{ name: who || 'Guest', looks: settings.looks }} at={(q.get('tab') ?? 'robot') as LockerTab} low={settings.lowSpec} still={settings.reducedEffects} doors settings={settings} onSettings={setSettings}
        onBack={() => undefined} go={(door, what) => { (window as unknown as { __went?: string }).__went = `${door} ${what ?? ''}`.trim(); }} onSignIn={() => setSheet(true)} />
      {!auth.account && <span style={{ position: 'absolute', right: 40, bottom: 30 }}><Slab sym='person' onClick={() => setSheet(true)}>Sign in</Slab></span>}
      {sheet && sign()}
    </>
  );
}
