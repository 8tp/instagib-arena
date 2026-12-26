// Your friends: read when the menu opens, and again when the server says that
// somebody else changed the list. One coming or going arrives by itself.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../backend';
import { tell } from '../../notes';
import type { FriendAction, FriendError, FriendNews, FriendReply, FriendSettings, FriendsList, FriendsNews } from '../../game/friends';

// 'none': a guest, or a server that keeps no friends.
export type FriendsNow = FriendsList | 'none' | 'loading' | 'away';
const FRESH_MS = 2000; // the menu's own read; the line's first news says no more than that
const WORDS: Partial<Record<FriendError, string>> = {
  guest: 'Sign in first', rate_limited: 'Slow down', not_found: 'No player of that name', self: 'That’s you', refuses: 'Takes no requests',
  their_inbox_full: 'Try later', too_many_requests: 'Too many open requests', friends_full: 'Your list is full', their_list_full: 'Their list is full',
  you_blocked: 'You blocked them', no_request: 'The request is gone',
};

async function send(action: FriendAction | 'settings', body: object): Promise<FriendsList | string> {
  try {
    const r = await apiFetch(`/api/friends/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    const d = (await r.json()) as FriendReply;
    return d.ok ? d.list : WORDS[d.error] ?? 'That didn’t work';
  } catch {
    return 'No connection';
  }
}

export function useFriends(account: string | null) {
  const [got, setGot] = useState<{ of: string | null; is: FriendsNow }>({ of: account, is: 'loading' });
  const who = useRef(account);
  const readAt = useRef(0);
  const list = !account ? 'none' : got.of === account ? got.is : 'loading';
  const now = useRef(list);
  useEffect(() => {
    who.current = account;
    now.current = list;
  });
  const put = useCallback((of: string, is: FriendsNow | ((l: FriendsNow) => FriendsNow)) => {
    if (who.current === of) setGot((g) => ({ of, is: typeof is === 'function' ? is(g.of === of ? g.is : 'loading') : is }));
  }, []);
  const read = useCallback(async () => {
    const of = who.current;
    if (!of) return;
    readAt.current = Date.now();
    try {
      const r = await apiFetch('/api/friends', { credentials: 'same-origin' });
      if (r.ok) put(of, (await r.json()) as FriendsList);
      else if (r.status === 404 || r.status === 401) put(of, 'none');
      else throw new Error(String(r.status));
    } catch {
      put(of, (l) => (typeof l === 'string' ? 'away' : l)); // an old list is better than none
    }
  }, [put]);
  useEffect(() => { void read(); }, [account, read]);

  const act = useCallback(async (action: FriendAction | 'settings', body: { name: string } | Partial<FriendSettings>): Promise<string | null> => {
    const of = who.current;
    const r = await send(action, body);
    if (typeof r === 'string') return r;
    if (of) put(of, r);
    return null;
  }, [put]);
  const hear = useMemo(() => ({
    lists: (n: FriendsNews) => {
      if (n.event && n.name) tell([{ text: n.event === 'request' ? `${n.name} wants to be friends` : `You and ${n.name} are friends` }]);
      const l = now.current;
      const same = !n.event && Date.now() - readAt.current < FRESH_MS && (typeof l === 'string' || l.incoming.length === n.requests);
      if (!same) void read();
    },
    one: ({ name, online, inMatch, join }: FriendNews) => {
      if (who.current) put(who.current, (l) => (typeof l === 'string' ? l : { ...l, friends: l.friends.map((f) => (f.name === name ? { ...f, online, inMatch, join } : f)) }));
    },
  }), [put, read]);
  return useMemo(() => ({ list, act, read, hear }), [list, act, read, hear]);
}
export type FriendsApi = ReturnType<typeof useFriends>;
