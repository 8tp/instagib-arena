// Who is at the Drive-in, in the scores' place: Tab and the pause menu. What you can do with
// somebody stands on their row while you point at it. Those who live there come last.
import { useMemo, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { cardPicture } from '../../game/card-look';
import { mapById } from '../../game/arena-map-data';
import { guide } from '../../game/hub/guide';
import { hubHere } from '../../game/hub/here';
import { HUB, HUB_MAP, HUB_NAME, HUB_REQUESTS, type HubRequests } from '../../game/hub/protocol';
import { hubBattle } from '../../game/hub/battle-talk';
import { hubTalk } from '../../game/hub/talk';
import { askReport } from '../../moderation-now';
import { bigWord, Pick as Choices, Slab, Sym, type SymbolName } from '../../kit';
import { toast } from '../../deck-core';
import { mapStill } from '../../ui/map-stills';
import { useFit } from '../fit';
import { usePlayers } from '../live/match-now';
import { useFriends } from '../live/use-friends';
import type { MatchPlayer } from '../match/match-data';
import { PlayerHead } from '../match/Standing';
import { lookOf } from '../results/from-match';
import { Sure } from '../Sure';
import './people.css';

export type Bond = 'friend' | 'sent' | 'asks' | 'blocked' | 'none';
export type Person = Pick<MatchPlayer, 'id' | 'name' | 'look' | 'label' | 'me'> & {
  bond: Bond | null; // null: one of you has no list of friends
  now?: keyof typeof BUSY; // what they are busy with
  does: readonly { word: string; sym: SymbolName; go: () => void }[]; // you and they, now
};
export type FriendAct = 'add' | 'accept' | 'block' | 'unblock';

const BUSY = { Trading: 'trades', Playing: 'dice', Battling: 'duel' } as const satisfies Record<string, SymbolName>;
const REQUESTS: Record<HubRequests, string> = { everyone: 'Everyone', friends: 'Friends', nobody: 'Nobody' };
const HEAD = { kills: 0, deaths: 0, bot: false, side: null, streak: null } as const;

function One({ p, onFriend, onReport }: { p: Person; onFriend: (act: FriendAct, name: string) => void; onReport: (p: Person) => void }) {
  const { name, bond } = p;
  const worn = p.look.items.card;
  const card = worn ? cardPicture(worn.d) : null;
  return (
    <li className={`pp-one ${p.me ? 'is-me' : ''} ${bond === 'blocked' ? 'is-off' : ''}`} data-player={p.id}>
      {card && <img className='pp-card' src={card} alt='' draggable={false} />}
      <PlayerHead p={{ ...HEAD, ...p }} />
      <span className='m-name k-x' data-fit=''>{p.label ?? name}</span>
      {bond === 'friend' && <Sym name='people' className='pp-friend' />}
      {p.now && <small className='pp-now'><Sym name={BUSY[p.now]} />{p.now}</small>}
      {!p.me && (
        <span className='pp-does'>
          {p.does.map((d) => <Slab key={d.word} small tone='paper' sym={d.sym} aria-label={`${d.word} with ${name}`} onClick={d.go}>{d.word}</Slab>)}
          {bond === 'none' && <Slab small sym='plus' title='Add friend' aria-label={`Add ${name}`} onClick={() => onFriend('add', name)} />}
          {bond === 'asks' && <Slab small sym='check' title='Accept' aria-label={`Accept ${name} as a friend`} onClick={() => onFriend('accept', name)} />}
          {bond === 'blocked' ? <Slab small aria-label={`Unblock ${name}`} onClick={() => onFriend('unblock', name)}>Unblock</Slab>
            : bond && <Sure sym='block' title='Block' name={name} onYes={() => onFriend('block', name)} />}
          <Slab small sym='flag' title='Report' aria-label={`Report ${name}`} onClick={() => onReport(p)} />
        </span>
      )}
    </li>
  );
}

const ONE_COLUMN = 9;
const REACHES = 11; // so many rows come down to the keys

export function PeopleBoard({ people, locals, room, requests, onRequests, onFriend, onReport }: {
  people: readonly Person[]; // you first
  locals: readonly Pick<Person, 'id' | 'name' | 'look'>[];
  room: number | null; // how many fit
  requests?: HubRequests; // whose requests you take; left out: you can't trade
  onRequests: (r: HubRequests) => void;
  onFriend: (act: FriendAct, name: string) => void;
  onReport: (p: Person) => void;
}) {
  const box = useRef<HTMLElement>(null);
  const two = people.length > ONE_COLUMN;
  const rows = two ? Math.ceil(people.length / 2) : people.length;
  const picture = mapStill(HUB_MAP, 'card');
  useFit(box, people.map((p) => `${p.name}${p.now ?? ''}${p.bond ?? ''}`).join('\n'));
  return (
    <section ref={box} className={`b-board pp ${two ? 'is-two' : ''} ${rows > REACHES ? 'is-full' : ''}`} style={{ '--n': rows } as CSSProperties} aria-label='Who is here'>
      <header>
        {picture && <img src={picture} alt='' draggable={false} />}
        <div>
          <h2 className={`k-big ${bigWord(HUB_NAME)}`}>{HUB_NAME}</h2>
          <p><Sym name='person' />{people.length}{room !== null && ` of ${room}`}</p>
        </div>
        {requests && (
          <div className='pp-asks'>
            <span><Sym name='trades' />Requests from</span>
            <Choices label='Trade requests from' value={requests} choices={HUB_REQUESTS.map((id) => ({ id, label: REQUESTS[id] }))} onChange={onRequests} />
          </div>
        )}
      </header>
      <ul className='pp-list'>{people.map((p) => <One key={p.id} p={p} onFriend={onFriend} onReport={onReport} />)}</ul>
      {locals.length > 0 && <ul className='pp-locals' aria-label='They live here'>{locals.map((p) => <li key={p.id}><PlayerHead p={{ ...HEAD, ...p }} />{p.name}</li>)}</ul>}
    </section>
  );
}

const byName = (a: Person, b: Person) => Number(b.me ?? false) - Number(a.me ?? false) || Number(b.bond === 'friend') - Number(a.bond === 'friend') || a.name.localeCompare(b.name);

// The same, with everything that is true at this moment. `onBack`: back into the place.
export default function People({ account, onBack }: { account: string | null; onBack: () => void }): ReactNode {
  const players = usePlayers();
  const talk = useSyncExternalStore(hubTalk.watch, hubTalk.get);
  const here = useSyncExternalStore(hubHere.watch, hubHere.get);
  const { seen } = useSyncExternalStore(hubBattle.watch, hubBattle.get);
  const { list, act } = useFriends(account);
  const bonds = useMemo(() => {
    const of = new Map<string, Bond>();
    if (typeof list === 'string') return of;
    for (const f of list.friends) of.set(f.name, 'friend');
    for (const f of list.outgoing) of.set(f.name, 'sent');
    for (const f of list.incoming) of.set(f.name, 'asks');
    for (const f of list.blocked) of.set(f.name, 'blocked');
    return of;
  }, [list]);
  const locals = useMemo(() => (mapById(HUB_MAP).hub?.residents ?? []).map((r) => ({ id: `local-${r.name}`, name: r.name, look: lookOf(r.name, r.looks) })), []);
  const people = useMemo(() => {
    const sits = new Set(here.sits.values());
    const fights = new Set([...seen.values()].flatMap((b) => [b.a.id, b.b.id]));
    return players.filter((p) => !p.bot).map((p): Person => {
      const at = talk.people.get(p.id);
      const bond = !account || typeof list === 'string' || !at || at.guest ? null : bonds.get(p.name) ?? 'none';
      const asked = talk.asked.some((a) => a.to === p.id);
      const ask = (kind: 'trade' | 'battle') => () => {
        // The server says no to somebody out of reach. Then a chip leads the way to them.
        hubTalk.ask(p.id, kind);
        guide.to(p.id);
        onBack();
      };
      return {
        id: p.id, name: p.name, look: p.look, label: p.label, me: p.me, bond,
        now: fights.has(p.id) ? 'Battling' : at?.busy ? (sits.has(p.id) ? 'Playing' : 'Trading') : undefined,
        does: at?.trades && !at.busy && !asked && bond !== 'blocked' ? [{ word: 'Trade', sym: 'trades', go: ask('trade') }, ...(here.open && !at.noBattles ? [{ word: 'Battle', sym: 'duel', go: ask('battle') } as const] : [])] : [],
      };
    }).sort(byName);
  }, [players, talk, here, seen, bonds, list, account, onBack]);
  return (
    <PeopleBoard people={people} locals={locals} room={here.joined && (here.joined.people || HUB.people)} requests={here.joined?.gate.ok ? talk.requests : undefined}
      onRequests={(r) => hubTalk.takeRequests(r)}
      onFriend={(what, name) => void act(what, { name }).then((no) => { if (no) toast(no, { tone: 'warn', sound: 'uiError' }); })}
      onReport={(p) => askReport({ id: p.id }, p.name, true)} />
  );
}
