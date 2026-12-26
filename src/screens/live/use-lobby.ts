// The menu's line to the game server: open matches, who is online, the chat,
// the ranked queue, and being put into a match.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../deck-core';
import { useGoFirst } from '../../downloads';
import type { GameMode } from '../../game/constants';
import type { FriendNews, FriendsNews } from '../../game/friends';
import type { MailCount } from '../../game/letters';
import { letMouseGo } from '../../game/kept-mouse';
import { LobbyClient, type ChatMessage, type LobbyRoom, type LobbyStatus, type PresenceState, type RankedRoom, type RankedStatus } from '../../game/net';
import { tellStop } from '../../moderation-now';

const CHAT_MOST = 120;
const LOOKING_MS = 6000; // no answer to Play by then: it can be pressed again
const DIP_MS = 1000;
const REFUSED = { rate: 'Slow down', account: 'Sign in to chat', blocked: 'Not sent' } as const;

export type NewRoom = { mapId: string; isPublic: boolean; capacity: number; mode: GameMode; bots?: boolean };
export type Link = { roomId: string; mapId: string };

export function useLobby({ url, name, who, seekRanked, friends, onMail, onMatch }: {
  url: string;
  name: string;
  who: string; // the line is opened again as somebody else
  seekRanked: boolean; // straight into the ranked queue
  friends: { lists: (n: FriendsNews) => void; one: (n: FriendNews) => void };
  onMail: (n: MailCount) => void;
  onMatch: (m: Link & { own: boolean }) => void;
}) {
  const [status, setStatus] = useState<LobbyStatus>('connecting');
  const [rooms, setRooms] = useState<LobbyRoom[] | null>(null);
  const [presence, setPresence] = useState<PresenceState | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [ranked, setRanked] = useState<RankedStatus | null>(null);
  const [duels, setDuels] = useState<RankedRoom[]>([]);
  const [looking, setLooking] = useState(false);
  useGoFirst(looking);
  const [refused, setRefused] = useState(0); // new matches we didn't get
  const [link, setLink] = useState<Link | null>(null); // a match of your own that only the link leads to
  const line = useRef<LobbyClient | null>(null);
  const seek = useRef(seekRanked);
  const now = useRef({ name, onMatch, onMail, friends });
  useEffect(() => {
    now.current = { name, onMatch, onMail, friends };
    line.current?.setName(name || 'Player');
  });

  const giveUp = useRef(0);
  const stopQuick = useCallback(() => {
    window.clearTimeout(giveUp.current);
    line.current?.forgetQuick();
    setLooking(false);
  }, []);

  useEffect(() => {
    const l = new LobbyClient(url, now.current.name || 'Player');
    line.current = l;
    // Somebody going from the menu into a match drops one line before the other
    // opens: a number that falls waits a second, one that rises shows at once.
    let shown = -1;
    let dip = 0;
    l.onPresence = (p) => {
      window.clearTimeout(dip);
      const show = () => {
        shown = p.online;
        setPresence(p);
      };
      if (p.online >= shown) show();
      else dip = window.setTimeout(show, DIP_MS);
    };
    l.onRooms = setRooms;
    l.onStatus = setStatus;
    l.onResolved = (m) => {
      const to = { roomId: m.roomId, mapId: m.mapId };
      if (m.kind === 'matched' || m.isPublic) now.current.onMatch({ ...to, own: m.kind === 'created' });
      else setLink(to);
    };
    l.onRefused = () => {
      stopQuick();
      letMouseGo();
      setRefused((n) => n + 1);
      toast('Too many new matches. Wait a moment.', { tone: 'warn', sound: 'uiError' });
    };
    l.onStopped = (what, stop) => {
      stopQuick();
      letMouseGo();
      tellStop(what, stop);
    };
    l.onChatHistory = (m) => setChat(m.slice(-CHAT_MOST));
    l.onChat = (m) => setChat((all) => [...all, m].slice(-CHAT_MOST));
    l.onChatRejected = (why) => toast(REFUSED[why], { tone: 'warn', sound: 'uiError' });
    l.onRankedStatus = setRanked;
    l.onRankedRooms = setDuels;
    l.onFriends = (n) => now.current.friends.lists(n);
    l.onFriend = (n) => now.current.friends.one(n);
    l.onMail = (n) => now.current.onMail(n);
    if (seek.current) l.rankedQueue();
    l.connect();
    return () => {
      window.clearTimeout(dip);
      l.dispose();
      line.current = null;
    };
  }, [url, who, stopQuick]);

  const quick = useCallback((map: string) => {
    setLooking(true);
    line.current?.quickMatch('any', map);
    window.clearTimeout(giveUp.current);
    giveUp.current = window.setTimeout(() => {
      stopQuick();
      letMouseGo();
    }, LOOKING_MS);
  }, [stopQuick]);
  useEffect(() => () => window.clearTimeout(giveUp.current), []);
  const act = useMemo(() => ({
    quick,
    stopQuick,
    create: (o: NewRoom) => line.current?.createRoom(o),
    say: (text: string) => line.current?.sendChat(text),
    findRanked: () => line.current?.rankedQueue(),
    stopRanked: () => {
      seek.current = false;
      line.current?.rankedCancel();
    },
    askDuels: () => line.current?.requestRankedRooms(),
    refresh: () => line.current?.refresh(),
    retry: () => line.current?.retry(),
    dropLink: () => setLink(null),
  }), [quick, stopQuick]);

  return { status, open: status === 'open', away: status === 'closed' || status === 'error', rooms, presence, chat, ranked, duels, looking, refused, link, ...act };
}
export type Lobby = ReturnType<typeof useLobby>;
