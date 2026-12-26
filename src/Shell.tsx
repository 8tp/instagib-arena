// The page at /play: who you are, your settings, and either the menu or a match.
// The match and its engine are a download of their own, fetched while Home is
// already there. What is here has to stay small.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProgressionResp, Settings } from './app-types';
import { useAuth } from './auth';
import { gameServerUrl } from './backend';
import { comesFirst, useGoFirst } from './downloads';
import { onEquipped } from './economy/equip-bus';
import { useSavedLook } from './economy/use-saved-look';
import { setFxNow } from './fx-now';
import { FIRST_MAP_ID } from './game/arena-data';
import { rankedLine } from './game/ranked-line';
import { played } from './game/first-map';
import { askForStart, keepForStart, keepMouse, keepOnPress, letMouseGo, mouseKept, setMouseRaw } from './game/kept-mouse';
import { setMenuVoice, setUiVolume } from './game/audio';
import { withLegacyFromLooks } from './game/look-legacy';
import type { MatchConfig } from './InstagibClient';
import { calmly } from './juice/level';
import { setMusic } from './music/signals';
import { Toasts } from './kit';
import { useLoaded } from './screens/live/later';
import { mapName } from './screens/live/map-names';
import { Menu, type MenuDoor } from './screens/live/Menu';
import { closeQuestion, useQuestion } from './moderation-now';
import { featsFor } from './profile/feat-bus';
import { get } from './screens/live/ask';
import { askCareer } from './screens/live/keys-due';
import { newsSeen } from './screens/live/news-seen';
import { playsAtOnce, trainingRange } from './screens/live/starts';
import { padNow, tellPad } from './pad/now';
import { settleGraphics } from './settings/gfx-auto';
import { loadSettings, saveSettings } from './settings/stored';
import { trackStep } from './telemetry';
import { setCardsStill } from './ui/card/use-art';
import { LoadingScreen, type LoadStep } from './ui/LoadingScreen';
import { mapStill } from './ui/map-stills';
import { Splash } from './ui/Splash';
import { goesNew, useNewBuild } from './use-new-build';
import { takeNext } from './game/new-build';
import { useFriendDuel, useRanked, useRankedCalls, watchRanked } from './use-ranked';
import { finishWavedashLoading, wavedashBuild, wavedashInviteCode } from './wavedash';

type Game = typeof import('./InstagibClient');
let game: Game | null = null;
let coming: Promise<Game> | null = null;
// Goes first: the menu's sounds and sharp pictures can wait for it.
const loadGame = (): Promise<Game> => (coming ??= comesFirst(import('./InstagibClient')).then((m) => (game = m), (e: unknown) => {
  coming = null;
  throw e;
}));
// "Report" on a player, or why you can't play online.
const loadManners = () => import('./screens/live/Manners');
function Manners() {
  const q = useQuestion();
  const It = useLoaded(q !== null, loadManners);
  return q && It && <It q={q} onClose={closeQuestion} />;
}
const STARTING: LoadStep[] = [{ id: 'game', label: '', done: false }];

const SEEN = 'instagib-onboarded';
const query = new URLSearchParams(window.location.search);
const seen = (): boolean => {
  try {
    return !!window.localStorage.getItem(SEEN);
  } catch {
    return true; // nothing can be kept here, so it would come every time
  }
};
// Fetched along with this when it is going to be shown.
const loadFirstVisit = () => import('./screens/live/FirstVisit').then((m) => ({ default: m.FirstVisit }));
if (query.has('intro') || !seen()) void loadFirstVisit();
const loadSignIn = () => import('./screens/live/SignInSheet');
const loadCalls = () => import('./screens/live/Calls');
rankedLine.asks = true; // Calls shows who was found, wherever you are

// A link to a match: ?join=, or what Wavedash started us with.
function invited(): string | null {
  const code = wavedashInviteCode() ?? query.get('join');
  if (!code || !/^[A-Z0-9]{3,10}$/i.test(code)) return null;
  const url = new URL(window.location.href);
  url.searchParams.delete('join');
  window.history.replaceState({}, '', url.toString());
  return code.toUpperCase();
}

// Pressed on a page from before a release, which had to load again (use-new-build.ts).
function wasGoing(): MatchConfig | null {
  try {
    return takeNext<MatchConfig>(window.sessionStorage);
  } catch {
    return null;
  }
}

function fromHere(): Settings {
  const s = loadSettings();
  if (!s.serverUrl) s.serverUrl = gameServerUrl();
  if (!s.playerName) s.playerName = `Player-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return withLegacyFromLooks(settleGraphics(null, s));
}

export default function Shell() {
  useEffect(finishWavedashLoading, []);
  useEffect(() => {
    if (import.meta.env.DEV && query.has('stills')) void import('./menu/make-stills').then((m) => m.makeStills());
    if (import.meta.env.DEV) void import('./game/move-dev').then((m) => m.tuneMove());
  }, []);
  const auth = useAuth();
  // Every settings write keeps the legacy per-slot ids in step with `looks`.
  const [settings, setSettingsRaw] = useState(fromHere);
  const setSettings = useCallback(
    (u: Settings | ((s: Settings) => Settings)) => setSettingsRaw((prev) => withLegacyFromLooks(typeof u === 'function' ? u(prev) : u)),
    [],
  );
  const [view, setView] = useState<'lobby' | 'playing'>('lobby');
  const [config, setConfig] = useState<MatchConfig | null>(null);
  const [door, setDoor] = useState<MenuDoor | null>(null); // the menu opens on it
  const [news, setNews] = useState(0); // the server paid something since the menu asked
  // Bumped on every match start so GameView remounts a fresh Game (also for
  // "Play again" with the same config).
  const [playId, setPlayId] = useState(0);
  const [first, setFirst] = useState(() => query.has('intro') || !seen());
  const [sheet, setSheet] = useState(false); // sign in, over the first visit
  const [there, setThere] = useState(game);

  // Something was equipped away from the Locker (a case opened on the results).
  useEffect(() => onEquipped((patch) => setSettings((s) => ({ ...s, ...patch(s) }))), [setSettings]);
  useSavedLook(auth, settings, setSettings);

  useEffect(() => {
    setFxNow({ reducedEffects: settings.reducedEffects, lowSpec: settings.lowSpec });
    setCardsStill(calmly(settings.reducedEffects) || settings.lowSpec);
  }, [settings.reducedEffects, settings.lowSpec]);

  const startMatch = useCallback((cfg: MatchConfig) => {
    if (!(cfg.mode === 'multiplayer' && cfg.two) && goesNew(cfg)) return; // (nobody waits for a duel twice)
    if (cfg.mode !== 'hub') trackStep(
      'match_start',
      cfg.mode === 'multiplayer' ? 'online'
        : cfg.mode === 'spectator' ? 'spectate'
          : cfg.weekly ? 'challenge'
            : cfg.training ? 'training' : 'solo',
    );
    if (cfg.mode !== 'spectator' && cfg.mode !== 'hub' && cfg.mapId !== 'training') played(cfg.mapId);
    if (playsAtOnce(cfg)) keepForStart();
    exitToken.current++;
    setDoor(null);
    setConfig(cfg);
    setPlayId((n) => n + 1);
    setView('playing');
  }, []);

  // Somebody with a link goes straight into that match (their first visit comes
  // after it). The server says which map it is.
  const server = useRef(settings.serverUrl);
  useEffect(() => setMouseRaw(settings.rawInput), [settings.rawInput]);
  const toRanked = useCallback(({ roomId, mapId }: { roomId: string; mapId: string }) => {
    const go = () => startMatch({ mode: 'multiplayer', mapId, serverUrl: server.current, roomId, two: true });
    const caught = !mouseKept() && !!document.pointerLockElement; // the old canvas first hands it over
    const kept = keepMouse();
    if (caught) void kept.then(go);
    else go();
  }, [startMatch]);
  useRankedCalls(view === 'playing' && config?.mode === 'local', settings.serverUrl, toRanked);
  useEffect(() => {
    const roomId = invited();
    const to: MatchConfig | null = roomId ? { mode: 'multiplayer', mapId: FIRST_MAP_ID, serverUrl: server.current, roomId, pendingMap: true } : wasGoing();
    if (!to) return;
    startMatch(to);
    keepOnPress();
  }, [startMatch]);
  useEffect(() => { saveSettings(settings); }, [settings]);
  useEffect(() => {
    padNow.saved = settings.pad;
    padNow.save = (pad) => setSettings((s) => ({ ...s, pad: pad as Settings['pad'] }));
    tellPad();
  }, [settings.pad, setSettings]);

  // The menu's sounds follow the same sliders as the match's.
  useEffect(() => {
    setUiVolume(settings.uiSounds ? settings.volume : 0, settings.sfxVolume, settings.volume);
  }, [settings.volume, settings.sfxVolume, settings.uiSounds]);
  useEffect(watchRanked, []);
  // The announcer in the menu (the play buttons in Settings), and its voice pack
  // on the way before the first match.
  useEffect(() => {
    setMenuVoice(settings.announcerPack, settings.announcerEnabled ? settings.volume * settings.announcerVolume : 0);
  }, [settings.announcerPack, settings.announcerEnabled, settings.volume, settings.announcerVolume]);

  const { music, musicShuffle: shuffle } = settings;
  const musicVolume = settings.volume * settings.musicVolume;
  const tunes = settings.matchTunes ? settings.volume * settings.sfxVolume : 0;
  const nextSong = settings.keybinds.nextSong;
  useEffect(() => setMusic({ mode: music, volume: musicVolume, tunes, shuffle, key: nextSong }), [music, musicVolume, tunes, shuffle, nextSong]);
  const inMenu = view === 'lobby';
  useEffect(() => setMusic({ place: inMenu ? 'menu' : null }), [inMenu]); // a match says it itself, once it stands

  // The account's name, or "Guest", is what you are called in a match.
  useEffect(() => {
    if (!auth.ready) return;
    trackStep('menu');
    const name = auth.account?.username ?? 'Guest';
    setSettings((s) => (s.playerName === name ? s : { ...s, playerName: name }));
    featsFor(auth.account?.username ?? '', !!auth.account || !!auth.guest);
  }, [auth.ready, auth.account, auth.guest, setSettings]);

  // Whether they have played elsewhere, or before this was counted.
  const known = auth.account?.username ?? (auth.guest ? 'guest' : '');
  useEffect(() => {
    if (known) void askCareer(async () => (await get<{ stats?: { totalGames?: number } }>('/api/stats'))?.stats?.totalGames ?? 0);
  }, [known]);

  // The game itself, as soon as the menu stands.
  const { ready } = auth;
  const playing = view === 'playing';
  useGoFirst(playing && !there);
  const [lost, setLost] = useState(0);
  useEffect(() => {
    if (!ready || there) return;
    let here = true;
    let again = 0;
    loadGame().then((m) => here && setThere(m), () => { again = window.setTimeout(() => setLost((n) => n + 1), 2000); });
    return () => {
      here = false;
      window.clearTimeout(again);
    };
  }, [ready, there, lost]);

  // Bumped per match so a late answer about the last one can't land on a newer one.
  const exitToken = useRef(0);
  const savesOut = useRef(0); // results still on their way to the server
  useNewBuild(!playing, useCallback(() => savesOut.current > 0, []));

  // Back to the menu. GameView has sent the result in already; `pending` is an
  // offline one still on its way.
  const exitToLobby = useCallback(
    (_result: unknown, _progression?: ProgressionResp | null, pending?: Promise<ProgressionResp | null> | null, to?: MenuDoor) => {
      letMouseGo();
      setDoor(to ?? null);
      setView('lobby');
      if (!pending) return;
      const token = exitToken.current;
      savesOut.current++;
      void pending.then((p) => { if (p && token === exitToken.current) setNews((n) => n + 1); }).finally(() => { savesOut.current--; });
    },
    [],
  );
  const playAgain = useCallback(() => { if (config) startMatch(config); }, [config, startMatch]);

  const leaveFirst = useCallback((where: 'play' | 'range' | null) => {
    if (!seen()) newsSeen(); // to them all of it is new
    try {
      window.localStorage.setItem(SEEN, '1');
    } catch {
      /* storage blocked */
    }
    setFirst(false);
    setSheet(false);
    if (where === 'range') startMatch(trainingRange(settings, true));
    else setDoor(where);
  }, [settings, startMatch]);
  // Somebody with an account has been here, only not in this browser.
  const intro = first && (query.has('intro') || !auth.account || !!auth.account.wavedash);
  const FirstVisit = useLoaded(ready && intro && !playing, loadFirstVisit);
  const Sheet = useLoaded(sheet, loadSignIn);
  // An opponent, or a friend who wants a duel. Fetched when there may be one.
  const line = useRanked();
  const duel = useFriendDuel();
  const Calls = useLoaded(!!(line.searching || line.found || line.why || duel.waiting || duel.why || duel.asked.length), loadCalls);
  const calls = Calls && <Calls settings={settings} name={settings.playerName} playing={playing} />;

  if (playing && config) {
    if (!there || !ready) return <LoadingScreen picture={config.mode === 'multiplayer' && config.pendingMap ? null : mapStill(config.mapId)} title={config.mode === 'multiplayer' && config.pendingMap ? '' : mapName(config.mapId)} steps={STARTING} complete={false} onGone={() => undefined} />;
    return (
      <>
        {config.mode === 'spectator' ? (
          <there.SpectatorView key={playId} config={config} settings={settings} onChangeSettings={setSettings} onExit={() => exitToLobby(null)} />
        ) : (
          <there.GameView
            key={playId}
            config={config}
            settings={settings}
            onChangeSettings={setSettings}
            onExit={exitToLobby}
            onPlayAgain={playAgain}
            onQuickMatch={() => {
              exitToLobby(null, null, null, 'play');
              askForStart();
            }}
            loggedIn={!!auth.account}
            onGuest={auth.startGuest}
            who={known}
            onLogin={(r) => exitToLobby(r, null, null, 'register')}
          />
        )}
        {calls}
        <Manners />
        <Toasts />
      </>
    );
  }
  if (!ready || (intro && !FirstVisit)) return <Splash />;
  return (
    <>
      {intro && FirstVisit ? (
        <div className='k n-root'><FirstVisit auth={auth} settings={settings} onSettings={setSettings} wavedash={wavedashBuild} onSignIn={() => setSheet(true)} onDone={leaveFirst} /></div>
      ) : (
        <Menu auth={auth} settings={settings} onSettings={setSettings} onStart={startMatch} door={door} news={news} />
      )}
      {sheet && Sheet && <Sheet auth={auth} onIn={() => leaveFirst(null)} onClose={() => setSheet(false)} />}
      {calls}
      <Manners />
      <Toasts />
    </>
  );
}
