import { useEffect, useRef } from 'react';
import type { Settings } from '../app-types';
import type { AuthApi } from '../auth';
import { econ } from './api';
import { wornBy, type Who } from './saved-look';

const whoIs = (a: AuthApi): Who => (a.account ? (a.account.isNew ? 'new' : 'account') : a.guest ? 'guest' : a.reached ? 'nobody' : 'unknown');

// Once per person: at the start, and on signing in, out or up.
export function useSavedLook(auth: AuthApi, settings: Settings, set: (change: (s: Settings) => Settings) => void): void {
  const now = useRef(settings);
  useEffect(() => { now.current = settings; }, [settings]);
  const was = useRef<Who | null>(null);
  const who = auth.ready ? whoIs(auth) : null;
  const name = auth.account?.username;
  useEffect(() => {
    if (!who) return;
    let here = true;
    const before = was.current;
    was.current = who;
    void wornBy(who, before, () => now.current, econ).then((worn) => { if (here && worn) set((s) => ({ ...s, ...worn })); });
    return () => { here = false; };
  }, [who, name, set]);
}
