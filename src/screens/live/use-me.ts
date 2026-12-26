// What the menu knows about the player: level and coins, goals, waiting cases,
// mail, and this week's challenge. Asked when the menu opens, again when a
// page that can change it closes, and when the goals roll over.
import { useCallback, useEffect, useState } from 'react';
import { econ, type CasesResp } from '../../economy/api';
import { known, type EventsNow } from '../../game/events';
import type { MailCount } from '../../game/letters';
import { fetchChallenges, useRefetchAtReset } from '../../menu/menu-hooks';
import type { ChallengeLists, MenuProfile } from '../../menu/road-data';
import { get } from './ask';
import type { WeeklyBoard } from '../../game/training/weekly';

export type MeNow = {
  profile: MenuProfile | null;
  goals: ChallengeLists | null;
  cases: Pick<CasesResp, 'freeRolls' | 'dailyAvailable' | 'meter' | 'credits'> | null;
  mail: MailCount;
  weekly: WeeklyBoard | null;
  events?: ReturnType<typeof known>;
};
const NOTHING: MeNow = { profile: null, goals: null, cases: null, mail: { waiting: 0, newest: 0 }, weekly: null };

export const fetchWeekly = () => get<WeeklyBoard>('/api/weekly');

// `who`: '' signed out, or a name. `extra`: ask again when it changes.
export function useMe(who: string, account: boolean, extra: unknown): MeNow & { refresh: () => void; hearMail: (n: MailCount) => void } {
  const [got, setMe] = useState<MeNow & { of: string }>({ ...NOTHING, of: who });
  const [n, setN] = useState(0);
  const refresh = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    let here = true;
    const put = (x: Partial<MeNow>) => { if (here) setMe((m) => ({ ...(m.of === who ? m : NOTHING), ...x, of: who })); };
    void get<{ profile?: MenuProfile }>('/api/profile').then((d) => d?.profile && put({ profile: d.profile }));
    void econ.cases().then((r) => r.ok && put({ cases: r }));
    void fetchChallenges().then((goals) => goals && put({ goals }));
    void get<EventsNow>('/api/events').then((e) => e && put({ events: known(e) }));
    void fetchWeekly().then((weekly) => weekly && put({ weekly }));
    if (account) void econ.inboxSummary().then((r) => r.ok && put({ mail: { waiting: r.waiting, newest: r.newest } }));
    return () => { here = false; };
  }, [who, account, extra, n]);
  const hearMail = useCallback(({ waiting, newest }: MailCount) => setMe((m) => ({ ...(m.of === who ? m : NOTHING), mail: { waiting, newest }, of: who })), [who]);
  const me = got.of === who ? got : NOTHING;
  useRefetchAtReset(me.goals, refresh);
  // Monday, by the server's clock: also without goals, or with a wrong clock here.
  const { weekly } = me;
  useEffect(() => {
    if (!weekly) return;
    const t = window.setTimeout(refresh, weekly.ends - weekly.now + 1500);
    return () => window.clearTimeout(t);
  }, [weekly, refresh]);
  return { ...me, refresh, hearMail };
}
