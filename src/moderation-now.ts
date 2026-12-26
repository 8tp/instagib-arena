// "Report" on a player, and being told that you can't chat or play online: both can
// come up anywhere. Here is only who asks for them; the question itself is fetched
// then (screens/live/Manners.tsx).
import { useSyncExternalStore } from 'react';
import type { ReportAsk, Restriction, Standing } from './game/moderation';

export type Question =
  | { about: 'report'; who: Omit<ReportAsk, 'reason'>; name: string; inMatch: boolean }
  | { about: 'stop'; what: keyof Standing; stop: Restriction };

let question: Question | null = null;
let suspension: Restriction | null = null;
const listeners = new Set<() => void>();
const tellAll = () => { for (const l of [...listeners]) l(); };
const on = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const ask = (q: Question | null) => {
  question = q;
  tellAll();
};

export const askReport = (who: Omit<ReportAsk, 'reason'>, name: string, inMatch = false): void => ask({ about: 'report', who, name, inMatch });
export const closeQuestion = (): void => ask(null);
export const useQuestion = (): Question | null => useSyncExternalStore(on, () => question);

// What the server says about you: with who you are, and when it turns you down.
export function hearStanding(s: Standing | undefined): void {
  suspension = s?.suspended ?? null;
  tellAll();
}
export function tellStop(what: keyof Standing, stop: Restriction): void {
  if (what === 'suspended') suspension = stop;
  ask({ about: 'stop', what, stop });
}
const inForce = () => (suspension && (!suspension.until || suspension.until > Date.now()) ? suspension : null);
export const useSuspension = (): Restriction | null => useSyncExternalStore(on, inForce);
