import { apiFetch } from './backend';
import type { Standing } from './game/moderation';
import { pollWhileVisible } from './live';
import { hearStanding } from './moderation-now';
import { useCallback, useEffect, useState } from 'react';
import { wavedashBuild, wavedashCredentials, syncWavedashCareer, watchWavedashSaves } from './wavedash';

// Client auth: guest by default, optional account. The session lives in an
// httpOnly cookie set by the server, so the client only holds the username (or
// null = guest). Progression is bound to the account server-side.

export type Account = { username: string; isAdmin: boolean; isVerified: boolean; wavedash?: boolean; hasPassword?: boolean; isNew?: boolean } | null; // isNew: signed up a moment ago. hasPassword: missing from an older server

export type AuthApi = {
  account: Account;
  ready: boolean; // false until the initial /me check resolves
  reached: boolean; // the server said who we are; false: it didn't answer
  login: (username: string, password: string) => Promise<string | null>; // returns error code or null
  register: (username: string, password: string, email: string) => Promise<string | null>;
  logout: () => Promise<void>;
  // Signed out, but the server keeps something for this browser (an opened
  // case). `account` stays null, so everything still says "Sign in"; signing up
  // with `register` keeps it all.
  guest: { name: string | null } | null;
  // Call when a guest opens their first case, never on page load. Then reopen
  // the game sockets (NetClient.refreshIdentity). Returns an error code or null.
  startGuest: (name?: string) => Promise<string | null>;
  platformError: string | null;
};

type GuestReply = { guest?: boolean; guestName?: string | null };
type AuthResponse = GuestReply & { standing?: Standing } & { user?: { username: string; isAdmin?: boolean; isVerified?: boolean; wavedash?: boolean; hasPassword?: boolean } };

async function post(
  path: string,
  body: object,
): Promise<{ ok: boolean; error?: string; data?: AuthResponse }> {
  try {
    const r = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: d as AuthResponse };
    return { ok: false, error: (d as { error?: string }).error ?? `http_${r.status}` };
  } catch {
    return { ok: false, error: 'network' };
  }
}

// Could somebody new have this name? What is wrong with it, or null; asked too
// often or not reached, it's null as well, and signing up says the truth.
export async function nameProblem(username: string): Promise<'taken' | 'not_allowed' | null> {
  const r = await post('/api/auth/name', { username });
  const said = (r.data as { name?: string } | undefined)?.name;
  return said === 'taken' || said === 'not_allowed' ? said : null;
}

export function useAuth(): AuthApi {
  const [account, setAccount] = useState<Account>(null);
  const [guest, setGuest] = useState<AuthApi['guest']>(null);
  const [ready, setReady] = useState(false);
  const [reached, setReached] = useState(false);
  const [platformError, setPlatformError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (wavedashBuild) {
        const credentials = await wavedashCredentials();
        if (credentials) {
          const response = await post('/api/auth/wavedash', credentials);
          if (!response.ok) throw new Error('Wavedash sign-in failed');
          return { user: response.data?.user ?? null };
        }
      }
      const r = await apiFetch('/api/auth/me');
      return r.ok ? r.json() : null;
    })()
      .then((d: ({ user: Account; standing?: Standing } & GuestReply) | null) => {
        if (!active || !d) return;
        setReached(true);
        hearStanding(d.standing);
        setAccount(d.user ?? null);
        setGuest(d.guest ? { name: d.guestName ?? null } : null);
      })
      .catch(() => { if (active && wavedashBuild) setPlatformError('Wavedash progress could not be connected. Reload to retry, or sign in to an Instagib account.'); })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!account?.wavedash || !wavedashBuild) return;
    const unwatch = watchWavedashSaves((success) => setPlatformError(success ? null : 'Your progress is saved in Instagib. Wavedash stats could not sync; reload to retry.'));
    const stop = pollWhileVisible(() => void syncWavedashCareer(), 60_000);
    return () => { unwatch(); stop(); };
  }, [account]);

  const login = useCallback(async (username: string, password: string) => {
    const r = await post('/api/auth/login', { username, password });
    if (r.ok) {
      hearStanding(r.data?.standing);
      const u = r.data?.user;
      setAccount({ username: u?.username ?? username, isAdmin: !!u?.isAdmin, isVerified: !!u?.isVerified, hasPassword: u?.hasPassword });
      setGuest(null);
      return null;
    }
    return r.error ?? 'invalid';
  }, []);

  const register = useCallback(async (username: string, password: string, email: string) => {
    const r = await post('/api/auth/register', { username, password, email: email || undefined });
    if (r.ok) {
      const u = r.data?.user;
      setAccount({ username: u?.username ?? username, isAdmin: !!u?.isAdmin, isVerified: !!u?.isVerified, hasPassword: u?.hasPassword, isNew: true });
      setGuest(null);
      return null;
    }
    return r.error ?? 'failed';
  }, []);

  const logout = useCallback(async () => {
    await post('/api/auth/logout', {});
    hearStanding(undefined);
    setAccount(null);
    setGuest(null);
  }, []);

  const startGuest = useCallback(async (name = '') => {
    const r = await post('/api/auth/guest', { username: name });
    if (!r.ok) return r.error ?? 'failed';
    setGuest(r.data?.guest ? { name: r.data.guestName ?? null } : null);
    return null;
  }, []);

  return { account, ready, reached, login, register, logout, guest, startGuest, platformError };
}
