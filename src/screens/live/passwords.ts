// What the password and email forms ask the real server (server/password-reset.ts).
import { apiFetch } from '../../backend';
import { toast } from '../../deck-core';
import type { EmailError } from '../AccountEmail';
import type { ForgotApi, ForgotError } from '../ForgotPassword';
import type { ResetError } from '../ResetPassword';

type Answer<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
async function ask<T>(path: string, body?: object): Promise<Answer<T>> {
  try {
    const r = await apiFetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const data = (await r.json().catch(() => ({}))) as T & { error?: string };
    return r.ok ? { ok: true, data } : { ok: false, status: r.status, error: data.error ?? 'network' };
  } catch {
    return { ok: false, status: 0, error: 'network' };
  }
}

export const forgotApi: ForgotApi = {
  ready: async () => {
    const r = await ask<{ mail: boolean; support: string }>('/api/auth/forgot');
    return r.ok ? r.data : null;
  },
  ask: async (who) => {
    const r = await ask('/api/auth/forgot', { who });
    if (r.ok) return null;
    return r.error === 'rate_limited' || r.error === 'no_mail' ? (r.error satisfies ForgotError) : 'network';
  },
};

// Whose link is this? '' = nobody's any more, null = no answer.
export async function linkName(token: string): Promise<string | null> {
  const r = await ask<{ username: string }>('/api/auth/reset/check', { token });
  return r.ok ? r.data.username : r.status === 410 ? '' : null;
}
export async function newPassword(token: string, password: string): Promise<ResetError | null> {
  const r = await ask('/api/auth/reset', { token, password });
  return r.ok ? null : (r.error as ResetError);
}

// In full, this once: whoever mistyped it sees it now, and not when they need it.
export const showSaved = (email: string): void => void toast(email, { tone: 'ok', ttl: 6000 });

export type AccountMail = { email: string | null; reset: boolean }; // reset: it can bring back a lost password
export async function accountMail(): Promise<AccountMail | null> {
  const r = await ask<AccountMail>('/api/auth/email');
  return r.ok ? r.data : null;
}
export async function saveEmail(email: string, password: string): Promise<AccountMail | EmailError> {
  const r = await ask<AccountMail>('/api/auth/email', { email, password });
  return r.ok ? r.data : (r.error as EmailError);
}
