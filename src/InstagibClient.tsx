import { apiFetch } from './backend';
import { weeklyRuns } from './weekly-run';
import { weekOf, weeklyOf } from './game/training/weekly';
import { CHALLENGES } from './screens/weekly-words';
import { rankedLine } from './game/ranked-line';
import { useRunReport } from './run-report';
import { trackStep } from './telemetry';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Texture } from 'three';
import { lazy, memo, Suspense } from 'react';
import {
  HudStore,
  HudStoreContext,
  shallowEqual,
  useExitList,
  useHudSlice,
  useStoreSlice,
} from './hud-store';
import { Game, type HudListener, type MatchResult, type NetMatchEvent } from './game/game';
import { LoadingScreen, type LoadStep } from './ui/LoadingScreen';
import { useLevelshot } from './ui/levelshot';
import { useGoFirst } from './downloads';
import { savedPlayerName } from './settings/stored';
import { loadCardArt } from './ui/card/use-art';
import { econ as econApi } from './economy/api';
import { FeatToasts } from './profile/FeatToasts';
import { announceFeats } from './profile/feat-bus';
import { HUD_EXIT_MS } from './ui/hud-const';
import './hud.css';
import { Crosshair } from './screens/Crosshair';
import { calmly } from './juice/level';
import { useHudTheme } from './screens/live/theme-now';
import { LiveBoard, LiveMenu, LiveStop } from './screens/live/LiveMenu';
import type { MatchInfo } from './screens/live/match-now';
import { MatchHud } from './screens/live/MatchHud';
import { WatchHud } from './screens/live/WatchHud';
import { useMusicPlace } from './music/signals';
import { KeyHints, type PauseMenu } from './screens/match/MatchMenu';
import { keysDue, onKeysDue } from './screens/live/keys-due';
import { Chat } from './screens/live/Chat';
import { KillReport, ReportHint, useReportKey } from './screens/live/KillReport';
import { untilWords } from './screens/words';
import { toast } from './deck-core';
import { askReport, tellStop } from './moderation-now';
import { Inspect } from './screens/live/Inspect';
import { useListKey } from './screens/plaza/list-key';
import { People, PlazaOver } from './screens/plaza/PlazaOver';
import { lendLive, lendPictures } from './screens/pictures';
import type { ModeId } from './screens/match/modes';
import { fragLimitFor, mapIdByName, mapNameById, type MatchFlavor } from './ui/match-info';
import { padNow } from './pad/now';
import { letMouseGo, mouseComing, mouseKept, onMouse, takeMouse } from './game/kept-mouse';
import { mapById } from './game/map';
import { rememberStep } from './game/auto-resolution';
import { painted } from './game/warm';
import { loadLightmap } from './game/world/prebaked';
import { type RankedResult } from './game/net';
import { copyInviteLink, inviteLink } from './lobby/helpers';
import { AIR_JUMPS, RAIL_COOLDOWN, type BotDifficulty, type GameMode } from './game/constants';
import type {
  CardPayload,
    HudState,
  KillcamState,
} from './game/types';
import type { ProgressionResp, Settings } from './app-types';
import { CinematicOverlay, KillcamInfo } from './ui/replay-cards';
import PlayerPeek from './ui/PlayerPeek';
import type { HubPlan } from './game/hub/plan';
import { HUB_NAME, type HubOut } from './game/hub/protocol';
import { flatOf } from './game/world/flat-sets';
import { lowerTier } from './settings/gfx-auto';
import { playOf } from './settings/play';
import { DEFAULT_SETTINGS, clampOutlineWidth, decodeCrosshair, encodeCrosshair, sanitizeHex } from './settings/codec';

// (The reduced-effects toggle defaults to the OS "reduce motion" preference —
// prefersReducedMotion() is shared with the deck chrome in src/deck-core.ts.)

export type MatchConfig =
  | {
      mode: 'local';
      mapId: string;
      botCount: number;
      difficulty: BotDifficulty;
      training?: boolean; // endless practice — no frag-limit match end
      first?: boolean; // training: begin with the first minute (the first visit's "Warm up")
      weekly?: boolean; // training: this week's challenge
      gameMode?: GameMode; // ffa (default) / duel / tdm / hill for Solo vs Bots
      hub?: HubPlan; // the Plaza without a server
    }
  // pendingMap: the map is a placeholder until the server confirms the join
  // (invite links) — the loading screen waits for the real one.
  // two: both have said yes to it (ranked, a friend's duel), the other one is on the way.
  // own: you made it yourself.
  | { mode: 'multiplayer'; mapId: string; serverUrl: string; roomId: string; pendingMap?: boolean; two?: boolean; own?: boolean }
  // The Plaza (docs/hub.md). `with`: a friend's name, to land where they are.
  | { mode: 'hub'; mapId: string; serverUrl: string; with?: string }
  // Watch a live match read-only (first-person POV). mapId is a placeholder until
  // the server confirms which room/map we're spectating (Game adopts it then).
  | { mode: 'spectator'; mapId: string; serverUrl: string; roomId: string };

// "Report" on the board and on a player's small card.
const reportCard = (id: string, name: string): void => askReport({ id }, name, true);
const reportPlayer = (p: { id: string; name: string }): void => reportCard(p.id, p.name);

const OUT: Record<HubOut['why'], string> = { asleep: 'You were away too long', elsewhere: 'Already open in another tab', closed: `The ${HUB_NAME} is closed` };

// Optional-chained setters tolerate stale Game instances surviving a Fast
// Refresh, so a missing newly-added method never crashes the component.
// Player preferences only. Map / bots / multiplayer are driven by the match
// config (see applyMatchConfig), not by persisted settings.
function applySettingsToGame(game: Game, s: Settings) {
  game.setSensitivity?.(s.sensitivity);
  const play = playOf(s);
  game.setVertScale?.(play.lookUp === 'down' ? -s.vertScale : s.vertScale);
  game.setZoomSens?.(s.zoomSens);
  game.setRawInput?.(s.rawInput);
  game.setMapLook?.(flatOf(s));
  game.setQuality?.(s.resolutionScale, s.lowSpec, s.plainWater);
  game.setAutoResolution?.(!!s.gfxAuto);
  game.setPostFx?.({ bloom: s.bloom, shadows: s.shadows, aa: s.antialias, vignette: s.vignette });
  game.setBloomScale?.(s.bloomIntensity ?? 0.8);
  game.setKeybinds?.(s.keybinds);
  game.setFov?.(s.fov);
  game.setZoomFov?.(s.zoomFov);
  game.setViewmodel?.(s.viewmodelOffset, s.hideViewmodel);
  game.setGunHold?.(play.gunSize, play.gunSide);
  game.setFx?.(play);
  game.setShowHands?.(s.showHands);
  game.setViewmodelMotion?.(s.viewmodelMotion);
  game.setMasterVolume?.(s.volume);
  game.setSfxVolume?.(s.sfxVolume);
  game.setHitSounds?.(play.hitSound, play.killVolume);
  game.setAnnouncerVolume?.(s.announcerVolume);
  game.setAnnouncerEnabled?.(s.announcerEnabled);
  game.setAnnouncerPack?.(s.announcerPack);
  game.setPlayerName?.(s.playerName);
  game.setWorldStyle?.(s.worldColor, s.worldBrightness);
  game.setEnemyStyle?.(s.enemyBright ? s.enemyColor : null);
  game.setEnemyOutline?.(
    !!s.enemyOutline,
    sanitizeHex(s.enemyOutlineColor, DEFAULT_SETTINGS.enemyOutlineColor),
    clampOutlineWidth(s.enemyOutlineWidth),
  );
  game.setNames?.(play.names);
  game.setKillEffect?.(s.killEffect);
  game.setRailColor?.(s.railColor);
  game.setRailgunFinish?.(s.railgunFinish);
  // Echo the crosshair (as a share-code) so a spectator can render the same
  // reticle we use; the local HUD still draws it from settings.crosshair.
  game.setCrosshairCode?.(encodeCrosshair(s.crosshair));
  const strange = s.finishItem?.quality.includes('strange') ? (s.finishItem.attrs.kills ?? 0) : null;
  game.setLooks?.(s.looks, s.equippedUids, strange);
  game.setHat?.(s.hat);
  game.setUnusual?.(s.unusual);
  game.setEmote?.(s.emote);
  game.setNameColor?.(s.nameColor);
  game.setSpawnEffect?.(s.spawnEffect);
  game.setTitle?.(s.title);
  game.setReducedEffects?.(s.reducedEffects);
  game.setHideChat?.(s.hideChat);
  game.setGamesCorner?.(s.gamesCorner);
  game.setPartingShots?.(s.partingShots);
  game.setHoldToHop?.(s.holdToHop);
  game.setFpsLimit?.(s.fpsLimit);
}

// Lets the board's pictures (screens/pictures.ts) be drawn with the match's renderer.
function lendStudio(game: Game): () => void {
  let end: (() => void) | null = () => {};
  void import('./screens/stage/studio').then(({ Studio }) => {
    if (!end) return;
    const { renderer, world } = game.rowHost();
    const studio = new Studio(renderer, world.environment as Texture | null);
    const back = lendPictures(studio.make);
    end = () => {
      back();
      studio.dispose();
    };
  }, () => undefined);
  return () => {
    end?.();
    end = null;
  };
}

// Runs a match's (heavy) set-up once the loading screen is on the screen, not
// inside the click that asked for it. For an effect: returns the clean-up.
function afterPaint(boot: () => (() => void) | undefined): () => void {
  let alive = true;
  let cleanUp: (() => void) | undefined;
  void painted().then(() => {
    if (alive) cleanUp = boot();
  });
  return () => {
    alive = false;
    cleanUp?.();
  };
}

// Configures a freshly-created Game for a match before start().
function applyMatchConfig(game: Game, config: MatchConfig) {
  // A placeholder map isn't worth building: the join names the real one.
  if (config.mode !== 'multiplayer' || !config.pendingMap) game.setMap(mapById(config.mapId));
  game.setHub(config.mode === 'local' ? config.hub ?? null : config.mode === 'hub' ? { residents: [] } : null);
  if (config.mode === 'spectator') {
    game.setBotsEnabled(false);
    game.setMultiplayer({ enabled: true, url: config.serverUrl, roomId: config.roomId, spectate: true });
  } else if (config.mode === 'multiplayer') {
    game.setBotsEnabled(false);
    game.setMultiplayer({ enabled: true, url: config.serverUrl, roomId: config.roomId });
  } else if (config.mode === 'hub') {
    game.setBotsEnabled(false);
    game.setMultiplayer({ enabled: true, url: config.serverUrl, hub: { with: config.with } });
  } else {
    game.setMultiplayer({ enabled: false, url: '' });
    game.setTraining(config.training ?? false);
    game.setBotDifficulty(config.difficulty);
    game.setBotCount(config.botCount);
    game.setBotsEnabled(!config.hub);
    game.setBotMode(config.gameMode ?? 'ffa'); // after the bots exist (sets teams in TDM)
  }
}

const INITIAL_HUD: HudState = {
  frags: 0,
  railCooldown: 0,
  railCooldownTotal: RAIL_COOLDOWN,
  dashCooldown: 0,
  airJumpsLeft: AIR_JUMPS,
  boostReady: false,
  speed: 0,
  locked: false,
  currentStreak: 0,
  bestStreak: 0,
  fps: 60,
  scores: [],
  killfeed: [],
  toasts: [],
  banner: null,
  mapId: '',
  netJoined: false,
  mapSwitchId: 0,
  hitMarker: null,
  killConfirm: null,
  killFlash: null,
  damageFlash: 0,
  killcam: null,
  taunting: false,
  showScoreboard: false,
  matchOver: null,
  netStatus: 'off',
  netPeers: 0,
  practice: false,
  netRttMs: 0,
  warmupMsLeft: 0,
  localInvulnMs: 0,
  vote: null,
  mode: 'ffa',
  localTeam: null,
  teamScores: null,
  match: null,
  hill: null,
  training: null,
  pom: null,
  chat: { open: false, lines: [] },
  netDebug: null,
  spectator: null,
  hub: null,
};

/* ───────────────────────── In-match view ───────────────────────── */

// Results, map vote and the case after a match; fetched under the loading screen.
type Door = 'locker' | 'ranked' | 'weekly' | 'weekly-in'; // ranked: already looking for a match; weekly-in: with the sign-in sheet
const loadMatchEnd = () => import('./screens/results/MatchEnd');
const MatchEnd = lazy(loadMatchEnd);
const LiveSettings = lazy(() => import('./screens/live/LiveSettings'));
const NO_STEPS: LoadStep[] = [];
const DROP_MS = 4000; // a lost connection may come back this fast without a word

export function GameView({
  config,
  settings,
  onChangeSettings,
  onExit,
  onPlayAgain,
  onQuickMatch,
  onLogin,
  onGuest,
  loggedIn,
  who,
}: {
  config: MatchConfig;
  settings: Settings;
  onChangeSettings: (s: Settings) => void;
  onExit: (
    result: MatchResult | null,
    progression?: ProgressionResp | null,
    pending?: Promise<ProgressionResp | null> | null,
    door?: Door, // straight on to it
  ) => void;
  onPlayAgain: () => void;
  onQuickMatch: () => void; // out of the training range, into a match
  onLogin: (result: MatchResult | null) => void; // guest → back to the lobby with the login sheet open
  onGuest: () => Promise<unknown>; // the server is to keep something for you from now on
  loggedIn: boolean; // the in-match +XP ticker only means something with an account
  who: string; // '' = nobody the server knows yet
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  // Became a guest or signed up while playing: the match has to hear of it.
  const knownAs = useRef(who);
  useEffect(() => {
    if (who && who !== knownAs.current) gameRef.current?.refreshIdentity();
    knownAs.current = who;
  }, [who]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endResult, setEndResult] = useState<MatchResult | null>(null);
  // Weapon inspect: while the first-person gun look-over plays, the item card shows.
  const [inspect, setInspect] = useState<{ kills: number | null } | null>(null);
  // Every HudState push (20 Hz + events) lands in this store. GameView itself
  // only re-renders on the SLOW fields it gates overlays with; the in-match
  // HUD pieces and the pause menu subscribe to their own slices.
  const [hudStore] = useState(() => new HudStore(INITIAL_HUD));
  const hud = useStoreSlice(
    hudStore,
    (s) => ({
      locked: s.locked,
      matchOver: s.matchOver,
      netStatus: s.netStatus,
      netPeers: s.netPeers,
      practice: s.practice,
      matchLimit: s.match?.limit,
      vote: s.vote,
      pom: s.pom,
      chat: s.chat,
      scores: s.scores,
      trading: s.hub?.trading === true || !!s.hub?.seat, // (or at a machine: the mouse belongs to its window)
    }),
    shallowEqual,
  );
  const [endProgression, setEndProgression] = useState<ProgressionResp | null>(null);
  const statsPending = useRef<Promise<ProgressionResp | null> | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  // What to do about it. Asking for the same room again is no use when it is open
  // in another tab, or a ranked match that is over or not ours.
  const [joinNext, setJoinNext] = useState<'again' | 'find' | null>(null);
  // Ranked Duel end-of-match result (rating delta) → full-screen overlay.
  const [rankedResult, setRankedResult] = useState<RankedResult | null>(null);
  // Online: the results podium is shown briefly at match-end BEFORE the map vote.
  // We freeze the final standings here so a late snapshot can't change the podium.
  const [onlineResults, setOnlineResults] = useState(false);
  const offlineMatch = config.mode !== 'multiplayer';
  // Only offline (vs-bots) matches are self-reported via POST /api/stats — the
  // server records online matches itself and pushes the rewards over the socket.
  // The training range and spectating never count as a match.
  const reportsOwnStats = config.mode === 'local' && !config.training;
  const weekly = config.mode === 'local' && !!config.weekly;
  // The results headline: FFA shows a Q3 placement, TDM/duel Victory/Defeat.
  const modeTag = gameRef.current?.getMatchModeTag();
  const resultsMode: GameMode = modeTag === 'ranked' ? 'duel' : modeTag ?? 'ffa';
  // Q3-style loading screen: the real engine load steps (set in the effect
  // below) + the online handshake read from the HUD stream.
  const [boot, setBoot] = useState({ geometry: false, sounds: false, lighting: false, models: false });
  const [loadGone, setLoadGone] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cardRef = useRef<CardPayload | null>(null);
  useEffect(() => afterPaint(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const listener: HudListener = (state) => hudStore.push(state);
    // Match ended (frag limit): submit stats once + keep the result for the
    // results overlay. Offline navigates from the overlay buttons; online shows
    // the results podium, then continues to the server-driven map vote.
    const game = new Game(canvas, listener, (result) => {
      setEndResult(result);
      if (reportsOwnStats) {
        const pending = submitMatchStats(result, offlineMatch, game.getMatchModeTag(), true);
        statsPending.current = pending;
        void pending.then((p) => {
          if (p) setEndProgression(p);
        });
      }
      if (config.mode === 'multiplayer') {
        setOnlineResults(true);
      }
    });
    gameRef.current = game;
    // Toggle the net-debug overlay. F3 (often Mission Control on macOS) OR the
    // backtick/tilde key (`) which has no OS conflict. Works locked or not.
    const onDebugKey = (e: KeyboardEvent) => {
      if (e.code === 'F3' || e.code === 'Backquote') {
        e.preventDefault();
        gameRef.current?.toggleNetDebug();
      }
    };
    window.addEventListener('keydown', onDebugKey);
    game.setInspectListener((active, kills) => setInspect(active ? { kills } : null));
    game.setNetEventListener((ev: NetMatchEvent) => {
      if (ev.type === 'join-failed') {
        if (ev.stop) tellStop('suspended', ev.stop);
        setJoinNext(ev.reason === 'duplicate' || ev.reason === 'deleted' || ev.stop ? null : ev.reason === 'ranked' || ev.reason === 'no-show' ? 'find' : 'again');
        setJoinError(
          ev.reason === 'full'
            ? 'Match is full'
            : ev.reason === 'afk'
              ? 'You were away too long'
              : ev.reason === 'duplicate'
                ? 'Already open in another tab'
              : ev.reason === 'ranked'
                ? 'This match is for two others'
              : ev.reason === 'no-show'
                ? 'No opponent, rating unchanged'
              : ev.reason === 'deleted'
                ? 'Account deleted'
              : ev.stop
                ? 'Suspended'
                : 'Match not found',
        );
      } else if (ev.type === 'hub-out') {
        setJoinNext(ev.why === 'asleep' ? 'again' : null);
        setJoinError(OUT[ev.why]);
      } else if (ev.type === 'muted') {
        toast(ev.stop.until ? `You're muted until ${untilWords(ev.stop.until)}` : "You're muted", { tone: 'warn', sound: 'uiError' });
      } else if (ev.type === 'ranked-result') {
        setRankedResult(ev.result);
      } else if (ev.type === 'progression') {
        // A partial (mid-match leave) push never opens the results screen.
        if (!ev.progression.partial) setEndProgression(ev.progression);
      }
    });
    game.setTrainingWishes({
      first: config.mode === 'local' && !!config.first,
      keys: () => settingsRef.current.keybinds,
      play: () => onQuickMatch(),
      sensitivity: () => settingsRef.current.sensitivity,
      setSensitivity: (sensitivity) => onChangeSettings({ ...settingsRef.current, sensitivity }),
      weekly: config.mode === 'local' && config.weekly ? weeklyRuns({
        name: loggedIn ? who : '', toGuest: onGuest,
        signUp: () => {
          exitFullscreen();
          onExit(null, null, null, 'weekly-in');
        },
      }) : null,
    });
    applySettingsToGame(game, settingsRef.current);
    if (cardRef.current) game.setCardPayload(cardRef.current);
    applyMatchConfig(game, config);
    // Loading-screen signals, all real: the audio graph is built above; the
    // engine reports the arena, the players and the first drawn frame.
    setBoot((b) => ({ ...b, sounds: true }));
    void game.start((step) => {
      if (gameRef.current === game) setBoot((b) => ({ ...b, [step]: true }));
    });
    // Bulletproof activation: ?netdebug in the URL turns the overlay on with no
    // keypress (so a macOS F3/Mission-Control conflict can't block it).
    if (new URLSearchParams(window.location.search).has('netdebug')) game.toggleNetDebug();
    return () => {
      window.removeEventListener('keydown', onDebugKey);
      const step = game.autoResolutionStep;
      gameRef.current?.dispose();
      gameRef.current = null;
      // It took far fewer pixels to run smoothly: the next match drops effects instead.
      const lowered = step >= 2 ? lowerTier(settingsRef.current) : settingsRef.current;
      if (lowered !== settingsRef.current) {
        rememberStep(0);
        onChangeSettings(lowered);
      }
    };
  }), []);

  // Apply live preference changes to the running game.
  useEffect(() => {
    const game = gameRef.current;
    if (game) applySettingsToGame(game, settings);
  }, [settings]);

  // The player's card as the server builds it, for the engine: replays offline
  // and older servers use this copy; online the server sends its own.
  useEffect(() => {
    let active = true;
    void loadCardArt(); // so a killcam's first card is drawn at once
    if (!loggedIn) return;
    void econApi.card().then((r) => {
      if (!active || !r.ok || !r.card) return;
      cardRef.current = r.card;
      gameRef.current?.setCardPayload?.(r.card);
    });
    return () => {
      active = false;
    };
  }, [loggedIn, settings.card, settings.cardStats, settings.playerName]);

  const requestPlay = useCallback(() => {
    const game = gameRef.current;
    if (!game) return;
    game.requestLock();
    // The whole page, not only the match: dialogs, toasts and hover cards hang on
    // the body, and in fullscreen nothing outside the chosen element is drawn.
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  const exitFullscreen = () => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  // Mid-match leave: submit the partial run (only if it actually recorded
  // something, so an enter→leave / empty-lobby bounce doesn't inflate totalGames
  // with an all-zero run — #4), then to lobby.
  const saveRun = useCallback(() => {
    const game = gameRef.current;
    const r = game?.getStats() ?? null;
    if (reportsOwnStats && r && game?.hasRecordableStats()) {
      statsPending.current = submitMatchStats(r, offlineMatch, game.getMatchModeTag());
    }
    return r;
  }, [offlineMatch, reportsOwnStats]);
  useEffect(() => rankedLine.beforeLeaving(saveRun), [saveRun]);
  const leave = useCallback(() => {
    exitFullscreen();
    const r = saveRun();
    // Leaving from the post-match vote still carries this match's rewards (or
    // the in-flight offline reply, which lands after the lobby is up).
    onExit(r, endProgression, statsPending.current, weekly ? 'weekly' : undefined);
  }, [onExit, saveRun, weekly, endProgression]);

  // Online + alone in the room: release the cursor so the waiting overlay's
  // buttons (practice / copy invite / leave) are clickable, and so the player
  // isn't stuck running around an empty arena (#6a). Practicing vs bots keeps
  // the cursor; the overlay returns as the pause card when it's released.
  const alone =
    config.mode === 'multiplayer' &&
    hud.netStatus === 'open' &&
    hud.netPeers === 0 &&
    !hud.vote &&
    !hud.matchOver &&
    !joinError;
  const [played, setPlayed] = useState(false);
  if (hud.locked && !played) setPlayed(true);
  // A match for two: nobody to invite and no bots, a look around until they are here.
  const two = config.mode === 'multiplayer' && !!config.two;
  const kept = useSyncExternalStore(onMouse, mouseKept);
  const coming = useSyncExternalStore(onMouse, mouseComing);
  const [met, setMet] = useState(false);
  if (hud.netPeers > 0 && !met) setMet(true);
  const comes = alone && two && !rankedResult && (!met || gameRef.current?.getMatchModeTag() === 'ranked');
  const waiting = alone && !comes && !rankedResult && !(hud.practice && hud.locked);
  const idleAlone = (alone && !comes && !hud.practice) || !!joinError;
  useEffect(() => {
    if (idleAlone && (joinError || !mouseKept())) { // kept: for the next match, not for this one
      gameRef.current?.freeMouse();
    }
  }, [idleAlone, joinError]);
  const freeMouse = useCallback(() => gameRef.current?.freeMouse(), []);
  const practice = useCallback(() => {
    if (!hudStore.getState().practice) trackStep('practice_start');
    gameRef.current?.setPracticeBots(true);
    requestPlay();
  }, [requestPlay, hudStore]);

  // Online + the socket dropped mid-match: the net layer auto-retries, but the
  // local sim keeps running against an empty arena. Surface it + release the
  // cursor so the player knows the game stalled and isn't a "ghost match" (#H2).
  const online = config.mode === 'multiplayer' || config.mode === 'hub';
  const disconnected =
    online &&
    (hud.netStatus === 'closed' || hud.netStatus === 'error') &&
    !hud.matchOver &&
    !onlineResults &&
    !joinError;
  // Most drops are over in a moment: until then a line under the clock says it and
  // the mouse stays in the game. After that it is let go, for "Leave".
  const [lost, setLost] = useState(false);
  if (!disconnected && lost) setLost(false);
  useEffect(() => {
    if (!disconnected) return;
    const t = window.setTimeout(() => {
      setLost(true);
      gameRef.current?.freeMouse();
    }, played ? DROP_MS : 0);
    return () => window.clearTimeout(t);
  }, [disconnected, played]);

  // ── Loading screen ────────────────────────────────────────────────────
  // Online handshake, all from HudState: socket open → the join ack
  // (netJoined; names the server's map) → the first server round trip
  // after it (ping measured / a peer in the roster). The join banner is
  // latched so a later banner can't un-complete it, and it names the real map
  // for invite joins whose config map is only a placeholder.
  useHudTheme(settings);
  const netLoad = useStoreSlice(
    hudStore,
    (s) => ({
      status: s.netStatus,
      joinMap: s.netJoined ? mapNameById(s.mapId) : null,
      live: s.netRttMs > 0 || s.netPeers > 0,
      mode: s.mode,
    }),
    shallowEqual,
  );
  const [joinedMap, setJoinedMap] = useState<string | null>(null);
  if (netLoad.joinMap && joinedMap === null) setJoinedMap(netLoad.joinMap);
  const joined = joinedMap !== null;
  const [snapSeen, setSnapSeen] = useState(false);
  if (joined && netLoad.live && !snapSeen) setSnapSeen(true);
  useEffect(() => {
    const t = window.setTimeout(() => setLoadTimedOut(true), 15000); // fail open
    return () => window.clearTimeout(t);
  }, []);
  const loadSteps: LoadStep[] = [
    { id: 'geometry', label: 'Map geometry', done: boot.geometry },
    { id: 'lighting', label: 'Lighting', done: boot.lighting },
    { id: 'models', label: 'Models', done: boot.models },
    { id: 'sounds', label: 'Sounds', done: boot.sounds },
  ];
  if (online) {
    loadSteps.push(
      { id: 'connect', label: 'Connecting', done: netLoad.status === 'open' || joined },
      { id: 'gamestate', label: 'Awaiting gamestate', done: joined },
      { id: 'snapshot', label: 'Awaiting snapshot', done: snapSeen },
    );
  }
  const loadAbort = !!joinError || disconnected || loadTimedOut;
  useEffect(() => {
    if (loadAbort) gameRef.current?.ensureWorld();
  }, [loadAbort]);
  const allLoaded = loadSteps.every((st) => st.done);
  const loadDone = allLoaded || loadAbort;
  useRunReport(hudStore.getState, allLoaded, settings); // not loadAbort: 15 s in, that is always true
  const loadMapId =
    config.mode === 'multiplayer' && config.pendingMap
      ? joinedMap
        ? mapIdByName(joinedMap)
        : null
      : config.mapId;
  const flavor: MatchFlavor = online
    ? { mode: netLoad.mode, ranked: joined && gameRef.current?.getMatchModeTag() === 'ranked' }
    : {
        mode: config.mode === 'local' ? (config.gameMode ?? 'ffa') : 'ffa',
        training: config.mode === 'local' && config.training,
        weekly,
      };
  useGoFirst(!boot.geometry && !loadAbort);
  // The mouse that the press on Play or the last match handed on (kept-mouse.ts), as soon as
  // there is something to see. Where something keeps you from playing the cursor is back.
  const open = () => {
    if (idleAlone || disconnected || (online && !joined)) letMouseGo();
    else takeMouse(() => gameRef.current?.requestLock());
  };
  // It is still being caught, or it is and nobody else is here yet: who is, and the server's
  // bots, can come a moment after the match. The loading screen waits for that, a second at most.
  const unsure = coming || (kept && idleAlone && !joinError);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!loadDone) return;
    const t = window.setTimeout(() => setSure(true), 1000);
    return () => window.clearTimeout(t);
  }, [loadDone]);
  const loadShot = useLevelshot(loadGone ? null : loadMapId);

  // Map switch after an online vote: a short levelshot interstitial keyed on
  // HudState.mapSwitchId (the swap itself is synchronous).
  const nextMap = useStoreSlice(
    hudStore,
    (s) => (s.mapSwitchId > 0 ? { id: s.mapSwitchId, name: mapNameById(s.mapId) } : null),
    shallowEqual,
  );
  const [interDoneId, setInterDoneId] = useState(0);
  // A new online match (the vote resolved → map switch): the previous match's
  // rewards no longer belong to what a later leave carries to the lobby, and its
  // results must not cover the new one (the replay can outlast the vote).
  const switchId = nextMap?.id ?? 0;
  useEffect(() => {
    if (switchId <= 0) return;
    setEndProgression(null);
    setOnlineResults(false);
  }, [switchId]);
  // The map on the Tab scoreboard: the latest join / next-map announcement
  // online, else the configured map.
  const [latestNext, setLatestNext] = useState<string | null>(null);
  if (nextMap && nextMap.name !== latestNext) setLatestNext(nextMap.name);
  const currentMapName = latestNext ?? joinedMap ?? (loadMapId ? mapNameById(loadMapId) : '');
  const infoLimit = hud.matchLimit ?? fragLimitFor(flavor);
  const infoMode: ModeId = flavor.weekly ? 'weekly' : flavor.training ? 'training' : flavor.ranked ? 'ranked' : flavor.mode === 'tdm' ? 'teams' : flavor.mode;
  const hudInfo = useMemo<MatchInfo>(
    () => ({ mapId: mapIdByName(currentMapName), mapName: currentMapName, mode: infoMode, goal: infoLimit }),
    [currentMapName, infoMode, infoLimit],
  );
  const paused = !hud.locked && !kept && !hud.matchOver && !hud.vote && !onlineResults && !joinError && !waiting && !comes && !lost && !hud.pom && !rankedResult && !hud.trading;
  if (hud.trading && settingsOpen) setSettingsOpen(false); // somebody said yes meanwhile
  const pause: PauseMenu = {
    go: played ? undefined : 'Play',
    onResume: requestPlay,
    onSettings: () => setSettingsOpen(true),
    onInvite: config.mode === 'multiplayer' && !flavor.ranked && !two ? () => copyInviteLink(inviteLink(config.roomId)) : undefined,
    leave: weekly ? 'Leave' : flavor.training ? 'Home' : undefined,
    onLeave: leave,
    askLeave: flavor.ranked ? 'You lose the match' : undefined,
    keys: settings.keybinds,
    onReport: online ? reportPlayer : undefined,
    who: config.mode === 'hub' && <People account={loggedIn && who ? who : null} onBack={requestPlay} />,
    tab: weekly ? 'Leaderboard' : flavor.training ? 'Drills' : undefined,
  };
  useListKey(hudStore, settings.keybinds.scoreboard, paused && !settingsOpen && config.mode === 'hub', freeMouse, requestPlay);
  // What keeps you from playing, in the pause menu's place.
  const stop = useMemo((): { title: string; pause: PauseMenu } | null => {
    if (joinError) {
      // The invite room is kept 5 minutes, so a friend who is a bit late can
      // try again without a fresh link.
      const again = !online || !joinNext ? undefined
        : joinNext === 'find' ? () => { exitFullscreen(); onExit(null, null, null, 'ranked'); }
          : () => { setJoinError(null); onPlayAgain(); };
      return { title: joinError, pause: { go: joinNext === 'find' ? 'Find match' : 'Try again', onResume: again, leave: 'Home', onLeave: () => { exitFullscreen(); onExit(null); } } };
    }
    const settingsRow = { onSettings: () => setSettingsOpen(true), onLeave: leave };
    if (waiting && config.mode === 'multiplayer') {
      return { title: 'Waiting for players', pause: { ...settingsRow, go: hud.practice ? 'Resume' : 'Play bots', onResume: practice, onInvite: () => copyInviteLink(inviteLink(config.roomId)), code: config.roomId } };
    }
    if (comes && !hud.locked && !kept && !lost) return { title: 'Waiting for opponent', pause: { ...settingsRow, go: 'Play', onResume: requestPlay } };
    return lost ? { title: 'Reconnecting', pause: settingsRow } : null;
  }, [joinError, joinNext, online, waiting, comes, kept, hud.locked, lost, hud.practice, config, practice, requestPlay, leave, onPlayAgain, onExit]);
  const showInter = online && loadGone && nextMap !== null && nextMap.id !== interDoneId;
  // Somebody new sees the keys: on the loading screen, and on into the match. Not in ranked;
  // for two it can be ranked, which the server says later.
  const newHere = useSyncExternalStore(onKeysDue, keysDue);
  const tradeSpots = useCallback(() => gameRef.current?.tradeSpots() ?? null, []);
  const keyRow = newHere && !two && !flavor.ranked ? <KeyHints keys={settings.keybinds} tab={pause.tab} plaza={config.mode === 'hub'} /> : undefined;
  const range = config.mode === 'local' && !!config.training;
  const keysOver = flavor.ranked || (range && config.first) ? 'count' : range ? null : 'show';
  const interShot = useLevelshot(showInter && nextMap ? mapIdByName(nextMap.name) : null);
  // Fetch the lightmap of the map that is winning as the vote closes, so the
  // swap has it at hand.
  const voteLead = hud.vote
    ? hud.vote.options.reduce((a, b) => ((hud.vote?.counts[b] ?? 0) > (hud.vote?.counts[a] ?? 0) ? b : a))
    : null;
  const voteEnds = hud.vote?.endsAtClient ?? 0;
  useEffect(() => {
    if (!voteLead) return;
    const t = window.setTimeout(() => void loadLightmap(voteLead), Math.max(0, voteEnds - Date.now() - 4000));
    return () => window.clearTimeout(t);
  }, [voteLead, voteEnds]);

  useEffect(() => { if (boot.models) void loadMatchEnd().catch(() => {}); }, [boot.models]);
  // The heads on the board are drawn while the pause menu is up, never with a rail in your hands.
  // In the Plaza always: who asks you, and what lies in a trade.
  const drawHeads = boot.models && (config.mode === 'hub' || (paused && !settings.lowSpec));
  useEffect(() => (drawHeads && gameRef.current ? lendStudio(gameRef.current) : undefined), [drawHeads]);
  // The settings page shows the match small, as a whole.
  useEffect(() => (paused ? lendLive({ watch: (see) => { if (gameRef.current) gameRef.current.onDrawn = see; } }) : undefined), [paused]);
  // From the last kill until its pages are done, which can be a moment into the next match.
  const ended = onlineResults || hud.matchOver !== null;
  const [endUp, setEndUp] = useState(false);
  if (ended && !endUp && (modeTag !== 'ranked' || rankedResult)) setEndUp(true);
  const endGone = useCallback(() => setEndUp(false), []);
  // With a pad nothing has to be clicked: once the pages are gone, on they go.
  useEffect(() => { if (switchId > 0 && !endUp && padNow.on) gameRef.current?.requestLock(); }, [switchId, endUp]);
  useMusicPlace(!loadGone ? null : hud.pom ? 'end' : ended || endUp ? 'after' : 'match', hudInfo.mapId ?? '', hud.pom?.opening?.music ? 'own' : hud.pom?.phase);
  const toLobby = useCallback((door?: Door) => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onExit(endResult, endProgression, statsPending.current, door);
  }, [onExit, endResult, endProgression]);
  const endLeave = useCallback(() => toLobby(), [toLobby]);
  const endFind = useCallback(() => toLobby('ranked'), [toLobby]);
  const endLogin = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onLogin(endResult);
  }, [onLogin, endResult]);

  // Match's over (results / online results screen): always free the cursor so
  // the buttons are clickable without the player having to hit Esc first.
  useEffect(() => {
    if (
      (hud.matchOver || onlineResults) && !mouseKept()
    ) {
      gameRef.current?.freeMouse();
    }
  }, [hud.matchOver, onlineResults]);

  return (
    <div ref={containerRef} className='fixed inset-0 z-50 bg-black text-white'>
      <canvas ref={canvasRef} onClick={requestPlay} className='relative block h-full w-full' />
      {/* The HUD is hidden while the Play-of-the-Match clip plays cinematically. */}
      {!hud.pom && !onlineResults && !hud.matchOver && <HudOverlay store={hudStore} settings={settings} info={hudInfo} pause={paused && !settingsOpen ? pause : undefined} covered={stop !== null || settingsOpen || hud.trading} earns={!!who} comes={comes} open={loadGone && !showInter} keys={keysOver} online={online} />}
      <FeatToasts held={!!hud.pom || ended || endUp} />
      {!hud.pom && inspect && <Inspect settings={settings} kills={inspect.kills} />}
      {/* In-game chat (online matches): message log + composer. Survives the
          PotG/results screens being shown, but is hidden by the Hide-chat setting. */}
      {!settings.hideChat && online && (
        <Chat
          chat={hud.chat}
          onSend={(t) => gameRef.current?.sendChat(t)}
          onCancel={() => gameRef.current?.closeChat()}
        />
      )}
      <PlazaOver store={hudStore} settings={settings} hands={tradeSpots} />
      {hud.pom && (
        <CinematicOverlay
          pom={hud.pom}
          calm={calmly(settings.reducedEffects)}
          onPictureDown={(id) => gameRef.current?.pictureDown(id)}
          crosshair={<Crosshair cfg={(hud.pom.crosshairCode && decodeCrosshair(hud.pom.crosshairCode)) || settings.crosshair} />}
        />
      )}
      <PlayerPeek of={(id) => gameRef.current?.playerCard(id) ?? null} calm={calmly(settings.reducedEffects)} onReport={online ? reportCard : undefined} />
      {endUp && gameRef.current && (
        <Suspense fallback={null}>
          <MatchEnd
            game={gameRef.current}
            store={hudStore}
            settings={settings}
            mode={resultsMode}
            online={online}
            pays={online || reportsOwnStats}
            progression={endProgression}
            over={!ended}
            onGone={endGone}
            ranked={rankedResult}
            onAgain={rankedResult ? endFind : online ? undefined : onPlayAgain}
            onLeave={endLeave}
            onSettings={onChangeSettings}
            onLogin={endLogin}
          />
        </Suspense>
      )}
      {stop && !settingsOpen && <LiveStop title={stop.title} pause={stop.pause} />}
      {settingsOpen && (
        <Suspense fallback={null}>
          <LiveSettings overMatch settings={settings} onChange={onChangeSettings} guest={!settings.playerName || settings.playerName === 'Guest'} onBack={() => setSettingsOpen(false)} />
        </Suspense>
      )}
      {!loadGone && (
        <LoadingScreen
          picture={loadShot}
          mode={config.mode === 'hub' || (online && !joined) ? undefined : infoMode}
          goal={infoLimit}
          title={config.mode === 'hub' ? HUB_NAME : weekly ? CHALLENGES[weeklyOf(weekOf(Date.now())).id].name : loadMapId ? mapNameById(loadMapId) : 'Joining'}
          steps={loadSteps}
          keys={settings.keybinds}
          row={keyRow}
          complete={loadDone && (!unsure || sure || loadAbort)}
          // Offline boots in a blink — hold long enough to read; online the
          // handshake itself usually takes longer, so the floor is lower.
          minMs={loadAbort ? 0 : online ? 500 : 900}
          shotWaitMs={online ? 0 : 600}
          onOpen={open}
          onGone={() => {
            setLoadGone(true);
            gameRef.current?.restartLocalWarmup(); // offline 3-2-1 starts in view
          }}
        />
      )}
      {showInter && nextMap && (
        <LoadingScreen
          key={nextMap.id}
          picture={interShot}
          mode={infoMode}
          goal={infoLimit}
          title={nextMap.name}
          steps={NO_STEPS}
          row={keyRow}
          complete
          minMs={1500}
          onGone={() => setInterDoneId(nextMap.id)}
        />
      )}
    </div>
  );
}

// Read-only spectator. Mounts the same Game engine in spectator mode (no local
// player, no fire, no pointer lock) and rides a chosen player's first-person POV
// — so you see THEIR viewmodel, beam color, and crosshair. Cycle players with
// the arrows / A·D / number keys, or by clicking the view.
export function SpectatorView({
  config,
  settings,
  onChangeSettings,
  onExit,
}: {
  config: Extract<MatchConfig, { mode: 'spectator' }>;
  settings: Settings;
  onChangeSettings: (s: Settings) => void;
  onExit: () => void;
}) {
  useHudTheme(settings);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hudStore] = useState(() => new HudStore(INITIAL_HUD));
  const hud = useStoreSlice(
    hudStore,
    (s) => ({ netJoined: s.netJoined, mapId: s.mapId, netStatus: s.netStatus, live: s.netPeers > 0 || s.netRttMs > 0, mode: s.mode, limit: s.match?.limit, chat: s.chat }),
    shallowEqual,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showScores, setShowScores] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Loading screen (same real signals as GameView; the join ack here is the
  // engine's "Spectating <map>" banner).
  const [boot, setBoot] = useState({ geometry: false, lighting: false, models: false });
  const [loadGone, setLoadGone] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  useEffect(() => afterPaint(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const listener: HudListener = (state) => hudStore.push(state);
    // matchEnd never fires in spectator mode (no local frag limit / stats).
    const game = new Game(canvas, listener, () => {});
    gameRef.current = game;
    game.setNetEventListener((ev: NetMatchEvent) => {
      if (ev.type === 'spectate-ended') onExit();
      else if (ev.type === 'join-failed') {
        setError(ev.reason === 'full' ? 'Match is full' : 'Match not found');
      }
    });
    applySettingsToGame(game, settings);
    applyMatchConfig(game, config);
    void game.start((step) => {
      if (gameRef.current === game) setBoot((b) => ({ ...b, [step]: true }));
    });
    const timeout = window.setTimeout(() => setLoadTimedOut(true), 15000); // fail open
    return () => {
      window.clearTimeout(timeout);
      gameRef.current?.dispose();
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once; settings re-applied below
  }), []);

  const [specMap, setSpecMap] = useState<string | null>(null);
  const specBanner = hud.netJoined ? mapNameById(hud.mapId) : null;
  if (specBanner && specMap === null) setSpecMap(specBanner);
  const [specLive, setSpecLive] = useState(false);
  if (specMap !== null && !specLive && hud.live) setSpecLive(true);
  const specSteps: LoadStep[] = [
    { id: 'geometry', label: 'Map geometry', done: boot.geometry },
    { id: 'lighting', label: 'Lighting', done: boot.lighting },
    { id: 'models', label: 'Models', done: boot.models },
    { id: 'sounds', label: 'Sounds', done: boot.geometry },
    { id: 'connect', label: 'Connecting', done: hud.netStatus === 'open' || specMap !== null },
    { id: 'gamestate', label: 'Awaiting gamestate', done: specMap !== null },
    { id: 'snapshot', label: 'Awaiting snapshot', done: specLive },
  ];
  // 'error' is immediately followed by 'closed' (net.ts), and the HUD samples
  // status at 20 Hz — so 'closed' is the state that sticks when unreachable.
  const specAbort = !!error || loadTimedOut || hud.netStatus === 'error' || hud.netStatus === 'closed';
  const specMapId = specMap ? mapIdByName(specMap) : config.mapId;
  useGoFirst(!boot.geometry && !specAbort);
  const specShot = useLevelshot(loadGone ? null : specMapId);

  // Live preference changes (sensitivity is irrelevant here, but FOV / volume /
  // quality still apply to the spectated view).
  useEffect(() => {
    const game = gameRef.current;
    if (game) applySettingsToGame(game, settings);
  }, [settings]);

  // Spectator controls. The chat composer stops propagation while focused, so
  // these never fire mid-message.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (chatOpen) return;
      const game = gameRef.current;
      if (!game) return;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === ']') {
        game.spectateNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === '[') {
        game.spectatePrev();
      } else if (e.key >= '1' && e.key <= '9') {
        game.spectateByIndex(Number(e.key) - 1);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        setShowScores((v) => !v);
      } else if (e.key === 'Enter') {
        // Don't open a composer that isn't rendered (hideChat) — that would set
        // chatOpen with no input to focus/escape and soft-lock these controls.
        if (!settings.hideChat) {
          e.preventDefault();
          setChatOpen(true);
        }
      } else if (e.key === 'Escape') {
        setShowScores(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen, settings.hideChat]);

  useMusicPlace(loadGone ? 'match' : null, hud.mapId);
  const watchInfo: MatchInfo = { mapId: hud.mapId, mapName: mapNameById(hud.mapId), mode: hud.mode === 'tdm' ? 'teams' : hud.mode, goal: hud.limit ?? null };
  const leave = () => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onExit();
  };

  return (
    <div ref={containerRef} className='fixed inset-0 z-50 bg-black text-white'>
      <canvas
        ref={canvasRef}
        onClick={() => gameRef.current?.spectateNext()}
        className='block h-full w-full cursor-pointer'
      />
      {!error && !settingsOpen && <HudStoreContext.Provider value={hudStore}>
        <WatchHud
          settings={settings}
          scores={showScores}
          onPrev={() => gameRef.current?.spectatePrev()}
          onNext={() => gameRef.current?.spectateNext()}
          onPick={(i) => gameRef.current?.spectateByIndex(i)}
          onScores={() => setShowScores((v) => !v)}
          onSettings={() => setSettingsOpen(true)}
          onLeave={leave}
        />
        {showScores && <LiveMenu settings={settings} info={watchInfo} />}
      </HudStoreContext.Provider>}

      {/* Read + send match chat (server tags our lines as spectator). */}
      {!settings.hideChat && (
        <Chat
          chat={{ open: chatOpen, lines: hud.chat.lines }}
          onSend={(t) => {
            gameRef.current?.sendChat(t);
            setChatOpen(false);
          }}
          onCancel={() => setChatOpen(false)}
        />
      )}

      {error && <LiveStop title={error} pause={{ leave: 'Home', onLeave: onExit }} />}

      {settingsOpen && (
        <Suspense fallback={null}>
          <LiveSettings overMatch settings={settings} onChange={onChangeSettings} guest={!settings.playerName || settings.playerName === 'Guest'} onBack={() => setSettingsOpen(false)} />
        </Suspense>
      )}

      {!loadGone && (
        <LoadingScreen
          picture={specShot}
          mode={specMap ? watchInfo.mode : undefined}
          title={specMapId ? mapNameById(specMapId) : 'Joining'}
          steps={specSteps}
          complete={specSteps.every((st) => st.done) || specAbort}
          minMs={specAbort ? 0 : 500}
          shotWaitMs={0}
          onGone={() => setLoadGone(true)}
        />
      )}
    </div>
  );
}

/* ───────────────────────── HUD layout ───────────────────────── */

// The HUD is src/screens/live/MatchHud.tsx; the killcam and the net readout lie
// over it.
function HudOverlay({
  store,
  settings,
  info,
  earns,
  pause,
  covered = false,
  comes,
  open,
  keys,
  online,
}: {
  store: HudStore;
  settings: Settings;
  info: MatchInfo;
  pause?: PauseMenu; // the cursor is free
  covered?: boolean; // something else lies over it
  earns: boolean; // kills pay XP: someone the server knows, in a match that counts
  comes: boolean; // the other one of a match for two isn't here yet
  open: boolean; // the loading screen is gone
  keys: 'show' | 'count' | null; // for somebody new
  online: boolean;
}) {
  const s = settings.uiScale || 1;
  const freeKey = useReportKey(settings.keybinds);
  const reportKey = online ? freeKey : '';
  // UI scale: a counter-sized wrapper rendered at 1/s then transform-scaled by s,
  // so corner-anchored HUD elements keep their anchors while everything resizes.
  return (
    <HudStoreContext.Provider value={store}>
      <MatchHud settings={settings} goal={info.goal} earns={earns} comes={comes} covered={!!pause || covered} open={open} keys={keys} />
      <div
        className='pointer-events-none absolute inset-0 select-none'
      >
        <div
          className='absolute left-0 top-0 origin-top-left'
          style={{ width: `${100 / s}%`, height: `${100 / s}%`, transform: `scale(${s})` }}
        >
          <HudNetDebug />
          {!covered && <HudKillcam reduced={calmly(settings.reducedEffects)} under={!!pause} reportKey={reportKey} />}
          {reportKey && <KillReport code={reportKey} hidden={!!pause || covered} />}
        </div>
      </div>
      {pause ? <LiveMenu settings={settings} info={info} pause={pause} /> : <LiveBoard settings={settings} info={info} />}
    </HudStoreContext.Provider>
  );
}

function HudNetDebug() {
  const stats = useHudSlice((s) => s.netDebug);
  return stats ? <NetDebugOverlay s={stats} /> : null;
}

function HudKillcam({ reduced, under, reportKey }: { reduced: boolean; under: boolean; reportKey: string }) {
  const killcam = useHudSlice((s) => s.killcam);
  const killcamId = useHudSlice((s) => s.killcamId);
  // Holding Tab over the killcam, or the pause menu: that takes the screen, so the
  // death recap steps aside instead of printing through it.
  const scoreboard = useHudSlice((s) => s.showScoreboard);
  return (
    <KillcamOverlay
      killcam={killcam}
      killcamId={killcamId}
      going={killcam !== null && killcam.remaining * 1000 <= KILLCAM_FADE_LEAD_MS}
      reduced={reduced}
      recapHidden={scoreboard || under}
      reportKey={reportKey}
    />
  );
}

// The card goes this long before the respawn. (Read off the engine's clock: it stays
// longer while the killer taunts.)
const KILLCAM_FADE_LEAD_MS = 200;

type KillcamItem = { id: number; remaining: number; total: number; cam: KillcamState };

const KillcamOverlay = memo(function KillcamOverlay({
  killcam,
  killcamId,
  going,
  reduced = false,
  recapHidden = false,
  reportKey,
}: {
  killcam: KillcamState | null;
  killcamId: number;
  going: boolean;
  reduced?: boolean;
  recapHidden?: boolean;
  reportKey: string; // '' = nobody to report to
}) {
  // One item per death (KillcamState has no id; the store numbers them). It is
  // kept for the exit fade after the engine clears it on respawn.
  const items = useExitList<KillcamItem>(
    killcam ? [{ id: killcamId, remaining: killcam.remaining, total: killcam.total, cam: killcam }] : [],
    { exitMs: HUD_EXIT_MS, leadMs: KILLCAM_FADE_LEAD_MS },
  );
  return (
    <>
      {items.map(({ item, leaving }) => (
        <KillcamCard
          key={item.id}
          item={item}
          leaving={leaving || going}
          reduced={reduced}
          recapHidden={recapHidden}
          reportKey={reportKey}
        />
      ))}
    </>
  );
});

const KillcamCard = memo(function KillcamCard({
  item,
  leaving,
  reduced,
  recapHidden,
  reportKey,
}: {
  item: KillcamItem;
  leaving: boolean;
  reduced: boolean;
  recapHidden: boolean;
  reportKey: string;
}) {
  const { cam } = item;
  return (
    <div
      className={`hud-killcam absolute inset-0 z-10${leaving ? ' hud-leaving' : ''}${recapHidden ? ' is-under' : ''}`}
    >
      {/* (This wrapper carries the scoreboard fade: the card's own entrance
          animation holds its opacity.) */}
      <div className='absolute inset-0' style={{ opacity: recapHidden ? 0 : 1, transition: 'opacity 120ms ease-out' }}>
        <KillcamInfo cam={cam} remaining={item.remaining} total={item.total} leaving={leaving} calm={reduced} hint={reportKey && !cam.killer.bot && <ReportHint code={reportKey} />} />
      </div>
    </div>
  );
});

// Net-debug overlay (F3). Top-left live netcode readout so we can see the cause
// of jitter in a real match. The two tells: `extrap` high (frames rendering
// past the buffer = TCP stalls → UDP is the fix) vs `clkDrift` high (render
// clock wandering → a client-side cause UDP won't fix). `buffer` going negative
// means we're underrunning.
const NetDebugOverlay = memo(function NetDebugOverlay({ s }: { s: NonNullable<HudState['netDebug']> }) {
  const warn = (b: boolean) => (b ? 'text-[#ff9a85]' : '');
  const Row = ({ k, v, cls }: { k: string; v: string; cls?: string }) => (
    <div className="flex justify-between gap-4">
      <span className="opacity-70">{k}</span>
      <span className={`tabular-nums ${cls ?? ''}`}>{v}</span>
    </div>
  );
  return (
    <div className="pointer-events-none absolute left-2 top-2 z-50 bg-[#0b090d]/85 px-3 py-2 text-[13px] leading-snug text-[#f5f1e8]">
      <div className="mb-1">Net, F3</div>
      <Row k="transport" v={s.transport.toUpperCase()} cls={s.transport === 'wt' ? '' : 'text-[#ffc71f]'} />
      <Row k="ping" v={`${s.rttMs}ms`} cls={warn(s.rttMs > 120)} />
      <Row k="snap rate" v={`${s.snapHz}Hz`} cls={warn(s.snapHz < 45)} />
      <Row k="snap jitter" v={`${s.snapJitterMs}ms`} cls={warn(s.snapJitterMs > 12)} />
      <Row k="extrap" v={`${s.extrapPct}%`} cls={warn(s.extrapPct > 5)} />
      <Row k="buffer" v={`${s.bufferMs}ms`} cls={warn(s.bufferMs < 20)} />
      <Row k="clk drift" v={`${s.clockDriftMs}ms`} cls={warn(s.clockDriftMs > 8)} />
      <Row k="interp" v={`${s.interpDelayMs}ms`} />
      <Row k="peers" v={`${s.peers}`} />
    </div>
  );
});

/* ───────────────────────── In-game chat (bottom-left) ───────────────────────── */

async function submitMatchStats(
  result: MatchResult,
  offline: boolean,
  mode?: GameMode | 'ranked',
  finished = false, // played to the end (First Steps, the first-match case)
): Promise<ProgressionResp | null> {
  try {
    // Stats are keyed server-side by an anonymous per-browser cookie; the name
    // is cosmetic (for the leaderboard), so send the local display name. The
    // `offline` flag scales XP server-side (practice shouldn't be the best farm).
    // `mode` is recorded on the audit row only (powers the dashboard breakdown).
    const res = await apiFetch('/api/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ ...result, name: savedPlayerName(), offline, mode, finished }),
    });
    if (!res.ok) return null;
    const p = (await res.json()) as ProgressionResp;
    if (p.saved !== false) announceFeats(p.achievements);
    return p;
  } catch {
    // Best-effort — ignore network errors so play never blocks on stats.
    return null;
  }
}

/* ───────────────────────── helpers ───────────────────────── */
