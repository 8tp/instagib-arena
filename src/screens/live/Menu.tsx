// The menu: Home, and every page behind it, on the real server. One stage with
// your robot stands behind them all. Only Home is in the first download; a page
// comes when somebody goes there (or is about to).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Settings } from '../../app-types';
import type { AuthApi } from '../../auth';
import { gameServerUrl } from '../../backend';
import { whenQuiet } from '../../downloads';
import { matchesToCase } from '../../game/case-meter';
import { freshMap } from '../../game/first-map';
import { HUB_MAP } from '../../game/hub/protocol';
import { askForStart } from '../../game/kept-mouse';
import { rankedLine } from '../../game/ranked-line';
import type { MatchConfig } from '../../InstagibClient';
import { growPhoto } from '../../juice/menu/grow';
import { mailLands } from '../../juice/menu/mail';
import { menuScreens } from '../../juice/menu/screens';
import { cameFrom, setScreenMotion, Screens, Slab } from '../../kit';
import { Music } from '../../music/Music';
import { freshCatchUp, xpFraction } from '../../menu/road-data';
import { tellStop, useSuspension } from '../../moderation-now';
import { tell } from '../../notes';
import { useFeatToasts } from '../../profile/use-feat-toasts';
import { touchOnly } from '../../pad/touch';
import { useTouchOnly } from '../../pad/use';
import { mapStill } from '../../ui/map-stills';
import { useRanked } from '../../use-ranked';
import { wavedashBuild } from '../../wavedash';
import { useEventOn } from '../Event';
import { Home, type HomeData, type HomeDoor } from '../Home';
import { lookColor, slabColor, type RobotLook } from '../look';
import { NowLine } from '../NowLine';
import { StageView, type StageHandle } from '../StageView';
import { MODES } from '../match/modes';
import { CHALLENGES, scoreWord } from '../weekly-words';
import { timeLeft } from '../words';
import { later, useLoaded, type Later } from './later';
import { mapName, PLAZA_OPEN } from './map-names';
import { newsDue } from './news-seen';
import { botsOn, lastMap, nextRoom, skillOf, trainingRange, withBots } from './starts';
import { useFriends, type FriendsApi } from './use-friends';
import { useLobby, type Lobby } from './use-lobby';
import { useMe } from './use-me';
import { useUnseen } from './unseen';
import { robotOf } from './you';
import './menu.css';

export type PageId = 'cases' | 'locker' | 'weekly' | 'friends' | 'ranked' | 'create' | 'board' | 'settings' | 'progress' | 'mail' | 'market' | 'trades';
// Where the menu opens after a match, or what starts at once.
export type MenuDoor = 'locker' | 'ranked' | 'weekly' | 'weekly-in' | 'play' | 'register'; // weekly-in: signing up for it
// What stands behind the page: where your robot is, how it looks there, and
// whether it can be turned. `dark`: the page has a 3D picture of its own, and
// there may be only one.
export type Spot = { stand: string | null; you?: RobotLook; turns?: boolean; dark?: boolean };

export type PageProps = {
  settings: Settings;
  onSettings: (s: Settings) => void;
  auth: AuthApi;
  name: string;
  you: RobotLook;
  me: ReturnType<typeof useMe>;
  lobby: Lobby;
  friends: FriendsApi;
  stage: { current: StageHandle | null };
  what?: string; // which one of the things on that page
  onSpot: (s: Spot) => void;
  onBack: () => void;
  go: (to: PageId | 'signin', what?: string) => void;
  play: () => void; // as the big button at Home
  start: (m: MatchConfig) => void;
  join: (room: string, map: string, own?: boolean) => void; // own: you made it
  watch: (room: string, map: string) => void;
};

const PAGES: Record<PageId, [title: string, page: Later<PageProps>]> = {
  cases: ['Cases', later(() => import('./pages/Cases'))],
  locker: ['Locker', later(() => import('./pages/Locker'))],
  weekly: ['Weekly challenge', later(() => import('./pages/Weekly'))],
  friends: ['Friends', later(() => import('./pages/Friends'))],
  ranked: ['Ranked', later(() => import('./pages/Ranked'))],
  create: ['Create match', later(() => import('./pages/Create'))],
  board: ['Leaderboard', later(() => import('./pages/Leaderboard'))],
  settings: ['Settings', later(() => import('./pages/Settings'))],
  progress: ['Progress', later(() => import('./pages/Progress'))],
  mail: ['Mail', later(() => import('./pages/Mail'))],
  market: ['Market', later(() => import('./pages/Market'))],
  trades: ['Trades', later(() => import('./pages/Trades'))],
};
const NOWHERE: Spot = { stand: null };
const HOME: Spot = { stand: '.k-screen:not([data-leaving]) .h-stand' };
const SHARP_AFTER_MS = 1500;

// The small picture at once; the one the loading screen shows as soon as
// nothing else needs the line, and after it the map's light: both are there
// already when Play is pressed.
function useMapPicture(id: string | null): string {
  const [sharp, setSharp] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let here = true;
    const t = window.setTimeout(() => {
      const url = mapStill(id);
      if (url) void whenQuiet((stop) => fetch(url, { signal: stop }).then((r) => r.blob())).then(() => {
        if (!here) return;
        setSharp(id);
        if (!touchOnly()) return import('../../game/world/prebaked').then((m) => m.loadScenery(id, () => here)); // the game's code is in by now
      }).catch(() => undefined);
    }, SHARP_AFTER_MS);
    return () => {
      here = false;
      window.clearTimeout(t);
    };
  }, [id]);
  return (id && mapStill(id, sharp === id ? 'full' : 'card')) || '';
}

export function Menu({ auth, settings, onSettings, onStart, door, news }: {
  auth: AuthApi;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onStart: (m: MatchConfig) => void;
  door: MenuDoor | null;
  news: unknown; // something new on the server: the last match was paid
}) {
  const [at, setAt] = useState<'home' | PageId>(door === 'locker' || door === 'ranked' ? door : door === 'weekly' || door === 'weekly-in' ? 'weekly' : 'home');
  const [what, setWhat] = useState<string>();
  const [spot, setSpot] = useState<Spot>(NOWHERE);
  const [sheet, setSheet] = useState<{ then?: 'cases'; register?: true } | null>(door === 'register' || door === 'weekly-in' ? { register: true } : null);
  const Sheet = useLoaded(!!sheet, () => import('./SignInSheet'));
  const stage = useRef<StageHandle>(null);
  const url = import.meta.env.DEV && settings.serverUrl ? settings.serverUrl : gameServerUrl();
  const account = auth.account?.username ?? null;
  const name = account ?? auth.guest?.name ?? 'Guest';
  const who = account ?? (auth.guest ? `guest ${auth.guest.name ?? ''}` : '');
  const me = useMe(who, !!account, news);
  const still = settings.reducedEffects || settings.lowSpec;
  const you = useMemo(() => robotOf(name, settings.looks), [name, settings.looks]);
  const touch = useTouchOnly();
  useFeatToasts();
  useEffect(() => {
    setScreenMotion(settings.reducedEffects ? null : menuScreens);
    return () => setScreenMotion(null);
  }, [settings.reducedEffects]);

  // Into a match. When its map is the one on Play, that picture grows into the
  // loading screen, which shows the same one.
  const onPlay = useRef<string | null>(null);
  const start = useCallback((m: MatchConfig) => {
    const img = document.querySelector<HTMLImageElement>('.k-screen:not([data-leaving]) .h-map');
    if (img && onPlay.current === m.mapId) {
      const grown = growPhoto(img, { host: document.body });
      void grown.done.then(() => grown.leave());
    }
    onStart(m);
  }, [onStart]);
  const join = useCallback((roomId: string, mapId: string, own?: boolean) => start({ mode: 'multiplayer', mapId, serverUrl: url, roomId, own }), [start, url]);
  const watch = useCallback((roomId: string, mapId: string) => start({ mode: 'spectator', mapId, serverUrl: url, roomId }), [start, url]);
  const friends = useFriends(account);
  const lobby = useLobby({ url, name, who, seekRanked: door === 'ranked', friends: friends.hear, onMail: me.hearMail, onMatch: ({ roomId, mapId, own }) => join(roomId, mapId, own) });
  const { away: gone, looking, quick, stopQuick, rooms } = lobby;
  const suspended = useSuspension(); // then Play is what it is without a server
  const away = gone || suspended !== null;

  // Without a server Play still plays: with bots, on the map it shows.
  const alone = lastMap(settings);
  const bots = useCallback(() => start(withBots(alone, botsOn(alone), skillOf(settings))), [start, alone, settings]);
  const [fresh] = useState(freshMap); // what it opens on when nobody is playing
  const play = useCallback(() => {
    if (away) bots();
    else quick(fresh);
  }, [away, bots, quick, fresh]);
  const pressed = useRef(door === 'play');
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    play();
  }, [play]);
  useEffect(() => {
    if (!gone || !looking) return;
    stopQuick();
    bots();
  }, [gone, looking, stopQuick, bots]);

  const night = useEventOn(me.events, 'hill'); // Play leads into the hill (quickmatch, instagib-game.ts)
  const room = useMemo(() => (rooms ? nextRoom(rooms, night) : null), [rooms, night]);
  const nextMap = away ? alone : room ? room.mapId : rooms && fresh;
  const picture = useMapPicture(nextMap);
  useEffect(() => { onPlay.current = nextMap; }, [nextMap]);

  // What the server gave on the way (a level it had forgotten to pay).
  const { profile, goals, cases, mail, weekly } = me;
  useEffect(() => {
    const got = profile ? freshCatchUp(profile) : [];
    if (got.length) tell([{ text: `Level ${got[got.length - 1].level} rewards` }]);
  }, [profile]);

  // A letter that wasn't there the last time lands on the envelope.
  useEffect(() => (at === 'home' && account ? mailLands(account, mail.newest) : undefined), [at, account, mail.newest]);
  const [unseen, setUnseen] = useState(newsDue);

  const behind = useRef<PageId[]>([]); // Back and Esc go one step: the pages under this one
  const go = useCallback((to: PageId | 'signin', w?: string) => {
    if (to === 'signin') return setSheet({});
    // A case is opened as somebody: a guest is somebody, a stranger isn't.
    if (to === 'cases' && !who) return setSheet({ then: 'cases' });
    const had = behind.current.indexOf(to);
    if (had >= 0) behind.current.length = had; // that is a way back
    else if (at !== 'home') behind.current.push(at);
    cameFrom(had >= 0 ? at : null);
    setSpot(NOWHERE);
    setWhat(w);
    setAt(to);
  }, [who, at]);
  const { refresh } = me;
  const { stopRanked } = lobby;
  const back = useCallback(() => {
    if (at === 'ranked' && !rankedLine.asks) stopRanked(); // nobody could ask them elsewhere
    if (at !== 'home') cameFrom(at);
    setSpot(NOWHERE);
    setWhat(undefined);
    setAt(behind.current.pop() ?? 'home');
    setUnseen(newsDue());
    refresh();
  }, [at, refresh, stopRanked]);

  const doors = (d: HomeDoor) => {
    if (d === 'play') {
      if (!away) askForStart(); // without a server it starts right now
      play();
    } else if (d === 'training') start(trainingRange(settings));
    else if (d === 'plaza') {
      askForStart();
      start({ mode: 'hub', mapId: HUB_MAP, serverUrl: url });
    } else go(d);
  };
  const ahead = (d: HomeDoor) => { if (d !== 'play' && d !== 'training' && d !== 'signin' && d !== 'plaza') PAGES[d][1].ahead(); };

  const { searching } = useRanked();
  const newThings = useUnseen(name, at === 'home');
  const data: HomeData = {
    level: profile?.level ?? 1,
    at: xpFraction(profile),
    coins: cases?.credits ?? profile?.credits ?? 0,
    ready: goals ? [...goals.daily, ...goals.weekly].filter((g) => g.complete && !g.claimed).length : 0,
    mail: { waiting: account ? mail.waiting : 0, news: unseen },
    signIn: !account && !wavedashBuild,
    next: nextMap && picture ? {
      map: mapName(nextMap), picture, players: away ? 0 : room?.players ?? 0, of: room?.capacity ?? 8,
      mode: away ? 'With bots' : room && room.mode !== 'ffa' ? MODES[room.mode === 'tdm' ? 'teams' : room.mode][1] : !room && night ? MODES.hill[1] : undefined,
    } : null,
    fresh: newThings,
    cases: cases ? cases.freeRolls + (cases.dailyAvailable ? 1 : 0) : 0,
    untilCase: cases?.meter ? matchesToCase(cases.meter) : null,
    weekly: weekly && {
      name: CHALLENGES[weekly.id].name, left: timeLeft(weekly.ends - weekly.now), past: !!weekly.last?.top.length,
      top: (weekly.last?.top.length ? weekly.last.top : weekly.board).slice(0, 3).map((r) => ({
        name: r.name, score: scoreWord(weekly.last?.top.length ? weekly.last.id : weekly.id, r.score), look: r.name === account ? you : robotOf(r.name, r.looks),
      })),
    },
    friends: friends.list === 'none' ? null : typeof friends.list === 'string' ? { online: [], asks: 0 } : {
      online: friends.list.friends.filter((f) => f.online).map((f) => ({ name: f.name, look: robotOf(f.name, f.looks) })), asks: friends.list.incoming.length,
    },
    online: lobby.open ? lobby.presence?.online : undefined,
    plaza: PLAZA_OPEN && lobby.open && !away ? lobby.presence?.hub : undefined,
    live: [],
    busy: looking,
    ranked: searching?.since,
    events: me.events,
    touch,
  };

  const [named, page] = at === 'home' ? ['', null] : PAGES[at];
  const here = at === 'home' ? HOME : spot;
  return (
    <div className='k n-root' style={{ '--k-you': slabColor(lookColor(here.you ?? you)) } as CSSProperties}>
      {at !== 'cases' && !here.dark && (
        <StageView ref={stage} place={at === 'home' ? 'street' : 'room'} you={here.stand ? here.you ?? you : null} stand={here.stand}
          taunt={at === 'home' ? settings.looks?.emote?.d : ''} live={!still} low={settings.lowSpec} turns={here.turns} />
      )}
      <Screens name={at}>
        {page ? (
          <page.Go key={who} title={named} settings={settings} onSettings={onSettings} auth={auth} name={name} you={you} me={me} lobby={lobby} friends={friends} stage={stage} what={what}
            onSpot={setSpot} onBack={back} go={go} play={() => doors('play')} start={start} join={join} watch={watch} />
        ) : (
          <Home data={data} go={doors} ahead={ahead} onLocker={() => settings.looks?.emote?.d && stage.current?.taunt(settings.looks.emote.d)}
            mapName={mapName} music={<Music reduced={settings.reducedEffects} />}
            note={<>
              {suspended && <Slab small sym='block' onClick={() => tellStop('suspended', suspended)}>Suspended</Slab>}
              {auth.platformError && <p className='n-note k-x' role='alert'>{auth.platformError}</p>}
            </>} />
        )}
      </Screens>
      <NowLine />
      {sheet && Sheet && (
        <Sheet auth={auth} register={sheet.register} guest={!!sheet.then} onClose={() => setSheet(null)} onIn={() => {
          if (sheet.then) setAt(sheet.then);
          setSheet(null);
        }} />
      )}
    </div>
  );
}
