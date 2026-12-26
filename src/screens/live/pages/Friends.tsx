// Your friends, who is online, and the chat.
import { useEffect, useMemo, useState } from 'react';
import { toast } from '../../../deck-core';
import { MAX_PLAYERS } from '../../../game/constants';
import { econ } from '../../../economy/api';
import type { FriendAction, FriendPerson, FriendSettings } from '../../../game/friends';
import { rankedLine } from '../../../game/ranked-line';
import type { CardPayload } from '../../../game/types';
import { askReport } from '../../../moderation-now';
import { useFriendDuel } from '../../../use-ranked';
import { PlayerCard } from '../../../ui/player-card';
import { Friends, type ChatLine, type Friend, type FriendsView } from '../../Friends';
import { lookColor } from '../../look';
import { mapName } from '../map-names';
import type { PageProps } from '../Menu';
import { Named } from '../Named';
import { useOwnMatch } from '../own-match';
import { anyMap } from '../starts';
import { plainRobot, robotOf } from '../you';

const person = (p: FriendPerson): Friend => ({ id: p.name, name: p.name, state: 'away', look: robotOf(p.name, p.looks), label: <Named name={p.name} admin={p.admin} verified={p.verified} /> });

const report = (name: string) => askReport({ name }, name);

// Their card, asked for once while the page is open.
function useCard(name: string | undefined): CardPayload | null {
  const [got, setGot] = useState<Readonly<Record<string, CardPayload>>>({});
  const have = name !== undefined && name in got;
  useEffect(() => {
    if (!name || have) return;
    let here = true;
    void econ.playerCard(name).then((r) => { if (here && r.ok) setGot((g) => ({ ...g, [name]: r.card })); });
    return () => { here = false; };
  }, [name, have]);
  return have ? got[name] : null;
}

export default function FriendsPage({ lobby, friends, auth, name, you, onSpot, onBack, go, join }: PageProps) {
  const [shown, setShown] = useState<Friend | 'you' | null>(null); // you, while there is nobody to show
  const them = shown === 'you' ? null : shown;
  const card = useCard(them?.name);
  useEffect(() => onSpot({ stand: shown ? '.f-stand' : null, you: them?.look ?? undefined, turns: true }), [shown, them, onSpot]);
  const { presence, chat, away, retry, say, rooms } = lobby;
  const { list, act, read } = friends;
  const mine = auth.account ? name : null;
  const { waiting } = useFriendDuel();
  const own = useOwnMatch({ lobby, join });
  // Theirs can be joined when it is a match of the list, so its map is known.
  const where = useMemo(() => new Map(typeof list === 'string' ? [] : list.friends.flatMap((f) => {
    const r = rooms?.find((x) => x.id === f.join);
    return r ? [[f.name, { room: r.id, map: r.mapId, words: `${mapName(r.mapId)}, ${r.players} of ${r.capacity}` }] as const] : [];
  })), [list, rooms]);
  const view = useMemo((): FriendsView | 'guest' | 'loading' | 'away' | null => {
    if (typeof list === 'string') return list !== 'none' ? list : mine ? null : 'guest';
    return {
      friends: list.friends.map((f): Friend => ({ ...person(f), state: f.inMatch ? 'match' : f.online ? 'menu' : 'away', match: where.get(f.name)?.words })),
      asks: list.incoming.map(person), sent: list.outgoing.map(person), blocked: list.blocked.map((b) => b.name), settings: list.settings,
    };
  }, [list, mine, where]);
  const worn = useMemo(() => new Map(typeof list === 'string' ? [] : list.friends.map((f) => [f.name, robotOf(f.name, f.looks)])), [list]);
  const online = useMemo(() => presence?.players.map((p): Friend => ({
      id: p.name, name: p.name, me: p.name === mine, state: p.inMatch ? 'match' : 'menu', match: where.get(p.name)?.words,
      look: p.name === mine ? you : worn.get(p.name) ?? plainRobot(p.name),
      label: <Named name={p.name} admin={p.admin} verified={p.verified} />,
  })), [presence, worn, mine, you, where]);
  const lines = useMemo(() => chat.map((c): ChatLine => ({ id: c.id, name: c.name, text: c.text, me: c.name === mine, guest: c.guest, color: lookColor(worn.get(c.name) ?? plainRobot(c.name)), label: <Named name={c.name} font={c.font} admin={c.admin} verified={c.verified} /> })), [chat, mine, worn]);
  const tell = (why: string | null) => { if (why) toast(why, { tone: 'warn', sound: 'uiError' }); };
  return (
    <>
    <Friends friends={view} online={online ?? (away ? 'away' : 'loading')} guests={presence?.guests ?? 0} chat={lines} canWrite={!!mine && lobby.open} card={card && <PlayerCard card={card} />} onShow={setShown}
      onAdd={(to) => act('add', { name: to })} onAct={(what: FriendAction, to) => void act(what, { name: to }).then(tell)} onSettings={(s: Partial<FriendSettings>) => void act('settings', s).then(tell)}
      onJoin={(f) => { const w = where.get(f.name); if (w) join(w.room, w.map); }}
      waiting={waiting} onDuel={(f) => (waiting ? rankedLine.duel.cancel() : rankedLine.duel.ask(f.name))}
      onSend={say} onReport={report} onSignIn={mine ? undefined : () => go('signin')} onBack={onBack} onRetry={() => { retry(); void read(); }}
      inviting={own.busy} onInvite={() => own.make({ mapId: anyMap('ffa', MAX_PLAYERS), isPublic: false, capacity: MAX_PLAYERS, mode: 'ffa', bots: true })} />
    {own.sheet}
    </>
  );
}
