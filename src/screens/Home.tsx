// Home. Every slab stands where the design puts it; the thing a slab is about
// stands on top of it. Data and what happens on a click come from outside.

import { useEffect, useRef, type ReactNode } from 'react';
import { focusIn, Obj, Ready, Seconds, Slab, Status, type SymbolName } from '../kit';
import type { GameEvent } from '../game/events';
import { homeLife } from '../juice/menu/home-life';
import type { RobotLook } from './look';
import { EventTab, useEventSays } from './Event';
import { KillGun } from './KillGun';
import { HUB_NAME } from '../game/hub/protocol';
import { usePicture } from './pictures';
import { Podium } from './Podium';
import './home.css';

export type HomeData = {
  level: number;
  at: number; // 0..1 of the level
  coins: number;
  ready?: number; // rewards to collect behind the level
  mail: { waiting: number; news: boolean }; // letters to read or to collect; a What's new nobody opened yet
  signIn: boolean; // a guest who can sign in here
  next: { map: string; picture: string; players: number; of: number; mode?: string } | null; // null: not known (server away)
  fresh?: number; // things the Locker has not shown yet
  cases: number; // free cases waiting
  untilCase: number | null; // matches until the next free one
  weekly: { name: string; left: string; top: { name: string; score: string; look: RobotLook }[]; past?: boolean } | null; // past: last week's best, until this week has three
  friends: { online: { name: string; look: RobotLook }[]; asks: number } | null; // null: a guest has no list
  online?: number; // everybody, where there is no list
  live: { killer: string; victim: string; id: string | number }[]; // only when a real person is in it
  busy?: boolean; // looking for a match
  ranked?: number | null; // looking for a ranked one since then
  events?: { list: readonly GameEvent[]; skew: number }; // skew: the server's clock against this one
  plaza?: number; // people there; undefined: it is closed
  touch?: boolean; // no mouse, no keys, no controller: it can't be played here
};

export type HomeDoor = 'play' | 'cases' | 'locker' | 'weekly' | 'friends' | 'ranked' | 'training' | 'create' | 'board' | 'settings' | 'signin' | 'progress' | 'mail' | 'plaza';

const TOP: [HomeDoor, SymbolName, string][] = [
  ['ranked', 'ranked', 'Ranked'],
  ['training', 'target', 'Training'],
  ['create', 'flag', 'Create match'],
  ['board', 'bars', 'Leaderboard'],
  ['settings', 'settings', 'Settings'],
];

function FriendHead({ look, second }: { look: RobotLook; second?: boolean }) {
  const pic = usePicture({ kind: 'head', look });
  return pic && <Obj className={`h-friend ${second ? 'is-second' : ''}`} src={pic.src} />;
}

export function Home({ data, go, ahead, onLocker, note, music, mapName }: {
  data: HomeData;
  go: (door: HomeDoor) => void;
  ahead?: (door: HomeDoor) => void; // the pointer or the focus is on its way there
  onLocker?: () => void; // the pointer came to Locker
  note?: ReactNode;
  music?: ReactNode; // what is playing
  mapName?: (id: string) => string;
}) {
  const { next, weekly, friends, touch } = data;
  const free = data.cases > 0;
  const here = friends ? friends.online.length : data.online;
  const event = useEventSays(data.events, mapName);
  const page = useRef<HTMLDivElement>(null);
  const near = useRef(onLocker);
  useEffect(() => { near.current = onLocker; }, [onLocker]);
  useEffect(() => (page.current ? homeLife(page.current, { onLocker: () => near.current?.() }).stop : undefined), []);
  useEffect(() => focusIn(page.current), []);
  const door = (d: HomeDoor) => ({ onClick: () => go(d), onPointerOver: () => ahead?.(d), onFocus: () => ahead?.(d), 'data-to': d });
  return (
    <div className='h-page' ref={page}>
      <h1 className='h-logo'><img src='/ui/logo.webp' alt='instagib' draggable={false} width={760} height={266} /></h1>
      {music && <div className='h-music'>{music}</div>}

      <Slab tone='yellow' className={`h-play ${touch && !next ? 'is-short' : ''}`} anchor='play' sound='go' busy={data.busy} disabled={touch} onClick={() => go('play')} aria-label={touch ? undefined : `Play${next ? `. Next match: ${next.map}${next.players ? `, ${next.players} of ${next.of} players` : ''}` : ''}${event ? `. ${event.name}${event.when}` : ''}`}
        object={<Obj src='/ui/chef.webp' className='h-chef' />}>
        {event && <EventTab says={event} />}
        <span className='h-word'>Play</span>
        {next ? <img className='h-map' src={next.picture} alt='' draggable={false} /> : <i className='h-map' />}
        {touch ? <span className='h-next is-note'>Needs a controller or a keyboard and mouse</span> : next && (
          <span className='h-next'>
            <span>{next.mode ?? 'Next match'}<b>{next.map}</b></span>
            {next.players > 0 && <span>{next.players} of {next.of} players</span>}
          </span>
        )}
      </Slab>

      <nav className='h-doors' aria-label='Menu'>
        <Slab two sym='crate' tone={free ? 'paper' : 'plum'} className='h-case' anchor='case' {...door('cases')}
          sub={free ? `${data.cases} ready` : data.untilCase ? `Free in ${data.untilCase} match${data.untilCase === 1 ? '' : 'es'}` : undefined}
          object={<Obj src='/ui/crate.webp' className='h-crate' />}>
          {free ? 'Free case' : 'Cases'}
        </Slab>
        <Slab two sym='locker' className='h-locker' anchor='locker' {...door('locker')} sub={data.fresh ? `${data.fresh} new` : undefined} object={<i className='h-stand' />}>Locker</Slab>
        <Slab two sym='watch' className='h-weekly' {...door('weekly')} sub={weekly && `${weekly.name}, ${weekly.left}`} object={weekly && <Podium top={weekly.top.map((t) => ({ name: t.name, big: t.score, look: t.look }))} word={weekly.past ? 'Last week' : undefined} alive />}>Weekly challenge</Slab>
        <Slab two sym='people' tone={friends?.asks ? 'paper' : 'plum'} className='h-friends' {...door('friends')} sub={friends?.asks ? `${friends.asks} request${friends.asks > 1 ? 's' : ''}` : here ? `${here} online` : undefined}
          object={friends?.online.length ? <>{friends.online.slice(0, 2).map((f, i) => <FriendHead key={f.name} look={f.look} second={i === 1} />)}</> : null}>
          Friends
        </Slab>
      </nav>

      <div className='h-top'>
        {data.plaza !== undefined && <Slab sym='stall' count={data.plaza || undefined} {...door('plaza')} aria-label={data.plaza ? `${HUB_NAME}, ${data.plaza} there` : HUB_NAME}>{HUB_NAME}</Slab>}
        {TOP.map(([d, sym, label]) => {
          const since = d === 'ranked' ? data.ranked : null;
          return <Slab key={d} sym={sym} tone={since ? 'paper' : 'plum'} count={since ? <Seconds since={since} /> : undefined} {...door(d)}>{label}</Slab>;
        })}
      </div>
      <div className='h-side'>
        <Status level={data.level} at={data.at} coins={data.coins} onLevel={() => go('progress')} ready={data.ready}>
          <Slab small sym='mail' className='h-mail' {...door('mail')} aria-label={data.mail.waiting ? `Mail, ${data.mail.waiting} waiting` : data.mail.news ? 'Mail, something new' : 'Mail'}>
            {data.mail.waiting ? <Ready n={data.mail.waiting} /> : data.mail.news && <i className='k-dot' />}
          </Slab>
          {data.signIn && <Slab small sym='person' className='h-signin' onClick={() => go('signin')}>Sign in</Slab>}
        </Status>
        {note}
        {data.live.length > 0 && (
          <div className='h-live k-x' aria-hidden='true'>
            <span>Live now</span>
            {data.live.slice(0, 2).map((k) => <span key={k.id} className='h-kill'>{k.killer}<KillGun />{k.victim}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}
