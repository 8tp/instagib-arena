import * as THREE from 'three';
import type { ProgressionResp } from '../app-types';
import { SoundManager, playUi, type AnnouncerPackId } from './audio';
import {
  BotManager,
  loadBotModel,
  pickFreeSpot,
  type BotFireIntent,
  type BotModel,
  type BotTarget,
} from './bots';
import {
  BANNER_DURATION_SEC,
  BOT_HEADSHOT_THRESHOLD,
  BOT_HEIGHT,
  DEFAULT_BOT_DIFFICULTY,
  DEFAULT_FOV,
  DEFAULT_ZOOM_FOV,
  MIN_ZOOM_FOV,
  MAX_ZOOM_FOV,
  VIEWMODEL_BASE,
  VIEWMODEL_SCALE,
  EYE_HEIGHT,
  HIT_MARKER_KILL_DURATION_SEC,
  MAX_FOV,
  MIN_FOV,
  KILL_CONFIRM_DURATION_SEC,
  KILLCAM_DURATION_SEC,
  KILLFEED_DURATION_SEC,
  LOCAL_RESPAWN_INVULN_SEC,
  LOCAL_WARMUP_SEC,
  MATCH_FRAG_LIMIT,
  MAX_KILLFEED_ENTRIES,
  MAX_PLAYERS,
  MAX_TOASTS,
  NUM_BOTS,
  PITCH_LIMIT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  KILL_FLASH_DURATION_SEC,
  RAIL_COOLDOWN,
  RAIL_HELIX_COLOR,
  RAIL_RANGE,
  SHAKE_DEATH,
  SHAKE_FIRE,
  SHAKE_KILL,
  SHAKE_MAX,
  TICK_DT,
  TOAST_DURATION_SEC,
  TEAM_COLORS,
  TDM_FRAG_LIMIT,
  DUEL_FRAG_LIMIT,
  RANKED_DUEL_FRAG_LIMIT,
  type BotDifficulty,
  type GameMode,
  type KeybindAction,
} from './constants';
import { EffectsManager } from './effects';
import { HillView, LocalHill, type HillNow } from './hill/client';
import { onHill } from './hill/hills';
import { dyeById } from './dyes';
import { FrameLoop } from './frame-loop';
import { Rehearsal } from './rehearsal';
import { AutoResolution, recallStep, rememberStep } from './auto-resolution';
import { distinctDrawables, GENTLE_MS, inTurns, painted } from './warm';
import { SHOT_BUSY, buildGunNow, prepareGun } from './gun/custom/prepare';
import { FirstPersonHands, type HandsLook } from './gun/hands';
import { prepareArms } from './gun/hands/geometry';
import { skinColorFor } from './character/character';
import { setRailBeamsReduced, type RailBeamMode } from './fx/rail-beam';
import { dashOff, kickOff, landing } from './fx/shot-fx';
import { getFxContext } from './fx-pool';
import { setFxWorld, stuffAt } from './fx/surfaces';
import { fxOnMap, fxStrength } from './fx/from-settings';
import { fxLevels, gradeKill } from './fx/fx-settings';
import { poseFlare } from './fx/flare';
import type { TrainingHost, TrainingRange, TrainingWishes } from './training';
import { InputManager, type LookMark } from './input';
import { padNow, type PadAct } from '../pad/now';
import { swimIn } from './water/medium';
import { SWIM } from './water/physics';
import { depthAt, mediumAt } from './water/pool';
import { poolOf, type PoolHandle } from './water/pool-handle';
import { doorsOf } from './doors/handle';
import { setHouseSounds } from './doors/sounds';
import { carNo } from './sfx/case-at';
import { FloorEars } from './sfx/floor-ears';
import { setWaterSound } from './water/sfx';
import { poolSounds } from './water/sounds';
import { Trigger, type Aim } from './trigger';
import { styleWorld } from './world/style';
import { lightmapReady, loadLightmap } from './world/prebaked';
import { flatReady, loadFlat, repaintOf, skinOf } from './world/flat-load';
import type { FlatLook } from './world/flat-sets';
import { buildMapMesh, DEFAULT_MAP, edgeOf, freeMapTextures, groundwork, MAPS, mapById, rayAabb, setMapBuildQuality, toneOf, type ArenaMap } from './map';
import { BANNER_MEDALS, MEDAL_LABELS, MULTI_CHAIN_MAX, MedalTracker, medalCallouts } from './medals';
import { KillXp, killXpMedals } from './kill-xp';
import { FOOTSTEP_STRIDE, MotionTracker } from './sfx/motion-tracker';
import { setFarEdge, setFarWalls } from './character/far-edge';
import { floorBelow, setCharacterFxQuality, setGibFloorProbe } from './character/gibs';
import { CharacterOutline, OutlineStyle } from './character/outline';
import type { Character } from './character/character';
import { bodyBuilt, getBodyGeometry } from './character/body';
import { bodyOfLooks, loadBody } from './character/robots/registry';
import { Openings, type Wearer } from './intros/match';
import { BOTS } from './bot-looks';
import { ClockLines } from './clock-lines';
import {
  DEFAULT_KILL_EFFECT,
  DEFAULT_RAIL_COLOR,
  DEFAULT_HAT,
  DEFAULT_UNUSUAL,
  DEFAULT_EMOTE,
  DEFAULT_RAILGUN_FINISH,
  DEFAULT_NAME_COLOR,
  DEFAULT_SPAWN_EFFECT,
  DEFAULT_TITLE,
  isKillEffectStyle,
  isRailColor,
  isRailgunFinish,
  isHat,
  isUnusual,
  isEmote,
  isNameColor,
  isSpawnEffect,
  isTitle,
  railColorById,
  railgunFinishById,
  spawnEffectById,
  SPAWN_EFFECTS,
  KILL_EFFECTS,
  titleById,
  type KillEffectStyle,
  type RailgunFinish,
} from './cosmetics';
import { NetClient, type RemotePlayerSnapshot, type KillEvent, type ChatMessage, type NetEvents, type RankedResult, type SpawnPoint } from './net';
import type { Restriction } from './moderation';
import { mayHelp, Nearby } from './nearby';
import { PULL } from './pull';
import { noteSoloDeath, setSoloPlace, soloSpawn, spawnYaw, spawnYaws } from './spawns';
import { Player } from './player';
import { coveredNames, type NameSide } from './name-tag';
import { RemotePlayer } from './remote-player';
import { beatAt, coversNames, pushAt } from './hub/battle-beats';
import type { BattleShows } from './hub/battle-show';
import { BattleStands, Grounds, OVER_ALL, poseOf } from './hub/battle-stand';
import { hubBattle, showsNow, type BattleEvent } from './hub/battle-talk';
import type { HubPlan } from './hub/plan';
import { Facing, type Person } from './hub/facing';
import { guide } from './hub/guide';
import { hubHere } from './hub/here';
import { carriedAt } from './carry';
import { Pair } from './hub/pair';
import { HUB, HUB_ASK, HUB_CARS, type HubJoined, type HubOut, type HubServerMessage } from './hub/protocol';
import { Signs } from './hub/signs';
import { hubTalk, type TalkEvent } from './hub/talk';
import { casinoTable } from './casino/table';
import type { GameId } from './casino/rules';
import { closeCasino, outOf } from './hub/casino';
import { BOOTHS, carOf, hubCars, type CarsEvent } from './hub/cars-talk';
import { CarView, spotBefore } from './hub/car-view';
import type { SoldShow } from './hub/sold';
import { hubCorner, seatBefore, type CornerEvent } from './hub/corner';
import type { CornerFx } from './hub/corner-fx';
import type { CornerEars } from './hub/corner-ears';
import type { HubSeat } from './hub/places';
import { SeatView, Sitters } from './hub/seating';
import { inTheWay } from './hub/trade-view';
import { Residents } from './hub/residents';
import { sceneryOf } from './hub/scenery-handle';
import { Shoulder, underCrosshair } from './hub/shoulder';
import { applyFinishLook, asV3, emoteKindOfLook, loadoutTokens, looksToLegacy } from './look-runtime';
import { makeReplaySfx } from './replay-audio';
import { HIT_SEC, KillerCam, aside, type Quarry } from './replay-chase';
import { killcamClock, mayGloat, newPress, runKillcam as runClock, waysHeld, type KillcamClock } from './replay-clock';
import { DeathGrade } from './replay-grade';
import { partingBlow, partingOf, type PartingKind } from './parting';
import { readyParting } from './parting-art';
import { Swallow } from './swallow';
import { emoteClip, type AnyEmoteKind } from './emotes';
import type { ItemSlot, Loadout, Look } from './items/types';
import {
  MatchRecorder,
  ReplayPlayer,
  buildReplayActor,
  dressReplayActor,
  type ReplayPose,
} from './replay';
import { encodeReplay } from './replay-codec';
import { EndCinematic, mapIsEmpty, starOf, type CinematicHost } from './replay-cinematic';
import { PortraitStage, type PictureKind } from './replay-stage';
import { holdPictures, wantCard, wantFaces } from './card-look';
import { shotFacts, type PlayPick, type ShotFacts } from './replay-pick';
import { playTune } from '../music/signals';
import { tuneFor } from '../music/verdict';
import { byStanding, finalOrder, winnerOf } from './standings';

// The killcam while it runs. `you`: your own robot, until its pieces are gone; `standIn`: the
// killer as they fired, where the live one may not be shown; `burst`: when it did, 0 = not yet.
const ramp01 = (x: number) => Math.max(0, Math.min(1, x));
type Dying = { cam: KillerCam; sec: number; you: RemotePlayer | null; burst: number; yaw: number; pitch: number; standIn: RemotePlayer | null; pose: ReplayPose | null; clock: KillcamClock };
const WAKE_SEC = 0.12;
// Play-of-the-Match replay bodies (one per player): pre-built one at a time in
// the countdown or every REPLAY_WARM_SEC and reused across the cinematic's segments, so
// match end never builds a crowd of characters on one frame.
const REPLAY_ACTOR_POOL_MAX = 16;
const REPLAY_WARM_SEC = 0.5;
const COUNTDOWN_WARM_SEC = 0.15; // nobody can move yet: the time for it …
const COUNTDOWN_WARM_MS = 6; // … and for more of it per frame
// First-person guns parked for reuse (yours + replay stars' custom models).
const VM_SPARES_MAX = 3;

// After the last kill: a short live beat, stretched (up to the most) until the
// bodies on screen, which run a little behind the server, reach the shot.
const TAIL_SEC = 0.3;
const TAIL_MAX_SEC = 0.6;
const TUNE_FIRST_MS = 450; // the first hit of a win or lose tune, before the announcer talks
// Nothing is recorded later than this after the last kill: everyone's game stops
// there, and the replay lets them coast instead of stopping dead.
const TAIL_RECORD_SEC = 0.04;
import {
  PostFxPipeline,
  applyMapShadowFlags,
  applyWorldAtmosphere,
  createCamera,
  createRenderer,
  createScene,
  SHADOW_TUNING,
  type PostFxOptions,
  type WorldOverlay,
} from './renderer';
import { buildRailgun, setRailgunReducedEffects, type RailgunModel } from './weapon-model';
import { POS_FLAG_HOLD, type StickSample } from './netcodec';
import { liveViewmodelMuzzle, localRail } from './fx/rail-state';
import { beamFrom, holdOf } from './gun/hold';
import { ViewmodelMotion } from './viewmodel-motion';
import type { GunSide, HitSound, Play } from '../settings/play';
import type {
  AABB,
  BannerState,
  CardPayload,
  ReplayStar,
  ChatLine,
  HitMarker,
  HubHud,
  HudState,
  InputState,
  KillConfirm,
  KillFlash,
  KillcamState,
  KillfeedEntry,
  MapVoteState,
  Medal,
  PlayerScore,
  SpectatorHud,
  ToastEntry,
  Vec3,
  KillXpPart,
} from './types';
import { Railgun, type RailTarget } from './weapon';
import { AWAY_SEC, goesOnWithoutYou } from './while-away';

export type HudListener = (state: HudState) => void;

// Reported to the client when a match ends (frag limit) or the player leaves.
export type MatchResult = {
  won: boolean;
  kills: number;
  deaths: number;
  bestStreak: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  boosts?: number; // boost jumps (First Steps, vs-bots matches only)
  durationMs?: number; // time played, for the admin metrics
};
export type MatchEndListener = (result: MatchResult) => void;

// Multiplayer-only lifecycle signals the client surfaces outside the HUD
// (e.g. "couldn't join — lobby is gone/full" → bounce back to the menu). Map
// changes are shown in-game via a HUD banner, not through this channel.
export type NetMatchEvent =
  | { type: 'join-failed'; reason: string; stop?: Restriction } // `stop`: suspended
  | { type: 'muted'; stop: Restriction }
  | { type: 'hub-out'; why: HubOut['why'] } // the server took you out of the Plaza
  | { type: 'spectate-ended' } // the watched match ended / room reaped → leave to lobby
  | { type: 'ranked-result'; result: RankedResult; won: boolean } // ranked match over → show overlay
  | { type: 'progression'; progression: ProgressionResp }; // server-recorded rewards for this online match
export type NetMatchListener = (ev: NetMatchEvent) => void;

const PLAYER_NAME_DEFAULT = 'You';
// Practice bots that fill an online room while you're alone in it (FFA/TDM
// maps; a duel arena gets one).
const PRACTICE_BOT_COUNT = 3;
// Stream our position at the sim-tick rate (64Hz) rather than the 32Hz snapshot
// rate. The server samples whatever pos it last received when it builds each
// 32Hz snapshot; if we only send at 32Hz those two unsynchronized clocks beat
// against each other, so the captured sample is anywhere from 0–31ms stale and
// the staleness wobbles snapshot-to-snapshot. Remote viewers interpolate
// assuming an even 31.25ms spacing, so that wobble reads as velocity jitter —
// the worse the faster you strafe. Sending every tick keeps the server's
// sample ≤~16ms fresh, halving the aliasing. Idle frames are deduped below so
// this isn't a bandwidth regression when nobody's moving.
const POS_SEND_HZ = 64;
// Heartbeat a position even when we haven't moved, so the server's activity /
// AFK bookkeeping and any late joiner stay current. Well under the snapshot
// rate, so idle players cost almost nothing on the wire.
const POS_HEARTBEAT_MS = 250;
// Below these deltas a frame counts as "not moved" and the pos send is skipped
// (subject to the heartbeat). Tight enough that real movement always sends.
const POS_EPSILON = 1e-3; // metres
const YAW_EPSILON = 5e-4; // radians
// A single sim tick can move the local player at most ~0.8m (max speed × TICK_DT).
// A render-frame delta above this is a teleport (respawn / vote reset / OOB
// recovery), so we snap the camera instead of gliding the interpolation across it.
const LOCAL_RENDER_TELEPORT_M = 2;

// Deploy/encouragement announcer line on respawn: min seconds between lines + the
// chance one fires when off cooldown (kept sparse — you respawn a lot in instagib).
const SPAWN_LINE_COOLDOWN_SEC = 18;
const SPAWN_LINE_CHANCE = 0.55;

// A rail that passes this close to your head, without touching you, whips past.
const NEAR_MISS_M = 1.5;

// Streak milestones in order: each one's sting is a step up.
const STREAK_MEDALS: readonly Medal[] = ['killing-spree', 'rampage', 'dominating', 'unstoppable', 'godlike'];

// Taunt camera: a third-person orbit around your own body for one emote loop.
const TAUNT_ORBIT_RADIUS = 1.3; // metres (kept short so it can't scout around cover)
const TAUNT_MAX_SWING = 1.15; // rad either side of straight-behind: no full rear view
const TAUNT_ORBIT_RISE = 0.55; // camera height above the body centre
const TAUNT_ORBIT_SPEED = 0.9; // rad/s of the sweep phase (eased in)
const TAUNT_OUT_SEC = 0.45; // the camera returns to your eyes over the last stretch
const TAUNT_COOLDOWN_MS = 3000;
const TAUNT_WALL_MARGIN = 0.35; // keep the camera this far off any wall
// Hands off: what the keys and the pad say about moving and shooting doesn't count.
const still = (input: InputState): InputState => ({
  ...input, forward: false, back: false, left: false, right: false, moveX: 0, moveY: 0, jump: false, jumpPressed: false,
  dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false,
});

type TauntState = {
  kind: AnyEmoteKind;
  look: Look | undefined;
  t: number;
  dur: number;
  blend: number; // 0 = your eyes, 1 = full orbit
  orbit: number; // radians travelled round the body
  dist: number; // smoothed, wall-clamped orbit distance
  yaw: number; // where the body faces: in third person the view goes round it
  cancelled: boolean; // jumped out: movement is yours again, the camera is returning
};

// Nameplate line-of-sight gate (fairness): recheck interval and the body
// heights (m above the feet) sampled — knees, chest, head.
const LOS_RECHECK_MS = 100;
const NAMES_NEAR = 15; // metres: the "Near" of the names setting
const LOS_SAMPLE_HEIGHTS = [0.5, 1.1, 1.7] as const;

type Corner = { of: ArenaMap; fx: CornerFx | null; ears: CornerEars | null };

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  // Post chain (bloom / SMAA / vignette) + sun shadows. Prefs are what the
  // player asked for; low-spec overrides them all off (see applyPostFx).
  private postFx: PostFxPipeline;
  private postFxPrefs: PostFxOptions = { bloom: true, shadows: true, aa: true, vignette: true };
  private map: ArenaMap = DEFAULT_MAP;
  private mapMesh = new THREE.Group();
  // The arena is built once its lightmap is in (see raiseWorld): `worldFor` is
  // the map last asked for, `worldUp` whether its mesh is in the scene.
  private worldFor: ArenaMap | null = null;
  private worldUp = false;
  private mapLook: FlatLook | null = null; // null: painted
  private changing = false; // from painted to flat or back
  onDrawn: ((canvas: HTMLCanvasElement) => void) | null = null; // the settings page's small picture of it
  private worldReady: () => void = () => {};
  // Resolves when the first arena stands.
  private readonly whenWorldReady = new Promise<void>((resolve) => {
    this.worldReady = resolve;
  });
  private drawing = false; // the warm-up is over
  private rehearsal: Rehearsal | null = null;
  private player: Player;
  private weapon = new Railgun();
  private input: InputManager;
  private readonly trigger = new Trigger();
  private boostAim: Aim | null = null; // the view when boost was pressed, until the tick that reads it
  private bots: BotManager | null = null;
  private botModel: BotModel | null = null;
  private medals = new MedalTracker();
  private killXp = new KillXp(true); // matches alone with bots; online the server says
  private effects = new EffectsManager();
  private audio = new SoundManager();
  // Other combatants' movement sounds (footsteps / jumps / landings), derived
  // from their observed motion — bots in simStep, remotes in syncRemotePlayers.
  private readonly motionSfx = new MotionTracker((kind, x, y, z, s) =>
    this.audio.remoteMove(kind, x, y, z, s),
  );
  private stepDist = 0; // metres walked since the last local footstep
  // Last seen gait footfall count per remote/bot (their animated foot plants
  // drive their footstep sounds — see MotionTracker.footfall).
  private footfallSeen = new Map<string, number>();
  private locked = false;
  private accumulator = 0;
  private lastTime = 0;
  private recordedUntil = 0; // (while no frame is drawn, see recordUnseen)
  private loop: FrameLoop | null = null;
  private contextLost = false; // true while the WebGL context is lost (skip render)
  // 0: VSync, above: frames per second, below: no limit. See frame-loop.ts.
  private fpsLimit = 0;
  private photoMode = false; // dev: see constructor
  private netDebugOn = false; // F3 net-debug overlay
  private disposed = false;
  private resizeHandler: () => void;
  private elapsed = 0;
  private matchFrom = 0; // `elapsed` when this match began
  private lastSpawnLine = -999; // elapsed-seconds of the last deploy/encouragement line

  private playerName = PLAYER_NAME_DEFAULT;
  private playerFrags = 0;
  private playerDeaths = 0;
  private playerHeadshots = 0;
  private playerShotsFired = 0;
  private playerShotsHit = 0;
  private playerBoosts = 0;
  private botDeathCounts = new Map<string, number>();
  private botFrags = new Map<string, number>();
  // Per-bot shot tallies so the scoreboard can show bot accuracy too.
  private botShotsFired = new Map<string, number>();
  private botShotsHit = new Map<string, number>();

  // Match config + state
  private botCount = NUM_BOTS;
  private botDifficulty: BotDifficulty = DEFAULT_BOT_DIFFICULTY;
  private botMode: GameMode = 'ffa'; // offline game mode (ffa/duel/tdm) for Solo vs Bots
  private matchOver = false;
  private matchWon = false;
  // Match "drama" cues, evaluated from the scoreboard in emitHud. One-shot per
  // match (offline: a fresh Game per match; online: reset on vote/round).
  private worstDeficit = 0; // largest frag gap you've trailed the leader by
  private comebackAwarded = false; // Comeback medal fires at most once per match
  private matchPointAnnounced = false; // "Match point" banner fires once per match
  private matchFirstBloodAwarded = false; // First Blood fires on the first kill of the match/round
  private training = false; // endless practice — never hit the frag limit
  private trainingRange: TrainingRange | null = null; // target-practice range (training mode)
  private localRespawnInvuln = 0; // seconds of post-respawn grace vs bots
  private localWarmupUntil = 0; // perf.now() ms; offline pre-match no-fire window
  // Offline only: true once beginLocalWarmup has run (bots spawned, the match has
  // truly opened). Before this — during the async bot-model load at start() —
  // localWarmupUntil is 0 so inCountdown is false; gating the recorder/clock on
  // this flag keeps the run from recording bot-less load frames or starting the
  // timer early (the replay + run timer begin exactly at the gun-go).
  private localWarmupArmed = false;
  private shake = 0; // camera screen-shake amount, decays each render frame

  // Visual customization
  private worldColor = new THREE.Color(0xffffff);
  private worldBrightness = 0;
  private enemyColor: THREE.Color | null = null; // null = natural enemies
  private outlineHex: string | null = null; // their outline's; null = none
  // Enemy outline (viewer accessibility option): one hull per outlined enemy
  // body, kept in sync each frame by syncEnemyOutlines(). Style is shared.
  private outlineStyle: OutlineStyle | null = null;
  private outlines = new Map<Character, CharacterOutline>();
  private outlineFrame = 0;

  // Multiplayer
  private net: NetClient | null = null;
  private remotePlayers = new Map<string, RemotePlayer>();
  private wantBots = true;
  private practiceBots = false; // online + alone: local bots until a player joins
  private wantMultiplayer = false;
  private multiplayerUrl = '';
  private multiplayerRoomId = '';
  private wantHub: { with?: string } | null = null; // the Plaza instead of a room
  // Spectator mode: this client WATCHES the room (no local player sim, no fire,
  // no pos upload). The camera rides `spectatedId`'s first-person POV.
  private spectator = false;
  private spectatedId: string | null = null;
  // When set, buildViewmodel() uses this finish (the watched player's gun skin)
  // instead of the local player's; cleared outside spectator mode.
  private viewmodelFinishOverride: string | null = null;
  private tauntHidden: THREE.Object3D[] = []; // opponents hidden from the taunt camera this frame
  // Fairness: an enemy's nameplate floats above the head, so it could peek over
  // a low wall while the body is fully hidden (a free wallhack). Plates of
  // enemies with no body part in line of sight are hidden for the frame.
  private plateHidden: THREE.Sprite[] = [];
  private platesSeen: THREE.Sprite[] = [];
  private plateLos = new Map<object, { at: number; seen: boolean }>();
  private replayVmActive = false; // the viewmodel is showing the replay star's gun
  private replayVmStreak = -1;
  private replayVmLooks: Loadout | undefined; // the star's
  // Built viewmodel guns kept for reuse, keyed by custom-model key ('' = the
  // standard gun): a replay star's custom gun (and swapping back to yours)
  // doesn't rebuild — or recompile — each killcam. Detached, never drawn.
  private vmSpares = new Map<string, RailgunModel>();
  // A freshly built gun is hidden until its programs have compiled
  // (compileAsync), so the swap never stalls a frame on a shader compile.
  private vmWarming = false;
  private vmWarmToken = 0;
  // Special guns being made ready beside the match (readyViewmodel); `vmDue`: the
  // one to be shown is, and waits for a moment between shots.
  private vmPreparing = new Set<string>();
  private vmDue = false;
  // Live bodies hidden for the frame while a replay draws its own actors.
  private replayHidden: THREE.Object3D[] = [];
  // Replay bodies kept between replays (see ReplayDeps.acquireActor), detached
  // from the scene while parked; oldest freed past REPLAY_ACTOR_POOL_MAX.
  private replayActorPool = new Map<string, RemotePlayer>();
  private replayWarmAccum = 0;
  private replayDressing = false; // some of them still miss what a portrait shows
  private posSendAccumMs = 0;
  // The view as the hands left it. Anything else that turns it (a door, a spawn, the
  // mouse), or a look that went nowhere, and the next upload says nothing about the stick.
  private lookYaw = 0;
  private lookPitch = 0;
  private lookOther = false;
  // 64Hz simulation tick clock stamped on every position upload (see
  // net.sendPosition / BIN_POS_TICK) so the server replays our motion on our
  // own sim timeline, not its arrival times. Counts sim steps; re-synced forward
  // when the loop drops time (hidden tab, a hitch past the 5-step cap).
  // HudState.netJoined / mapSwitchId (see types.ts).
  private netJoined = false;
  private mapSwitchId = 0;
  private simTick = 0;
  private simEpochMs = -1;
  private lastSentTick = -1;
  // The last upload carried a changed pose. Dedup sends one UNCHANGED pose after
  // movement stops before going quiet, so the server sees the stop as zero
  // velocity and its short late-burst extrapolation can't coast past it.
  private lastSentMoved = false;
  // The local player's sim position at the start of the most recent sim step, so
  // render() can interpolate the camera between the last two 64Hz sim states by
  // the leftover accumulator fraction. Without this the camera translates in
  // 64Hz steps and judders on >64Hz displays (aim is already per-frame smooth).
  private simPrevPos = { x: 0, y: 0, z: 0 };
  // m the drawn eye still trails below a ledge the feet just stepped onto.
  private stepLag = 0;
  // Feet of the last drawn first-person view: the world the player last saw.
  private seenEye = { x: NaN, y: 0, z: 0 };
  // Not across a teleport / respawn since that frame (the shot must leave from here).
  private get seenEyeOk(): boolean {
    const p = this.player.pos;
    const e = this.seenEye;
    return Math.abs(p.x - e.x) + Math.abs(p.y - e.y) + Math.abs(p.z - e.z) <= LOCAL_RENDER_TELEPORT_M;
  }
  // performance.now() of the last LOCALLY-PREDICTED hit, so the server kill
  // broadcast doesn't replay the hit-confirm sound we already played instantly.
  private predictedHitMs = 0;
  // Reused AABB for the predicted-hit raycast (no per-shot allocation).
  private tmpAabb: AABB = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  // Last position/orientation actually sent to the server + when, for idle dedup
  // (see POS_SEND_HZ / POS_HEARTBEAT_MS). lastPosSentMs = 0 makes the heartbeat
  // branch fire on the very first tick, so we always send an initial position.
  private lastSentPos = { x: NaN, y: NaN, z: NaN };
  private lastSentYaw = NaN;
  private lastSentPitch = NaN;
  private lastPosSentMs = 0;
  // End-of-match map vote (server-driven). Non-null → vote overlay + pointer
  // released; the local player idles until the result resumes play.
  private vote: MapVoteState | null = null;
  private onNetEvent: NetMatchListener = () => {};
  // Multiplayer match result latch: in MP the server (not checkMatchEnd) ends a
  // match — the vote opening IS the end. wonLastMatch is latched from the
  // vote-start winnerId; matchSubmitted guards a single stats POST per match.
  private wonLastMatch = false;
  private matchSubmitted = false;
  // Active online game mode + this client's team (TDM). Offline is always FFA.
  private netMode: GameMode = 'ffa';
  private hillView: HillView | null = null; // King of the Hill: its marker, pointer and sounds
  private localHill: LocalHill | null = null; // …and its rules, against bots
  private kills = 0; // yours this match, where the score is something else
  private ranked = false; // current online match is a ranked Duel (first-to-N)
  private localTeam: number | null = null;

  private killfeed: KillfeedEntry[] = [];
  private toasts: ToastEntry[] = [];
  private banner: BannerState | null = null;
  private hitMarker: HitMarker | null = null;
  private killConfirm: KillConfirm | null = null;
  private killFlash: KillFlash | null = null;
  private damageFlash = 0; // 0..1, set on death, decays — red "you were hit" vignette
  private killcam: KillcamState | null = null;
  private dying: Dying | null = null; // what it draws
  private readonly grade: DeathGrade;
  private swallow: Swallow | null = null; // (made for the first of them)
  private readonly partingsHere = new Set<PartingKind>(); // worn in this room so far: their art is loaded
  private wakeSec = 0; // the picture is still coming back after a respawn
  private heldDead: boolean[] = []; // which ways you hold down, a tick ago (wakesYou)
  // Where the match-ending shot dropped you: you stay down for the recording
  // although the killcam has given way to the replays.
  private fellAt: Vec3 | null = null;
  private finalBoard: PlayerScore[] = [];
  private winner: string | 0 | 1 | null | undefined; // of the online match that just ended, by the server's word
  private rival: PlayerScore | null = null; // duel: the opponent as last seen, for when they leave
  // The match is recorded as it is played; the killcam and the end-of-match
  // cinematic are filmed from that recording (replay.ts, replay-stage.ts,
  // replay-cinematic.ts), offline and online alike.
  private recorder = new MatchRecorder();
  // Deep End's water (null on a dry map) and the match clock its tide runs on.
  private pool: PoolHandle | null = null;
  private offlineMs = 0; // offline: ms played since the gun-go
  private recordedAt = 0; // match clock at the recorder's zero (a late joiner's isn't 0)
  private stage: PortraitStage;
  private readonly openings: Openings;
  // The results row stands in this world after a match (src/screens/results).
  // While it is up the camera is its.
  private row: WorldOverlay | null = null;
  private resting = new Set<string>(); // reasons not to draw: a page covers everything, or one picture is enough
  private cine: EndCinematic;
  private heads = new Map<string, HTMLCanvasElement | null>(); // null = nobody to draw
  private busts: (() => void)[] = []; // small cards waiting for their picture
  private headsWanted: string[] = [];
  private get replay(): ReplayPlayer | null {
    return this.cine.replay;
  }
  // Each bot's pose at the start of the latest sim step, so the recording glides
  // between steps the way the local camera does (see simPrevPos).
  private botPrev = new Map<string, { x: number; y: number; z: number; yaw: number; pitch: number }>();
  // In-game chat (online matches only). chatOpen = composer showing; chatLines =
  // recent log (server-authoritative, capped). hideChat mirrors the setting.
  private chatOpen = false;
  private chatLines: ChatLine[] = [];
  private nextChatLineId = 1;
  private hideChat = false;
  private nextEventId = 1;
  private fireWasAirborne = false;
  private weaponWasReady = true; // tracks cooldown-to-ready transition

  private fps = 60;
  private fpsFrames = 0;
  private fpsAccumMs = 0;
  private hudAccumMs = 0; // throttles HUD delivery in runLoop (#24)
  private frameDt = 1 / 60; // last real frame delta (s) — for framerate-independent juice

  private tmpForward = new THREE.Vector3();
  private tmpKillcam = new THREE.Vector3();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmpRight = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpBeamOrigin = new THREE.Vector3();
  private tmpReplayMuzzle = new THREE.Vector3();
  private readonly tmpBotMuzzle = new THREE.Vector3();
  private readonly tmpRailDir = new THREE.Vector3();
  private readonly tmpRailAt = new THREE.Vector3();

  // Railgun viewmodel (first-person), parented to the camera. Quake-centered low
  // so it never blocks the crosshair; user offset + hide applied on top.
  private viewmodel: THREE.Group | null = null;
  // The viewmodel's coil driver + when the WATCHED player last fired, so a
  // spectator's coils show their gun's recharge instead of a permanent "ready".
  private viewmodelRail: RailgunModel | null = null;
  private spectatedShotMs = -1e9;
  private viewmodelGlow: THREE.MeshStandardMaterial | null = null;
  private viewmodelOffset = { x: 0, y: 0, z: 0 };
  private gunHold: THREE.Matrix4 | null = null; // null: in the right hand, its usual size
  private names: Play['names'] = 'always';
  private hideViewmodel = false;
  private killEffectStyle: KillEffectStyle = DEFAULT_KILL_EFFECT;
  // Online: each killer's server-stamped finisher, remembered for replays.
  private readonly finisherSeen = new Map<string, KillEffectStyle>();
  private localRailgunFinish: string = DEFAULT_RAILGUN_FINISH; // viewmodel skin (local)
  private localNameColor: string = DEFAULT_NAME_COLOR; // nameplate tint (broadcast)
  private localSpawnEffect: string = DEFAULT_SPAWN_EFFECT; // spawn-in burst (broadcast)
  private localTitle: string = DEFAULT_TITLE; // earned title flair under the name (broadcast)
  private botAlive = new Map<string, boolean>(); // prev alive-state per bot (spawn fx edge)
  // ── v3 Looks + killstreak/strange runtime ──
  private localLooks: Loadout | undefined = undefined; // resolved equipped Looks (Settings.looks)
  private localTokens: string[] | undefined = undefined;
  private localUidsKey = ''; // dedupe of the loadout we last told the server
  private strangeBase: number | null = null; // equipped Strange finish's kills before this match
  private vmStreakShown = -1;
  private vmStrangeShown = -2;
  // Killstreak of every OTHER combatant (net ids / bot ids), from kill events.
  private readonly streaks = new Map<string, number>();
  // ── Taunt (in-game emote) ──
  private taunt: TauntState | null = null;
  private tauntBody: RemotePlayer | null = null; // your own 3rd-person body: in a taunt, and in third person
  // ── The Plaza ──
  private hub: HubPlan | null = null; // null: anywhere else, where there is no third person
  private residents: Residents | null = null;
  private readonly facing = new Facing();
  private readonly shoulder = new Shoulder();
  private readonly pair = new Pair(); // you and the one you trade with
  private readonly sitters = new Sitters(); // everybody at a machine, you too
  private readonly seatView = new SeatView(); // … and the picture of you there
  private satFrom: (Vec3 & { yaw: number }) | null = null;
  private seatNear: number | null = null; // the free one before you
  private readonly carView = new CarView(); // the picture of a car while its window is open
  private spotNear: number | null = null; // the spot of the market before you
  private gamesCorner = true; // the setting
  private partingShots = true; // the setting
  private cornerOpen: boolean | null = null; // as the hall stands there; null: look again
  private corner: Corner | null = null; // what changes in it, a download of its own
  private readonly signs = new Signs();
  private readonly grounds = new Grounds();
  private readonly stands = new BattleStands(this.grounds); // the two of every other case battle
  private readonly fighters = new Map<string, RemotePlayerSnapshot>(); // … as they were last: gone in the middle of it, they stand there to its end
  private shows: BattleShows | 'coming' | null = null; // … and what falls between them; fetched with the first one
  private sales: Promise<SoldShow | null> | null = null; // the moment of a sale, fetched with the first one
  private sale: SoldShow | null = null; // … once it is here
  private lookedAt = 0; // your yaw in the frame before
  private readonly unhub: (() => void)[] = []; // out of its stores
  private bodyYaw = 0;
  private bodySteps = 0;
  private viewCode = 'KeyV';
  private tauntCooldownUntil = 0; // performance.now() ms
  private tauntCode = 'KeyG';
  private inspectCode = 'KeyF';
  private restartCode = 'KeyR';
  private listCode = 'Tab';
  private readonly tauntKeyHandler = (e: KeyboardEvent | MouseEvent) => {
    if ('repeat' in e && e.repeat) return;
    const code = 'code' in e ? e.code : `Mouse${e.button}`;
    if (hubHere.now.joined) hubTalk.awake(); // (standing on a floor that carries you is not being there)
    if (code === this.tauntCode) this.tryTaunt();
    else if (code === this.inspectCode) this.tryInspect();
    else if (this.hub && code === this.viewCode) this.switchView();
    else if (this.trainingRange && !this.chatOpen && this.locked) {
      if (code === this.restartCode) this.trainingRange.restart();
      else if (code === this.listCode) this.trainingRange.toggleList();
      else this.trainingRange.key(code);
    }
  };
  // Weapon inspect (first-person gun look-over): the HUD card listens.
  private inspectShown = false;
  private lastShotMs = -1e9;
  private inspectListener: ((active: boolean, strangeKills: number | null) => void) | null = null;
  private readonly tmpM4 = new THREE.Matrix4();
  private readonly tmpQ1 = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpV3 = new THREE.Vector3();
  private readonly tmpV3b = new THREE.Vector3();
  private localHat: string = DEFAULT_HAT; // equipped hat (broadcast to remotes)
  private localUnusual: string = DEFAULT_UNUSUAL; // equipped unusual effect
  private localEmote: string = DEFAULT_EMOTE; // equipped podium emote (broadcast to remotes)
  private localCard: CardPayload | null = null; // your playercard (kill banner)
  private reducedEffects = false; // accessibility: gate shake/flash/heavy bursts
  // Weapon feedback: viewKick punches the view up on fire (transient, decays to
  // 0 each frame; aim is unaffected — it's layered on top of the real pitch).
  // The gun's own kick — plus bob / look sway / landing dip / dash lean / zoom
  // tuck / idle breathing — lives in viewmodelMotion (viewmodel-motion.ts) and
  // is applied in render() on top of the base position + user offset.
  private viewKick = 0;
  private readonly viewmodelMotion = new ViewmodelMotion();
  // The robot's own arms round the first-person gun (gun/hands); null = "Show
  // hands" is off.
  private hands: FirstPersonHands | null = null;
  private handsLive = false; // built and their shader compiled: safe to draw
  private readonly handsLook: HandsLook = { skin: '' };
  private gunShown = false; // the first-person gun was drawn last frame
  private viewmodelMuzzle: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;

  // FOV / zoom. baseFov is the settings FOV; camera.fov lerps toward zoomFov
  // while the zoom bind is held.
  private baseFov = DEFAULT_FOV;
  private zoomFov = DEFAULT_ZOOM_FOV;
  private zoomSensMul = 1; // ADS sensitivity multiplier (blends in while zoomed)
  private wantZoom = false;
  // Graphics quality
  private resolutionScale = 1;
  private lowSpec = false;
  private plainWater = false;
  private autoRes: AutoResolution | null = null; // automatic graphics only

  private onMatchEnd: MatchEndListener;

  constructor(
    private canvas: HTMLCanvasElement,
    private onHud: HudListener,
    onMatchEnd?: MatchEndListener,
  ) {
    this.onMatchEnd = onMatchEnd ?? (() => {});
    this.renderer = createRenderer(canvas);
    this.scene = createScene(this.renderer);
    this.camera = createCamera(canvas);
    this.postFx = new PostFxPipeline(this.renderer, this.scene, this.camera);
    this.stage = new PortraitStage(this.scene, this.camera, this.effects);
    this.postFx.overlay = this.stage;
    this.openings = new Openings({
      renderer: this.renderer,
      low: () => this.lowSpec || !this.postFx.composed,
      calm: () => this.reducedEffects,
      lost: () => this.contextLost,
      still: () => this.stage.still,
      hear: (def) => this.audio.introLoad(def),
    });
    this.cine = new EndCinematic(this.cinematicHost());
    this.applyPostFx();
    // Dev-only handle for the visual-critique harness (console / screenshot bots).
    if (import.meta.env.DEV) {
      (window as unknown as { __ig?: Game }).__ig = this;
      // `?photo=1`: run without a real pointer lock (automation can't grant one)
      // and keep rendering while the tab is hidden (rAF is paused there).
      this.photoMode = new URLSearchParams(window.location.search).get('photo') === '1';
    }
    // Parent the viewmodel to the camera so it tracks the view. The camera is
    // added to the scene so its child (the gun) is part of the render.
    this.scene.add(this.camera);
    this.buildViewmodel();

    // WebGL context loss (GPU reset, driver hiccup, backgrounded low-VRAM tab):
    // preventDefault keeps the context recoverable; we pause GL rendering and
    // tell the player, then resume automatically when it's restored.
    this.onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.banner = {
        id: this.nextEventId++,
        tier: 'special',
        title: 'Graphics paused',
        subtitle: 'One moment',
        remaining: 999,
        total: 999,
      };
      this.emitHud();
    };
    this.onContextRestored = () => {
      this.contextLost = false;
      this.openings.forget();
      this.banner = null;
      this.emitHud();
    };
    // Removed in dispose(): a session-cached texture keeps a listener into each
    // old renderer → its context → this canvas, so a canvas listener closing
    // over `this` kept every finished match's whole Game alive (Play Again leak).
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.effects.warm(this.scene); // FX lights present before the first compile
    this.grade = new DeathGrade(this.scene, () => this.lowSpec);
    this.player = new Player(this.map.spawn);
    this.faceArena(this.map.spawn);
    // Gibs bounce on the real floor under the victim (closure reads the current map).
    setGibFloorProbe((x, y, z) => floorBelow(this.map.boxes, x, y, z));
    setFxWorld(() => this.map);
    this.motionSfx.cadenceSteps = false; // steps come from the animated foot plants

    this.input = new InputManager(
      canvas,
      (locked) => {
        this.locked = locked;
        // Losing the pointer (Esc / alt-tab) closes the chat composer too — Esc
        // can't be intercepted before the browser exits pointer lock.
        if (!locked && this.chatOpen) this.closeChat();
        this.emitHud();
        if (locked) this.audio.resume();
      },
      () => {
        // Pointer lock was refused (no gesture / unsupported / touch). Surface a
        // hint instead of a silently dimmed screen (#14).
        this.banner = {
          id: this.nextEventId++,
          tier: 'special',
          title: 'Click the arena to play',
          subtitle: 'mouse capture needed',
          remaining: BANNER_DURATION_SEC,
          total: BANNER_DURATION_SEC,
        };
        this.emitHud();
      },
    );
    this.input.act = this.padAct;
    this.input.near = this.helpNow;
    padNow.gone = () => this.input.free();
    padNow.again = () => this.requestLock();
    void this.audio.init();
    this.audio.setMap(mapIdOf(this.map));

    this.resizeHandler = () => this.handleResize();
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('keydown', this.tauntKeyHandler);
    window.addEventListener('mousedown', this.tauntKeyHandler);
    this.handleResize();
    this.emitHud();
  }

  requestLock() {
    // Refuse to re-capture the cursor once the match is over / a cinematic or
    // vote is up — otherwise a stray click on the canvas during the Play of the
    // Match re-locks the pointer and the results screen opens with no cursor.
    if (this.matchOver || this.vote || this.cine.active) return;
    this.input.requestLock();
    this.audio.resume();
  }

  freeMouse() {
    this.input.free();
  }

  // What a pad's buttons do beside moving and shooting.
  private readonly padAct = (what: PadAct): void => {
    const range = this.trainingRange;
    if (what === 'taunt') this.tryTaunt();
    else if (what === 'inspect') {
      if (range?.offers) range.key('Enter');
      else this.tryInspect();
    } else if (what === 'gg') this.sendChat('Good game');
    else if (what === 'nice') {
      if (this.hub) this.switchView(); // nobody shoots anybody there
      else this.sendChat('Nice shot!');
    }
    else if (what === 'chat') {
      if (range) range.restart();
      else this.openChat();
    } else if (range) {
      if (what === 'scores') range.toggleList();
      else range.step(what === 'up' ? -1 : what === 'down' ? 1 : 0);
    }
  };

  setSensitivity(s: number) {
    this.input.setSensitivity(s);
  }

  setVertScale(v: number) {
    this.input.setVertScale(v);
  }

  setRawInput(on: boolean) {
    this.input.setRawInput(on);
  }

  setKeybinds(binds: Record<KeybindAction, string>) {
    this.input.setBindings(binds);
    this.tauntCode = binds.taunt || '';
    this.inspectCode = binds.inspect || '';
    this.viewCode = binds.view || '';
    this.restartCode = binds.restart || '';
    this.listCode = binds.scoreboard || '';
  }

  // ── In-game chat (online only) ────────────────────────────────────────
  setHideChat(on: boolean) {
    this.hideChat = on;
    if (on && this.chatOpen) this.closeChat();
  }

  // Open the chat composer: in a live online match, including while dead (you can
  // chat through your killcam). Not over the results/vote/replay screens (the
  // pointer is unlocked there). Keyboard input is routed to the chat box; the
  // pointer stays locked and the game ignores keys via input.setChatting.
  openChat() {
    if (this.hideChat || !this.net || this.chatOpen) return;
    if (!this.locked || this.matchOver || this.vote || this.replay) return;
    this.chatOpen = true;
    this.input.setChatting(true);
    this.emitHud();
  }

  closeChat() {
    if (!this.chatOpen) return;
    this.chatOpen = false;
    this.input.setChatting(false);
    this.emitHud();
  }

  // Send a chat line to the match room (server validates + echoes it back, so we
  // render our own message from handleNetChat — never optimistically).
  sendChat(text: string) {
    const t = text.trim();
    if (t) this.net?.sendChat(t);
    this.closeChat();
  }

  // Server-authoritative incoming chat line → append to the capped log.
  private handleNetChat(m: ChatMessage) {
    this.chatLines.push({
      id: this.nextChatLineId++,
      name: m.name,
      font: m.font,
      text: m.text,
      admin: m.admin,
      verified: m.verified,
      guest: m.guest,
      at: Date.now(),
    });
    if (this.chatLines.length > 8) this.chatLines.shift();
    this.emitHud();
  }

  setFov(fov: number) {
    // Clamp + finite-guard so a corrupt/hand-edited persisted FOV can't write an
    // invalid projection matrix (black/garbled viewport with no recovery). (#25)
    const f = Number.isFinite(fov) ? fov : DEFAULT_FOV;
    this.baseFov = Math.max(MIN_FOV, Math.min(MAX_FOV, f));
    // Apply immediately unless mid-zoom (the per-frame lerp owns it then).
    if (!this.wantZoom) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  setZoomFov(fov: number) {
    const f = Number.isFinite(fov) ? fov : DEFAULT_ZOOM_FOV;
    this.zoomFov = Math.max(MIN_ZOOM_FOV, Math.min(MAX_ZOOM_FOV, f));
  }

  // Independent zoom/ADS sensitivity multiplier (1 = same feel as the FOV-scaled
  // default; <1 = slower while zoomed for precise long-range flicks).
  setZoomSens(mul: number) {
    this.zoomSensMul = Number.isFinite(mul) ? Math.max(0.1, Math.min(3, mul)) : 1;
  }

  // Render quality. resolutionScale scales the render resolution (perf ↔ sharp);
  // lowSpec caps high-DPI rendering at 1× and thins out particle effects.
  // `plain` (with lowSpec): no graphics chip, the water in its simplest form.
  setQuality(resolutionScale: number, lowSpec: boolean, plain = false) {
    this.resolutionScale = Number.isFinite(resolutionScale)
      ? Math.max(0.4, Math.min(2, resolutionScale))
      : 1;
    const tierChanged = this.lowSpec !== !!lowSpec || this.plainWater !== (lowSpec && plain);
    this.lowSpec = !!lowSpec;
    this.plainWater = lowSpec && plain;
    this.applyPixelRatio();
    this.effects.setQuality(lowSpec ? 0.5 : 1);
    this.viewmodelRail?.setLowSpec(this.lowSpec);
    this.audio.setLowSpec(this.lowSpec); // shorter reverb, cheaper panning, fewer voices
    this.postFx.setWorldQuality(this.lowSpec); // sky drops its procedural detail on the low tier
    setCharacterFxQuality({ lowSpec: this.lowSpec }); // fewer gib chunks
    setFarEdge(this.lowSpec, !!this.outlineStyle);
    setMapBuildQuality(this.lowSpec, this.plainWater); // cheap surfaces and lighter dressing
    if (tierChanged && this.worldFor) this.raiseWorld(this.worldFor);
    this.applyPostFx();
  }

  // Automatic graphics: lower the resolution while frames run slow.
  setAutoResolution(on: boolean) {
    if (on === !!this.autoRes) return;
    this.autoRes = on ? new AutoResolution(recallStep()) : null;
    this.applyPixelRatio();
  }

  // How far automatic graphics had to go (a step of auto-resolution.ts).
  get autoResolutionStep(): number {
    return this.autoRes?.settled ?? 0;
  }

  private applyPixelRatio() {
    if (typeof window === 'undefined') return;
    const dpr = window.devicePixelRatio || 1;
    const cap = this.lowSpec ? 1 : 2; // low-spec ignores high-DPI displays
    const scale = Math.max(0.4, this.resolutionScale * (this.autoRes?.scale ?? 1));
    const pr = Math.min(Math.min(dpr, cap) * scale, this.lowSpec ? 1.5 : 3);
    this.renderer.setPixelRatio(pr);
    this.postFx.setPixelRatio(pr);
  }

  // Post-processing + shadows toggles (bloom / sun shadows / SMAA / vignette).
  // Stored as prefs so a later settings UI can drive them; low-spec forces all
  // of them off and the frame renders straight to the canvas.
  setPostFx(opts: Partial<PostFxOptions>) {
    this.postFxPrefs = { ...this.postFxPrefs, ...opts };
    this.applyPostFx();
  }

  // Bloom intensity multiplier (Settings → Video), on top of the Bloom toggle.
  setBloomScale(k: number) {
    this.postFx.setBloomScale(k);
  }

  private applyPostFx() {
    const p = this.postFxPrefs;
    const on = !this.lowSpec;
    this.postFx.setOptions({
      bloom: on && p.bloom,
      shadows: on && p.shadows,
      aa: on && p.aa,
      vignette: on && p.vignette && !repaintOf(this.mapMesh),
    });
    this.postFx.setShadowMapSize(
      this.resolutionScale < 0.75 ? SHADOW_TUNING.mapSizeLow : SHADOW_TUNING.mapSize,
    );
  }

  setViewmodel(offset: { x: number; y: number; z: number }, hide: boolean) {
    this.viewmodelOffset = { x: offset.x, y: offset.y, z: offset.z };
    this.hideViewmodel = hide;
    this.applyViewmodelTransform();
  }

  // How large the gun is and which side it is on: one more step after its pose, for the
  // gun and the arms alike. Only what you see of your own gun.
  setGunHold(size: number, side: GunSide) {
    this.gunHold = holdOf(size, side);
    this.holdArms();
  }

  setFx(p: Play) {
    fxStrength(p);
  }

  private holdArms() {
    const arms = this.hands?.group;
    if (!arms) return;
    (this.gunHold ?? new THREE.Matrix4()).decompose(arms.position, arms.quaternion, arms.scale);
  }

  // "Show hands": the player's own robot holds the gun. Looks only; the muzzle,
  // the beam and the clear space round the crosshair are the same either way.
  setShowHands(on: boolean) {
    if (on === !!this.hands) return;
    if (!on) {
      this.hands?.dispose();
      this.hands = null;
      this.handsLive = false;
      return;
    }
    const hands = (this.hands = new FirstPersonHands());
    hands.group.visible = false;
    hands.setGun(this.viewmodelRail?.modelKey ?? null);
    this.handsLook.skin = '';
    this.syncHandsLook();
    this.postFx.viewmodel.camera.add(hands.group);
    this.holdArms();
    // Shown once the arms are built and compiled, never in the middle of a frame.
    void hands.setBody(this.handsLook.body)
      .then(() => (this.disposed || this.hands !== hands ? undefined : this.postFx.prewarm(hands.group, 'viewmodel')))
      .catch(() => undefined)
      .then(() => {
        if (this.hands === hands) this.handsLive = hands.ready;
      });
  }

  // Dress the arms as whoever the first-person view belongs to.
  private syncHandsLook() {
    if (!this.hands) return;
    const star = this.replay ? this.cine.pom?.star?.id : undefined;
    const who =
      star && star !== 'you'
        ? this.recorder.profiles.get(star)
        : this.spectator && this.spectatedId
          ? this.net?.remotes.get(this.spectatedId)
          : undefined;
    const looks = who ? who.looks : this.wornLooks();
    const body = looks ? bodyOfLooks(looks) : null;
    const dye = looks?.dye?.d ?? null;
    // The name others know you by picks your robot's colour: online the server may have changed it.
    const name = who ? who.name : this.net?.localName || this.playerName;
    const skin = skinColorFor(name);
    const team = this.teamColorHex(who ? who.team : this.localTeam);
    const l = this.handsLook;
    if (l.body === body && l.dye === dye && l.who === name && l.team === team) return;
    l.body = body;
    l.dye = dye;
    l.skin = skin;
    l.who = name;
    l.team = team;
    this.hands.setLook(l);
  }

  // Viewmodel motion intensity, 0–1 (0 = static gun, only the fire kick and zoom
  // tuck remain; 1 = full bob / sway / landing dip / dash lean / idle). A
  // settings slider can be wired straight to this.
  setViewmodelMotion(intensity: number) {
    this.viewmodelMotion.setIntensity(intensity);
  }

  private applyViewmodelTransform() {
    if (!this.viewmodel) return;
    this.viewmodel.position.set(
      VIEWMODEL_BASE.x + this.viewmodelOffset.x,
      VIEWMODEL_BASE.y + this.viewmodelOffset.y,
      VIEWMODEL_BASE.z + this.viewmodelOffset.z,
    );
  }

  // Your hits' sound and how loud your kills burst.
  setHitSounds(hit: HitSound, kill: number) {
    this.audio.setHitSounds(hit, kill);
  }

  // Names over enemies in plain view: all, only near ones, none.
  setNames(names: Play['names']) {
    this.names = names;
  }

  setMasterVolume(v: number) {
    this.audio.setVolume(v);
  }

  setSfxVolume(v: number) {
    this.audio.setSfxVolume(v);
  }

  setAnnouncerVolume(v: number) {
    this.audio.setAnnouncerVolume(v);
  }

  setAnnouncerEnabled(on: boolean) {
    this.audio.setAnnouncerEnabled(on);
  }

  setAnnouncerPack(id: AnnouncerPackId) {
    this.audio.setAnnouncerPack(id);
  }

  setPlayerName(name: string) {
    const trimmed = name?.trim() ?? '';
    this.playerName = trimmed || PLAYER_NAME_DEFAULT;
  }

  setTraining(on: boolean) {
    this.training = on;
  }

  // The player now has a guest or full account: the server learns it, same seat and score.
  refreshIdentity() {
    this.net?.refreshIdentity();
  }

  setBotsEnabled(enabled: boolean) {
    this.wantBots = enabled;
    this.applyBotsState();
  }

  // Online + alone in the room: local practice bots fill the empty arena until
  // a real player joins. Purely client-side — the server never sees them, so
  // nothing they do counts toward stats or XP — and they leave the moment a
  // peer arrives (see endPracticeBots). Never in ranked or while spectating.
  setPracticeBots(on: boolean) {
    if (on === this.practiceBots) return;
    if (on && (!this.net || this.spectator || this.ranked || this.vote || this.net.otherPeers() > 0)) return;
    if (!on) {
      this.endPracticeBots(false);
      return;
    }
    this.practiceBots = true;
    this.botDifficulty = 'easy';
    this.botCount = this.netMode === 'duel' ? 1 : PRACTICE_BOT_COUNT;
    this.wantBots = true;
    this.applyBotsState();
    // The same cold-open grace an offline match gets, so the first bot to spot
    // you can't frag you on the spawn frame.
    this.localRespawnInvuln = LOCAL_WARMUP_SEC + LOCAL_RESPAWN_INVULN_SEC;
    this.emitHud();
  }

  // Practice is over (a player joined, a vote began, or the socket dropped):
  // drop the bots and every local count they fed, so the real match starts
  // from zero — including a killcam/replay that would star a vanished bot.
  private endPracticeBots(playerJoined: boolean) {
    if (!this.practiceBots) return;
    this.practiceBots = false;
    this.wantBots = false;
    this.applyBotsState();
    this.closeKillcam();
    this.localRespawnInvuln = 0;
    this.recorder.reset();
    this.fellAt = null;
    this.medals = new MedalTracker();
    this.killXp = new KillXp(true);
    this.streaks.clear();
    this.killfeed.length = 0;
    this.playerFrags = 0;
    this.kills = 0;
    this.playerDeaths = 0;
    this.playerHeadshots = 0;
    this.playerShotsFired = 0;
    this.playerShotsHit = 0;
    this.resetMatchDrama();
    if (playerJoined) {
      this.banner = {
        id: this.nextEventId++,
        tier: 'special',
        title: 'Player joined',
        subtitle: 'Match starting',
        remaining: BANNER_DURATION_SEC,
        total: BANNER_DURATION_SEC,
      };
    }
    this.emitHud();
  }

  setBotCount(n: number) {
    const next = Math.max(0, Math.min(MAX_PLAYERS - 1, Math.floor(n)));
    if (next === this.botCount) return;
    this.botCount = next;
    this.rebuildBots();
  }

  setBotDifficulty(difficulty: BotDifficulty) {
    if (difficulty === this.botDifficulty) return;
    this.botDifficulty = difficulty;
    this.rebuildBots();
  }

  // Offline game mode for Solo vs Bots (ffa/duel/tdm). Drives the win condition,
  // the HUD, and — in TDM — bot team assignment + friendly fire + team colors.
  setBotMode(mode: GameMode) {
    this.botMode = mode;
    this.applyBotTeams();
    this.emitHud();
  }

  // Assign offline teams from the current bot mode. TDM splits the player (team 0)
  // + bots across two balanced teams in their team's color (friendly fire is off); FFA/Duel clear teams. Online is
  // server-driven, so this is a no-op there. Re-run after any bot (re)build.
  private applyBotTeams() {
    if (this.net) return;
    this.netMode = this.botMode;
    const teams = this.botMode === 'tdm' || (this.botMode === 'hill' && LocalHill.teams((this.bots?.bots.length ?? 0) + 1));
    if (teams && this.bots) {
      this.localTeam = 0;
      const list = this.bots.bots;
      const total = list.length + 1; // bots + the human
      const team0Bots = Math.max(0, Math.ceil(total / 2) - 1); // human takes one team-0 slot
      list.forEach((b, i) => {
        const team = i < team0Bots ? 0 : 1;
        b.setTeam(team, this.teamColorHex(team) ?? undefined, this.nameSide(team));
      });
    } else {
      this.localTeam = null;
      if (this.bots) for (const b of this.bots.bots) b.setTeam(null);
    }
    this.setLocalHill();
  }

  // ── King of the Hill ──────────────────────────────────────────────────────
  // Against bots its rules run here (hill/client.ts); online the server's word counts.
  private setLocalHill() {
    const on = !this.net && this.botMode === 'hill' && this.bots !== null;
    this.localHill = on ? new LocalHill(mapIdOf(this.map), this.bots!.bots.length + 1, this.localTeam !== null) : null;
    setSoloPlace(this.localHill && ((map) => this.localHill?.place(map)));
  }

  private hillNow(): HillNow | null {
    if (this.localHill) return this.localHill.state;
    const h = this.netMode === 'hill' && !this.practiceBots ? this.net?.hill : null;
    if (!h) return null;
    const id = (x: string | null) => (x === null ? null : this.replayId(x));
    return { hill: h.hill, next: h.next, movesInMs: h.movesAtClient - Date.now(), by: id(h.by), vs: id(h.vs), team: h.team, contested: h.contested };
  }

  // One step of it against bots, after everybody moved.
  private stepLocalHill(dt: number, dead: boolean) {
    const hill = this.localHill;
    if (!hill || !this.bots || this.inCountdown || this.matchOver) return;
    const side = (id: string, team: number | null) => (hill.teams && team !== null ? String(team) : id);
    const up = this.bots.bots.filter((b) => b.state.alive).map((b) => ({ id: b.state.id, side: side(b.state.id, b.getTeam()), pos: b.state.pos }));
    if (!dead) up.push({ id: 'you', side: side('you', this.localTeam), pos: this.player.pos });
    const points = hill.step(dt * 1000, up);
    for (const id of points) {
      if (id === 'you') this.playerFrags += 1;
      else this.botFrags.set(id, (this.botFrags.get(id) ?? 0) + 1);
    }
    for (const b of this.bots.bots) b.objective = hill.goal({ id: b.state.id, side: side(b.state.id, b.getTeam()), pos: b.state.pos });
    if (!points.length && hill.secondsLeft > 0) return;
    const [mine, others] = this.hillScores(this.scoreboard());
    if (hill.over([mine, others].sort((a, b) => b - a))) this.endMatch(mine > others);
  }

  // Yours (or your team's), and the best of the rest.
  private hillScores(board: readonly PlayerScore[]): [number, number] {
    if (this.teamGame && this.localTeam !== null) {
      const t = this.teamTotals(board);
      return [t[this.localTeam], t[1 - this.localTeam]];
    }
    return [board.find((p) => p.isLocal)?.frags ?? 0, Math.max(0, ...board.filter((p) => !p.isLocal).map((p) => p.frags))];
  }

  private hillColor(id: string): string {
    const p = this.hillBoard.find((x) => x.id === id);
    return p ? dyeById(p.looks?.dye?.d)?.a ?? skinColorFor(p.name) : '#ffffff';
  }
  private hillBoard: readonly PlayerScore[] = [];

  private drawHill() {
    const over = !!this.vote || this.matchOver;
    const now = this.replay ? this.recorder.hillAt(this.replay.at) : over ? null : this.hillNow(); // a replay: as it was then
    if (!now && !this.hillView) return;
    if (!this.hillView) this.audio.prepare('hill');
    this.hillView ??= new HillView({
      scene: this.scene,
      colorOf: (id) => this.hillColor(id),
      foe: () => (this.spectator ? null : this.enemyColor ? `#${this.enemyColor.getHexString()}` : this.outlineHex),
      ui: (name) => { if (!this.vote && !this.matchOver) this.audio.ui(name); },
      say: (clip) => { if (!this.vote && !this.matchOver) this.audio.say(clip); },
    });
    this.hillView.draw(this.map, now, this.hillMe(now));
    const seeing = !this.replay && !this.killcam && !over && !this.stage.active;
    this.hillView.point(this.map, now, seeing ? this.camera : null);
  }

  private hillMe(now: HillNow | null): { team: number | null; here: boolean } {
    return { team: this.localTeam, here: now !== null && !this.spectator && !this.killcam && onHill(now.hill, this.player.pos) };
  }

  private hillHud(board: readonly PlayerScore[]): HudState['hill'] {
    this.hillBoard = board;
    if (!this.hillView) return null;
    const now = this.hillNow();
    if (!this.matchOver && !this.vote) this.recorder.logHill(now);
    const [mine, best] = this.hillScores(board);
    return this.hillView.hud(now, this.hillMe(now), { mine, best, limit: this.localHill?.limit ?? this.net?.match?.fragLimit ?? 0 });
  }

  private rebuildBots() {
    if (!this.bots) return; // not spawned yet — applyBotsState() will use the new values
    this.bots.dispose(this.scene);
    this.bots = null;
    this.botDeathCounts.clear();
    this.botFrags.clear();
    this.botShotsFired.clear();
    this.botShotsHit.clear();
    this.applyBotsState();
  }

  // Tint + full-bright the arena surfaces (Ratz-style world color).
  setWorldStyle(colorHex: string, brightness: number) {
    this.worldColor.set(colorHex);
    this.worldBrightness = brightness;
    this.applyWorldStyle();
  }

  // The arena painted (null) or in flat colors. A color or the light changes at once; from
  // one look to the other the new walls are put together on the side, then swapped in.
  setMapLook(look: FlatLook | null) {
    this.mapLook = look;
    this.matchSkin();
  }

  private matchSkin() {
    if (!this.worldUp || this.changing) return; // showWorld or the running change asks for the look
    const repaint = repaintOf(this.mapMesh);
    if (repaint && this.mapLook) {
      applyWorldAtmosphere(this.scene, repaint(this.mapLook));
      fxOnMap(this.mapLook);
    } else if (repaint || this.mapLook) {
      this.changing = true;
      void this.changeSkin(this.worldFor!, !!this.mapLook).then((ok) => {
        this.changing = false;
        if (ok) this.matchSkin(); // another color meanwhile
      });
    }
  }

  // False: it can't be had.
  private async changeSkin(map: ArenaMap, flat: boolean): Promise<boolean> {
    const old = this.mapMesh;
    const wanted = () => !this.disposed && this.mapMesh === old && !!this.mapLook === flat;
    await (flat ? loadFlat() : inTurns(groundwork(map), wanted));
    if (flat && !flatReady()) return false;
    if (!wanted()) return !this.disposed;
    const next = buildMapMesh(map, skinOf(this.mapLook));
    applyMapShadowFlags(next, map);
    await this.postFx.prewarm(next, 'world').catch(() => undefined);
    if (wanted()) {
      this.hangWorld(map, next);
      dropWorld(old, next);
    } else {
      next.dispatchEvent({ type: 'removed' }); // its water and doors
      dropWorld(next, this.mapMesh);
    }
    return !this.disposed;
  }

  private applyWorldStyle() {
    styleWorld(this.mapMesh, this.worldColor, this.worldBrightness);
  }

  // Make enemies glow a bright colour for visibility (null = natural).
  setEnemyStyle(colorHex: string | null) {
    this.enemyColor = colorHex ? new THREE.Color(colorHex) : null;
    this.applyEnemyStyle();
  }

  // Outline enemies in a colour + pixel width for visibility (accessibility,
  // available to everyone — like bright enemies). Depth-tested: never through walls.
  setEnemyOutline(on: boolean, colorHex: string, widthPx: number) {
    const color = /^#[0-9a-f]{6}$/i.test(colorHex) ? colorHex : '#ffffff';
    this.outlineHex = on ? color : null;
    if (!on) {
      this.clearEnemyOutlines();
      this.outlineStyle?.dispose();
      this.outlineStyle = null;
      setFarEdge(this.lowSpec, false);
      return;
    }
    const style = (this.outlineStyle ??= new OutlineStyle());
    setFarEdge(this.lowSpec, true);
    style.setColor(color);
    style.setWidth(widthPx);
  }

  private clearEnemyOutlines() {
    for (const o of this.outlines.values()) o.dispose();
    this.outlines.clear();
  }

  // Attach / show / hide / prune outline hulls to match this frame's enemies:
  // FFA/Duel = every other combatant; TDM = the other team. Hidden while the
  // body is dying (the finisher looks mustn't be traced) or dead; the body's
  // own hides (first-person spectate, replays) apply through the scene graph.
  private syncEnemyOutlines() {
    const style = this.outlineStyle;
    if (!style) return;
    style.syncViewport(this.renderer);
    const frame = ++this.outlineFrame;
    const tdm = this.teamGame && this.localTeam != null;
    const star = this.killcam?.killerId;
    for (const rp of this.remotePlayers.values()) {
      this.markOutline(rp.body, !this.hub && !(tdm && rp.team === this.localTeam) && rp.deadTimer <= 0 && rp.id !== star, style, frame);
    }
    if (this.bots) {
      for (const b of this.bots.bots) {
        const friend = this.localTeam != null && b.getTeam() === this.localTeam;
        this.markOutline(b.body, !friend && b.state.alive && b.state.id !== star, style, frame);
      }
    }
    this.trainingRange?.outlined((body, show) => this.markOutline(body, show, style, frame));
    for (const [body, o] of this.outlines) {
      if (o.seen === frame) continue;
      o.dispose(); // the combatant left / was rebuilt
      this.outlines.delete(body);
    }
  }

  // Hide (for this frame) the plate of any enemy whose head, chest and knees are
  // all blocked from the camera. Teammates keep theirs. The ray test is
  // cached per combatant for LOS_RECHECK_MS so a full lobby stays cheap.
  private gateEnemyPlates() {
    const now = performance.now();
    const eye = this.camera.position;
    const tdm = this.teamGame && this.localTeam != null;
    const alive = new Set<object>();
    const seen = this.platesSeen;
    seen.length = 0;
    const gate = (key: object, plate: THREE.Sprite, pos: { x: number; y: number; z: number }, friend: boolean) => {
      alive.add(key);
      if (!plate.visible || !plate.parent?.visible) return;
      let c = this.plateLos.get(key);
      if (!c || now - c.at > LOS_RECHECK_MS) {
        c = { at: now + Math.random() * 30, seen: this.bodyInSight(eye, pos) };
        this.plateLos.set(key, c);
      }
      const wanted = friend || this.hub !== null || this.names === 'always' || (this.names === 'near' && Math.hypot(pos.x - eye.x, pos.y - eye.y, pos.z - eye.z) < NAMES_NEAR);
      if (c.seen && wanted) seen.push(plate);
      if ((c.seen && wanted) || friend) return;
      plate.visible = false;
      this.plateHidden.push(plate);
    };
    for (const rp of this.remotePlayers.values()) {
      gate(rp, rp.plate, rp.group.position, tdm && rp.team === this.localTeam);
    }
    if (this.bots) {
      for (const b of this.bots.bots) {
        gate(b, b.plate, b.state.pos, this.localTeam != null && b.getTeam() === this.localTeam);
      }
    }
    for (const k of this.plateLos.keys()) if (!alive.has(k)) this.plateLos.delete(k);
    // Of two names over each other only the nearer shows.
    const first = this.plateHidden.length;
    coveredNames(seen, this.camera, this.plateHidden);
    for (let i = first; i < this.plateHidden.length; i++) this.plateHidden[i].visible = false;
  }

  private bodyInSight(eye: THREE.Vector3, feet: { x: number; y: number; z: number }): boolean {
    for (const h of LOS_SAMPLE_HEIGHTS) {
      const dx = feet.x - eye.x;
      const dy = feet.y + h - eye.y;
      const dz = feet.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-3) return true;
      const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
      let blocked = false;
      for (const b of this.map.boxes) {
        const t = rayAabb(eye, dir, b);
        if (t !== null && t > 0.05 && t < dist - 0.1) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }
    return false;
  }

  private markOutline(body: Character | null, show: boolean, style: OutlineStyle, frame: number) {
    if (!body) return; // capsule fallback: no hull
    let o = this.outlines.get(body);
    if (!o) {
      if (!show) return; // attach lazily, only to bodies that need one
      o = new CharacterOutline(body, style);
      this.outlines.set(body, o);
    }
    o.seen = frame;
    o.setVisible(show);
  }

  // Equipped kill-effect cosmetic (the explosion that plays at YOUR frags).
  // Cosmetic-only; unknown IDs fall back to the default so a stale/forged value
  // can never break rendering.
  setKillEffect(id: string) {
    this.killEffectStyle = isKillEffectStyle(id) ? id : DEFAULT_KILL_EFFECT;
    this.net?.setLocalKillEffect(this.killEffectStyle);
  }

  // A stable per-bot finisher so solo play shows the whole range of death
  // animations (and what's worth unlocking) without any netcode.
  private botFinisher(botId: string): KillEffectStyle {
    const pool = KILL_EFFECTS.filter((k) => k.source.type !== 'admin');
    return pool[hashStr(botId) % pool.length].id;
  }

  // Equipped rail-beam color cosmetic — recolors the local player's beam, and is
  // echoed to the server so other players + spectators see it on this beam too.
  setRailColor(id: string) {
    const safe = isRailColor(id) ? id : DEFAULT_RAIL_COLOR;
    const c = railColorById(safe);
    this.weapon.setBeamColors(c.data.core, c.data.helix, c.mode);
    this.net?.setLocalRailColor(safe);
  }

  // Crosshair (a share-code string) — echoed so a spectator can render the same
  // reticle. Cosmetic-only on this client (the React HUD draws the local one).
  setCrosshairCode(code: string) {
    this.net?.setLocalCrosshair(typeof code === 'string' ? code : '');
  }

  // (Re)build the first-person railgun viewmodel with the equipped finish. Called
  // from the constructor and whenever the finish changes (Locker equip / a
  // spectator switching to a player whose gun skin differs).
  private buildViewmodel() {
    // Spectators show the WATCHED player's finish; normal play shows the local one.
    let finish = this.wantedFinish();
    let wantKey = gunModelKey(finish.model);
    const hadGun = !!this.viewmodelRail;
    // During a match a special gun is made ready beside the game, and you see the
    // standard gun in its colours until then. (Before it: at once, behind the
    // loading screen, so your own gun is there when you spawn.)
    if (wantKey && this.drawing && gunModelKey(this.viewmodelRail?.modelKey) !== wantKey && !this.vmSpares.has(wantKey)) {
      void this.readyViewmodel(finish);
      finish = { ...finish, model: undefined };
      wantKey = '';
    }
    if (this.viewmodelRail) {
      // Same gun model → recolour in place (geometry shared). A finish with a
      // different (custom) model swaps guns: the current one is parked as a
      // spare (reused on the way back — replays swap to the star's gun and back).
      if (gunModelKey(this.viewmodelRail.modelKey) === wantKey) {
        this.viewmodelRail.setFinish(finish);
        this.applyViewmodelV3(true);
        return;
      }
      if (this.viewmodel) this.postFx.viewmodel.camera.remove(this.viewmodel);
      this.stashViewmodel(this.viewmodelRail);
      this.viewmodelRail = null;
    }
    const spare = this.vmSpares.get(wantKey);
    if (spare) this.vmSpares.delete(wantKey);
    const vm = spare ?? buildRailgun(finish);
    if (spare) vm.setFinish(finish);
    this.viewmodelRail = vm;
    vm.setLowSpec(this.lowSpec);
    this.viewmodelMotion.setGun(vm.modelKey);
    this.hands?.setGun(vm.modelKey);
    // A brand-new build (not the first gun, which the match-load prewarm
    // covers) stays hidden until its programs compile off the frame.
    const token = ++this.vmWarmToken;
    this.vmWarming = false;
    if (!spare && hadGun) {
      this.vmWarming = true;
      void this.postFx
        .prewarm(vm.group, 'viewmodel')
        .catch(() => undefined)
        .then(() => {
          if (token === this.vmWarmToken) this.vmWarming = false;
        });
    }
    this.viewmodel = vm.group;
    this.viewmodel.scale.setScalar(VIEWMODEL_SCALE);
    this.viewmodelGlow = vm.glow;
    this.viewmodelMuzzle = vm.muzzleFlash;
    this.applyViewmodelTransform();
    // Drawn in the viewmodel layer (after the world, depth cleared) so the gun
    // never clips into walls; its camera mirrors the world camera every frame.
    this.postFx.viewmodel.camera.add(this.viewmodel);
    this.applyViewmodelV3(true);
  }

  private wantedFinish(): RailgunFinish {
    const id = this.viewmodelFinishOverride ?? this.localRailgunFinish;
    return railgunFinishById(isRailgunFinish(id) ? id : DEFAULT_RAILGUN_FINISH).data;
  }

  // Builds and compiles a special first-person gun a little per frame and parks it
  // with the spares, where buildViewmodel finds it.
  private async readyViewmodel(finish: RailgunFinish): Promise<void> {
    const key = gunModelKey(finish.model);
    if (this.vmPreparing.has(key)) return;
    this.vmPreparing.add(key);
    try {
      await prepareGun(key, 'high');
      if (this.disposed) return;
      const vm = buildRailgun(finish);
      vm.setLowSpec(this.lowSpec);
      const parts = distinctDrawables(vm.group);
      for (const o of parts) {
        await painted();
        if (!this.disposed) await this.postFx.prewarm(o, 'viewmodel').catch(() => undefined);
      }
      if (gunModelKey(this.wantedFinish().model) === key) await this.drawUnseen(parts);
      if (this.disposed) vm.dispose();
      else this.stashViewmodel(vm);
    } finally {
      this.vmPreparing.delete(key);
    }
    this.vmDue ||= gunModelKey(this.wantedFinish().model) === key;
  }

  // The driver finishes a program at its first draw, which can hold up a screen
  // frame: draw the parts once behind the camera, a frame each.
  private async drawUnseen(parts: THREE.Object3D[]): Promise<void> {
    for (const o of parts as THREE.Mesh[]) {
      if (this.disposed) return;
      const probe = new THREE.Mesh(o.geometry, o.material);
      probe.position.z = 5;
      probe.frustumCulled = false;
      this.postFx.viewmodel.camera.add(probe);
      await painted();
      probe.removeFromParent();
    }
  }

  // Never in the middle of a shot.
  private showReadyViewmodel() {
    if (!this.vmDue || (this.viewmodel?.visible && this.viewmodelRail && this.viewmodelRail.action.sinceFire < SHOT_BUSY)) return;
    this.vmDue = false;
    this.buildViewmodel();
    if (this.replayVmActive) this.dressReplayViewmodel();
  }

  // Park a detached viewmodel gun for reuse (at most VM_SPARES_MAX; the oldest
  // is freed). Its quality overlays are reset by whoever reuses it (applyFinishLook).
  private stashViewmodel(vm: RailgunModel) {
    const key = gunModelKey(vm.modelKey);
    this.vmSpares.get(key)?.dispose();
    this.vmSpares.delete(key);
    this.vmSpares.set(key, vm);
    while (this.vmSpares.size > VM_SPARES_MAX) {
      const [oldKey, old] = this.vmSpares.entries().next().value as [string, RailgunModel];
      old.dispose();
      this.vmSpares.delete(oldKey);
    }
  }

  // What your own robot wears, as the others see it. A guest without a name and
  // without a pick gets a fixed color from the server; it comes with the roster.
  private worn: { of: Loadout | undefined; dye: string; looks: Loadout } | null = null;
  private wornLooks(): Loadout | undefined {
    const dye = this.localLooks?.dye ? null : this.net?.localDye;
    if (!dye) return this.localLooks;
    if (this.worn?.of !== this.localLooks || this.worn?.dye !== dye) this.worn = { of: this.localLooks, dye, looks: { ...this.localLooks, dye: { d: dye } } };
    return this.worn!.looks;
  }

  // Economy v3: the resolved equipped Looks (drive the finish's sheen / festive /
  // strange counter here, and what the taunt body wears) + the equipped item
  // instance ids, which the server validates and turns into the Looks everyone
  // else sees. Legacy per-slot setters still run for un-migrated consumers.
  setLooks(
    looks: Loadout | undefined,
    uids?: Partial<Record<ItemSlot, string>>,
    strangeKills?: number | null,
  ) {
    this.localLooks = looks;
    this.strangeBase = typeof strangeKills === 'number' ? strangeKills : null;
    const tokens = looks || uids ? loadoutTokens(looks, uids) : undefined;
    const key = tokens ? tokens.join(',') : '';
    if (key !== this.localUidsKey) {
      this.localUidsKey = key;
      this.localTokens = tokens;
      this.net?.setLocalLoadout(tokens);
    }
    this.applyViewmodelV3(true);
  }

  // Push the finish Look + this life's streak + the Strange counter onto the
  // first-person gun. The setters are the VFX track's (optional until merged).
  private applyViewmodelV3(force = false) {
    const vm = this.viewmodelRail;
    if (!vm || this.viewmodelFinishOverride) return;
    const streak = this.medals.currentStreak;
    const frags = this.killsNow;
    const strange = this.strangeBase === null ? null : this.strangeBase + frags;
    if (force) {
      applyFinishLook(vm, this.localLooks?.finish, this.localLooks);
      this.vmStreakShown = -1;
      this.vmStrangeShown = -2;
    }
    if (streak !== this.vmStreakShown) {
      this.vmStreakShown = streak;
      asV3(vm).setStreak?.(streak);
    }
    const sk = strange ?? -1;
    if (sk !== this.vmStrangeShown) {
      this.vmStrangeShown = sk;
      asV3(vm).setStrangeKills?.(strange);
    }
  }

  // ── Weapon inspect ──────────────────────────────────────────────────────
  // Inspect key: swing the first-person railgun up and turn it to show the side
  // and top (viewmodel-motion.ts). Purely cosmetic and never a disadvantage:
  // firing, zooming, dying or taunting cancels it at once, and it won't start in
  // the first 0.2 s after a shot.
  setInspectListener(fn: ((active: boolean, strangeKills: number | null) => void) | null) {
    this.inspectListener = fn;
  }

  private currentStrangeKills(): number | null {
    if (this.strangeBase === null) return null;
    return this.strangeBase + this.killsNow;
  }

  // Your kills this match: the score, except on the hill.
  private get killsNow(): number {
    return this.netMode === 'hill' ? this.kills : this.net ? this.net.localFrags : this.playerFrags;
  }

  tryInspect(): boolean {
    if (this.spectator || !this.locked || this.matchOver || this.vote || this.killcam || this.replay) return false;
    if (this.chatOpen || this.taunt || this.shoulder.active || this.posing || this.hideViewmodel || this.viewmodelMotion.inspecting) return false;
    if (performance.now() - this.lastShotMs < 200) return false;
    if (this.wantZoom || !this.viewmodelMotion.inHand) return false;
    // On the move it is held low, off the crosshair.
    const moving = !this.player.onGround || Math.hypot(this.player.vel.x, this.player.vel.z) > 0.4;
    this.viewmodelMotion.startInspect(this.reducedEffects, this.handsLive, moving);
    return true;
  }

  // ── Taunts ──────────────────────────────────────────────────────────────
  // Taunt key: play your equipped emote in-match. The camera swings out to a
  // third-person orbit around your body (wall-clamped along the line from your
  // eyes, so it never shows anything you couldn't have seen from where you
  // stand), you can't fire, movement is locked for the clip, jump cancels.
  // Returns whether a taunt started. 3 s cooldown.
  tryTaunt(): boolean {
    if (this.spectator || !this.locked || this.matchOver || this.vote || this.killcam || this.replay) return false;
    if (this.chatOpen || this.taunt || this.inCountdown || this.posing) return false;
    if (!this.player.onGround) return false;
    const now = performance.now();
    if (now < this.tauntCooldownUntil) return false;
    if (!this.botModel) return false; // the combatant model isn't loaded yet
    const look = this.localLooks?.emote ?? { d: this.localEmote };
    return this.startTaunt(emoteKindOfLook(look), look, now);
  }

  private startTaunt(kind: AnyEmoteKind, look: Look | undefined, now: number): boolean {
    if (!this.botModel) return false;
    this.viewmodelMotion.cancelInspect(true);
    const body = this.ownBody(this.botModel);
    // Dress the body in what you have equipped (Looks when the hub provides them).
    const p = this.player.pos;
    body.apply(this.localSnapshot(), 0);
    body.group.position.set(p.x, p.y, p.z);
    const dur = emoteClip(kind).duration;
    body.setStreak(this.medals.currentStreak);
    body.playTaunt(kind, look, dur);
    this.tauntCooldownUntil = now + TAUNT_COOLDOWN_MS;
    this.taunt = { kind, look, t: 0, dur, blend: 0, orbit: 0, dist: 0, yaw: this.player.yaw, cancelled: false };
    this.net?.sendTaunt();
    this.recorder.logTaunt('you', look);
    return true;
  }

  private ownBody(model: BotModel): RemotePlayer {
    let body = this.tauntBody;
    if (!body) {
      body = new RemotePlayer('local-taunt', this.playerName, this.scene, model);
      body.hidePlate();
      body.setLocalShown(false);
      this.tauntBody = body;
    }
    const called = this.net?.localName || this.playerName;
    if (body.name !== called) body.setName(called);
    body.team = this.localTeam;
    if (!this.hub) this.applyRemoteColor(body);
    return body;
  }

  // ── Third person, only in the Plaza ─────────────────────────────────────
  setHub(plan: HubPlan | null) {
    this.hub = plan;
    this.residents?.dispose();
    this.residents = plan ? new Residents(this.scene, plan.residents) : null;
    this.facing.clear();
    this.pair.reset();
    this.seatView.reset();
    this.carView.reset();
    this.seatNear = this.spotNear = null;
    if (plan) return;
    this.shoulder.reset();
    this.shutCorner();
  }
  // Between which two points of the picture (0..1) things fly over when a trade is done.
  tradeSpots() {
    return this.pair.spots(this.map.boxes, this.camera.aspect);
  }

  // The connection has let us in: the two stores of the Plaza hang on it from now on.
  private enterHub(joined: HubJoined, plan: HubPlan | undefined) {
    this.leaveHub();
    if (!this.hub || plan) this.setHub(plan ?? { residents: [] });
    hubHere.enter(joined);
    const { net } = this;
    if (!net) return;
    this.unhub.push(hubTalk.plug((m) => net.sendHub(m), () => net.estimatedServerNow()), hubTalk.on(this.onTrade), casinoTable.plug((m) => net.sendHub(m)), hubCorner.plug((m) => net.sendHub(m), net.clientId ?? ''), hubCorner.on(this.onCorner));
    this.unhub.push(hubBattle.plug((m) => net.sendHub(m), () => net.estimatedServerNow()), hubBattle.on(this.onBattle));
    this.unhub.push(hubCars.plug((m) => net.sendHub(m), net.clientId ?? ''), hubCars.watch(this.onCars), hubCars.on(this.onCar));
    this.audio.prepare('cars');
    hubTalk.hear({ type: 'hub-requests', from: joined.requests });
  }
  private hearHub(m: HubServerMessage) {
    if ((!hubTalk.hear(m) && !hubBattle.hear(m) && !hubCorner.hear(m) && !hubCars.hear(m)) || m.type === 'hub-corner') hubHere.hear(m); // (the list says who sits there)
    if (m.type !== 'hub-out') return;
    this.leaveHub();
    this.freeMouse();
    this.onNetEvent({ type: 'hub-out', why: m.why });
  }
  private leaveHub() {
    this.carView.on = false;
    for (const f of this.unhub.splice(0)) f();
    guide.to(null);
    hubHere.leave();
    this.pair.over();
    this.endBattles();
    this.endSales();
    this.seatView.on = false;
    this.sitters.reset();
  }
  private readonly onTrade = (e: TalkEvent) => {
    const { pair } = this;
    if (e.kind === 'open') this.faceEachOther(hubTalk.now.trade!.with.id);
    else if (e.kind === 'end') {
      if (e.end.why === 'done') pair.shake(this.map.boxes);
      else pair.over();
      this.requestLock(); // (let go by us, so the browser gives it back without a click)
    } else return;
    this.emitHud();
  };
  private faceEachOther(id: string) {
    this.carView.reset();
    hubCars.open(null);
    this.abortTaunt();
    this.viewmodelMotion.cancelInspect(true);
    this.input.free();
    // Asked at their car, they may be at the other end of the lot: nobody turns to anybody.
    const them = this.net?.remotes.get(id), { pos } = this.player;
    if (them && Math.hypot(them.pos.x - pos.x, them.pos.y - pos.y, them.pos.z - pos.z) > HUB_ASK.reach + HUB_ASK.slack + 1) return;
    if (this.botModel) this.ownBody(this.botModel);
    this.pair.begin(id, this.player.yaw, them?.yaw ?? 0);
  }
  private readonly onBattle = (e: BattleEvent) => {
    const { terms } = hubBattle.now;
    if (e.kind === 'open' && terms) {
      this.faceEachOther(terms.with.id);
      this.bringShows();
    } else if (e.kind === 'end' || e.kind === 'over') {
      this.pair.over();
      this.requestLock();
    } else if (e.kind !== 'show') return;
    this.emitHud();
  };
  // The case battles in the lot, after everybody is where they are drawn.
  private updateBattles(clock: number) {
    this.sale?.update(this.frameDt);
    const { pair, shows } = this;
    const { seen, fight } = hubBattle.now;
    if (!shows && seen.size) this.bringShows();
    if (!shows || shows === 'coming') return;
    if (fight && pair.fighting) {
      const [n, t, won] = [fight.rounds.length, hubBattle.time(), fight.won];
      const pose = (you: boolean) => poseOf(fight.startAt, n, t, won === 'both' ? won : (won === 'you') === you ? 'me' : 'them');
      pair.call(pose(true), pose(false), beatAt(fight.startAt, n, t).called ? (won === 'they' ? 'lost' : 'won') : null);
    }
    shows.update(this.frameDt, clock, seen, fight, hubBattle.time());
  }
  // … for our robots who gather there: around where the two are drawn.
  private showsHere(clock: number) {
    return showsNow(clock).map((s) => ({ ...s, at: this.grounds.of(hubBattle.now.seen.get(s.id)!, this.map.boxes)?.mid ?? s.at }));
  }
  private bringShows() {
    if (this.shows) return;
    this.shows = 'coming';
    this.audio.prepare('case');
    void import('./hub/battle-show').then(({ BattleShows }) => {
      if (this.shows !== 'coming') return;
      this.shows = new BattleShows({
        scene: this.scene, camera: this.camera, renderer: this.renderer, low: this.lowSpec, calm: () => this.reducedEffects,
        feet: this.feetOf,
        ground: (b) => this.grounds.of(b, this.map.boxes),
        look: this.ownLook,
        sound: (name, at, tier) => this.audio.playAt(name, at.x, at.y, at.z, 1, tier),
        warm: (o) => void this.postFx.prewarm(o, 'world', () => !this.disposed).catch(() => undefined),
      });
    }, () => { this.shows = null; });
  }
  private readonly feetOf = (id: string): Vec3 | null => {
    const { pair } = this;
    return pair.active && id === pair.id ? pair.them : id === this.net?.clientId ? (pair.active ? pair.me : this.player.pos) : this.remotePlayers.get(id)?.group.position ?? null;
  };
  private readonly ownLook = () => ({ color: skinColorFor(this.playerName), body: bodyOfLooks(this.localLooks), items: this.localLooks ?? {} });
  // The cars people sell from: heard by everybody near, and what is sold there is seen, too.
  private readonly onCar = (e: CarsEvent) => {
    if (e.kind === 'no') return;
    const spot = this.map.hub?.stalls[e.kind === 'sold' ? e.sold.place : e.car.place];
    if (!spot) return;
    if (e.kind !== 'sold') {
      const { car } = e, play = (name: 'carIn' | 'carOff' | 'carHonk') => this.audio.playAt(name, spot.x, 1, spot.z, 1, carNo(carOf(car)));
      play(e.kind === 'parked' ? 'carIn' : 'carOff');
      if (e.kind === 'parked') setTimeout(() => { if (hubCars.now.cars.get(car.place)?.at === car.at) play('carHonk'); }, HUB_CARS.inMs); // it stands
      return;
    }
    const { sold } = e;
    this.audio.playAt('carSold', spot.x, 1, spot.z);
    const seller = hubCars.now.cars.get(sold.place)?.who ?? (sold.got ? this.net?.clientId : null) ?? null;
    const load = (this.sales ??= import('./hub/sold').then(({ SoldShow }) => new SoldShow({
      scene: this.scene, camera: this.camera, low: this.lowSpec, calm: () => this.reducedEffects,
      feet: this.feetOf, look: this.ownLook, name: (id) => (id === this.net?.clientId ? this.playerName : this.remotePlayers.get(id)?.name) || 'Name',
    }), () => null));
    void load.then((show) => {
      if (this.sales !== load) return void show?.dispose(); // you have left
      this.sale = show;
      show?.sold(sold, spot, seller);
    });
  };
  private endSales() {
    this.sale?.dispose();
    this.sale = this.sales = null;
  }
  private endBattles() {
    if (this.shows && this.shows !== 'coming') this.shows.dispose();
    this.shows = null;
    this.stands.clear();
    this.grounds.clear();
    this.fighters.clear();
  }
  // Where they really are; the two are drawn from it.
  private stepPair(dt: number) {
    const { pair, player: p } = this;
    if (!pair.active) return;
    const { fight, seen } = hubBattle.now;
    const mine = fight && !pair.fighting && seen.get(fight.battle);
    if (mine) pair.fight(this.grounds.of(mine, this.map.boxes), mine.a.id === this.net?.clientId);
    const o = this.net?.remotes.get(pair.id);
    if (!o) {
      if (!pair.fighting) pair.over(); // (a battle goes on without them)
      if (!pair.view.active) return pair.reset();
    }
    pair.step(p.pos, o?.pos ?? null, dt, this.map.boxes);
    if (!pair.active) {
      this.bodyYaw = p.yaw;
      this.tauntBody?.setPose(null);
      if (!this.shoulder.active) this.tauntBody?.setLocalShown(false);
    }
  }
  // ── At the machines (hub/corner.ts) ──
  // Your own body stands or sits in a picture from beside you.
  private get posing(): boolean {
    return this.pair.active || this.seatView.active || this.carView.active;
  }
  // The window at a car opens and closes: the mouse is for it, and you stand still.
  private readonly onCars = () => {
    const { carView: view } = this;
    const place = hubCars.now.look?.place;
    const spot = place === undefined ? undefined : this.map.hub?.stalls[place];
    if (view.on === !!spot) return;
    if (spot) {
      this.abortTaunt();
      this.viewmodelMotion.cancelInspect(true);
      view.start(spot);
      this.input.free();
    } else {
      view.on = false;
      this.requestLock(); // (let go by us, so the browser gives it back without a click)
    }
    this.emitHud();
  };
  private carPicture() {
    const { camera: c, player: p, carView: view } = this;
    const shot = view.place({ at: { x: c.position.x, y: c.position.y, z: c.position.z }, yaw: p.yaw, pitch: p.pitch, fov: this.baseFov }, this.map.boxes, c.aspect, this.frameDt, this.reducedEffects);
    c.position.set(shot.at.x, shot.at.y, shot.at.z);
    c.rotation.set(shot.pitch, shot.yaw, 0, 'YXZ');
    c.fov = shot.fov;
    c.updateProjectionMatrix();
    if (!view.active) return;
    this.tauntBody?.setFirstPersonHidden(true); // you stand where one looks from
    for (const rp of this.remotePlayers.values()) if (view.covers(rp.group.position)) rp.setFirstPersonHidden(true);
  }
  private get seats(): readonly HubSeat[] {
    return this.map.hub?.seats ?? [];
  }
  private seatNow(n: number | null): HubHud['seat'] {
    const seat = n === null ? undefined : this.seats[n];
    return seat ? { n: n!, game: seat.game } : null;
  }
  private readonly onCorner = (e: CornerEvent) => {
    const { player: p, camera: c } = this;
    if (e.kind === 'win') { // (your own too: you see yourself sit there)
      this.sitters.of(e.win.who)?.won(e.win.what);
      if (!e.yours && this.seats[e.win.seat]) this.corner?.ears?.won(e.win.what, this.seats[e.win.seat]);
      return void this.corner?.fx?.won(e.win.seat, e.win.what, e.yours ? undefined : e.win.coins, this.reducedEffects);
    }
    if (e.kind === 'no') return;
    const seat = this.seats[e.seat];
    if (e.kind === 'up') {
      casinoTable.sit(null);
      this.seatView.on = false;
      if (seat) this.requestLock(); // (let go by us, so the browser gives it back without a click)
    } else if (!seat) return hubCorner.stand(); // the hall is shut for you
    else {
      casinoTable.sit(seat.game as GameId);
      this.abortTaunt();
      this.viewmodelMotion.cancelInspect(true);
      if (this.botModel) this.ownBody(this.botModel);
      this.satFrom = { ...p.pos, yaw: p.yaw };
      this.seatView.start(seat, { at: { x: c.position.x, y: c.position.y, z: c.position.z }, yaw: p.yaw, pitch: p.pitch, fov: c.fov }, this.map.boxes);
      p.pos = { x: seat.x, y: seat.y, z: seat.z };
      this.simPrevPos = { ...p.pos };
      p.vel = { x: 0, y: 0, z: 0 };
      p.yaw = seat.yaw;
      p.pitch = 0;
      this.input.free();
    }
    this.emitHud();
  };
  private stepSeats(dt: number) {
    if (!this.hub) return;
    const { player: p, net } = this;
    this.sitters.step(hubCorner.now, this.seats, (id) => (id === net?.clientId ? this.satFrom : whereIs(net?.remotes.get(id))), dt);
    // Open or shut: the server says it, and so does your setting.
    const world = this.worldFor;
    if (!world?.hub?.casino) return;
    if (this.corner?.of !== world) {
      this.shutCorner();
      const mine: Corner = { of: world, fx: null, ears: null };
      this.corner = mine;
      const { hub } = world, { casino } = hub;
      void import('./hub/corner-fx').then((m) => {
        if (this.corner !== mine || this.disposed || !casino) return;
        mine.fx = new m.CornerFx(hub, casino, this.lowSpec);
        this.scene.add(mine.fx.group);
      }, () => {}); // (one can still sit there)
      void import('./hub/corner-ears').then((m) => { if (this.corner === mine && !this.disposed) mine.ears = m.cornerEars; }, () => {});
    }
    const on = this.gamesCorner;
    hubCorner.show(on);
    const open = on && (!net || hubCorner.now.open);
    if (open === this.cornerOpen) return;
    this.cornerOpen = open;
    this.map = open ? world : closeCasino(world);
    sceneryOf(this.mapMesh)?.setCasino(open);
    if (open) return;
    hubCorner.stand();
    this.seatView.on = false;
    const out = outOf(world.hub.casino, p.pos, this.map.boxes);
    if (!out) return;
    p.pos = out;
    this.simPrevPos = { ...out };
  }
  private shutCorner() {
    this.corner?.fx?.dispose();
    this.corner?.ears?.step(null);
    this.corner = null;
  }
  setGamesCorner(on: boolean) {
    this.gamesCorner = on;
  }
  setPartingShots(on: boolean) {
    this.partingShots = on;
  }
  // You at the machine. As in a trade, the camera is where it would be without that.
  private seatPicture() {
    const { camera: c, player: p, tauntBody: body, frameDt: dt, seatView: view } = this;
    const shot = view.place({ at: { x: c.position.x, y: c.position.y, z: c.position.z }, yaw: p.yaw, pitch: p.pitch, fov: this.baseFov }, this.map.boxes, dt, this.reducedEffects);
    c.position.set(shot.at.x, shot.at.y, shot.at.z);
    c.rotation.set(shot.pitch, shot.yaw, 0, 'YXZ');
    c.fov = shot.fov;
    c.updateProjectionMatrix();
    if (body) {
      const s = this.localSnapshot();
      const me = this.sitters.of(this.net?.clientId ?? null);
      if (me) [s.pos, s.yaw] = [{ ...me.pos }, me.yaw];
      body.floor = null;
      body.setPose(me ? me.pose : null, 3);
      body.apply(s, dt);
      body.hidePlate();
      body.setFirstPersonHidden(Math.hypot(shot.at.x - p.pos.x, Math.max(0, shot.at.y - p.pos.y - 1.8), shot.at.z - p.pos.z) < 0.6);
    }
    if (!view.active) { // up again
      this.bodyYaw = p.yaw;
      body?.setPose(null);
      if (!this.shoulder.active) body?.setLocalShown(false);
    }
    for (const rp of this.remotePlayers.values()) if (view.covers(rp.group.position)) rp.setFirstPersonHidden(true);
  }
  // From the side, both of them. The camera is where it would be without a trade.
  private pairPicture() {
    const { pair, camera: c, tauntBody: body, frameDt: dt } = this;
    const from = { at: { x: c.position.x, y: c.position.y, z: c.position.z }, yaw: this.player.yaw, pitch: this.player.pitch, fov: this.baseFov };
    const shot = pair.place(from, this.map.boxes, c.aspect, dt, this.reducedEffects);
    c.position.set(shot.at.x, shot.at.y, shot.at.z);
    c.rotation.set(shot.pitch, shot.yaw, 0, 'YXZ');
    const { fight } = hubBattle.now;
    c.fov = shot.fov * (fight && pair.fighting && !this.reducedEffects ? pushAt(beatAt(fight.startAt, fight.rounds.length, hubBattle.time())) : 1);
    c.updateProjectionMatrix();
    if (body) {
      const s = this.localSnapshot();
      s.pos = { ...pair.me };
      s.yaw = pair.myYaw;
      body.floor = null;
      body.setPose(pair.pose, 7);
      body.apply(s, dt);
      body.hidePlate(pair.view.out < 0.5 || this.behindCards(pair.id));
      const off = Math.hypot(shot.at.x - pair.me.x, Math.max(0, shot.at.y - pair.me.y - 1.8), shot.at.z - pair.me.z);
      body.setFirstPersonHidden(off < 0.6);
    }
    if (pair.view.out > 0.6) for (const [id, rp] of this.remotePlayers) if (id !== pair.id && this.inTheirWay(rp.group.position)) rp.setFirstPersonHidden(true);
  }
  private readonly inTheirWay = (feet: Vec3): boolean => {
    if (this.seatView.active) return this.seatView.covers(feet);
    if (this.carView.active) return this.carView.covers(feet);
    const { view, me, them } = this.pair;
    return view.out > 0.6 && view.shot !== null && inTheWay(feet, view.shot, me, them);
  };

  // Once a frame, after the camera is placed: our own robots there, and who you are looking at.
  private updateHub() {
    const { residents, player: p } = this;
    if (!residents) return;
    const people: Person[] = [];
    for (const [id, rp] of this.remotePlayers) if (rp.group.visible) people.push({ id, name: rp.name, bot: false, pos: rp.group.position });
    const clock = this.net ? this.net.estimatedServerNow() : Date.now();
    if (p.yaw !== this.lookedAt && hubHere.now.joined) hubTalk.awake();
    this.lookedAt = p.yaw;
    residents.update(this.frameDt, clock / 1000, performance.now() / 1000, this.camera, [...people.map((o) => o.pos), this.pair.active ? this.pair.me : p.pos], this.map.boxes, this.lowSpec ? [] : this.showsHere(clock), this.posing ? this.inTheirWay : undefined);
    people.push(...residents.people);
    if (this.posing) this.facing.clear();
    else this.facing.update(p.pos, this.camera.position, p.yaw, p.pitch, people, this.map.boxes, this.frameDt);
    const free = !this.posing && this.net !== null && this.locked && (this.facing.at?.bot ?? true); // somebody you look at comes first
    this.seatNear = free && this.cornerOpen ? seatBefore(p.pos, p.yaw, this.seats, hubCorner.now.seats, this.map.boxes, this.seatNear) : null;
    this.spotNear = BOOTHS && free && hubHere.now.joined ? spotBefore(p.pos, p.yaw, this.map.hub?.stalls ?? [], this.spotNear) : null;
    // (The camera's matrices are this frame's: the residents were just looked for with them.)
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const both = this.pair.active && this.pair.view.out > 0.8 ? this.pair : null;
    guide.step(people.find((o) => o.id === guide.id)?.pos ?? null, p.pos, p.yaw, this.pair.active);
    this.signs.place('near', this.facing.at?.pos ?? null, 1.75, this.camera, w, h);
    const over = both?.fighting ? OVER_ALL : 2.42; // what is said, or the sum over the things that are theirs
    this.signs.place('you', both && both.me, over, this.camera, w, h);
    this.signs.place('they', both && both.them, over, this.camera, w, h);
    const cases = both?.fighting ? both.cases : null;
    this.signs.place('youCase', cases && cases[0], 0.78, this.camera, w, h);
    this.signs.place('theyCase', cases && cases[1], 0.78, this.camera, w, h);
    this.updateBattles(clock);
    this.corner?.fx?.update(this.frameDt, hubCorner.now, this.cornerOpen === true, this.camera.position, this.reducedEffects, hubHere.now.board);
    this.corner?.ears?.step({ pos: this.camera.position, yaw: p.yaw }, this.cornerOpen ? this.map.hub?.casino : undefined, this.seats, hubCorner.now.seats.keys());
    const seat = this.seatNear === null ? null : this.seats[this.seatNear];
    this.signs.place('seat', seat && (seat.screen ? { x: seat.screen.x, y: seat.screen.y - 0.62, z: seat.screen.z } : { x: seat.x - Math.sin(seat.yaw) * 0.9, y: seat.y + 1.05, z: seat.z - Math.cos(seat.yaw) * 0.9 }), 0, this.camera, w, h);
    this.lightScreen();
  }

  // The big screen: its film, and the shadows of everybody in the light. Yours too while you look
  // out of its eyes, so then your body stands there unseen.
  private lightScreen() {
    const scenery = sceneryOf(this.mapMesh);
    if (!scenery) return;
    const p = this.player;
    const seen = this.shoulder.active || this.taunt !== null || this.posing;
    const lit = !seen && this.botModel !== null && scenery.lights(p.pos.x, p.pos.y, p.pos.z);
    if (lit) {
      const body = this.ownBody(this.botModel!);
      body.apply(this.localSnapshot(), this.frameDt);
      body.setLocalShown(false);
    }
    const bodies: Character[] = [];
    for (const rp of this.remotePlayers.values()) if (rp.body) bodies.push(rp.body);
    const own = (seen || lit) && this.tauntBody?.body || null; // else it stands where it was last seen
    if (own) bodies.push(own);
    scenery.setCalm(this.reducedEffects);
    scenery.park(hubCars.now.cars, hubHere.now.stalls, hubTalk.now.people, this.net?.estimatedServerNow() ?? 0);
    scenery.update(this.frameDt, bodies, this.renderer, own);
  }

  switchView(): boolean {
    if (!this.hub || !this.locked || this.chatOpen || this.taunt || this.killcam || this.spectator || !this.botModel || this.posing) return false;
    this.shoulder.on = !this.shoulder.on;
    if (this.shoulder.on) {
      this.viewmodelMotion.cancelInspect(true);
      const body = this.ownBody(this.botModel);
      this.bodyYaw = this.player.yaw;
      body.apply(this.localSnapshot(), 0);
      body.setLocalShown(false); // its steps begin here
      this.bodySteps = body.footfalls;
    }
    return true;
  }

  // The camera over the shoulder instead of in the eyes, and your own robot where you are.
  // `x, y, z`: the feet as drawn; `lag`: how far the view is still behind them on a step.
  private overShoulder(x: number, y: number, z: number, lag: number) {
    const { player: p, shoulder, frameDt: dt, taunt } = this;
    const body = this.tauntBody;
    if (!body) return shoulder.reset();
    const tall = Math.tan((this.camera.fov * Math.PI) / 360);
    shoulder.place({ x, y: y + EYE_HEIGHT, z }, p.vel, p.yaw, p.pitch, dt, this.map.boxes, taunt !== null && !taunt.cancelled, this.reducedEffects, { tall, wide: tall * this.camera.aspect });
    const { at } = shoulder;
    this.camera.position.set(at.x, at.y, at.z);
    if (this.posing) return; // drawn there (pairPicture, seatPicture)
    // During a taunt it stays as it stood; then it turns to where you look again.
    let off = p.yaw - (taunt ? taunt.yaw : this.bodyYaw);
    off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
    this.bodyYaw = p.yaw - (taunt && !taunt.cancelled ? off : Math.abs(off) < 0.02 ? 0 : off * Math.exp(-14 * dt));
    const s = this.localSnapshot();
    s.pos = { x, y: y + lag, z };
    s.yaw = this.bodyYaw;
    s.pitch = taunt ? 0 : p.pitch;
    body.setFirstPersonHidden(!shoulder.seen);
    body.setStreak(this.medals.currentStreak);
    body.floor = p.floor;
    body.apply(s, dt);
    if (body.footfalls > this.bodySteps && p.onGround && p.dashTimer <= 0) this.audio.localMove('step', this.walkSpeed());
    this.bodySteps = body.footfalls;
    if (taunt && ((taunt.t += dt) >= taunt.dur || taunt.cancelled)) {
      this.taunt = null;
      body.endTaunt();
    }
    if (!shoulder.active) body.setLocalShown(false);
  }

  // The local player as a RemotePlayer snapshot (cosmetics only) so the taunt
  // body resolves its look exactly like everyone else's view of you.
  private localSnapshot() {
    const p = this.player.pos;
    return {
      id: 'local-taunt',
      name: this.playerName,
      pos: { x: p.x, y: p.y, z: p.z },
      yaw: this.player.yaw,
      pitch: 0,
      frags: 0,
      deaths: 0,
      invulnMs: 0,
      team: this.localTeam,
      hat: this.localHat,
      unusual: this.localUnusual,
      emote: this.localEmote,
      nameColor: this.localNameColor,
      spawnEffect: this.localSpawnEffect,
      title: this.localTitle,
      railColor: this.net?.localRailColor ?? 'rail.cyan',
      railgunFinish: this.localRailgunFinish,
      crosshair: '',
      looks: this.wornLooks(),
      ping: 0,
      admin: false,
      verified: false,
      receivedAt: 0,
    };
  }

  // Jump out of a taunt: movement is yours again this tick; the camera glides home.
  private cancelTaunt() {
    if (this.taunt) this.taunt.cancelled = true;
  }

  private abortTaunt() {
    if (!this.taunt) return;
    this.taunt = null;
    this.tauntBody?.endTaunt();
    this.tauntBody?.setLocalShown(false);
  }

  // Third-person orbit for the taunt, blended over the first-person camera that
  // render() just set. (ex,ey,ez) is the eye; dt is the real frame time.
  private applyTauntCamera(ex: number, ey: number, ez: number) {
    const T = this.taunt;
    if (!T) return;
    const dt = this.frameDt;
    T.t += dt;
    const leaving = T.cancelled || T.t >= T.dur - TAUNT_OUT_SEC;
    // Ranked / Duel: the emote still plays for everyone else, but YOUR camera never
    // leaves first person.
    const camOff = this.ranked || (this.net ? this.netMode : this.botMode) === 'duel';
    T.blend += ((leaving || camOff ? 0 : 1) - T.blend) * (1 - Math.exp(-(leaving ? 12 : 6) * dt));
    T.orbit += dt * TAUNT_ORBIT_SPEED * Math.min(1, T.t / 0.6);
    const s = T.blend * T.blend * (3 - 2 * T.blend);
    // Orbit centre = body centre; start behind you, sweep round the side.
    const cx = ex;
    const cy = ey - EYE_HEIGHT + 1.0;
    const cz = ez;
    // Sweep behind → side → behind (never round to the front, which would look back
    // over what's behind you).
    const th = this.player.yaw + TAUNT_MAX_SWING * Math.sin(T.orbit);
    const dx = cx + Math.sin(th) * TAUNT_ORBIT_RADIUS - ex;
    const dy = cy + TAUNT_ORBIT_RISE - ey;
    const dz = cz + Math.cos(th) * TAUNT_ORBIT_RADIUS - ez;
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;
    // Line of sight from the EYE: never farther than the nearest wall along the
    // way (shrinks instantly, grows back smoothly — so it can't poke through).
    // Sphere sweep: each wall box is inflated by the margin and the eye→camera ray
    // tested against it, so the camera can't graze a corner or slip through a crack.
    // t === 0 means the eye is already inside the inflated box (hugging a wall):
    // the camera stays at the eye (allowed 0), never passes through.
    const d = { x: nx, y: ny, z: nz };
    const o = { x: ex, y: ey, z: ez };
    const M = TAUNT_WALL_MARGIN;
    let allowed = len;
    for (const b of this.map.boxes) {
      const t = rayAabb(o, d, {
        min: { x: b.min.x - M, y: b.min.y - M, z: b.min.z - M },
        max: { x: b.max.x + M, y: b.max.y + M, z: b.max.z + M },
      });
      if (t !== null && t < allowed) allowed = Math.max(0, t);
    }
    if (T.blend > 0.02) this.hideUnseenFromEye(ex, ey, ez);
    T.dist = allowed < T.dist ? allowed : T.dist + (allowed - T.dist) * (1 - Math.exp(-10 * dt));
    const reach = T.dist * s;
    const cam = this.camera;
    this.tmpQ1.copy(cam.quaternion); // the first-person view (set just before this call)
    this.tmpV3.set(ex + nx * reach, ey + ny * reach, ez + nz * reach);
    // Look at the body from the orbit point.
    this.tmpV3b.set(cx, cy + 0.35, cz);
    this.tmpM4.lookAt(this.tmpV3, this.tmpV3b, cam.up);
    this.tmpQ2.setFromRotationMatrix(this.tmpM4);
    cam.position.copy(this.tmpV3);
    cam.quaternion.slerpQuaternions(this.tmpQ1, this.tmpQ2, s);
    // Your body appears once the camera has pulled clear of it, and leaves as it returns.
    const body = this.tauntBody;
    if (body) {
      // Pinned against a wall the camera collapses to your eyes: don't draw the body over the lens.
      body.setLocalShown(s > 0.3 && reach > 0.7);
      const p = this.player.pos;
      body.driveLocal(p.x, p.y, p.z, this.player.yaw, dt);
    }
    if (T.t >= T.dur || (T.cancelled && T.blend < 0.02)) {
      this.taunt = null;
      body?.endTaunt();
      body?.setLocalShown(false);
    }
  }

  // ── Killcam ────────────────────────────────────────────────────────────────

  // One live shot (replay-chase.ts): out of your eyes, over to whoever got you, and with them
  // until you are back. The match goes on around it. In ranked it goes to the place and the pose
  // they fired from, and nobody's live body is drawn: it never tells where they are now.
  private openKillcam(killerId: string, killerName: string, killerCard?: CardPayload, hit?: Vec3) {
    padNow.hands?.feel('hurt');
    const deathPos = { ...this.player.pos };
    if (!this.recorder.profiles.has(killerId)) this.sampleReplayFrame(); // (dressed from their profile)
    this.recorder.setCard(killerId, killerCard);
    const killer = starOf(this.recorder, killerId, killerName);
    const side = this.teamColorHex(this.teamOf(killerId));
    if (side) killer.color = side;
    const screen = this.reducedEffects || !this.partingShots ? 'red' : partingOf(this.recorder.profiles.get(killerId)?.looks);
    this.killcam = { killerId, killer, screen, low: this.lowSpec, deathPos, remaining: KILLCAM_DURATION_SEC, total: KILLCAM_DURATION_SEC };
    wantCard(killer.card, killer.color, this.lowSpec);
    const eyeOf = (p: Vec3) => ({ x: p.x, y: p.y + EYE_HEIGHT, z: p.z });
    const live = this.quarry(killerId);
    const fired = this.bots && live ? eyeOf(live.feet) : (this.recorder.lastShotBy(killerId)?.origin ?? (live && eyeOf(live.feet)));
    const { yaw, pitch } = this.player;
    const eye = eyeOf(this.seenEyeOk ? this.seenEye : deathPos);
    const cam = new KillerCam(this.map.boxes, { eye, yaw, pitch, fov: this.camera.fov, from: fired, hit: eyeOf(hit ?? deathPos) }, this.reducedEffects);
    this.dying = { cam, sec: -1, you: this.reducedEffects ? null : this.borrowReplayBody('you'), burst: 0, yaw, pitch, standIn: null, pose: null, clock: killcamClock() };
    this.dying.you?.setPlateSuppressed(true);
    this.dying.you?.setTeamColor(this.teamColorHex(this.localTeam));
    if (fired && (this.ranked || !live)) {
      const feet = fired.y - EYE_HEIGHT;
      this.dying.standIn = this.borrowReplayBody(killerId);
      this.dying.standIn?.setPlateSuppressed(true);
      this.dying.standIn?.setTeamColor(side);
      this.dying.standIn?.setStreak(this.recorder.streakOf(killerId));
      this.dying.pose = {
        x: fired.x, y: floorBelow(this.map.boxes, fired.x, feet + 0.1, fired.z) ?? feet, z: fired.z,
        yaw: Math.atan2(fired.x - eye.x, fired.z - eye.z), pitch: Math.atan2(eye.y - fired.y, Math.hypot(eye.x - fired.x, eye.z - fired.z)), visible: true,
      };
    }
    this.starInKillcam(killerId, true);
  }

  private swallower(): Swallow {
    return (this.swallow ??= new Swallow(this.scene));
  }

  // What the others put on your screen is there before they do.
  private readyPartings() {
    if (this.reducedEffects || !this.partingShots) return;
    for (const [id, { looks }] of this.recorder.profiles) {
      const kind = id === 'you' ? 'red' : partingOf(looks);
      if (kind === 'red' || this.partingsHere.has(kind)) continue;
      this.partingsHere.add(kind);
      void readyParting(kind);
      if (kind === 'swallowed' && !this.lowSpec) void this.postFx.prewarm(this.swallower().group, 'world', () => !this.disposed).catch(() => undefined);
    }
  }

  // Whoever the killcam follows, now.
  private quarry(id: string): Quarry | null {
    const bot = this.bots?.bots.find((b) => b.state.id === id);
    if (bot) return { feet: bot.group.position, yaw: bot.getFacing() + Math.PI, alive: bot.state.alive, taunting: bot.isTaunting };
    const rp = this.remotePlayers.get(id);
    if (!rp) return null;
    return { feet: rp.group.position, yaw: this.net?.remotes.get(id)?.yaw ?? 0, alive: rp.deadTimer <= 0, taunting: rp.isTaunting };
  }

  private teamOf(id: string): number | null {
    return this.bots?.bots.find((b) => b.state.id === id)?.getTeam() ?? this.remotePlayers.get(id)?.team ?? null;
  }

  // Up close they wear their own colours (or their team's), and the page has their name.
  private starInKillcam(id: string, on: boolean) {
    const bot = this.bots?.bots.find((b) => b.state.id === id);
    bot?.setPlateSuppressed(on);
    bot?.setHighlight(on ? null : this.enemyColor);
    const rp = this.remotePlayers.get(id);
    rp?.setPlateSuppressed(on);
    if (rp && on) rp.setHighlight(null);
    else if (rp) this.applyRemoteColor(rp);
  }

  // One frame of it, before the picture is drawn.
  private runKillcam(dt: number) {
    const k = this.killcam;
    const d = this.dying;
    if (!k || !d) return;
    const step = d.sec < 0 ? 0 : dt; // (the first picture is the moment itself)
    const before = d.sec;
    d.sec += d.sec < 0 ? 1 : dt;
    if (before < 0) this.audio.parting(k.screen);
    if (before < HIT_SEC && d.sec >= HIT_SEC) this.audio.killcam('zoom', d.cam.there - HIT_SEC);
    if (d.standIn && d.pose) d.standIn.snap(d.pose, step);
    const them = d.pose ? { feet: d.pose, yaw: d.pose.yaw, alive: true, taunting: false } : this.quarry(k.killerId);
    d.cam.update(step, them);
    const { at, yaw, pitch, roll, fov } = d.cam;
    this.camera.position.set(at.x, at.y, at.z);
    const blow = partingBlow(k.screen, d.sec);
    this.camera.rotation.set(pitch + 0.02 * blow, yaw + aside(fov, this.camera.aspect, d.cam.closeness), roll + 0.03 * blow, 'YXZ');
    this.setLens(fov);
    this.fallApart(d, k, step);
    // The colours go out of the world and come back on the way; your robot and its pieces keep
    // theirs. Once they are out it is darker as long as it flies: walls go by so fast that light
    // and dark ones would flicker. And a blink before you are back.
    const gone = this.lowSpec ? 0 : ramp01(d.sec / 0.16) * (1 - ramp01((d.sec - 0.4) / 0.4));
    const fly = ramp01((d.sec - Math.min(0.44, d.burst || 1) - 0.06) / 0.1) * (1 - ramp01((d.sec - d.cam.there + 0.15) / 0.2));
    this.grade.set(gone, fly, d.you?.group ?? null);
    if (k.screen === 'swallowed' && !k.low) this.swallower().set(d.sec);
    this.light(ramp01(k.remaining / 0.1));
  }

  // Your own robot stands where you were as soon as the camera is out of it, and bursts when it
  // is in the picture.
  private fallApart(d: Dying, { killerId, deathPos }: KillcamState, dt: number) {
    const { you } = d;
    const mid = this.tmpKillcam.set(deathPos.x, deathPos.y + 1.1, deathPos.z);
    const far = mid.distanceTo(this.camera.position);
    if (!d.burst) {
      this.camera.updateMatrixWorld();
      mid.project(this.camera);
      const seen = far > 0.8 && mid.z < 1 && Math.abs(mid.x) < 0.75 && Math.abs(mid.y) < 0.9;
      if (d.sec >= 0.3 && (seen || d.sec >= 0.5)) {
        d.burst = d.sec;
        this.audio.killcam('burst');
        const finisher = this.replayFinisher(killerId);
        if (you) you.replayFinisher = finisher;
        this.spawnKillEffect(new THREE.Vector3(deathPos.x, deathPos.y + 0.9, deathPos.z), false, finisher, killerId);
      }
    }
    if (!you) return;
    you.snap({ ...deathPos, yaw: d.yaw, pitch: d.pitch, visible: !d.burst }, dt);
    if (!d.burst && far < 0.8) you.group.visible = false;
  }

  private setLens(fov: number) {
    if (Math.abs(this.camera.fov - fov) < 1e-3) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private light(k: number) {
    const css = k > 0.995 ? '' : `brightness(${k.toFixed(2)})`;
    if (this.canvas.style.filter !== css) this.canvas.style.filter = css;
  }

  private closeKillcam() {
    if (!this.killcam) return;
    this.starInKillcam(this.killcam.killerId, false);
    this.killcam = null;
    this.grade.clear();
    this.swallow?.clear();
    for (const body of [this.dying?.you, this.dying?.standIn]) if (body) this.releaseReplayActor(body);
    this.dying = null;
    this.wakeSec = WAKE_SEC;
    this.audio.killcam('end');
    // Back at full view at once: the respawn never waits for a lens to ease out.
    this.shake = 0;
    this.setLens(this.baseFov);
  }

  // FAIRNESS: the taunt camera must never reveal anything the first-person eye
  // couldn't see. Any opponent with no clear line from the EYE to head, chest or
  // feet is hidden for this frame (restored right after the draw), so the orbit
  // can't scout around corners or through gaps.
  private hideUnseenFromEye(ex: number, ey: number, ez: number) {
    const check = (g: THREE.Object3D) => {
      if (!g.visible) return;
      const p = g.position;
      for (const dy of [0.25, 1.0, 1.7]) {
        const dx = p.x - ex;
        const dyy = p.y + dy - ey;
        const dz = p.z - ez;
        const dist = Math.hypot(dx, dyy, dz);
        if (dist < 1e-3) return;
        const dir = { x: dx / dist, y: dyy / dist, z: dz / dist };
        let blocked = false;
        for (const b of this.map.boxes) {
          const t = rayAabb({ x: ex, y: ey, z: ez }, dir, b);
          if (t !== null && t > 0 && t < dist - 0.05) { blocked = true; break; }
        }
        if (!blocked) return; // seen from the eye
      }
      g.visible = false;
      this.tauntHidden.push(g);
    };
    for (const rp of this.remotePlayers.values()) check(rp.group);
    if (this.bots) for (const b of this.bots.bots) check(b.group);
  }

  // Someone else taunted: play their emote clip on their body (+ aura).
  private handleNetTaunt(id: string, look: Look | undefined) {
    if (id === this.net?.clientId) return; // ours already plays locally
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    const l = look ?? this.net?.remotes.get(id)?.looks?.emote;
    const kind = emoteKindOfLook(l);
    rp.playTaunt(kind, l, emoteClip(kind).duration);
    this.recorder.logTaunt(id, l);
  }

  // Equipped railgun finish (gun skin) — recolors the local viewmodel and is
  // echoed so the 3rd-person gun on this player uses the same skin for others.
  setRailgunFinish(id: string) {
    const next = isRailgunFinish(id) ? id : DEFAULT_RAILGUN_FINISH;
    this.net?.setLocalRailgunFinish(next);
    if (next === this.localRailgunFinish) return;
    this.localRailgunFinish = next;
    if (!this.viewmodelFinishOverride) this.buildViewmodel();
  }

  // Equipped hat — worn on the local player's model (seen by others online + in
  // the killcam). Stored here; the net layer broadcasts it so remotes render it.
  setHat(id: string) {
    this.localHat = isHat(id) ? id : DEFAULT_HAT;
    this.net?.setLocalHat(this.localHat);
  }

  // Equipped unusual particle effect — broadcast so remotes render it on your hat.
  setUnusual(id: string) {
    this.localUnusual = isUnusual(id) ? id : DEFAULT_UNUSUAL;
    this.net?.setLocalUnusual(this.localUnusual);
  }

  // Equipped podium emote — broadcast so remotes show it on the results podium.
  setEmote(id: string) {
    this.localEmote = isEmote(id) ? id : DEFAULT_EMOTE;
    this.net?.setLocalEmote(this.localEmote);
  }

  // Equipped nameplate color — broadcast so other players see your tinted name.
  setNameColor(id: string) {
    this.localNameColor = isNameColor(id) ? id : DEFAULT_NAME_COLOR;
    this.net?.setLocalNameColor(this.localNameColor);
  }

  // Equipped spawn-in effect — broadcast so others see your materialize style,
  // and used locally for your own + bots' respawns.
  setSpawnEffect(id: string) {
    this.localSpawnEffect = isSpawnEffect(id) ? id : DEFAULT_SPAWN_EFFECT;
    this.net?.setLocalSpawnEffect(this.localSpawnEffect);
  }

  // Equipped title flair — broadcast so others see it under your name on the
  // nameplate + scoreboard (and on your killcard).
  setTitle(id: string) {
    this.localTitle = isTitle(id) ? id : DEFAULT_TITLE;
    this.net?.setLocalTitle(this.localTitle);
  }

  // Your playercard (built client-side from your profile + card settings).
  // Broadcast so the victim's killcam shows it when you frag them.
  setCardPayload(card: CardPayload) {
    this.localCard = card;
    this.net?.setLocalCard(card);
  }

  setHoldToHop(v: boolean) {
    this.player.holdToHop = v;
  }

  // Accessibility: when on, suppress camera shake + full-screen kill flash and
  // swap the 3D kill burst for a small spark (WCAG vestibular / flashing). The
  // hit marker, kill-confirm text, killfeed, and SFX still fire (informational).
  setReducedEffects(v: boolean) {
    this.reducedEffects = v;
    setCharacterFxQuality({ reducedEffects: v }); // fewer gib chunks, no bounce
    setRailgunReducedEffects(v); // animated finishes + coil shimmer hold still
    setRailBeamsReduced(v); // muted white-hot flash, no helix sparkle
    this.pool?.setReduced(v);
  }

  private applyEnemyStyle() {
    if (this.bots) for (const b of this.bots.bots) b.setHighlight(this.enemyColor);
    this.trainingRange?.bodies.highlight(this.enemyColor);
    // Remotes may be team-colored (TDM) — recolor through the team-aware path so
    // the enemy-color setting doesn't clobber team identification.
    this.recolorRemotes();
  }

  // Build the arena that is set, if nothing asked for one yet: a join that never
  // got an answer leaves the player on an error card, which needs a backdrop.
  ensureWorld() {
    if (!this.worldFor) this.raiseWorld(this.map);
  }

  // Put `map` in the scene. Its lightmap is a download, normally finished by
  // now (map vote) or hidden by the loading screen; nothing is drawn meanwhile.
  private raiseWorld(map: ArenaMap) {
    this.worldFor = map;
    this.worldUp = false;
    this.scene.remove(this.mapMesh);
    dropWorld(this.mapMesh);
    this.mapMesh = new THREE.Group();
    this.pool = null; // went with the old arena
    const id = mapIdOf(map);
    if (lightmapReady(id) && (!this.mapLook || flatReady())) this.showWorld(map);
    else void Promise.all([loadLightmap(id), this.mapLook && loadFlat()]).then(() => this.showWorld(map));
  }

  private showWorld(map: ArenaMap) {
    if (this.disposed || this.worldUp || this.worldFor !== map) return;
    this.hangWorld(map, buildMapMesh(map, skinOf(this.mapLook)));
    this.offlineMs = 0;
    this.worldUp = true;
    this.worldReady();
  }

  private hangWorld(map: ArenaMap, mesh: THREE.Group) {
    this.scene.remove(this.mapMesh);
    this.mapMesh = mesh;
    this.cornerOpen = null;
    setFarWalls(toneOf(this.mapMesh));
    this.pool = poolOf(this.mapMesh);
    setWaterSound(map.water ? poolSounds({ ...map.water.well, y: map.water.tide.low }, () => this.matchOver || this.vote !== null) : null);
    setHouseSounds(map.doors ? this.audio : null);
    if (map.floors) this.audio.setEars(() => new FloorEars(map, mapIdOf(map) ?? ''));
    this.pool?.setReduced(this.reducedEffects);
    applyMapShadowFlags(this.mapMesh, map);
    this.scene.add(this.mapMesh);
    fxOnMap(repaintOf(mesh) && this.mapLook);
    this.applyPostFx(); // no dark corners on flat colors
    this.applyWorldStyle(); // tint the freshly-built materials
  }

  // Swap the arena in place (keeps the renderer/canvas — a second WebGL context
  // can't be created on the same canvas, so we rebuild scene contents instead).
  setMap(map: ArenaMap) {
    if (map === this.worldFor) return;
    this.map = map;
    this.raiseWorld(map);
    // Room reverb + floor surface + ambience bed (crossfades if running).
    this.audio.setMap(mapIdOf(map));
    this.motionSfx.clear();
    this.footfallSeen.clear();
    // Reset the local player onto the new spawn.
    this.player.pos = { ...map.spawn };
    this.faceArena(map.spawn);
    this.player.vel = { x: 0, y: 0, z: 0 };
    this.player.onGround = false;
    // Clear transient visuals tied to the old geometry (keep the FX pools +
    // lights — see EffectsManager.clear).
    this.weapon.disposeAll(this.scene);
    this.effects.clear(this.scene);
    this.closeKillcam();
    // Rebuild bots for the new layout.
    if (this.bots) {
      this.bots.dispose(this.scene);
      this.bots = new BotManager(
        this.scene,
        this.map,
        this.botCount,
        this.map.spawn,
        this.botModel,
        this.botDifficulty,
      );
      this.botDeathCounts.clear();
      this.botFrags.clear();
      this.botShotsFired.clear();
      this.botShotsHit.clear();
      for (const b of this.bots.bots) {
        this.botDeathCounts.set(b.state.id, 0);
        this.botFrags.set(b.state.id, 0);
      }
      this.applyEnemyStyle();
    }
    this.emitHud();
  }

  setMultiplayer(opts: { enabled: boolean; url: string; roomId?: string; spectate?: boolean; hub?: { with?: string } }) {
    this.wantMultiplayer = opts.enabled;
    this.multiplayerUrl = opts.url;
    this.multiplayerRoomId = opts.roomId ?? '';
    this.wantHub = opts.hub ?? null;
    this.spectator = opts.enabled && !!opts.spectate;
    if (this.spectator) {
      this.matchOver = false;
      this.closeKillcam();
    } else {
      this.spectatedId = null;
      this.viewmodelFinishOverride = null;
    }
    this.applyMultiplayerState();
  }

  // ── Spectator controls (no-ops outside spectator mode) ──────────────────
  isSpectator(): boolean {
    return this.spectator;
  }

  // The ordered list of players a spectator can watch (stable: by id), built from
  // the authoritative meta roster so a player hidden mid-killcam keeps their slot.
  private spectateList(): { id: string; name: string }[] {
    if (!this.net) return [];
    return this.net
      .roster()
      .map((r) => ({ id: r.id, name: r.name }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  // Switch the watched player by a signed step (next/prev), wrapping around.
  private cycleSpectated(dir: number) {
    const list = this.spectateList();
    if (list.length === 0) { this.setSpectated(null); return; }
    const cur = list.findIndex((p) => p.id === this.spectatedId);
    const next = cur < 0 ? 0 : (cur + dir + list.length) % list.length;
    this.setSpectated(list[next].id);
  }

  spectateNext() { this.cycleSpectated(1); }
  spectatePrev() { this.cycleSpectated(-1); }

  // Jump to the Nth watchable player (0-based); ignored if out of range.
  spectateByIndex(i: number) {
    const list = this.spectateList();
    if (i >= 0 && i < list.length) this.setSpectated(list[i].id);
  }

  // Adopt a new watched player: remember it + rebuild the viewmodel with their
  // railgun finish so the first-person gun matches who you're watching.
  private setSpectated(id: string | null) {
    if (id === this.spectatedId) return;
    this.spectatedId = id;
    const finish = id ? this.net?.cosmeticsOf(id)?.railgunFinish ?? null : null;
    if (finish !== this.viewmodelFinishOverride) {
      this.viewmodelFinishOverride = finish;
      this.buildViewmodel();
    }
    this.emitHud();
  }

  // Keep the watched player valid: auto-pick the first one when none is selected
  // or the current target left the match. Also re-sync the viewmodel finish if
  // the watched player swapped their gun skin mid-match.
  private updateSpectatedTarget() {
    const list = this.spectateList();
    if (list.length === 0) {
      if (this.spectatedId !== null) this.setSpectated(null);
      return;
    }
    if (!this.spectatedId || !list.some((p) => p.id === this.spectatedId)) {
      this.setSpectated(list[0].id);
      return;
    }
    // Same target, but their finish may have changed (Locker equip mid-match).
    const finish = this.net?.cosmeticsOf(this.spectatedId)?.railgunFinish ?? null;
    if (finish !== this.viewmodelFinishOverride) {
      this.viewmodelFinishOverride = finish;
      this.buildViewmodel();
    }
  }

  // Surface multiplayer lifecycle events (join failure, map change) to the
  // client orchestrator so it can navigate / toast.
  setNetEventListener(fn: NetMatchListener) {
    this.onNetEvent = fn;
  }

  // Brings the match up in steps, with the loading screen repainting between
  // them, and reports each one. Resolves when the first real frame is drawn.
  async start(onStep: (step: 'geometry' | 'models' | 'lighting') => void = () => {}) {
    if (this.photoMode) this.input.forceLocked();
    if (this.disposed) return;
    this.lastTime = performance.now();
    this.runLoop();
    this.audio.startAmbience(); // per-map room tone, fades in with the match
    let model: BotModel | null = null;
    try {
      model = await loadBotModel(); // the code-built combatant (no download)
    } catch {
      model = null;
    }
    if (this.disposed) return;
    this.botModel = model;
    this.applyMultiplayerState(); // connect while the arena goes up
    const robots = loadBody('body.chunk'); // the other robots' file
    const range = this.training && !this.net ? import('./training') : null;
    await this.whenWorldReady;
    onStep('geometry');
    await painted();
    // Built behind the loading screen, once per visit: every match has all three.
    if (robots && (await robots)) {
      for (const b of BOTS) {
        const id = bodyOfLooks(b.looks);
        if (bodyBuilt(id)) continue;
        getBodyGeometry(id);
        await painted();
      }
    }
    if (this.disposed) return;
    this.applyBotsState();
    if (range && !this.trainingRange) {
      const { TrainingRange } = await range;
      if (this.disposed) return;
      this.trainingRange = new TrainingRange(this.trainingHost());
      this.trainingRange.wishes = this.trainingWishes;
      if (this.trainingWishes?.first) this.trainingRange.begin();
      else this.trainingRange.startWeekly();
      this.trainingRange.bodies.highlight(this.enemyColor);
    }
    await painted();
    if (this.disposed) return;
    this.camera.position.set(this.player.pos.x, this.player.pos.y + EYE_HEIGHT, this.player.pos.z);
    this.camera.rotation.set(0, this.player.yaw, 0, 'YXZ');
    const own = this.wantedFinish().model;
    if (own) buildGunNow(own, 'far'); // in your own hands, when you taunt
    this.rehearsal = new Rehearsal(this.renderer, this.scene, this.camera, this.postFx, model, this.lowSpec, this.outlineStyle);
    onStep('models');
    await painted();
    await this.rehearsal.run(() => !this.disposed, this.map, this.killEffectStyle);
    if (!this.training && !this.disposed) await this.openings.rehearse(this.introWearers(), () => !this.disposed);
    if (this.disposed) return;
    this.drawing = true;
    this.emitHud();
    await painted();
    onStep('lighting');
    // What the replays' portraits are drawn with.
    if (this.disposed || this.training) return;
    wantFaces();
    void painted()
      .then(() => (this.disposed ? undefined : this.postFx.prewarm(this.stage.scene, 'overlay')))
      .then(() => (this.disposed ? undefined : this.stage.warm(this.renderer)))
      .catch(() => {});
  }

  dispose() {
    this.disposed = true;
    this.worldReady(); // lets a start() that is still waiting return
    if (this.autoRes) rememberStep(this.autoRes.settled);
    this.rehearsal?.dispose();
    setGibFloorProbe(null);
    setFxWorld(null);
    this.loop?.stop();
    this.loop = null;
    this.input.detach();
    padNow.gone = padNow.again = null;
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('keydown', this.tauntKeyHandler);
    window.removeEventListener('mousedown', this.tauntKeyHandler);
    this.tauntBody?.dispose(this.scene);
    this.tauntBody = null;
    this.leaveHub();
    this.shutCorner();
    this.residents?.dispose();
    this.residents = null;
    this.clearEnemyOutlines();
    this.outlineStyle?.dispose();
    this.outlineStyle = null;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.closeKillcam();
    this.hillView?.dispose();
    setSoloPlace(null);
    this.cine.dispose();
    this.openings.dispose();
    window.removeEventListener('keydown', this.skipKeyHandler, true);
    this.stage.dispose();
    this.grade.dispose();
    this.swallow?.dispose();
    this.forgetHeads();
    // (After the replay above hands its bodies back.) Parked bodies are off
    // the scene graph, so disposeScene() below would miss them.
    for (const a of this.replayActorPool.values()) a.dispose(this.scene);
    this.replayActorPool.clear();
    this.recorder.reset();
    this.fellAt = null;
    this.weapon.disposeAll(this.scene);
    this.effects.dispose(this.scene);
    this.trainingRange?.dispose();
    this.trainingRange = null;
    if (this.bots) this.bots.dispose(this.scene);
    for (const rp of this.remotePlayers.values()) rp.dispose(this.scene);
    this.remotePlayers.clear();
    if (this.net) this.net.dispose();
    setWaterSound(null);
    setHouseSounds(null);
    this.audio.dispose();
    // The PMREM IBL render target lives on scene.environment and isn't a scene
    // child, so disposeScene() misses it — free it explicitly so each match
    // remount (Play Again / new match) doesn't leak a cube render target (#26i).
    (this.scene.environment as THREE.Texture | null)?.dispose();
    this.scene.environment = null;
    this.disposeScene();
    this.postFx.dispose();
    this.viewmodelRail?.dispose();
    this.hands?.dispose();
    this.hands = null;
    for (const spare of this.vmSpares.values()) spare.dispose();
    this.vmSpares.clear();
    // Drop the viewmodel muzzle link (fx/rail-state.ts) so the module-level
    // ref can't keep this disposed Game's scene alive in the menu.
    localRail.muzzle = null;
    this.renderer.dispose();
    // Release the context now: session-cached textures (theme sets, lightmaps)
    // hold a dispose listener per renderer that otherwise keeps every remounted
    // match's context + its GPU copies alive. Production only: each match
    // mounts a fresh canvas there, but a dev Fast Refresh re-runs the effect on
    // the SAME canvas, and a force-lost context can't be re-acquired.
    if (import.meta.env.PROD) this.renderer.forceContextLoss();
  }

  private applyBotsState() {
    if (!this.botModel && this.wantBots) {
      // Model not loaded yet — applyBotsState() will be called again from start()
      return;
    }
    if (this.wantBots && !this.bots) {
      this.bots = new BotManager(
        this.scene,
        this.map,
        this.botCount,
        this.map.spawn,
        this.botModel,
        this.botDifficulty,
      );
      for (const b of this.bots.bots) {
        this.botDeathCounts.set(b.state.id, 0);
        this.botFrags.set(b.state.id, 0);
      }
      this.applyEnemyStyle();
      this.applyBotTeams(); // re-apply TDM teams after a (re)build
      // A real (non-training) offline match opens with a short warmup: a
      // countdown during which neither side can frag, plus first-spawn grace so
      // the cold open isn't a free kill for whoever the bots target first.
      if (!this.training && !this.net) this.beginLocalWarmup();
    } else if (!this.wantBots && this.bots) {
      this.bots.dispose(this.scene);
      this.bots = null;
      this.botDeathCounts.clear();
      this.botFrags.clear();
      this.botShotsFired.clear();
      this.botShotsHit.clear();
    }
  }

  private beginLocalWarmup() {
    this.localWarmupArmed = true; // the match has opened — recording may start at gun-go
    this.localWarmupUntil = performance.now() + LOCAL_WARMUP_SEC * 1000;
    const { map } = this;
    void inTurns(spawnYaws(map), () => !this.disposed && this.map === map, true);
    // Invuln spans the warmup AND a beat past it (ticks down each frame), so the
    // first live moment still has the normal respawn grace.
    this.localRespawnInvuln = LOCAL_WARMUP_SEC + LOCAL_RESPAWN_INVULN_SEC;
  }

  // Offline: the UI calls this when the loading screen clears, so the 3-2-1
  // starts at "3" in view instead of having ticked down behind the loading
  // screen. Only while the warmup is still running (never re-freezes a live match).
  restartLocalWarmup() {
    if (this.net || this.training || !this.localWarmupArmed) return;
    if (this.localWarmupUntil - performance.now() <= 0) return;
    this.beginLocalWarmup();
  }

  // The 3-2-1 pre-match countdown — offline (localWarmupUntil) OR online
  // (server resumeAt). During it nobody can move OR fire; bots stay put too.
  private get inCountdown(): boolean {
    return this.warmupMsLeft() > 0;
  }

  // ms since the match went live: the server's clock online, sim time offline,
  // the recorded moment while a replay plays.
  private matchMs(): number {
    if (this.replay) return this.recordedAt + this.replay.clockSec * 1000;
    return this.net ? this.net.matchElapsedMs : this.offlineMs;
  }

  // Tell the pool and the noclip doors who is where (splashes, ripples; the
  // water that moves you is `player.medium`).
  private feedPool() {
    const pool = this.pool;
    const doors = doorsOf(this.mapMesh);
    if (!pool && !doors) return;
    pool?.setClock(this.matchMs());
    const at = (id: string, x: number, y: number, z: number, alive: boolean) => {
      pool?.event({ kind: 'body', id, x, y, z, alive });
      doors?.body(id, x, y, z, alive);
    };
    if (this.replay) {
      this.replay.eachActor(at);
      return;
    }
    const p = this.player.pos;
    if (!this.spectator) at('you', p.x, p.y, p.z, !this.killcam);
    if (this.net) for (const [id, r] of this.net.remotes) at(id, r.pos.x, r.pos.y, r.pos.z, true);
    if (this.bots) for (const b of this.bots.bots) at(b.state.id, b.state.pos.x, b.state.pos.y, b.state.pos.z, b.state.alive);
  }

  private warmupMsLeft(): number {
    return this.net ? this.net.warmupMsLeft : Math.max(0, this.localWarmupUntil - performance.now());
  }

  private applyMultiplayerState() {
    if (this.wantMultiplayer && !this.net) {
      if (!this.multiplayerUrl) {
        console.warn('[instagib] multiplayer enabled but no serverUrl set');
        return;
      }
      console.info(`[instagib] connecting to ${this.multiplayerUrl} room=${this.multiplayerRoomId}`);
      this.net = new NetClient({
        url: this.multiplayerUrl,
        name: this.playerName,
        roomId: this.multiplayerRoomId,
        spectate: this.spectator,
        hub: this.wantHub,
        events: {
          onKill: (ev) => this.handleNetKill(ev),
          onJoined: (info) => this.handleNetJoined(info),
          onJoinFailed: (reason, stop) => this.onNetEvent({ type: 'join-failed', reason, stop }),
          onMuted: (stop) => this.onNetEvent({ type: 'muted', stop }),
          onSpectating: (info) => this.handleNetSpectating(info),
          onSpectateEnded: () => this.onNetEvent({ type: 'spectate-ended' }),
          onRespawn: (pos) => this.handleNetRespawn(pos),
          onVoteStart: (v) => this.handleVoteStart(v),
          onVoteUpdate: (counts, by) => this.handleVoteUpdate(counts, by),
          onVoteResult: (r) => this.handleVoteResult(r),
          onRankedResult: (r) => this.handleNetRankedResult(r),
          onProgression: (p) => this.onNetEvent({ type: 'progression', progression: p }),
          onChat: (m) => this.handleNetChat(m),
          onBeam: (b) => this.handleNetBeam(b),
          onTaunt: (id, look) => this.handleNetTaunt(id, look),
          onHub: (m) => this.hearHub(m),
          onCasino: (m) => casinoTable.hear(m),
          onHubLeft: (id) => { hubTalk.gone(id); hubCorner.gone(id); },
          onHubLost: () => this.leaveHub(),
        },
      });
      if (this.localUidsKey) this.net.setLocalLoadout(this.localTokens);
      this.net.connect();
    } else if (!this.wantMultiplayer && this.net) {
      this.leaveHub();
      this.net.dispose();
      this.net = null;
      this.vote = null;
      this.netMode = 'ffa';
      this.ranked = false;
      this.localTeam = null;
      for (const rp of this.remotePlayers.values()) rp.dispose(this.scene);
      this.remotePlayers.clear();
    }
  }

  // Server confirmed our room join → adopt the room's authoritative map and
  // drop onto the server-assigned spawn.
  private handleNetJoined(info: {
    mapId: string;
    spawn: SpawnPoint;
    state: 'active' | 'voting';
    mode: GameMode;
    ranked: boolean;
    team: number | null;
    hub: HubJoined | null;
  }) {
    this.netMode = info.mode;
    this.ranked = info.ranked;
    this.localTeam = info.team;
    const desired = mapById(info.mapId);
    this.setMap(desired);
    this.player.pos = { x: info.spawn.x, y: info.spawn.y, z: info.spawn.z };
    this.faceArena(info.spawn);
    this.player.vel = { x: 0, y: 0, z: 0 };
    this.player.onGround = false;
    this.closeKillcam();
    this.matchSubmitted = false;
    this.wonLastMatch = false;
    // Recolor any already-present remotes for the new mode (team colors in TDM).
    this.recolorRemotes();
    if (info.state !== 'voting') this.vote = null;
    this.netJoined = true;
    if (info.hub) {
      this.enterHub(info.hub, desired.hub);
      return this.emitHud(); // (no match: nothing is "now playing")
    }
    // "Now playing: <map>" so a server map adoption on join isn't silent (#26g).
    this.banner = {
      id: this.nextEventId++,
      tier: 'special',
      title: desired.name,
      subtitle: 'Now playing',
      remaining: BANNER_DURATION_SEC,
      total: BANNER_DURATION_SEC,
      quiet: true,
    };
    this.emitHud();
  }

  // Server confirmed we're WATCHING a room → adopt its map/mode. No spawn, team,
  // or score: a spectator never plays. The POV camera rides a chosen remote.
  private handleNetSpectating(info: { mapId: string; mode: GameMode; state: 'active' | 'voting' }) {
    this.netMode = info.mode;
    this.localTeam = null;
    const desired = mapById(info.mapId);
    this.setMap(desired);
    this.closeKillcam();
    this.matchOver = false;
    this.recolorRemotes();
    if (info.state !== 'voting') this.vote = null;
    this.netJoined = true;
    this.banner = {
      id: this.nextEventId++,
      tier: 'special',
      title: desired.name,
      subtitle: 'Spectating',
      remaining: BANNER_DURATION_SEC,
      total: BANNER_DURATION_SEC,
      quiet: true,
    };
    this.emitHud();
  }

  // Look into the arena from a spawn, not at the wall behind it. `yaw` is the
  // server's answer; without one (solo, older server) the map gives the same.
  private faceArena(at: SpawnPoint) {
    this.player.yaw = at.yaw ?? spawnYaw(this.map, at);
    this.player.pitch = 0;
  }

  // Server forced a respawn (we fell out of the world) — snap to the new spot.
  private handleNetRespawn(pos: SpawnPoint) {
    this.player.pos = { x: pos.x, y: pos.y, z: pos.z };
    this.faceArena(pos);
    this.player.vel = { x: 0, y: 0, z: 0 };
    this.player.onGround = false;
  }

  // What a rail does to the world on its way: a splash where it meets water, a
  // ring where it stops in solid air above a low wall.
  private railPassed(from: Vec3, to: Vec3) {
    if (this.unseen()) return;
    this.pool?.event({ kind: 'shot', from, to });
    edgeOf(this.mapMesh)?.shot(to);
  }

  // Another player's rail beam (server-broadcast on every shot): draw the trail
  // in the SHOOTER's equipped rail color (from the meta roster), and play the
  // fire SFX, attenuated by distance so you hear who's shooting near you.
  private handleNetBeam(b: { id?: string; ox: number; oy: number; oz: number; ex: number; ey: number; ez: number; t?: number }) {
    const origin = new THREE.Vector3(b.ox, b.oy, b.oz);
    const end = new THREE.Vector3(b.ex, b.ey, b.ez);
    const railId = b.id ? this.net?.cosmeticsOf(b.id)?.railColor : undefined;
    const rc = railColorById(railId && isRailColor(railId) ? railId : DEFAULT_RAIL_COLOR);
    const c = rc.data;
    // (Not your killer's, while a ranked killcam is up: it would say where they went.)
    const hidden = this.ranked && this.killcam !== null && b.id === this.killcam.killerId;
    if (!hidden) {
      this.weapon.spawnBeam(origin, end, this.scene, c.core, c.helix, this.map, rc.mode);
      this.railPassed(origin, end);
    }
    // Recorded so replays (killcam from this shooter's eyes, Play of the Match)
    // redraw other players' rails too, not just yours and the bots'.
    if (b.id && !this.spectator) {
      this.recordUnseen();
      this.recorder.logShot(
        { origin: { x: b.ox, y: b.oy, z: b.oz }, end: { x: b.ex, y: b.ey, z: b.ez }, killerId: this.replayId(b.id) },
        this.net?.secondsUntilShown(b.t),
      );
    }
    if (b.id) this.remotePlayers.get(b.id)?.notifyFire(c.helix); // their 3rd-person gun flashes + recharges
    // Their discharge flash at the muzzle, in their rail colour.
    if (!hidden && (!b.id || !this.remotePlayers.get(b.id))) this.effects.spawnMuzzleFlash(this.scene, origin, c.core, end.clone().sub(origin));
    if (this.spectator && b.id === this.spectatedId) {
      this.spectatedShotMs = performance.now();
      this.viewmodelRail?.notifyFire();
    }
    // Spatialized fire SFX at the shot's origin — HRTF-panned + distance-faded by
    // the audio listener, so you can hear which direction a shot came from.
    this.audio.playAt('fire', b.ox, b.oy, b.oz, 0.5);
    this.hearRail(origin, end);
  }

  // Someone else's rail: the crack where it struck, and the whip past your ear.
  private hearRail(from: THREE.Vector3, to: THREE.Vector3) {
    const len = from.distanceTo(to);
    if (len < RAIL_RANGE - 1) this.audio.wallHit(stuffAt(this.map, to), to.x, to.y, to.z, 0.45);
    if (this.spectator || this.killcam || this.replay || len < 1) return;
    const dir = this.tmpRailDir.copy(to).sub(from).divideScalar(len);
    const cam = this.camera.position;
    const along = this.tmpRailAt.copy(cam).sub(from).dot(dir);
    if (along < 1 || along > len) return; // it started past you, or stopped short
    const at = this.tmpRailAt.copy(from).addScaledVector(dir, along);
    if (at.distanceTo(cam) > NEAR_MISS_M) return;
    if (rayAabb(from, dir, this.playerBounds()) !== null) return; // that one hit you
    this.audio.world('near-miss', at.x, at.y, at.z, 0.6);
  }

  private handleVoteStart(v: Parameters<NonNullable<NetEvents['onVoteStart']>>[0]) {
    this.audio.stopAmbience(); // the match is over: room tone fades under the podium/vote
    // Spectators don't vote, submit stats, or run the local Play-of-the-Match
    // cinematic (no recorded POV) — they keep watching live through the breather
    // and adopt the new map when the vote resolves.
    if (this.spectator) {
      this.banner = {
        id: this.nextEventId++,
        tier: 'special',
        title: 'Match over',
        subtitle: 'Voting on next map',
        remaining: BANNER_DURATION_SEC,
        total: BANNER_DURATION_SEC,
      };
      this.emitHud();
      return;
    }
    // The vote opening IS the end of the online match — this is the moment to
    // latch win/loss and submit stats exactly once, BEFORE handleVoteResult
    // resets the counters for the next map (#4). In TDM the winner is a team.
    this.finalBoard = finalOrder(this.scoreboard(), v.winnerId && this.replayId(v.winnerId));
    this.winner = v.winnerTeam === 0 || v.winnerTeam === 1 ? v.winnerTeam : v.winnerId && this.replayId(v.winnerId);
    this.wonLastMatch =
      v.winnerTeam != null
        ? this.localTeam != null && v.winnerTeam === this.localTeam
        : v.winnerId != null && v.winnerId === this.net?.clientId;
    if (this.net && !this.matchSubmitted) {
      this.matchSubmitted = true;
      this.onMatchEnd(this.collectStats(this.wonLastMatch));
    }
    const counts: Record<string, number> = {};
    for (const o of v.options) counts[o] = 0;
    for (const o of Object.values(v.by ?? {})) counts[o] += 1; // we arrived during the vote
    const by = this.votesBy(v.by);
    this.vote = {
      options: v.options,
      modes: v.modes,
      endsAtClient: v.endsAtClient,
      durationMs: v.durationMs,
      counts,
      myVote: by?.you ?? null,
      by,
    };
    // Release the cursor so the player can click a map; freeze sim via vote.
    this.input.free();
    // The final kill and the play of the game run over the vote's countdown; the
    // results + vote UI wait behind hud.pom in React until they are done.
    for (const [id, card] of Object.entries(v.cards ?? {})) this.recorder.setCard(this.replayId(id), card);
    const winner = v.winnerId || v.winnerTeam !== null ? winnerOf(this.finalBoard, v.winnerTeam) : null;
    this.startCinematic(() => {}, this.wonLastMatch, winner, v.endsAtClient, v.play && { ...v.play, starId: this.replayId(v.play.starId) }, v.winnerTeam);
    this.emitHud();
  }

  private handleVoteUpdate(counts: Record<string, number>, by?: Record<string, string>) {
    if (this.vote) {
      this.vote = { ...this.vote, counts, by: this.votesBy(by) };
      this.emitHud();
    }
  }

  // Under the ids the scoreboard uses.
  private votesBy(by?: Record<string, string>): Record<string, string> | undefined {
    return by && Object.fromEntries(Object.entries(by).map(([id, map]) => [this.replayId(id), map]));
  }

  private handleVoteResult(r: { mapId: string; resumeAtClient: number; spawn?: SpawnPoint; mode: GameMode; team: number | null }) {
    this.vote = null;
    this.netMode = r.mode; // a vote can change it
    this.localTeam = this.spectator ? null : r.team;
    this.recolorRemotes();
    this.endRow();
    this.rival = null;
    this.audio.startAmbience(); // next match: the (new) map's bed fades back in
    // Spectators just follow the new map — no local respawn, stat reset, or lock.
    if (this.spectator) {
      const desiredSpec = mapById(r.mapId);
      this.setMap(desiredSpec);
      this.mapSwitchId = this.nextEventId; // the banner below takes this id
      this.banner = {
        id: this.nextEventId++,
        tier: 'special',
        title: desiredSpec.name,
        subtitle: 'Next map',
        remaining: BANNER_DURATION_SEC,
        total: BANNER_DURATION_SEC,
        quiet: true,
      };
      this.emitHud();
      return;
    }
    // The clip is normally done by the time the vote resolves; finish it
    // defensively (no-op if not playing) so a fresh match starts clean.
    this.cine.finish(true);
    this.recorder.reset();
    this.fellAt = null;
    // New match on the winning map: reset local medal/streak + per-run stats
    // (server resets the authoritative scoreboard; HUD reads it from snapshots).
    // Done AFTER handleVoteStart already submitted the finished match's stats.
    this.medals = new MedalTracker();
    this.killXp = new KillXp(true);
    this.streaks.clear();
    this.playerFrags = 0;
    this.kills = 0;
    this.playerDeaths = 0;
    if (this.net) {
      // Zero the authoritative counters too, so the scoreboard shows 0 the moment
      // the new match starts rather than the old total from a stale snapshot.
      this.net.localFrags = 0;
      this.net.localDeaths = 0;
    }
    this.playerHeadshots = 0;
    this.playerShotsFired = 0;
    this.playerShotsHit = 0;
    this.matchSubmitted = false;
    this.wonLastMatch = false;
    this.resetMatchDrama();
    const desired = mapById(r.mapId);
    this.setMap(desired);
    // Use the server-assigned spawn (distributed per player) so everyone doesn't
    // land on the same default spot. Fall back to a local pick only if the server
    // didn't send one (e.g. an older server).
    this.player.pos = r.spawn
      ? { x: r.spawn.x, y: r.spawn.y, z: r.spawn.z }
      : { ...pickFreeSpot(this.map, null, PLAYER_RADIUS) };
    this.faceArena(r.spawn ?? this.player.pos);
    this.player.vel = { x: 0, y: 0, z: 0 };
    this.player.onGround = false;
    this.localRespawnInvuln = LOCAL_RESPAWN_INVULN_SEC;
    this.mapSwitchId = this.nextEventId; // the banner below takes this id
    this.banner = {
      id: this.nextEventId++,
      tier: 'special',
      title: desired.name,
      subtitle: 'Next map',
      remaining: BANNER_DURATION_SEC,
      total: BANNER_DURATION_SEC,
      quiet: true,
    };
    // Best-effort re-lock so the player isn't dropped to a generic Click-to-Play
    // after every map cycle (#8). Works when the vote resolved right after the
    // local player clicked an option (transient activation); otherwise the
    // ClickToPlay overlay is the fallback. A pad waits for the pages over it (InstagibClient).
    if (!padNow.on) this.input.requestLock();
    this.emitHud();
  }

  // Duel: the server ended a round and reset the scoreboard. Mirror the reset
  // locally — also zero the NetClient's authoritative counters so the very next
  // emitHud doesn't momentarily re-show the pre-reset total from a stale snapshot
  // (subsequent snapshots are already 0). Then update the round tally + banner.
  // Ranked Duel resolved (frag limit reached, or a forfeit). The match is over:
  // latch win/loss, submit career stats once (tagged 'ranked' via getMatchModeTag),
  // release the cursor, and hand the rating deltas to React for the result overlay.
  private handleNetRankedResult(r: RankedResult) {
    // A spectator just bows out — the room dissolves and they'd get spectate-ended
    // anyway; route them straight back to the lobby with the result they saw.
    if (this.spectator) {
      this.onNetEvent({ type: 'spectate-ended' });
      return;
    }
    this.wonLastMatch = r.won;
    this.audio.stopAmbience();
    this.winner = r.won ? 'you' : (this.rival?.id ?? null);
    this.finalBoard = finalOrder(this.scoreboard(), this.winner);
    playTune(this.tuneOf(r.won));
    if (this.net && !this.matchSubmitted) {
      this.matchSubmitted = true;
      this.emitHud(); // the final standings are in: the podium and the results read them from here
      this.onMatchEnd(this.collectStats(this.wonLastMatch));
    }
    this.input.free();
    this.onNetEvent({ type: 'ranked-result', result: r, won: r.won });
    this.emitHud();
  }

  // TDM: everybody wears their team's color. Whose side they are on: the shield
  // before a teammate's name, and the outline, which only foes have. Returns
  // null in non-TDM modes so the caller falls back to the enemy-highlight color.
  private teamColorHex(team: number | null): string | null {
    if (!this.teamGame || this.localTeam == null || team == null) {
      return null;
    }
    return TEAM_COLORS[team] ?? TEAM_COLORS[0];
  }

  // Two sides? A team match, and King of the Hill with enough people.
  private get teamGame(): boolean {
    return this.netMode === 'tdm' || (this.netMode === 'hill' && (this.localTeam != null || this.net?.match?.teams === true));
  }

  private nameSide(team: number | null): NameSide | null {
    return this.teamGame && (team === 0 || team === 1) ? { team, ours: team === this.localTeam } : null;
  }

  private applyRemoteColor(rp: RemotePlayer) {
    if (this.hub) return rp.setHighlight(null); // no enemies there: everybody in their own color
    const hex = this.teamColorHex(rp.team);
    if (hex) {
      rp.setHighlight(new THREE.Color(hex));
      rp.setTeamColor(hex, this.nameSide(rp.team)); // the name says which side they are on
    } else {
      rp.setHighlight(this.enemyColor);
      rp.setTeamColor(null); // fall back to the cosmetic name color
    }
  }

  private recolorRemotes() {
    for (const rp of this.remotePlayers.values()) this.applyRemoteColor(rp);
  }

  // Submit a map vote (called from the client overlay via the Game wrapper).
  voteForMap(mapId: string) {
    if (!this.net || !this.vote) return;
    if (!this.vote.options.includes(mapId)) return;
    this.vote = { ...this.vote, myVote: mapId };
    this.net.sendVote(mapId);
    this.emitHud();
  }

  // Frame-rate limit. 0 = VSync (display refresh), a positive number caps to
  // that fps, a negative value uncaps (renders as fast as the machine allows,
  // beyond vsync). Applied on the next scheduled frame.
  // Dev harness: aim the first-person view directly (photo mode has no mouse).
  setPlayerView(yaw: number, pitch: number, pos?: { x: number; y: number; z: number }) {
    this.player.yaw = yaw;
    this.player.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
    if (pos) {
      this.player.pos.x = pos.x;
      this.player.pos.y = pos.y;
      this.player.pos.z = pos.z;
      this.player.vel.x = this.player.vel.y = this.player.vel.z = 0;
    }
  }

  setFpsLimit(n: number) {
    this.fpsLimit = Number.isFinite(n) ? Math.trunc(n) : 0;
    if (this.loop) this.loop.limit = this.fpsLimit;
  }

  private runLoop() {
    const loop = new FrameLoop(this.renderer.getContext(), (now) => {
      if (this.disposed) return;
      // One bad frame (a throw anywhere in sim / render / audio) must not stop
      // the loop for good: log it (rate-limited) and keep scheduling frames.
      try {
        this.frame(now);
      } catch (err) {
        if (now - this.lastFrameErrorMs > 5000) {
          this.lastFrameErrorMs = now;
          console.error('[game] frame error', err);
        }
      }
    });
    loop.limit = this.fpsLimit;
    loop.evenHidden = this.photoMode;
    this.loop = loop;
    loop.start();
  }

  private lastFrameErrorMs = -Infinity;
  private onContextLost: (e: Event) => void = () => {};
  private onContextRestored: () => void = () => {};

  private frame(now: number) {
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    if (this.unseen(now)) this.comeBack((now - this.lastTime) / 1000);
    if (this.autoRes && this.drawing && (this.locked || this.spectator)) {
      const cap = this.fpsLimit > 0 ? 1000 / this.fpsLimit : 0;
      if (this.autoRes.frame(now - this.lastTime, cap)) this.applyPixelRatio();
    }
    this.lastTime = now;
    // Apply mouse look once per RENDERED frame, before stepping the sim, so
    // aim is as smooth as the display refresh (not quantized to the 64Hz sim)
    // and this frame's movement reads the freshly-updated yaw.
    this.input.pitch = this.player.pitch;
    this.input.list = this.trainingRange?.choosing ?? false;
    this.input.readPad(dt);
    this.applyLook();
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= TICK_DT && steps < 5) {
      // Snapshot the pre-step position so render() can interpolate toward the
      // post-step one by the leftover accumulator fraction (smooth on any refresh).
      this.simPrevPos.x = this.player.pos.x;
      this.simPrevPos.y = this.player.pos.y;
      this.simPrevPos.z = this.player.pos.z;
      // What this step does is on screen when the view gets there: one step after
      // the state it interpolates from.
      this.recorder.lead = dt + 2 * TICK_DT - this.accumulator;
      this.simStep(TICK_DT);
      this.accumulator -= TICK_DT;
      steps += 1;
    }
    this.recorder.lead = 0;
    if (steps === 5) this.accumulator = 0;
    if (this.practiceBots && this.net && (this.net.otherPeers() > 0 || this.vote || this.net.status !== 'open')) {
      this.endPracticeBots(this.net.otherPeers() > 0);
    }
    this.tickHudTimers(dt);
    this.tickFps(dt);
    this.frameDt = dt;
    if (this.cine.filming) {
      // The sim is frozen: step the picture's own beams + bursts here, on the
      // replay's clock (slow motion slows them too).
      const live = this.cine.inTail;
      if (live) {
        this.syncRemotePlayers(dt);
        const last = this.recorder.kills[this.recorder.kills.length - 1];
        if (this.net && last && this.recorder.durationSec < last.t + TAIL_RECORD_SEC) {
          this.recorder.tick(dt, () => this.sampleReplayFrame());
        }
      }
      if (live) this.drawNextHead();
      this.cine.update(dt);
      const k = this.replay?.fxRate ?? 1;
      this.weapon.step(dt * k, this.scene);
      this.effects.step(dt * k, this.scene);
    } else {
      if (goesOnWithoutYou({ online: !!this.net, bots: !!this.bots, playing: this.locked, watching: this.spectator })) this.effects.step(dt, this.scene);
      this.syncRemotePlayers(dt);
      // Record the match for its replays (downsampled; live play only). Skip the
      // pre-match countdown so the recorder clock starts at the gun-go — that keeps
      // warmup out of the replay.
      // Offline also requires the warmup to be ARMED (beginLocalWarmup has run):
      // before that, during the async bot-model load, inCountdown is false but
      // bots don't exist yet — recording then would capture glitchy bot-less
      // frames and start the run clock early. Spectators never record.
      if (
        !this.spectator &&
        !this.matchOver &&
        !this.vote &&
        !this.training &&
        !this.hub &&
        !this.inCountdown &&
        (this.net || this.localWarmupArmed)
      ) {
        this.recorder.localLag = this.net?.localLeadSec ?? 0;
        this.recorder.tick(dt, () => this.sampleReplayFrame());
        this.recordedAt = this.matchMs() - this.recorder.durationSec * 1000;
        if (!this.killcam) this.warmReplayActors(dt);
      } else if (this.inCountdown && !this.spectator && !this.training && !this.vote && !this.matchOver && (this.net || this.localWarmupArmed)) {
        this.warmReplayActors(dt, true);
      }
    }
    // Every frame: a body that burst last goes on throwing pieces, somebody may still respawn.
    const over = this.matchOver || this.vote !== null;
    if (mapIsEmpty({ over, filming: this.cine.filming, results: !!this.row?.active, watching: this.spectator })) this.effects.clear(this.scene);
    this.feedPool();
    const eye = this.spectator || this.replay || this.killcam ? null : { x: this.player.pos.x, y: this.player.pos.y + EYE_HEIGHT, z: this.player.pos.z };
    edgeOf(this.mapMesh)?.frame(eye, this.frameDt);
    // Skip GL work while the WebGL context is lost (GPU reset / driver hiccup)
    // — rendering to a dead context spams errors and freezes black. The sim
    // keeps ticking so we resume cleanly once the context is restored.
    if (!this.contextLost) this.render();
    // Throttle HUD delivery to ~20Hz so React isn't re-rendering ~14 overlay
    // components every animation frame (the 3D render stays full-rate). Event
    // sites (kills, respawn, vote, lock change) still call emitHud() directly
    // for instant feedback. (#24)
    this.hudAccumMs += dt * 1000;
    if (this.hudAccumMs >= 50) {
      this.hudAccumMs = 0;
      this.emitHud();
    }
  }

  // An online match goes on, and nothing of it has been drawn for a while: a hidden tab.
  private unseen(now = performance.now()): boolean {
    return this.net !== null && now - this.lastTime > AWAY_SEC * 1000;
  }

  // The first frame after a hidden tab: the match went on for `sec`. None of it is played now,
  // all at once: the messages have run out, who fell is up again, the air is empty.
  private comeBack(sec: number) {
    this.recordUnseen();
    this.tickHudTimers(sec);
    this.shake = 0;
    for (const [id, rp] of this.remotePlayers) {
      const at = this.net?.remotes.get(id);
      if (at && rp.deadTimer > 0) rp.snap({ ...at.pos, yaw: at.yaw, pitch: at.pitch, visible: true }, 0);
    }
    this.effects.clear(this.scene);
  }

  // The recording's clock goes on without frames too, or a replay would find a whole minute of
  // kills at one instant of it.
  private recordUnseen() {
    if (!this.unseen()) return;
    const now = performance.now();
    this.recorder.skip((now - Math.max(this.lastTime, this.recordedUntil)) / 1000);
    this.recordedUntil = now;
  }

  private tickFps(dt: number) {
    this.fpsAccumMs += dt * 1000;
    this.fpsFrames += 1;
    if (this.fpsAccumMs >= 500) {
      this.fps = Math.round((this.fpsFrames * 1000) / this.fpsAccumMs);
      this.fpsFrames = 0;
      this.fpsAccumMs = 0;
    }
  }

  private syncRemotePlayers(dt: number) {
    if (!this.net) return;
    // Refresh the interpolated view of remote players (render-delayed so we
    // always interpolate between two snapshots — see NetClient.interpolate).
    this.net.interpolate(dt, this.map);
    // Remove disconnected
    this.keepFighters(this.net.remotes);
    for (const [id, rp] of this.remotePlayers) {
      if (!this.net.remotes.has(id) && !this.fighters.has(id)) {
        rp.dispose(this.scene);
        this.remotePlayers.delete(id);
        this.motionSfx.forget(id);
        this.footfallSeen.delete(id);
      }
    }
    const nowSec = performance.now() / 1000;
    this.stepPair(dt);
    this.stepSeats(dt);
    // Add new + tick existing
    for (const [id, snap] of new Map([...this.fighters, ...this.net.remotes])) {
      let rp = this.remotePlayers.get(id);
      // Upgrade a fallback "pill" to the real model once the GLB is ready — the
      // socket can connect (setMultiplayer) before start()'s awaited model load
      // finishes, so early remotes are created modelless. Recreate them in place.
      if (rp && this.botModel && !rp.hasModel()) {
        const px = rp.group.position.x;
        const py = rp.group.position.y;
        const pz = rp.group.position.z;
        rp.dispose(this.scene);
        rp = new RemotePlayer(id, snap.name, this.scene, this.botModel);
        rp.group.position.set(px, py, pz);
        rp.team = snap.team;
        this.applyRemoteColor(rp);
        this.remotePlayers.set(id, rp);
      }
      if (!rp) {
        rp = new RemotePlayer(id, snap.name, this.scene, this.botModel);
        rp.group.position.set(snap.pos.x, snap.pos.y, snap.pos.z);
        rp.team = snap.team;
        this.applyRemoteColor(rp);
        this.remotePlayers.set(id, rp);
      } else if (rp.team !== snap.team) {
        rp.team = snap.team;
        this.applyRemoteColor(rp);
      }
      const paired = this.pair.active && id === this.pair.id;
      const stand = this.hub && !paired ? this.stands.place(id, snap.pos, snap.yaw, hubBattle.now.seen, this.net!.estimatedServerNow(), this.map.boxes, dt) : null;
      if (this.hub) {
        rp.floor = carriedAt(this.map.boxes, snap.pos);
        const seated = this.sitters.of(id);
        rp.setPose(paired ? this.pair.theirPose : stand ? stand.pose : seated ? seated.pose : hubTalk.now.people.get(id)?.busy ? 'trade' : null, seated ? seated.n * 1.7 : 0);
        rp.hidePlate(this.behindCards(id));
      }
      const sits = this.sitters.of(id);
      const respawned = rp.apply(paired ? { ...snap, pos: this.pair.them, yaw: this.pair.theirYaw, pitch: 0 } : stand ? { ...snap, ...stand } : sits ? { ...snap, pos: sits.pos, yaw: sits.yaw, pitch: 0 } : snap, dt);
      if (respawned && !this.reducedEffects) {
        // This remote just materialized at its new spawn — play its effect.
        this.effects.spawnInBurst(
          this.scene,
          rp.group.position,
          spawnEffectById(rp.equippedSpawnEffect).style,
          // Watched in first person, or materialising on top of us: no column
          // around the camera.
          (this.spectator && id === this.spectatedId) || this.nearCamera(rp.group.position),
        );
      }
      rp.setInvuln(snap.invulnMs);
      rp.setStreak(this.streaks.get(id) ?? 0);
      // Their footsteps / jumps / landings, heard where they are.
      this.motionSfx.sample(id, snap.pos.x, snap.pos.y, snap.pos.z, nowSec, true);
      this.heardFootfalls(id, rp.footfalls, snap.pos.x, snap.pos.y, snap.pos.z);
      // First-person spectating: hide the watched player's own avatar so we're
      // not inside our own mesh. Composes with the death-hide (see RemotePlayer).
      rp.setFirstPersonHidden(this.spectator && id === this.spectatedId);
    }
  }

  private behindCards(id: string): boolean {
    const { fight, seen } = hubBattle.now;
    if (fight && this.pair.fighting && id === this.pair.id) return coversNames(fight.startAt, fight.rounds.length, hubBattle.time());
    for (const b of seen.values()) if (b.a.id === id || b.b.id === id) return coversNames(b.startAt, b.rounds, this.net!.estimatedServerNow());
    return false;
  }
  private keepFighters(here: ReadonlyMap<string, RemotePlayerSnapshot>) {
    const on = new Set([...hubBattle.now.seen.values()].flatMap((b) => [b.a.id, b.b.id]));
    if (this.pair.fighting) on.add(this.pair.id);
    for (const id of this.fighters.keys()) if (!on.has(id)) this.fighters.delete(id);
    for (const id of on) {
      const snap = here.get(id);
      if (snap) this.fighters.set(id, snap);
    }
  }

  // Map a network client id to the replay actor id: the local player is always
  // recorded as 'you' (so offline + online kill logs line up with the sampler),
  // every other id passes through unchanged.
  private replayId(netId: string): string {
    return this.net && netId === this.net.clientId ? 'you' : netId;
  }

  // The finisher a replayed kill plays: yours, a bot's stable one, or the one
  // the server stamped on that player's last live kill.
  private replayFinisher(killerId: string): KillEffectStyle {
    if (killerId === 'you') return this.killEffectStyle;
    const seen = this.finisherSeen.get(killerId);
    if (seen) return seen;
    return this.bots ? this.botFinisher(killerId) : DEFAULT_KILL_EFFECT;
  }

  // One downsampled frame for the match recorder: the pose of every entity the
  // client can see (local player, remotes, bots), keyed by replay actor id.
  // Also lazily captures each entity's static profile (name + cosmetics).
  private sampleReplayFrame(): Record<string, ReplayPose> {
    const poses: Record<string, ReplayPose> = {};

    // Local player — first-person, but recorded as a body so the replay can
    // show "you" in third person.
    const net = this.net;
    this.recorder.ensureProfile({
      id: 'you',
      name: net?.localName || this.playerName,
      kind: 'local',
      hat: this.localHat,
      unusual: this.localUnusual,
      nameColor: this.localNameColor,
      team: this.localTeam,
      looks: this.wornLooks(),
      card: this.localCard ?? undefined,
      titleText: net?.localTitleText || titleById(this.localTitle).text,
      crosshair: '',
      admin: net?.localAdmin,
      verified: net?.localVerified,
      aim: net?.localAim,
    });
    // Between the last two sim steps, exactly as the camera draws you: raw step
    // positions on the frame's clock would make the replay stutter.
    const a = Math.min(1, Math.max(0, this.accumulator / TICK_DT));
    const glide = (q: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }) =>
      Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + Math.abs(p.z - q.z) > LOCAL_RENDER_TELEPORT_M
        ? { x: p.x, y: p.y, z: p.z }
        : { x: q.x + (p.x - q.x) * a, y: q.y + (p.y - q.y) * a, z: q.z + (p.z - q.z) * a };
    // (While you're dead you are where you fell, not at the spawn you wait for.)
    const down = this.killcam?.deathPos ?? this.fellAt;
    poses['you'] = {
      ...(down ?? glide(this.simPrevPos, this.player.pos)),
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      visible: !down,
    };

    // Remote players (online). Cosmetics/yaw come from the latest net snapshot.
    for (const [id, rp] of this.remotePlayers) {
      const snap = this.net?.remotes.get(id);
      this.recorder.ensureProfile({
        id,
        name: rp.name,
        kind: 'remote',
        hat: snap?.hat ?? 'hat.none',
        unusual: snap?.unusual ?? 'unusual.none',
        nameColor: snap?.nameColor ?? 'name.default',
        team: rp.team,
        looks: snap?.looks,
        titleText: snap?.titleText,
        crosshair: snap?.crosshair,
        admin: snap?.admin,
        verified: snap?.verified,
        aim: snap?.aim,
      });
      poses[id] = {
        x: rp.group.position.x,
        y: rp.group.position.y,
        z: rp.group.position.z,
        yaw: snap?.yaw ?? 0,
        pitch: snap?.pitch ?? 0,
        visible: rp.group.visible,
      };
    }

    // Bots (offline). Their facing uses a +π model offset vs. the player/remote
    // convention, so convert it here for a faithful replay orientation.
    if (this.bots) {
      for (const b of this.bots.bots) {
        const id = b.state.id;
        this.recorder.ensureProfile({
          id,
          name: b.state.name,
          kind: 'bot',
          hat: 'hat.none',
          unusual: 'unusual.none',
          nameColor: 'name.default',
          team: b.getTeam(),
          looks: b.loadout,
        });
        const q = this.botPrev.get(id) ?? { ...b.state.pos, yaw: b.getFacing(), pitch: b.getAimPitch() };
        const turn = Math.atan2(Math.sin(b.getFacing() - q.yaw), Math.cos(b.getFacing() - q.yaw));
        poses[id] = {
          ...glide(q, b.state.pos),
          yaw: q.yaw + turn * a + Math.PI,
          pitch: q.pitch + (b.getAimPitch() - q.pitch) * a, // aim pitch while engaged (a replay rides these eyes)
          visible: b.state.alive,
        };
      }
    }
    this.readyPartings();

    return poses;
  }

  private addShake(amount: number) {
    if (this.reducedEffects) return; // accessibility: no camera shake
    this.shake = Math.min(SHAKE_MAX, this.shake + amount);
  }

  // How fast you walk over the floor, whatever the floor does (carry.ts).
  private walkSpeed(): number {
    const { vel, floor } = this.player;
    return floor ? Math.hypot(vel.x - floor.x, vel.z - floor.z) : Math.hypot(vel.x, vel.z);
  }

  // Local movement audio, driven by the Player's per-step events — called right
  // after player.step(), so a countdown-frozen player (no events, no speed) and
  // a dead one (not stepped) stay silent. Footsteps: one per FOOTSTEP_STRIDE of
  // ground travel (cadence follows speed); none mid-dash (the whoosh covers it).
  private movementSfx(dt: number) {
    const p = this.player;
    const e = p.events;
    if (e.boosted || e.dashed) padNow.hands?.feel(e.boosted ? 'boost' : 'dash');
    if (e.boosted) this.audio.localMove('boost');
    else if (e.wallJumped) this.audio.localMove('walljump');
    else if (e.airJumped) this.audio.localMove('airjump');
    else if (e.jumped) this.audio.localMove('jump');
    if (e.dashed) {
      // Lateral component of the dash dir in view space (+ = right) → whoosh pan.
      this.audio.localMove('dash', e.dashX * Math.cos(p.yaw) - e.dashZ * Math.sin(p.yaw));
      if (p.onGround) dashOff(getFxContext(this.scene), p.pos.x, p.pos.y, p.pos.z, e.dashX, e.dashZ);
    }
    if (e.landed) {
      if (e.impactSpeed > 13) padNow.hands?.feel('boost', 0.6);
      this.audio.localMove('land', e.impactSpeed);
      landing(getFxContext(this.scene), p.pos.x, p.pos.y, p.pos.z, e.impactSpeed);
      this.stepDist = FOOTSTEP_STRIDE * 0.5;
    }
    const hs = this.walkSpeed();
    if (p.onGround && p.dashTimer <= 0 && hs > 1.5) {
      this.stepDist += hs * dt;
      if (this.stepDist >= FOOTSTEP_STRIDE) {
        this.stepDist -= FOOTSTEP_STRIDE;
        if (!this.shoulder.active) this.audio.localMove('step', hs); // else its feet are heard
      }
    } else if (!p.onGround) {
      this.stepDist = FOOTSTEP_STRIDE * 0.5;
    }
  }

  // A remote/bot's animated foot planted since we last looked → a step sound.
  private heardFootfalls(id: string, count: number, x: number, y: number, z: number) {
    const prev = this.footfallSeen.get(id);
    this.footfallSeen.set(id, count);
    if (prev !== undefined && count > prev) this.motionSfx.footfall(id, x, y, z);
  }

  // Spawn the kill burst at `at`, in the killer's rail colour. (With reduced effects it has
  // no flash and half the parts: fx/finishers.ts.)
  private spawnKillEffect(at: THREE.Vector3, headshot: boolean, style: KillEffectStyle, killerId: string) {
    this.effects.spawnKillBurst(this.scene, at, headshot, style, this.railColorsOf(killerId).helix);
  }

  // Punchy feedback when YOU land a kill: a crisp shake, a full-screen edge
  // flash, and a glow pop on the viewmodel — on top of the hit marker, kill
  // confirm text, SFX, and 3D burst handled at the call sites.
  private fireKillFeedback(headshot: boolean) {
    padNow.hands?.feel('kill');
    this.addShake(SHAKE_KILL);
    if (!this.reducedEffects) {
      this.killFlash = {
        id: this.nextEventId++,
        headshot,
        remaining: KILL_FLASH_DURATION_SEC,
        total: KILL_FLASH_DURATION_SEC,
      };
    }
    if (this.viewmodelGlow) this.viewmodelGlow.emissiveIntensity = 5.5;
  }

  // Mouse look, applied once per rendered frame (see the tick loop). Decoupled
  // from the fixed 64Hz sim so flick aim is as smooth as the monitor on 144Hz+.
  // A click's aim is caught part-way through the frame's motion (see Trigger).
  private applyLook() {
    // Always drain the accumulator so a held-but-not-applied delta (dead/paused/
    // match over) can't pile up and snap the view when control resumes.
    const look = this.input.consumeLook();
    if (this.input.aim.kind !== 'pad' || this.watching || this.lookMoved) this.lookOther = true;
    if (this.watching) return;
    if (look.fire) this.trigger.clicked(this.aimAt(look.fire));
    if (look.boost) this.boostAim = this.aimAt(look.boost);
    this.player.yaw -= look.yawDelta;
    this.player.pitch -= look.pitchDelta;
    if (this.player.pitch < -PITCH_LIMIT) this.player.pitch = -PITCH_LIMIT;
    else if (this.player.pitch > PITCH_LIMIT) this.player.pitch = PITCH_LIMIT;
    this.lookYaw = this.player.yaw;
    this.lookPitch = this.player.pitch;
  }
  // Nobody's hands are on the view.
  private get watching(): boolean {
    return !this.locked || this.matchOver || this.killcam !== null || !!this.replay || (this.taunt !== null && !this.taunt.cancelled && !this.shoulder.active);
  }
  private get lookMoved(): boolean {
    return this.player.yaw !== this.lookYaw || this.player.pitch !== this.lookPitch;
  }

  // Who is there for the aim assist of a stick (nearby.ts, src/pad/assist.ts).
  private readonly near = new Nearby();
  private nearSteps = false; // somebody asked
  private readonly helpNow = (): Nearby | null => {
    const strength = this.net ? this.net.assist : PULL;
    const { aim } = this.input;
    this.nearSteps = mayHelp({
      strength, aim: aim.kind, sinceOther: performance.now() - aim.otherAt, ranked: this.ranked,
      counted: this.trainingRange?.counts ?? this.training, watching: this.watching || !this.seenEyeOk,
    });
    if (!this.nearSteps) return null;
    const mine = this.teamGame ? this.localTeam : null;
    this.near.look(this.map, this.seenEye, this.player.yaw, this.player.pitch, strength);
    if (this.net) this.near.others(this.net.remotes, mine);
    this.near.robots(Math.min(1, this.accumulator / TICK_DT));
    return this.near;
  };
  private stepNear() {
    if (!this.nearSteps) return;
    const mine = this.teamGame ? this.localTeam : null;
    this.near.step();
    for (const b of this.bots?.bots ?? []) if (b.state.alive && (mine === null || b.getTeam() !== mine)) this.near.body(b.state.id, b.state.pos);
    for (const r of this.trainingRange?.actors() ?? []) if (r.ready) this.near.body(r.id, r.pos);
  }
  // What the stick did since the last upload; null: not all of it was the stick.
  private stickSince(): StickSample | null {
    const s = padNow.hands?.took() ?? null;
    const own = !this.lookOther && !this.lookMoved;
    this.lookOther = false;
    this.lookYaw = this.player.yaw;
    this.lookPitch = this.player.pitch;
    return own ? s : null;
  }

  // The view angles after only part of this frame's look motion.
  private aimAt(mark: LookMark): Aim {
    const pitch = this.player.pitch - mark.pitch;
    return { yaw: this.player.yaw - mark.yaw, pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)) };
  }

  private simStep(dt: number) {
    const nowTickMs = performance.now();
    if (this.simEpochMs < 0) this.simEpochMs = nowTickMs;
    this.simTick += 1;
    const wallTick = Math.floor((nowTickMs - this.simEpochMs) / (TICK_DT * 1000));
    if (wallTick - this.simTick > 2) this.simTick = wallTick;
    // Spectators have no local player and never pointer-lock: just age the
    // weapon beams + effects so the watched match's visuals decay normally, and
    // keep the watched-player selection valid.
    if (this.spectator) {
      this.elapsed += dt;
      this.weapon.step(dt, this.scene);
      this.effects.step(dt, this.scene);
      this.updateSpectatedTarget();
      this.viewmodelRail?.setCharge(Math.min(1, (performance.now() - this.spectatedShotMs) / (RAIL_COOLDOWN * 1000)));
      return;
    }
    if ((!this.locked && !this.pair.busy && !this.seatView.on && !this.carView.on) || this.matchOver) return;
    this.elapsed += dt;
    if (!this.net && this.localWarmupArmed && !this.inCountdown) this.offlineMs += dt * 1000;

    let input = this.input.consume();
    if (this.pair.busy) {
      if (this.pair.mayGo && (input.jumpPressed || input.forward || input.back || input.left || input.right)) this.pair.over();
      else input = still(input);
    } else if (this.seatView.on || this.carView.on) input = still(input);
    // Taunting: movement + fire are locked for the clip (gravity still applies);
    // jump cancels it and hands the controls straight back.
    const tauntLock = this.taunt !== null && !this.taunt.cancelled && this.taunt.t < this.taunt.dur;
    if (tauntLock) {
      if (input.jumpPressed) this.cancelTaunt();
      else input = still(input);
    }
    if (input.boostPressed && this.boostAim) input.boostAim = this.boostAim;
    this.boostAim = null;
    this.wantZoom = input.zoom;
    if (input.chatPressed) this.openChat(); // open the composer (guards inside)
    const dead = this.killcam !== null && !this.wakesYou(input);

    // While dead, movement is frozen — the camera is owned by the killcam in
    // render(). (Look is drained every frame in applyLook(), so it can't pile up
    // and snap the view on respawn.)
    if (this.seatView.on || ((this.pair.busy || this.carView.on) && this.player.onGround)) this.player.vel = { x: 0, y: 0, z: 0 }; // you stand or sit, whatever the floor does
    else if (!dead) {
      // Snapshot pre-step state so the viewmodel motion can react to the edges
      // this tick produces: touchdown (dip ∝ impact speed), take-off (ground /
      // air jump / boost), and dash start (inertia shove toward view space).
      const wasGround = this.player.onGround;
      const preVy = this.player.vel.y;
      const preVx = this.player.vel.x;
      const preVz = this.player.vel.z;
      const wasDashing = this.player.dashTimer > 0;
      // A training challenge's 3-2-1 holds you on the start mark too.
      this.player.medium = swimIn(mediumAt(this.map, this.matchMs()));
      this.trainingRange?.hands(input, this.player);
      this.player.step(input, dt, this.map, this.inCountdown || !!this.trainingRange?.frozen);
      const stepped = this.player.events.stepped;
      if (stepped !== 0) { // (below 0: from box to box down a slide)
        this.simPrevPos.y += stepped;
        this.stepLag = Math.max(-0.6, Math.min(0.6, this.stepLag + stepped));
      }
      const v = this.player.vel;
      const ev = this.player.events;
      if (ev.door) this.viewmodelMotion.turnedBy(ev.door.turn);
      if (ev.wallJumped) this.viewmodelMotion.onWallJump(Math.sign((v.x - preVx) * Math.cos(this.player.yaw) - (v.z - preVz) * Math.sin(this.player.yaw)));
      if (ev.boosted) this.viewmodelMotion.onBoost();
      if (!wasGround && this.player.onGround) {
        this.viewmodelMotion.onLand(-preVy);
      } else if (
        (wasGround && !this.player.onGround && v.y > 0) ||
        (!wasGround && v.y - preVy > 4)
      ) {
        this.viewmodelMotion.onJump();
      }
      if (!wasDashing && this.player.dashTimer > 0) {
        const yaw = this.player.yaw;
        const sp = Math.hypot(v.x, v.z) || 1;
        this.viewmodelMotion.onDash(
          (-v.x * Math.sin(yaw) - v.z * Math.cos(yaw)) / sp, // forward component
          (v.x * Math.cos(yaw) - v.z * Math.sin(yaw)) / sp, // lateral (+ = right)
        );
      }
      this.movementSfx(dt);
    }

    // Self-heal the local sim: a NaN (degenerate collision) or falling out of
    // the world (boosted through a seam) would otherwise be unrecoverable
    // offline — online the server force-respawns us, but offline nothing does.
    if (!dead) {
      const p = this.player.pos;
      const b = this.map.bounds;
      const finite = Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
      const voided =
        p.y < b.min.y - 6 ||
        p.x < b.min.x - 4 || p.x > b.max.x + 4 ||
        p.z < b.min.z - 4 || p.z > b.max.z + 4;
      if (!finite || voided) {
        this.player.pos = { ...pickFreeSpot(this.map, null, PLAYER_RADIUS) };
        this.faceArena(this.player.pos);
        this.player.vel = { x: 0, y: 0, z: 0 };
        this.player.onGround = false;
        this.localRespawnInvuln = LOCAL_RESPAWN_INVULN_SEC;
      }
    }

    // Boost-jump feedback: a cyan spark at the surface the player kicked off.
    if (this.player.didBoost) {
      this.player.didBoost = false;
      this.playerBoosts += 1;
      const c = this.player.boostContact;
      kickOff(getFxContext(this.scene), c, this.player.pos, this.weapon.beamColors.helix);
      this.pool?.event({ kind: 'boost', at: c });
    }

    this.weapon.step(dt, this.scene);
    this.effects.step(dt, this.scene);
    if (this.trainingRange) {
      const { pos, yaw, pitch, onGround } = this.player;
      this.trainingRange.update(dt, { pos, yaw, pitch, onGround, gun: this.weapon.cooldown });
    }
    if (this.localRespawnInvuln > 0) {
      this.localRespawnInvuln = Math.max(0, this.localRespawnInvuln - dt);
    }
    if (this.bots) {
      // Targetable entities: the local player (only while alive) + all live
      // bots. Each bot skips itself. Resolve any shots they decide to take.
      const enemies: BotTarget[] = [];
      // `invuln`: bots see your spawn protection and hold fire (they still track).
      if (!dead) enemies.push({ id: 'player', pos: this.player.pos, team: this.localTeam, invuln: this.localRespawnInvuln > 0 });
      for (const b of this.bots.bots) {
        if (b.state.alive) enemies.push({ id: b.state.id, pos: b.state.pos, team: b.getTeam() });
      }
      for (const b of this.bots.bots) {
        const q = this.botPrev.get(b.state.id) ?? { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
        q.x = b.state.pos.x; q.y = b.state.pos.y; q.z = b.state.pos.z;
        q.yaw = b.getFacing(); q.pitch = b.getAimPitch();
        this.botPrev.set(b.state.id, q);
      }
      const intents = this.bots.step(dt, this.map, enemies, this.inCountdown, mediumAt(this.map, this.matchMs()));
      // Bots' footsteps / jumps / landings (3D), from their sim motion.
      for (const b of this.bots.bots) {
        const p = b.state.pos;
        this.motionSfx.sample(b.state.id, p.x, p.y, p.z, this.elapsed, b.state.alive);
        this.heardFootfalls(b.state.id, b.footfalls, p.x, p.y, p.z);
        b.setStreak(this.streaks.get(b.state.id) ?? 0);
        if (b.gloated) this.recorder.logTaunt(b.state.id, b.loadout.emote);
        b.gloated = false;
      }
      // During the countdown bots are frozen (no intents); afterwards they frag.
      if (!this.inCountdown) for (const intent of intents) this.handleBotShot(intent);
      this.stepLocalHill(dt, dead);
      // Spawn-in effect when a bot materializes (dead→alive), so solo play shows
      // the effect too. A stable per-bot style gives variety without netcode.
      if (!this.reducedEffects) {
        for (const b of this.bots.bots) {
          const was = this.botAlive.get(b.state.id);
          if (b.state.alive && was === false) {
            const style = SPAWN_EFFECTS[hashStr(b.state.id) % SPAWN_EFFECTS.length].style;
            this.effects.spawnInBurst(
              this.scene,
              new THREE.Vector3(b.state.pos.x, b.state.pos.y, b.state.pos.z),
              style,
              this.nearCamera(b.state.pos), // a bot spawning on top of us: no column around the camera
            );
          }
          this.botAlive.set(b.state.id, b.state.alive);
        }
      }
    }

    // Cooldown-to-ready transition → reload-ready ping. Fires once per shot —
    // not for Flick's fast rail, where every ~0.3 s it would just be noise.
    const ready = this.weapon.cooldown === 0;
    if (ready && !this.weaponWasReady && !dead && this.weapon.cooldownTotal >= RAIL_COOLDOWN) {
      this.audio.play('reload-ready', 0.6);
    }
    this.weaponWasReady = ready;

    // A cancelled taunt (jump) hands aim and fire back at once, while the camera glides home.
    if (dead || this.inCountdown || !(this.trainingRange?.canFire() ?? true) || (this.taunt && !this.taunt.cancelled)) {
      this.trigger.clear();
    } else {
      // Free practice has no reload, so every press there is a shot.
      const shot = this.trigger.pull(input.firePressed, this.trainingRange?.freeFire() ? 0 : this.weapon.cooldown);
      if (shot) this.handleFire(shot.aim);
    }

    this.stepNear();

    // Position broadcast at the sim-tick rate, with idle dedup. Sending fresher
    // samples (vs the old 32Hz) reduces the snapshot-aliasing jitter remote
    // viewers see (see POS_SEND_HZ); the dedup keeps an idle player near-silent.
    if (this.net) {
      this.net.setAim(this.input.aim.kind);
      this.posSendAccumMs += dt * 1000;
      const { place } = this.net;
      const every = place && !this.onCourse() ? Math.max(1, Math.round(POS_SEND_HZ / place.up)) : 1; // ticks
      const heartbeat = place ? HUB.restMs : POS_HEARTBEAT_MS;
      const intervalMs = (1000 / POS_SEND_HZ) * every;
      if (this.posSendAccumMs >= intervalMs - 0.01) {
        this.posSendAccumMs = 0;
        // A taunt or a trade turns you; the mouse only goes round.
        const yaw = this.pair.busy ? this.pair.myYaw : this.hub && this.taunt && !this.taunt.cancelled ? this.taunt.yaw : this.player.yaw;
        const p = this.player.pos;
        const moved =
          Math.abs(p.x - this.lastSentPos.x) > POS_EPSILON ||
          Math.abs(p.y - this.lastSentPos.y) > POS_EPSILON ||
          Math.abs(p.z - this.lastSentPos.z) > POS_EPSILON ||
          Math.abs(yaw - this.lastSentYaw) > YAW_EPSILON ||
          Math.abs(this.player.pitch - this.lastSentPitch) > YAW_EPSILON;
        const nowMs = performance.now();
        const stick = this.stickSince(); // also when nothing is sent: a stick at rest says nothing
        if (moved || this.lastSentMoved || nowMs - this.lastPosSentMs >= heartbeat) {
          this.lastSentMoved = moved;
          // HOLD: the ticks since the last upload were skipped because nothing
          // changed (dedup / paused / frozen sim), so the server holds the
          // previous pose across the gap instead of gliding through it.
          const flags = this.lastSentTick >= 0 && this.simTick - this.lastSentTick > every ? POS_FLAG_HOLD : 0;
          this.net.sendPosition(p.x, p.y, p.z, yaw, this.player.pitch, this.simTick, flags, stick, stick && padNow.hands!.stick);
          this.lastSentTick = this.simTick;
          this.lastSentPos.x = p.x;
          this.lastSentPos.y = p.y;
          this.lastSentPos.z = p.z;
          this.lastSentYaw = yaw;
          this.lastSentPitch = this.player.pitch;
          this.lastPosSentMs = nowMs;
        }
      }
    }
  }

  // From the start box on until the end the server times you by your positions.
  private onCourse(): boolean {
    const { run } = hubHere.now;
    if (run?.state === 'start' || run?.state === 'gate') return true;
    const start = this.map.hub?.course?.start;
    const p = this.player.pos;
    return !!start && p.x > start.min.x - 1 && p.x < start.max.x + 1 && p.y > start.min.y - 1 && p.y < start.max.y + 1 && p.z > start.min.z - 1 && p.z < start.max.z + 1;
  }

  // Local prediction of whether a shot hit a remote player, mirroring the
  // server's lag-comp raycast: same hitbox dims (PLAYER_RADIUS × PLAYER_HEIGHT),
  // same headshot fraction, same skip rules (spawn-invuln, friendly fire in TDM,
  // dead/hidden), capped at the wall distance. Cast against the RENDERED
  // (interpolated, delayed) positions — exactly what the server rewinds to — so
  // the prediction agrees with the authoritative result the vast majority of the
  // time. Used only to show instant hit feedback; never touches score.
  private predictRemoteHit(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
  ): { hit: boolean; headshot: boolean } {
    if (!this.net || this.hub) return { hit: false, headshot: false }; // in the Plaza it hurts nobody
    const tdm = this.teamGame;
    const localTeam = this.net.localTeam;
    let bestT = maxDist;
    let hit = false;
    let headshot = false;
    // Raycast the freshly-interpolated snapshot positions (net.remotes) — the
    // exact positions the server rewinds to at our renderTime. Players hidden
    // during their killcam / dropped are absent from net.remotes, so skipped.
    for (const [, snap] of this.net.remotes) {
      if (snap.invulnMs > 0) continue; // protected — server won't count it
      if (tdm && localTeam != null && snap.team === localTeam) continue; // friendly fire off
      const px = snap.pos.x;
      const py = snap.pos.y;
      const pz = snap.pos.z;
      this.tmpAabb.min.x = px - PLAYER_RADIUS;
      this.tmpAabb.min.y = py;
      this.tmpAabb.min.z = pz - PLAYER_RADIUS;
      this.tmpAabb.max.x = px + PLAYER_RADIUS;
      this.tmpAabb.max.y = py + PLAYER_HEIGHT;
      this.tmpAabb.max.z = pz + PLAYER_RADIUS;
      const t = rayAabb(origin, dir, this.tmpAabb);
      if (t == null || t <= 0 || t >= bestT) continue;
      bestT = t;
      hit = true;
      const hitY = origin.y + dir.y * t;
      headshot = hitY >= py + PLAYER_HEIGHT * BOT_HEADSHOT_THRESHOLD;
    }
    return { hit, headshot };
  }

  // What the training range (training/index.ts) needs from here.
  private trainingWishes: TrainingWishes | null = null;
  setTrainingWishes(w: TrainingWishes) {
    this.trainingWishes = w;
    if (this.trainingRange) this.trainingRange.wishes = w;
  }
  private trainingHost(): TrainingHost {
    return {
      scene: this.scene,
      map: this.map,
      floors: this.map.boxes,
      teleport: (pos, yaw) => {
        this.player.pos = { ...pos };
        this.player.resetMotion();
        if (yaw === null) return;
        this.player.yaw = yaw;
        this.player.pitch = 0;
        this.emitHud();
      },
      reload: () => {
        this.weapon.cooldown = 0;
        this.weaponWasReady = true;
      },
      beam: (from, to) => {
        const end = new THREE.Vector3(to.x, to.y, to.z);
        this.weapon.spawnBeam(from.clone(), end, this.scene, undefined, undefined, this.map);
        this.railPassed(from, end);
        this.audio.playAt('fire', from.x, from.y, from.z, 0.4);
      },
      hurt: (dead) => {
        if (!this.reducedEffects) this.damageFlash = 1;
        this.audio.death(dead ? 1 : 0.3);
        if (dead) this.addShake(SHAKE_DEATH);
      },
      steps: (id, pos, plants) => {
        this.motionSfx.sample(id, pos.x, pos.y, pos.z, this.elapsed, true);
        this.heardFootfalls(id, plants, pos.x, pos.y, pos.z);
      },
      arrive: (pos) => {
        if (!this.reducedEffects) this.effects.spawnInBurst(this.scene, new THREE.Vector3(pos.x, pos.y, pos.z), 'beam', this.nearCamera(pos));
      },
      cue: (name) => {
        if (name === 'pick' || name === 'go') playUi(name === 'go' ? 'uiConfirm' : 'uiClick');
        else this.audio.sting(name === 'gate' ? 'objective' : name === 'best' ? 'victory' : 'reward');
      },
    };
  }

  // The shot goes for what is on the player's screen: from the eye as last drawn,
  // at the enemies as last drawn, along `clickAim` (the view at the press) or, for
  // a press that waited for the reload, the view now. Leaving from the sim's own
  // position instead put a strafing player's shots up to two ticks to the side.
  private handleFire(clickAim: Aim | null) {
    const aim = clickAim ?? this.player;
    const from = this.seenEyeOk ? this.seenEye : this.player.pos;
    this.tmpEuler.set(aim.pitch, aim.yaw, 0, 'YXZ');
    this.tmpForward.set(0, 0, -1).applyEuler(this.tmpEuler);
    this.tmpRight.set(1, 0, 0).applyEuler(this.tmpEuler);
    this.tmpUp.set(0, 1, 0).applyEuler(this.tmpEuler);
    const eye = new THREE.Vector3(from.x, from.y + EYE_HEIGHT, from.z);
    if (this.shoulder.active) this.tmpForward.copy(underCrosshair(this.shoulder.at, eye, aim.yaw, aim.pitch, this.map.boxes));
    const muzzle = eye.addScaledVector(this.tmpForward, 0.3);
    // The VISIBLE beam leaves the gun muzzle (lower-right of the eye, tracking
    // the viewmodel offset) instead of the crosshair, so it never blocks POV.
    // Hits + the server shot still use `muzzle` (eye) so aim stays exact.
    const [right, up] = beamFrom(this.gunHold, this.viewmodelOffset);
    this.tmpBeamOrigin
      .set(from.x, from.y + EYE_HEIGHT, from.z)
      .addScaledVector(this.tmpRight, right)
      .addScaledVector(this.tmpUp, up)
      .addScaledVector(this.tmpForward, 0.5);
    if (this.shoulder.active) this.tauntBody?.gunMuzzle(this.tmpBeamOrigin);

    // Bots are resolved locally; remote players are resolved by the SERVER
    // (lag-compensated). So the local raycast only carries bots — the wall
    // distance (result.end) becomes the shot's range cap sent to the server.
    const targets: RailTarget[] = [];
    const bots = this.bots?.bots ?? [];
    for (const b of bots) {
      if (!b.state.alive) continue;
      // TDM: can't hit teammates (friendly fire off) — leave them off the raycast.
      if (this.localTeam != null && b.getTeam() === this.localTeam) continue;
      targets.push({
        kind: 'bot',
        id: b.state.id,
        name: b.state.name,
        bounds: b.bounds(),
        headshotY: b.state.pos.y + BOT_HEIGHT * BOT_HEADSHOT_THRESHOLD,
        centerY: b.centerY(),
      });
    }
    // Training-range targets are raycast just like bots (collateral allowed).
    if (this.trainingRange) targets.push(...this.trainingRange.targets());

    // Training range free practice: drop the rail cooldown so players can drill
    // fast flick shots. firePressed is edge-triggered, so this is one shot per
    // click — not full-auto. Challenges keep the real cooldown. (See the
    // matching reset after the shot lands.)
    const trainingShot = this.trainingRange?.freeFire() ?? false;
    if (trainingShot) this.weapon.cooldown = 0;
    const result = this.weapon.fire(
      muzzle,
      this.tmpForward,
      this.scene,
      this.map.boxes,
      targets,
      this.tmpBeamOrigin,
      this.map,
    );
    // Cooldown blocked the shot → no SFX, no side effects.
    if (!result) return;

    // Firing ends your spawn grace (offline vs bots; the server does the same for
    // online play) — no shooting from behind protection.
    if (this.localRespawnInvuln > 0) this.localRespawnInvuln = 0;

    // Real shot: play fire SFX exactly once. The weapon already set cooldown.
    // In training, clear the cooldown again and keep weaponWasReady true so the
    // reload-ready ping doesn't replay after every shot.
    this.weaponWasReady = trainingShot;
    if (trainingShot) this.weapon.cooldown = 0;
    this.fireWasAirborne = !this.player.onGround;
    if (!this.serverCounts()) this.playerShotsFired += 1;
    // Record the visible beam so the Play-of-the-Match replay can re-draw it.
    if (this.shoulder.active) this.tauntBody?.notifyFire(this.weapon.beamColors.helix);
    this.railPassed(muzzle, result.end);
    this.recorder.logShot({
      origin: { x: this.tmpBeamOrigin.x, y: this.tmpBeamOrigin.y, z: this.tmpBeamOrigin.z },
      end: { x: result.end.x, y: result.end.y, z: result.end.z },
      killerId: 'you',
    });
    this.lastShotMs = performance.now();
    // Offline bots hear the shot (and flinch from one that passes close).
    this.bots?.hearShot(
      { x: this.tmpBeamOrigin.x, y: this.tmpBeamOrigin.y, z: this.tmpBeamOrigin.z },
      { x: result.end.x, y: result.end.y, z: result.end.z },
      'player',
      this.localTeam,
    );
    this.audio.play('fire', 0.55);
    if (!trainingShot) this.audio.chargeStart(this.weapon.cooldown); // coils recharge hum
    this.addShake(SHAKE_FIRE * 0.3 * fxLevels.push);
    // Weapon feedback: two-stage gun kick + muzzle bloom (viewmodelMotion), punch
    // the view up, flash the muzzle, and spike the gun's energy glow (all decay
    // back over the next few frames).
    this.viewmodelMotion.onFire();
    padNow.hands?.feel('shot');
    this.viewKick = this.reducedEffects ? 0 : 0.032 * fxLevels.push; // camera pitch-punch — gated for reduced motion
    if (this.viewmodelGlow) this.viewmodelGlow.emissiveIntensity = 4.5;
    this.effects.spawnMuzzleFlash(this.scene, this.tmpBeamOrigin, this.weapon.beamColors.core, this.tmpForward, !this.shoulder.active);

    // The training range: its robots and signs. A kill gets a frag's feedback.
    if (this.trainingRange) {
      const hits = result.hits.map((h) => ({ id: h.target.id, head: h.headshot }));
      const kills = this.trainingRange.shot(from, { yaw: aim.yaw, pitch: aim.pitch }, hits, result.end, this.killEffectStyle);
      for (const k of kills) this.spawnKillEffect(k.pos, k.head, this.killEffectStyle, 'you');
      if (kills.length) {
        const headshot = kills[0].head;
        this.audio.killConfirm(headshot, 0.6);
        this.audio.hitConfirm(headshot, 0.5);
        this.hitMarker = {
          id: this.nextEventId++,
          kind: headshot ? 'headshot' : 'kill',
          remaining: HIT_MARKER_KILL_DURATION_SEC,
          total: HIT_MARKER_KILL_DURATION_SEC,
        };
        this.fireKillFeedback(headshot);
      }
      this.emitHud();
    }

    // Hand the shot to the server for authoritative, lag-compensated hit
    // detection against remote players. maxDist = distance to the nearest wall.
    if (this.net) {
      const maxDist = muzzle.distanceTo(result.end);
      // `remotes` still holds the enemies as last drawn, and sendShot reports the
      // time they were posed at, so the prediction below and the server's rewind
      // both look at what the player aimed at.
      this.net.sendShot(
        { x: muzzle.x, y: muzzle.y, z: muzzle.z },
        { x: this.tmpForward.x, y: this.tmpForward.y, z: this.tmpForward.z },
        maxDist,
      );
      // Predicted hit feedback. We render remotes at the same delayed positions
      // the server rewinds to, so a local raycast against them (with the server's
      // hitbox dims + the same invuln/team/wall rules) matches the authoritative
      // result almost always — so show the hitmarker + confirm tick NOW instead
      // of a full round-trip later. Purely cosmetic: the kill, killfeed, medals,
      // and score still come from the server's `kill` broadcast (handleNetKill),
      // which de-dupes the sound against this prediction.
      // Only predict when the buffer is healthy (we're interpolating, so the
      // rendered remotes match what the server will rewind to). If we're
      // extrapolating (underrun), the remotes are ahead of the server's truth,
      // so a local "hit" would likely ghost — wait for the server's kill.
      const pred = this.net.extrapolating
        ? { hit: false, headshot: false }
        : this.predictRemoteHit(muzzle, this.tmpForward, maxDist);
      if (pred.hit) {
        this.predictedHitMs = performance.now();
        padNow.hands?.feel('hit');
        this.hitMarker = {
          id: this.nextEventId++,
          kind: pred.headshot ? 'headshot' : 'kill',
          remaining: HIT_MARKER_KILL_DURATION_SEC,
          total: HIT_MARKER_KILL_DURATION_SEC,
        };
        this.audio.hitConfirm(pred.headshot, 0.5);
        this.emitHud();
      }
    }

    if (result.hits.length === 0) {
      // Nothing but wall: hear where it struck. (Online, `predictedHitMs` is this
      // shot's when it looked like a hit.)
      const wall = muzzle.distanceTo(result.end) < RAIL_RANGE - 1;
      if (wall && this.predictedHitMs < this.lastShotMs) {
        this.audio.wallHit(stuffAt(this.map, result.end), result.end.x, result.end.y, result.end.z, 0.5);
      }
      return; // missed every bot
    }

    // Local bot kills resolve immediately. (Remote-player kills are decided by
    // the server via the shot above and arrive through handleNetKill.)
    let firstHitHeadshot = false;
    let anyHit = false;
    const xp: KillXpPart[] = [];

    for (const hit of result.hits) {
      if (hit.target.kind !== 'bot') continue;
      anyHit = true;
      if (!firstHitHeadshot && hit === result.hits[0]) {
        firstHitHeadshot = hit.headshot;
      }
      this.effects.spawnHitFlash(this.scene, hit.point, 0xffd1d8);

      const bot = bots.find((b) => b.state.id === hit.target.id);
      if (!bot) continue;
      const midAir = this.fireWasAirborne;
      const special = hit.headshot ? 'headshot' : midAir ? 'mid-air' : null;
      this.spawnKillEffect(
        new THREE.Vector3(bot.state.pos.x, bot.centerY(), bot.state.pos.z),
        hit.headshot,
        this.killEffectStyle,
        'you',
      );
      bot.kill(this.killEffectStyle);
      this.streaks.delete(bot.state.id);
      this.recorder.logKill({
        killerId: 'you',
        victimId: bot.state.id,
        headshot: hit.headshot,
        killerName: this.playerName,
        victimName: hit.target.name,
        hit: { ...bot.state.pos },
        shot: this.localShotFacts('you', this.player.pos, bot.state.id, bot.state.pos),
        hill: this.localHill?.killAt('you', bot.state.id),
      });
      this.botDeathCounts.set(
        bot.state.id,
        (this.botDeathCounts.get(bot.state.id) ?? 0) + 1,
      );
      this.kills += 1;
      if (!this.localHill) this.playerFrags += 1; // on the hill only the seconds count
      if (hit.headshot) this.playerHeadshots += 1;
      this.audio.killConfirm(hit.headshot, 0.7);
      this.audio.hitConfirm(hit.headshot, 0.5);
      this.pushKillfeed({
        killer: this.playerName,
        killerLocal: true,
        victim: hit.target.name,
        weapon: 'rail',
        special,
      });
      const medals = this.medals.onKill(this.elapsed, {
        midAir,
        headshot: hit.headshot,
        firstBlood: this.claimFirstBlood(),
      });
      this.awardMedals(medals);
      xp.push(...this.killXp.kill(this.elapsed, { headshot: hit.headshot }));
    }

    if (anyHit) {
      this.playerShotsHit += 1;
      this.hitMarker = {
        id: this.nextEventId++,
        kind: firstHitHeadshot ? 'headshot' : 'kill',
        remaining: HIT_MARKER_KILL_DURATION_SEC,
        total: HIT_MARKER_KILL_DURATION_SEC,
      };
      // Prominent kill confirmation on EVERY frag (offline path — the online
      // path sets this in handleNetKill). result.hits[0] is the nearest victim.
      this.killConfirm = {
        id: this.nextEventId++,
        victimName: result.hits[0].target.name,
        headshot: firstHitHeadshot,
        remaining: KILL_CONFIRM_DURATION_SEC,
        total: KILL_CONFIRM_DURATION_SEC,
        xp,
      };
      this.fireKillFeedback(firstHitHeadshot);
      this.checkMatchEnd();
    }
  }

  // ── Bot combat: resolve a bot's fired shot against the world ──────────────
  private handleBotShot(intent: BotFireIntent) {
    // Every intent is one shot fired — count it for the bot's accuracy.
    this.botShotsFired.set(intent.botId, (this.botShotsFired.get(intent.botId) ?? 0) + 1);
    const origin = new THREE.Vector3(intent.origin.x, intent.origin.y, intent.origin.z);
    const dir = new THREE.Vector3(intent.dir.x, intent.dir.y, intent.dir.z).normalize();
    const o = intent.origin;
    const d = { x: dir.x, y: dir.y, z: dir.z };

    // Nearest wall caps the beam + the shot.
    let wallT = RAIL_RANGE;
    for (const b of this.map.boxes) {
      const t = rayAabb(o, d, b);
      if (t !== null && t > 0 && t < wallT) wallT = t;
    }

    // Nearest victim (player + other bots) closer than the wall.
    let victimKind: 'player' | 'bot' | null = null;
    let victimId = '';
    let victimName = '';
    let victimPos: { x: number; y: number; z: number } | null = null;
    let bestT = wallT;
    // TDM: a bot never hits its own team — skip the player (if same team) and any
    // same-team bot when resolving the shot (friendly fire is off).
    const playerIsTeammate = intent.team != null && this.localTeam === intent.team;
    if (this.killcam === null && this.localRespawnInvuln <= 0 && !playerIsTeammate) {
      const t = rayAabb(o, d, this.playerBounds());
      if (t !== null && t > 0 && t < bestT) {
        bestT = t;
        victimKind = 'player';
        victimId = 'player';
        victimName = this.playerName;
        victimPos = { ...this.player.pos };
      }
    }
    if (this.bots) {
      for (const b of this.bots.bots) {
        if (!b.state.alive || b.state.id === intent.botId) continue;
        if (intent.team != null && b.getTeam() === intent.team) continue; // teammate — friendly fire off
        const t = rayAabb(o, d, b.bounds());
        if (t !== null && t > 0 && t < bestT) {
          bestT = t;
          victimKind = 'bot';
          victimId = b.state.id;
          victimName = b.state.name;
          victimPos = { ...b.state.pos };
        }
      }
    }

    // Visible beam to the impact point (enemy fire reveals positions).
    const end = origin.clone().addScaledVector(dir, victimPos ? bestT : wallT);
    // The VISIBLE beam + discharge leave the bot's gun muzzle (the hit ray
    // above stays on the eye line), so the flash sits on the claw it came from.
    const shooter = this.bots?.bots.find((b) => b.state.id === intent.botId);
    const visible = shooter?.gunMuzzle(this.tmpBotMuzzle) ?? origin;
    this.weapon.spawnBeam(visible, end, this.scene, undefined, undefined, this.map);
    this.railPassed(intent.origin, end);
    // A bot holding a gun flashes its own muzzle claw; the world flash is only
    // the fallback (a gunless capsule).
    if (!shooter?.gunMuzzle(this.tmpBotMuzzle)) this.effects.spawnMuzzleFlash(this.scene, visible, undefined, dir);
    shooter?.notifyFire(RAIL_HELIX_COLOR);
    this.recorder.logShot({
      origin: { x: visible.x, y: visible.y, z: visible.z }, // the beam as drawn (gun muzzle)
      end: { x: end.x, y: end.y, z: end.z },
      killerId: intent.botId,
    });
    // Spatialized so you can hear which direction a bot is firing from.
    this.audio.playAt('fire', origin.x, origin.y, origin.z, 0.4);
    if (!victimKind) this.hearRail(origin, end);
    // …and the other bots hear it too.
    this.bots?.hearShot(intent.origin, { x: end.x, y: end.y, z: end.z }, intent.botId, intent.team);
    if (!victimKind || !victimPos) return;
    // A bot scoring the match's first kill consumes First Blood, so the local
    // player can't later claim it for what is really the second kill.
    this.claimFirstBlood();

    // Landed on someone (instagib = every hit is a kill) → count for accuracy.
    this.botShotsHit.set(intent.botId, (this.botShotsHit.get(intent.botId) ?? 0) + 1);
    this.effects.spawnHitFlash(this.scene, end, 0xffd1d8);
    const deadId = victimKind === 'player' ? 'you' : victimId;
    const shot = this.localShotFacts(intent.botId, shooter?.state.pos ?? intent.origin, deadId, victimPos);
    this.recorder.logKill({
      killerId: intent.botId,
      victimId: deadId,
      headshot: false,
      killerName: intent.botName,
      victimName,
      hit: victimPos,
      shot,
      hill: this.localHill?.killAt(intent.botId, deadId),
    });
    if (victimKind === 'player') {
      this.handleLocalDeath(intent.botName, intent.botId);
    } else {
      const victim = this.bots?.bots.find((b) => b.state.id === victimId);
      if (victim) {
        const finisher = this.botFinisher(intent.botId);
        this.spawnKillEffect(
          new THREE.Vector3(victim.state.pos.x, victim.centerY(), victim.state.pos.z),
          false,
          finisher,
          intent.botId,
        );
        victim.kill(finisher);
        this.botDeathCounts.set(victimId, (this.botDeathCounts.get(victimId) ?? 0) + 1);
        this.audio.gibAt(victim.state.pos.x, victim.centerY(), victim.state.pos.z, 0.6);
      }
      this.pushKillfeed({
        killer: intent.botName,
        killerLocal: false,
        victim: victimName,
        weapon: 'rail',
        special: null,
      });
    }
    if (!this.localHill) this.botFrags.set(intent.botId, (this.botFrags.get(intent.botId) ?? 0) + 1);
    this.streaks.set(intent.botId, (this.streaks.get(intent.botId) ?? 0) + 1);
    this.streaks.delete(victimId);
    // Now and then a bot celebrates a frag with its emote (solo variety).
    // Purely visual (the bot keeps moving and shooting) and the roll is always taken,
    // so the sim — and the weekly challenge — never depends on reducedEffects.
    const roll = Math.random();
    if (victimKind === 'player') {
      const eyes = this.bots?.bots.filter((b) => b !== shooter && b.state.alive).map((b) => b.state.pos) ?? [];
      if (shooter && mayGloat(this.map.boxes, shooter.state.pos, eyes, roll)) shooter.gloat();
    } else if (roll < 0.07 && shooter?.taunt()) {
      this.recorder.logTaunt(intent.botId, shooter.loadout.emote);
    }
    this.checkMatchEnd();
  }

  // What an offline shot was (online the server says; see shotFacts).
  private localShotFacts(killerId: string, from: Vec3, victimId: string, at: Vec3): ShotFacts {
    const t = this.recorder.durationSec;
    return shotFacts({
      boxes: this.map.boxes,
      t,
      from,
      at,
      shooter: this.recorder.track(killerId, t),
      victim: this.recorder.track(victimId, t),
    });
  }

  private playerBounds(): AABB {
    const p = this.player.pos;
    return {
      min: { x: p.x - PLAYER_RADIUS, y: p.y, z: p.z - PLAYER_RADIUS },
      max: { x: p.x + PLAYER_RADIUS, y: p.y + PLAYER_HEIGHT, z: p.z + PLAYER_RADIUS },
    };
  }

  // Local (single-player vs bots) death + respawn. Mirrors the multiplayer
  // victim branch of handleNetKill but for a bot killer.
  private handleLocalDeath(killerName: string, killerId: string) {
    if (this.killcam) return;
    this.openKillcam(killerId, killerName);
    // Respawn out of sight of every live enemy bot, away from where we died.
    noteSoloDeath(this.map, this.player.pos);
    const alive = this.bots?.bots.filter((b) => b.state.alive) ?? [];
    const foes = alive.filter((b) => this.localTeam == null || b.getTeam() !== this.localTeam);
    const spot = soloSpawn(this.map, foes.map((b) => ({ pos: b.state.pos, yaw: null })), alive.map((b) => b.state.pos));
    this.player.pos = { x: spot.x, y: spot.y, z: spot.z };
    this.faceArena(spot);
    this.player.vel = { x: 0, y: 0, z: 0 };
    this.player.onGround = false;
    this.weapon.cooldown = 0;
    this.weaponWasReady = true;
    this.audio.death(1); // (also cuts the recharge hum)
    this.medals.onDeath();
      this.killXp.died();
    this.viewmodelMotion.cancelInspect(true);
    this.playerDeaths += 1;
    // Invuln spans the killcam plus a short grace once you respawn.
    this.localRespawnInvuln = KILLCAM_DURATION_SEC + LOCAL_RESPAWN_INVULN_SEC;
    this.pushKillfeed({
      killer: killerName,
      killerLocal: false,
      victim: this.playerName,
      weapon: 'rail',
      special: null,
    });
    this.emitHud(); // (the page's part of the hit is on the same frame)
  }

  // Offline TDM team frag totals [team0, team1] = each team's members' frags.
  private teamFragTotals(): [number, number] {
    const totals: [number, number] = [0, 0];
    if (this.localTeam === 0) totals[0] += this.playerFrags;
    else if (this.localTeam === 1) totals[1] += this.playerFrags;
    if (this.bots) {
      for (const b of this.bots.bots) {
        const t = b.getTeam();
        if (t === 0 || t === 1) totals[t] += this.botFrags.get(b.state.id) ?? 0;
      }
    }
    return totals;
  }

  private checkMatchEnd() {
    // Multiplayer match-end is server-authoritative (it triggers the map vote),
    // training is endless — only local/bot matches end client-side.
    if (this.matchOver || this.training || this.net) return;
    if (this.localHill) return; // the hill says when (stepLocalHill)
    // TDM: first TEAM to the team frag limit wins.
    if (this.botMode === 'tdm' && this.localTeam != null) {
      const [t0, t1] = this.teamFragTotals();
      if (Math.max(t0, t1) >= TDM_FRAG_LIMIT) {
        const mine = this.localTeam === 0 ? t0 : t1;
        const other = this.localTeam === 0 ? t1 : t0;
        this.endMatch(mine >= other);
      }
      return;
    }
    // FFA / Duel: first PLAYER to the frag limit wins (duel is a 1v1 race).
    const limit = this.botMode === 'duel' ? DUEL_FRAG_LIMIT : MATCH_FRAG_LIMIT;
    const counts = [this.playerFrags];
    if (this.bots) {
      for (const b of this.bots.bots) counts.push(this.botFrags.get(b.state.id) ?? 0);
    }
    counts.sort((a, b) => b - a);
    const top = counts[0];
    if (top >= limit) {
      this.endMatch(this.playerFrags >= top); // you win iff you (co-)lead
    }
  }

  private endMatch(won: boolean) {
    if (this.matchOver) return;
    this.matchOver = true;
    this.matchWon = won;
    this.audio.stopAmbience(); // the room tone fades under the results screen
    // Release the cursor and freeze the sim; the client shows a results screen.
    this.input.free();
    // Reveal the results — deferred until the whole cinematic finishes. The
    // Victory / Defeat callout fires earlier, on the final kill's last frame.
    const reveal = () => this.onMatchEnd(this.collectStats(won));
    this.finalBoard = this.scoreboard();
    const [t0, t1] = this.teamFragTotals();
    const team = !this.teamGame ? null : t0 >= t1 ? 0 : 1;
    if (this.startCinematic(reveal, won, winnerOf(this.finalBoard, team), null, undefined, team)) {
      this.emitHud(); // surface the cinematic now; reveal() fires when it ends
    } else {
      reveal();
      this.emitHud();
    }
  }

  // ── Final kill + play of the game (replay-cinematic.ts) ────────────────────

  // Returns false when there's nothing to show (the caller then goes straight to
  // the results). `onDone` runs once the whole of it ends or is skipped.
  private startCinematic(
    onDone: () => void,
    won: boolean,
    winnerId: string | null,
    endsAt: number | null,
    play: PlayPick | null | undefined,
    winnerTeam: number | null,
  ): boolean {
    this.recordUnseen();
    const last = this.recorder.kills[this.recorder.kills.length - 1];
    const late = last ? last.t + TAIL_RECORD_SEC + 0.05 - this.recorder.durationSec : 0;
    this.forgetHeads();
    const started = this.cine.begin({
      won,
      winnerId,
      team: winnerTeam === null ? null : { side: winnerTeam, scores: this.teamTotals(this.finalBoard) },
      play,
      endedByKill: (!this.localHill && (!this.net || play === undefined)) || late > -0.5,
      hill: this.localHill ? (id) => (winnerTeam === null ? id === winnerId : this.recorder.profiles.get(id)?.team === winnerTeam) : undefined,
      endsAt,
      tailSec: this.net ? Math.min(TAIL_MAX_SEC, Math.max(TAIL_SEC, late)) : TAIL_SEC,
      onDone,
    });
    if (!started) {
      if (winnerId) this.speakVerdict(won);
      return false;
    }
    const fell = this.killcam?.deathPos ?? null; // dying to the match-ending shot leaves one running
    this.closeKillcam();
    this.fellAt = fell;
    window.addEventListener('keydown', this.skipKeyHandler, true);
    return true;
  }

  private speakVerdict(won: boolean) {
    const line = won ? 'victory' : 'defeat';
    if (playTune(this.tuneOf(won))) setTimeout(() => this.audio.say(line), TUNE_FIRST_MS);
    else {
      this.audio.sting(line);
      this.audio.say(line);
    }
  }

  private tuneOf(won: boolean) {
    const place = this.finalBoard.findIndex((s) => s.isLocal) + 1;
    return tuneFor({ won, place, people: this.finalBoard.length, sides: this.teamGame, seconds: this.elapsed - this.matchFrom });
  }

  // Space skips the part that is on, for you only (a held key doesn't count).
  private readonly skipKeyHandler = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || e.repeat || this.chatOpen) return;
    const el = e.target as HTMLElement | null;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    e.preventDefault();
    e.stopPropagation();
    this.cine.skip();
  };

  private cinematicHost(): CinematicHost {
    return {
      recorder: this.recorder,
      stage: this.stage,
      audio: this.audio,
      opening: this.openings,
      prepareOpening: (id) => {
        const p = this.recorder.profiles.get(id);
        if (p) this.openings.prepare(id, p, `#${this.railColorsOf(id).helix.toString(16).padStart(6, '0')}`);
      },
      makePlayer: () => this.makeReplayPlayer(),
      borrowBody: (id) => this.borrowReplayBody(id),
      returnBody: (b) => this.releaseReplayActor(b),
      starGun: (id) => (id === null ? this.restoreReplayViewmodel() : this.setReplayViewmodel(id)),
      clearFx: () => this.effects.clear(this.scene),
      boxes: () => this.map.boxes,
      crosshairOf: (id) => (id === 'you' ? '' : this.recorder.profiles.get(id)?.crosshair ?? ''),
      killsOf: (id) => this.finalBoard.find((s) => s.id === id)?.frags ?? null,
      headOf: (id) => this.heads.get(id) ?? null,
      wantHeads: (ids, now) => this.wantHeads(ids, now),
      wantPictures: (ids) => {
        holdPictures(ids.map((id) => starOf(this.recorder, id).card));
        for (const id of ids) void prepareArms(bodyOfLooks(this.recorder.profiles.get(id)?.looks));
      },
      reduced: () => this.reducedEffects,
      verdict: (won) => this.speakVerdict(won),
      announcePlay: (within) => this.audio.say('play-of-the-game', { within }),
      changed: () => {
        if (!this.cine.active) window.removeEventListener('keydown', this.skipKeyHandler, true);
        if (!this.cine.filming) {
          this.camera.fov = this.baseFov;
          this.camera.updateProjectionMatrix();
        }
        this.emitHud();
      },
    };
  }

  // ── Small pictures of the players (replay-stage.ts) ────────────────────────

  // Their heads, for the row over the plate: one per frame while the last live
  // picture runs, whatever is left when the replays begin.
  private wantHeads(ids: readonly string[], now: boolean) {
    for (const id of ids) if (!this.heads.has(id) && !this.headsWanted.includes(id)) this.headsWanted.push(id);
    while (now && this.headsWanted.length) this.drawNextHead();
  }

  private drawNextHead() {
    const id = this.headsWanted.shift();
    if (id === undefined) return;
    this.heads.set(id, this.pictureOf(id, 'head'));
  }

  private forgetHeads() {
    this.heads.clear();
    this.headsWanted.length = 0;
  }

  // Inside a frame and before its picture: it is drawn on the canvas (replay-solo.ts).
  private pictureOf(id: string, kind: PictureKind): HTMLCanvasElement | null {
    const body = this.contextLost ? null : this.borrowReplayBody(id);
    if (!body) return null;
    const made = this.stage.picture(this.renderer, body, kind, this.postFx.composed);
    this.releaseReplayActor(body);
    return made;
  }

  // Somebody was pressed on the board or the results: who they are, and them from
  // the belt up, with the next frame.
  playerCard(netId: string): { star: ReplayStar; bust: Promise<HTMLCanvasElement | null> } | null {
    const id = this.replayId(netId);
    if (!this.recorder.profiles.has(id)) return null;
    const hands = prepareArms(bodyOfLooks(this.recorder.profiles.get(id)?.looks));
    const bust = hands.then(() => new Promise<HTMLCanvasElement | null>((done) => {
      // (Not while a replay has everyone's bodies.)
      this.busts.push(() => done(this.replay || this.stage.active ? null : this.pictureOf(id, 'bust')));
    }));
    return { star: starOf(this.recorder, id), bust };
  }

  // The page's picture for part `id` covers the window: the robot may come.
  pictureDown(id: number) {
    if (this.cine.pom?.id === id) this.stage.pictureDown();
  }

  // Team kills [red, blue], those of people who have left since included.
  private teamTotals(board: readonly PlayerScore[]): [number, number] {
    const totals: [number, number] = [this.net?.match?.teamBase[0] ?? 0, this.net?.match?.teamBase[1] ?? 0];
    for (const s of board) if (s.team === 0 || s.team === 1) totals[s.team] += s.frags;
    return totals;
  }

  // The match's final standings, the last frag included.
  getFinalScores(): PlayerScore[] {
    return this.finalBoard;
  }

  // For the results: who won, by the server's word (undefined: offline, count),
  // and the opponent who left a duel, who is on no board any more.
  getVerdict(): { winner: string | 0 | 1 | null | undefined; left: PlayerScore | null } {
    const gone = this.net && this.netMode === 'duel' && this.finalBoard.length < 2;
    return { winner: this.net ? this.winner : undefined, left: gone ? this.rival : null };
  }

  // What the results row borrows. Its owner takes it down with overlay(null).
  rowHost() {
    return {
      world: this.scene, camera: this.camera, effects: this.effects, low: this.lowSpec, bloom: 0.1, renderer: this.renderer,
      overlay: (o: WorldOverlay | null) => (o ? void (this.row = o) : this.endRow()),
      warm: (o: THREE.Object3D) => this.postFx.prewarm(o, 'overlay').catch(() => undefined),
      hold: (on: boolean) => this.rest('row', on),
    };
  }

  // Keep the last picture and draw no more, until every reason is gone.
  rest(why: string, on: boolean) {
    if (on) this.resting.add(why);
    else this.resting.delete(why);
  }

  private endRow() {
    this.resting.delete('row');
    if (!this.row) return;
    this.row = null;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  // The star's first-person gun for a replay segment: their finish (model, sheen,
  // festive) instead of yours; your own gun when you're the star. Restored by
  // restoreReplayViewmodel() when the cinematic ends.
  private setReplayViewmodel(starId: string) {
    if (starId === 'you') {
      this.restoreReplayViewmodel();
      this.replayVmActive = true; // streak from the replay is driven per frame
      this.replayVmStreak = -1;
      return;
    }
    const looks = (this.replayVmLooks = this.recorder.profiles.get(starId)?.looks);
    const id = looks?.finish?.d;
    const finishId = id && isRailgunFinish(id) ? id : DEFAULT_RAILGUN_FINISH;
    this.replayVmActive = true;
    if (finishId !== this.viewmodelFinishOverride) {
      this.viewmodelFinishOverride = finishId;
      this.buildViewmodel();
    }
    this.dressReplayViewmodel();
  }

  private dressReplayViewmodel() {
    const vm = this.viewmodelRail;
    if (vm && this.viewmodelFinishOverride) {
      applyFinishLook(vm, this.replayVmLooks?.finish, this.replayVmLooks);
      asV3(vm).setStrangeKills?.(null);
    }
    this.replayVmStreak = -1;
  }

  private restoreReplayViewmodel() {
    if (!this.replayVmActive) return;
    this.replayVmActive = false;
    if (this.viewmodelFinishOverride !== null) {
      this.viewmodelFinishOverride = null;
      this.buildViewmodel();
    }
    this.applyViewmodelV3(true);
  }

  private makeReplayPlayer(): ReplayPlayer {
    return new ReplayPlayer({
      scene: this.scene,
      camera: this.camera,
      botModel: this.botModel,
      map: this.map,
      // Each shooter's rail in their colour; the star's leaves the barrel of the
      // first-person gun on screen (the recorded origin when it isn't drawn).
      spawnBeam: (o, e, shooterId, star) => {
        const c = this.railColorsOf(shooterId);
        const from = star && liveViewmodelMuzzle(this.tmpReplayMuzzle)
          ? this.tmpReplayMuzzle.clone()
          : new THREE.Vector3(o.x, o.y, o.z);
        this.weapon.spawnBeam(from, new THREE.Vector3(e.x, e.y, e.z), this.scene, c.core, c.helix, this.map, c.mode);
        this.railPassed(o, e);
      },
      spawnMuzzleFlash: (at) =>
        this.effects.spawnMuzzleFlash(this.scene, new THREE.Vector3(at.x, at.y, at.z)),
      railHelix: (id) => this.railColorsOf(id).helix,
      boxes: () => this.map.boxes,
      starViewmodel: true,
      plates: 'small',
      acquireActor: (id, name) => this.acquireReplayActor(id, name),
      releaseActor: (actor) => this.releaseReplayActor(actor),
      // The killer's recorded finisher (their Look) decides the burst.
      spawnKillEffect: (at, headshot, killerId, finisher) => this.spawnKillEffect(at, headshot, finisher, killerId),
      finisherFor: (killerId) => this.replayFinisher(killerId),
      // A respawn in the clip plays that actor's own spawn-in effect.
      spawnIn: (at, id) => {
        if (!this.reducedEffects) this.effects.spawnInBurst(this.scene, at, spawnEffectById(id).style);
      },
      reducedEffects: () => this.reducedEffects,
      // Replay audio: shots, frags + finishers, movement (see replay-audio.ts).
      sfx: makeReplaySfx(this.audio),
      // The star's own body drives the first-person viewmodel: the two-stage fire
      // kick + muzzle bloom, the coils' discharge + glow pop, hop and landing dip.
      onStarEvent: (ev, strength) => {
        if (ev === 'fire') {
          this.viewmodelMotion.onFire();
          this.viewmodelRail?.notifyFire();
          if (this.viewmodelGlow) this.viewmodelGlow.emissiveIntensity = 4.5;
        } else if (ev === 'jump' || ev === 'airjump') this.viewmodelMotion.onJump();
        else if (ev === 'land') this.viewmodelMotion.onLand(strength);
      },
      // Each star kill in the clip flashes a crosshair hit-marker so it reads as
      // "they just fragged someone" (the sound is the replay sfx's).
      onStarKill: (headshot, chain) => {
        const pom = this.cine.pom;
        if (pom) {
          pom.hitId += 1;
          pom.hitHeadshot = headshot;
          pom.hitChain = chain;
        }
        this.emitHud();
      },
    });
  }

  // A replay shooter's rail colours: yours, or the beam they wore when last seen
  // (so a player who left still shoots their own). Bots fire the stock rail live,
  // so they do here too.
  private railColorsOf(id: string): { core: number; helix: number; mode?: RailBeamMode } {
    if (id === 'you') return this.weapon.beamColors;
    const p = this.recorder.profiles.get(id);
    const rid = p?.kind === 'bot' ? DEFAULT_RAIL_COLOR : p?.looks ? looksToLegacy(p.looks).railColor : this.net?.cosmeticsOf(id)?.railColor;
    const rc = railColorById(rid && isRailColor(rid) ? rid : DEFAULT_RAIL_COLOR);
    return { core: rc.data.core, helix: rc.data.helix, mode: rc.mode };
  }

  // One player's body, dressed as the recording last saw them, for a portrait.
  // In their own colours: a portrait is not a team marker.
  private borrowReplayBody(id: string): RemotePlayer | null {
    const profile = this.recorder.profiles.get(id);
    if (!profile || !this.botModel) return null;
    const body = this.acquireReplayActor(id, profile.name) ?? buildReplayActor(profile, this.scene, this.botModel);
    dressReplayActor(body, profile);
    body.setTeamColor(null);
    return body;
  }

  // A parked replay body for `id` (same name, same model tier), back in the
  // scene — or null, and the replay builds one.
  private acquireReplayActor(id: string, name: string): RemotePlayer | null {
    const a = this.replayActorPool.get(id);
    if (!a) return null;
    this.replayActorPool.delete(id);
    if (a.name !== name || a.hasModel() !== !!this.botModel) {
      a.dispose(this.scene);
      return null;
    }
    this.scene.add(a.group);
    return a;
  }

  // Idle warm-up: every REPLAY_WARM_SEC of live play (faster in the countdown), dress
  // one body for a player of this match and park it — so even your first killcam of
  // the match finds everyone's body (and custom gun) already built instead of
  // building them all on the death frame.
  private warmReplayActors(dt: number, countdown = false) {
    this.openings.free = countdown && this.drawing; // (before that, `rehearse` is at it)
    this.replayWarmAccum += dt;
    const due = this.replayWarmAccum >= (countdown ? COUNTDOWN_WARM_SEC : REPLAY_WARM_SEC);
    if (due) {
      this.replayWarmAccum = 0;
      if (countdown) this.sampleReplayFrame(); // (nothing is recorded yet: only who is here)
      this.openings.notice(this.recorder.profiles.values());
      // (The pictures for the board behind them: fetched and decoded off-thread, once.)
      for (const p of this.recorder.profiles.values()) {
        if (p.kind === 'bot' || p.id === 'you') continue;
        const star = starOf(this.recorder, p.id);
        wantCard(star.card, star.color, this.lowSpec);
      }
      if (this.parkReplayActor()) return;
    }
    // What they wear, as fine as a portrait shows it: a little per frame.
    if (due) this.replayDressing = true;
    if (this.replayDressing) {
      const until = performance.now() + (countdown ? COUNTDOWN_WARM_MS : GENTLE_MS);
      for (const actor of this.replayActorPool.values()) if (actor.warmCloseUp(until)) return;
      this.replayDressing = false;
    }
    if (!due) return;
    // Then the first-person guns a replay star could hold: a custom-model finish
    // is a separate build plus its own shaders, so make it ready here, one at a
    // time, not on the match-ending frame when the cinematic swaps to it.
    if (this.vmPreparing.size) return;
    const curKey = gunModelKey(this.viewmodelRail?.modelKey);
    for (const profile of this.recorder.profiles.values()) {
      const fid = profile.looks?.finish?.d;
      if (!fid || !isRailgunFinish(fid)) continue;
      const finish = railgunFinishById(fid).data;
      const key = gunModelKey(finish.model);
      if (!key || key === curKey || this.vmSpares.has(key) || this.vmSpares.size >= VM_SPARES_MAX) continue;
      void this.readyViewmodel(finish);
      return;
    }
  }

  // One more body for the pool. False: everyone has one.
  private parkReplayActor(): boolean {
    if (!this.botModel || this.replayActorPool.size >= REPLAY_ACTOR_POOL_MAX) return false;
    for (const [id, profile] of this.recorder.profiles) {
      if (this.replayActorPool.has(id)) continue;
      const actor = buildReplayActor(profile, this.scene, this.botModel);
      // Compile its programs now too, off-thread (compile walks visible
      // objects only), so its first replay frame doesn't block on them.
      actor.group.visible = true;
      void prepareArms(bodyOfLooks(profile.looks)); // (the hands they get in a portrait)
      void this.postFx.prewarm(actor.group, 'world').catch(() => undefined);
      this.releaseReplayActor(actor);
      return true;
    }
    return false;
  }

  // Everybody who may show one, you first.
  private *introWearers(): Iterable<Wearer> {
    if (!this.spectator) yield { name: this.playerName, looks: this.localLooks };
    for (const r of this.net?.remotes.values() ?? []) yield r;
  }

  private releaseReplayActor(actor: RemotePlayer) {
    actor.group.visible = false;
    this.scene.remove(actor.group);
    const prev = this.replayActorPool.get(actor.id);
    if (prev && prev !== actor) prev.dispose(this.scene);
    this.replayActorPool.delete(actor.id);
    this.replayActorPool.set(actor.id, actor);
    while (this.replayActorPool.size > REPLAY_ACTOR_POOL_MAX) {
      const [oldId, old] = this.replayActorPool.entries().next().value as [string, RemotePlayer];
      old.dispose(this.scene);
      this.replayActorPool.delete(oldId);
    }
  }

  // While a replay or a portrait draws its own actors, the live bodies must
  // not show through — hidden for this frame's draw, restored right after.
  private hideLiveBodiesForReplay() {
    const hide = (g: THREE.Object3D) => {
      if (!g.visible) return;
      g.visible = false;
      this.replayHidden.push(g);
    };
    for (const rp of this.remotePlayers.values()) hide(rp.group);
    if (this.bots) for (const b of this.bots.bots) hide(b.group);
  }

  // Online the server counts shots and hits, for everyone. Our own count is only
  // for offline, training, and practising alone in a room.
  private serverCounts(): boolean {
    return this.net !== null && !this.practiceBots;
  }

  private shotCount(): { fired: number; hit: number } {
    if (this.net && this.serverCounts()) return { fired: this.net.localShots, hit: this.net.localLanded };
    return { fired: this.playerShotsFired, hit: this.playerShotsHit };
  }

  private collectStats(won: boolean): MatchResult {
    const { fired, hit } = this.shotCount();
    return {
      won,
      kills: this.netMode === 'hill' ? this.kills : this.playerFrags,
      deaths: this.playerDeaths,
      bestStreak: this.medals.bestStreak,
      headshots: this.playerHeadshots,
      shotsFired: fired,
      shotsHit: Math.min(hit, fired),
      boosts: this.playerBoosts,
      durationMs: Math.round(this.elapsed * 1000),
    };
  }

  // Snapshot of the current run for the client to submit if the player leaves
  // before the frag limit is reached. Online, "won" is the server-authoritative
  // latch (the local match never sets matchOver); offline it's the frag limit.
  getStats(): MatchResult {
    const won = this.net
      ? this.wonLastMatch
      : this.matchOver && this.playerFrags >= MATCH_FRAG_LIMIT;
    return this.collectStats(won);
  }

  // True only when this run produced something worth recording — guards the
  // client from POSTing an all-zero match (enter→leave / dead-lobby bounce) that
  // would inflate totalGames and pollute win-rate / K-D-per-game (#4).
  hasRecordableStats(): boolean {
    return this.playerFrags > 0 || this.playerDeaths > 0 || this.playerShotsFired > 0;
  }

  // The active match's mode tag for the stats POST: 'ranked' for a ranked Duel,
  // else the joined room's game mode (offline is always 'ffa'). Powers the admin
  // dashboard's mode breakdown. Cosmetic metadata only.
  getMatchModeTag(): GameMode | 'ranked' {
    return this.ranked ? 'ranked' : this.netMode;
  }

  // Server `kill` broadcast — drives the same effect set as a local bot kill
  // but works for every client in the match (including the victim).
  private handleNetKill(ev: KillEvent) {
    const myId = this.net?.clientId ?? null;
    const iAmKiller = ev.killerId === myId;
    const iAmVictim = ev.victimId === myId;
    // Recorded first: the killcam reads the running score (you are keyed 'you').
    this.recordUnseen();
    this.recorder.logKill(
      {
        killerId: this.replayId(ev.killerId),
        victimId: this.replayId(ev.victimId),
        headshot: ev.headshot,
        killerName: ev.killerName,
        victimName: ev.victimName,
        st: ev.t,
        hit: ev.hitPos,
        shot: ev.shot,
        hill: ev.hill,
      },
      this.net?.secondsUntilShown(ev.t),
    );
    if (!iAmKiller) this.recorder.setCard(ev.killerId, ev.killerCard);

    // Visual effects at the victim's last-known position.
    const burstAt = new THREE.Vector3(
      ev.victimPos.x,
      ev.victimPos.y + 0.9,
      ev.victimPos.z,
    );
    // The KILLER's finisher decides how the victim dies — yours on your frags,
    // the server-stamped one (ownership-checked at equip) on everyone else's.
    const finisher: KillEffectStyle = iAmKiller
      ? this.killEffectStyle
      : ev.finisher && isKillEffectStyle(ev.finisher)
        ? ev.finisher
        : DEFAULT_KILL_EFFECT;
    if (!iAmKiller) this.finisherSeen.set(ev.killerId, finisher);
    // Killstreaks for the third-person sheen / eyes (yours is the medal tracker's).
    if (!iAmKiller) this.streaks.set(ev.killerId, (this.streaks.get(ev.killerId) ?? 0) + 1);
    this.streaks.delete(ev.victimId);
    if (!iAmVictim) this.spawnKillEffect(burstAt, ev.headshot, finisher, iAmKiller ? 'you' : ev.killerId); // (yours: fallApart)

    if (iAmKiller) {
      this.kills += 1;
      // Killer: trust the server-authoritative score (next snapshot will
      // confirm); play kill SFX + medal locally for immediate feedback.
      // If we already predicted this hit (handleFire), the confirm tick + ring
      // played instantly — don't replay the tick now (a full RTT later); the
      // 'kill' gib SFX still fires here as the authoritative confirmation.
      const wasPredicted = performance.now() - this.predictedHitMs < 1000;
      this.audio.killConfirm(ev.headshot, 0.7);
      if (!wasPredicted) this.audio.hitConfirm(ev.headshot, 0.5);
      this.fireKillFeedback(ev.headshot);
      // Crosshair hitmarker — refreshed here as the authoritative confirmation
      // (or shown for the first time if the hit wasn't predicted, e.g. the
      // server's rewind landed a shot our local raycast didn't).
      this.hitMarker = {
        id: this.nextEventId++,
        kind: ev.headshot ? 'headshot' : 'kill',
        remaining: HIT_MARKER_KILL_DURATION_SEC,
        total: HIT_MARKER_KILL_DURATION_SEC,
      };
      // Credit the confirmed headshot (#5). Shots and hits are the server's count.
      if (ev.headshot) this.playerHeadshots += 1;
      // "Gibbed <name>" / "Headshot <name>" floating text near crosshair.
      this.killConfirm = {
        id: this.nextEventId++,
        victimName: ev.victimName,
        headshot: ev.headshot,
        remaining: KILL_CONFIRM_DURATION_SEC,
        total: KILL_CONFIRM_DURATION_SEC,
        xp: ev.xp,
        twice: ev.twice,
      };
      // midAir is unreliable a full RTT after the shot (the server doesn't
      // report it), so don't award the Jump Shot medal on networked kills (#26a).
      const medals = this.medals.onKill(this.elapsed, {
        midAir: false,
        headshot: ev.headshot,
        firstBlood: ev.firstBlood,
      });
      this.awardMedals(ev.xp ? killXpMedals(ev.xp) : medals); // as the server counted them, bots included
    } else if (iAmVictim) {
      // BEFORE teleporting to respawn: the killcam starts from where you fell.
      this.openKillcam(ev.killerId, ev.killerName, ev.killerCard, ev.hitPos);
      // Snap the player data to the server-picked respawn. The camera
      // stays at deathPos during the killcam — see render().
      this.player.pos = {
        x: ev.respawnPos.x,
        y: ev.respawnPos.y,
        z: ev.respawnPos.z,
      };
      this.faceArena(ev.respawnPos);
      this.player.vel = { x: 0, y: 0, z: 0 };
      this.weapon.cooldown = 0;
      this.weaponWasReady = true;
      this.audio.death(1); // (also cuts the recharge hum)
      this.medals.onDeath();
      this.killXp.died();
      this.viewmodelMotion.cancelInspect(true);
      this.playerDeaths += 1;
    } else {
      // Bystander — just hide the dead remote player briefly.
      const rp = this.remotePlayers.get(ev.victimId);
      if (rp) rp.markDead(finisher);
      this.audio.gibAt(burstAt.x, burstAt.y, burstAt.z, 0.6); // hear frags around you
    }

    // For non-victim clients that are local-rendering the victim, hide them.
    if (!iAmVictim) {
      const rp = this.remotePlayers.get(ev.victimId);
      if (rp) rp.markDead(finisher);
    }

    // Killfeed everywhere.
    this.pushKillfeed({
      killer: ev.killerName,
      killerLocal: iAmKiller,
      victim: ev.victimName,
      weapon: 'rail',
      special: ev.headshot ? 'headshot' : null,
    });
    // Now, and once per kill: of two with one rail the HUD would only see the last.
    // Your own death: the page's part of the hit is on the same frame.
    if (iAmKiller || iAmVictim) this.emitHud();
  }

  private nameFontOf(name: string): string | undefined {
    if (name === (this.net?.localName || this.playerName)) return this.localLooks?.nameFont?.d;
    return this.net?.roster().find((r) => r.name === name)?.nameFont;
  }

  private pushKillfeed(
    opts: Omit<KillfeedEntry, 'id' | 'remaining' | 'total'>,
  ) {
    this.killfeed.unshift({
      ...opts,
      killerFont: opts.killerLocal ? this.localLooks?.nameFont?.d : this.nameFontOf(opts.killer),
      victimFont: this.nameFontOf(opts.victim),
      id: this.nextEventId++,
      remaining: KILLFEED_DURATION_SEC,
      total: KILLFEED_DURATION_SEC,
    });
    if (this.killfeed.length > MAX_KILLFEED_ENTRIES) {
      this.killfeed.length = MAX_KILLFEED_ENTRIES;
    }
  }

  // Award all medals earned on one kill: every medal becomes a stacked toast, and
  // rings its own sting now. The headline (and a streak that lands with a chain)
  // goes to the announcer, whose voice brings the banner up on the same frame.
  private awardMedals(medals: Medal[]) {
    for (const m of medals) this.addMedalToast(m);
    if (medals.some((m) => MEDAL_LABELS[m].tier === 'multi')) this.viewmodelMotion.onMultiKill(this.reducedEffects);
    gradeKill(this.killGrade(medals));
    this.medalStings(medals);
    medalCallouts(medals).forEach(({ medal, clip }, i) => {
      this.audio.say(clip, {
        onShow: () => {
          if (!BANNER_MEDALS.has(medal) || this.matchOver || this.vote) return;
          this.showMedalBanner(medal);
          this.emitHud();
        },
        showOnlyVoiced: i > 0, // a second banner only comes with its own line
      });
    });
  }

  // 0 = a kill, 3 = the most there is (fx/fx-settings.ts).
  private killGrade(medals: Medal[]): number {
    const streak = STREAK_MEDALS.findIndex((m) => medals.includes(m)) + 1;
    const first = medals.includes('first-blood') ? 2 : 0;
    return Math.min(3, Math.max(first, this.medals.currentChain - 1, streak ? streak + 1 : 0));
  }

  private medalStings(medals: Medal[]) {
    if (medals.includes('comeback')) {
      this.audio.sting('comeback'); // not from a kill's own medals
      return;
    }
    const chain = this.medals.currentChain;
    const multi = medals.some((m) => MEDAL_LABELS[m].tier === 'multi');
    const streak = STREAK_MEDALS.findIndex((m) => medals.includes(m)) + 1;
    if (multi || chain > MULTI_CHAIN_MAX) this.audio.medalSting('multi', chain);
    if (streak) this.audio.medalSting('streak', streak);
    if (medals.includes('first-blood')) this.audio.sting('first-blood');
    else if (multi || streak) return; // one figure at a time is enough under a chain
    else if (medals.includes('mid-air')) this.audio.sting('jump-shot');
    else if (medals.includes('headshot')) this.audio.sting('headshot');
  }

  private addMedalToast(medal: Medal) {
    const meta = MEDAL_LABELS[medal];
    this.toasts.unshift({
      id: this.nextEventId++,
      medal,
      title: meta.title,
      subtitle: meta.subtitle,
      tier: meta.tier,
      remaining: TOAST_DURATION_SEC,
      total: TOAST_DURATION_SEC,
    });
    if (this.toasts.length > MAX_TOASTS) this.toasts.length = MAX_TOASTS;
  }

  private showMedalBanner(medal: Medal) {
    const meta = MEDAL_LABELS[medal];
    this.banner = {
      id: this.nextEventId++,
      tier: meta.tier,
      title: meta.title,
      subtitle: meta.subtitle,
      remaining: BANNER_DURATION_SEC,
      total: BANNER_DURATION_SEC,
      quiet: true, // it has its badge
    };
  }

  private tickHudTimers(dt: number) {
    for (let i = this.killfeed.length - 1; i >= 0; i--) {
      this.killfeed[i].remaining -= dt;
      if (this.killfeed[i].remaining <= 0) this.killfeed.splice(i, 1);
    }
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].remaining -= dt;
      if (this.toasts[i].remaining <= 0) this.toasts.splice(i, 1);
    }
    if (this.banner) {
      this.banner.remaining -= dt;
      if (this.banner.remaining <= 0) this.banner = null;
    }
    if (this.hitMarker) {
      this.hitMarker.remaining -= dt;
      if (this.hitMarker.remaining <= 0) this.hitMarker = null;
    }
    if (this.killConfirm) {
      this.killConfirm.remaining -= dt;
      if (this.killConfirm.remaining <= 0) this.killConfirm = null;
    }
    if (this.killFlash) {
      this.killFlash.remaining -= dt;
      if (this.killFlash.remaining <= 0) this.killFlash = null;
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt / 0.5);
    if (this.wakeSec > 0) this.wakeSec -= dt;
    if (this.killcam) {
      const d = this.dying;
      if (d) {
        // It stays to see them taunt, and your shield waits with it (online: holdShield).
        const held = runClock(d.clock, dt, !d.pose && !d.cam.lost && !!this.quarry(this.killcam.killerId)?.taunting);
        if (held > 0) this.localRespawnInvuln += held;
        this.killcam.remaining = d.clock.left;
      } else this.killcam.remaining -= dt;
      if (this.killcam.remaining <= 0) this.backInYourRobot();
    }
  }

  private backInYourRobot() {
    this.closeKillcam();
    this.playLocalSpawnEffect(); // you materialize at your new spawn
    this.maybeAnnounceSpawn(); // occasional deploy/encouragement line
  }

  // You are alive, the killcam still stays for a taunt, and a new press ends it (replay-clock.ts).
  // A shot or a boost would go where you never looked, and a shot takes your shield: that press
  // does no more than this.
  private wakesYou(input: InputState): boolean {
    const pressed = newPress(input, this.heldDead);
    this.heldDead = waysHeld(input);
    if (!pressed || !this.dying || this.dying.sec < KILLCAM_DURATION_SEC) return false;
    input.firePressed = input.boostPressed = false;
    this.trigger.clear();
    this.backInYourRobot();
    this.emitHud();
    return true;
  }

  // Play the local player's spawn-in effect at their feet. Suppressed under
  // reduced-effects (it's a particle burst). Called when you (re)materialize.
  // Occasional deploy/encouragement announcer line on respawn — cooldown + chance
  // gated so it's flair, not spam (you respawn often in instagib).
  private maybeAnnounceSpawn() {
    if (this.matchOver) return;
    if (this.elapsed - this.lastSpawnLine < SPAWN_LINE_COOLDOWN_SEC) return;
    if (Math.random() > SPAWN_LINE_CHANCE) return;
    this.lastSpawnLine = this.elapsed;
    this.audio.say('spawn');
  }

  // Within ~1.5 m (horizontally) of the local player — a spawn effect there
  // would engulf the first-person camera.
  private nearCamera(p: { x: number; z: number }): boolean {
    return Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z) < 1.5;
  }

  private playLocalSpawnEffect() {
    if (this.reducedEffects) return;
    const p = this.player.pos;
    this.effects.spawnInBurst(
      this.scene,
      new THREE.Vector3(p.x, p.y, p.z),
      spawnEffectById(this.localSpawnEffect).style,
      true, // first person: no column around the camera
    );
  }

  // Net-debug overlay toggle (F3). Surfaces live netcode diagnostics so we can
  // SEE the cause of jitter in a real match (localhost can't reproduce it).
  toggleNetDebug() {
    this.netDebugOn = !this.netDebugOn;
    this.emitHud();
  }

  // Everyone's row, best first.
  private scoreboard(): PlayerScore[] {
    const pct = (hit: number, fired: number): number | null =>
      fired > 0 ? (hit / fired) * 100 : null;
    const myShots = this.shotCount();
    const scores: PlayerScore[] = [
      {
        id: 'you',
        name: this.playerName,
        isLocal: true,
        frags: this.playerFrags,
        deaths: this.playerDeaths,
        bestStreak: this.medals.bestStreak,
        currentStreak: this.medals.currentStreak,
        accuracy: pct(myShots.hit, myShots.fired),
        team: this.localTeam,
        hat: this.localHat,
        emote: this.localEmote,
        title: titleById(this.localTitle).text,
        nameColor: this.localNameColor,
        looks: this.wornLooks(),
        nameFont: this.localLooks?.nameFont?.d,
      },
    ];
    if (this.bots) {
      for (const b of this.bots.bots) {
        scores.push({
          id: b.state.id,
          name: b.state.name,
          isLocal: false,
          frags: this.botFrags.get(b.state.id) ?? 0,
          deaths: this.botDeathCounts.get(b.state.id) ?? 0,
          bestStreak: 0,
          currentStreak: 0,
          accuracy: pct(
            this.botShotsHit.get(b.state.id) ?? 0,
            this.botShotsFired.get(b.state.id) ?? 0,
          ),
          team: b.getTeam(), // TDM team (null in FFA/Duel) → drives team score + colors
          looks: b.loadout,
        });
      }
    }
    if (this.net) {
      // The server is authoritative for the local player's frag/death (online
      // kills aren't predicted locally — they arrive via the kill broadcast +
      // snapshots). Track it in BOTH directions: a previous "only raise" left the
      // scoreboard stuck at the old total after a round/match reset (server →0)
      // because emitHud re-raised it from a stale snapshot value.
      // While practicing alone, the local bot frags are the only score.
      if (!this.practiceBots) {
        this.playerFrags = this.net.localFrags;
        this.playerDeaths = this.net.localDeaths;
        scores[0].frags = this.playerFrags;
        scores[0].deaths = this.playerDeaths;
      }
      // Online, the name is server-authoritative (your account username, or the
      // "Guest N" the server assigned in this room) — show that, not the local
      // label, so your scoreboard row matches what everyone else sees.
      if (this.net.localName) scores[0].name = this.net.localName;
      scores[0].admin = this.net.localAdmin;
      scores[0].verified = this.net.localVerified;
      scores[0].aim = this.net.localAim;
      // Server-resolved title flair (so a dynamic ranked title shows our live #N).
      scores[0].title = this.net.localTitleText || titleById(this.localTitle).text;
      scores[0].ping = Math.round(this.net.rttMs);
      // Build from the meta roster, not `net.remotes`: a player hidden from
      // snapshots during their killcam is absent from `remotes`, so iterating it
      // would drop their scoreboard row for ~2.4s. roster() keeps every room
      // member with their last-known score.
      for (const r of this.net.roster()) {
        scores.push({
          id: r.id,
          name: r.name,
          isLocal: false,
          frags: r.frags,
          deaths: r.deaths,
          bestStreak: 0,
          currentStreak: 0,
          accuracy: pct(r.landed ?? 0, r.shots ?? 0),
          team: r.team,
          hat: r.hat,
          emote: r.emote,
          title: r.titleText ?? titleById(r.title).text,
          nameColor: r.nameColor,
          looks: r.looks,
          nameFont: r.nameFont,
          ping: r.ping,
          admin: r.admin,
          verified: r.verified,
          aim: r.aim,
          bot: r.bot,
        });
      }
    }
    // A spectator isn't a player: drop the placeholder local ("you") row so the
    // scoreboard shows only the real combatants.
    const board = this.spectator ? scores.filter((s) => !s.isLocal) : scores;
    return board.sort(byStanding);
  }

  private emitHud() {
    this.announceClock();
    const speed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const board = this.scoreboard();

    // TDM team frag totals [red, blue] from the (authoritative) scoreboard.
    let teamScores: [number, number] | null = null;
    if (this.teamGame) teamScores = this.teamTotals(board);

    if (this.netMode === 'duel' && this.net) this.rival = board.find((s) => !s.isLocal) ?? this.rival;

    // Match-drama cues read the local player's standing — skip while spectating.
    if (!this.spectator && !this.practiceBots && !this.hub) this.updateMatchDrama(board, teamScores);

    // Spectator HUD: who's in view + the switch list + their crosshair share-code.
    let spectatorHud: SpectatorHud | null = null;
    if (this.spectator) {
      const list = this.spectateList();
      const idx = this.spectatedId ? list.findIndex((p) => p.id === this.spectatedId) : -1;
      const watched = idx >= 0 ? list[idx] : null;
      spectatorHud = {
        watchingId: watched?.id ?? null,
        watchingName: watched?.name ?? '',
        index: idx >= 0 ? idx + 1 : 0,
        count: list.length,
        players: list,
        crosshairCode: watched ? this.net?.cosmeticsOf(watched.id)?.crosshair ?? '' : '',
      };
    }

    this.onHud({
      frags: this.playerFrags,
      railCooldown: this.weapon.cooldown,
      railCooldownTotal: this.weapon.cooldownTotal,
      dashCooldown: this.player.dashCooldown,
      airJumpsLeft: this.player.airJumpsLeft,
      boostReady: this.player.boostInRange,
      speed,
      locked: this.locked,
      currentStreak: this.medals.currentStreak,
      bestStreak: this.medals.bestStreak,
      fps: this.fps,
      scores: board,
      killfeed: this.killfeed.map((k) => ({ ...k })),
      toasts: this.toasts.map((t) => ({ ...t })),
      banner: this.banner ? { ...this.banner } : null,
      mapId: mapIdOf(this.map),
      netJoined: this.netJoined,
      mapSwitchId: this.mapSwitchId,
      hitMarker: this.hitMarker ? { ...this.hitMarker } : null,
      killConfirm: this.killConfirm ? { ...this.killConfirm } : null,
      killFlash: this.killFlash ? { ...this.killFlash } : null,
      damageFlash: this.damageFlash,
      killcam: this.killcam ? { ...this.killcam } : null,
      taunting: this.taunt !== null,
      showScoreboard: this.input.scoreboardHeld && !this.training, // in the range that key is the list of drills
      matchOver: this.matchOver ? { won: this.matchWon } : null,
      netStatus: this.net?.status ?? 'off',
      // Room membership (meta roster), NOT the interpolated `remotes` view: a
      // killed player is hidden from snapshots during their killcam, so
      // remotes.size briefly hits 0 in a 1v1 — keying "waiting for opponents"
      // off that falsely pauses the match. They're still in the room.
      netPeers: this.net ? this.net.otherPeers() : 0,
      practice: this.practiceBots,
      netRttMs: this.net ? Math.round(this.net.rttMs) : 0,
      warmupMsLeft: this.warmupMsLeft(),
      localInvulnMs: this.net?.localInvulnMs ?? 0,
      vote: this.vote ? { ...this.vote, counts: { ...this.vote.counts } } : null,
      mode: this.netMode,
      localTeam: this.localTeam,
      teamScores,
      match: this.matchHud(),
      hill: this.hillHud(board),
      training: this.trainingRange ? this.trainingRange.hud() : null,
      pom: this.cine.pom ? { ...this.cine.pom } : null,
      chat: { open: this.chatOpen, lines: this.chatLines.map((l) => ({ ...l })) },
      netDebug: this.netDebugOn && this.net ? this.net.getDebugStats() : null,
      spectator: spectatorHud,
      hub: this.hub ? { third: this.shoulder.on, trading: this.pair.busy || this.carView.on || hubTalk.now.trade !== null || hubBattle.now.terms !== null || hubBattle.now.fight !== null, seat: this.seatNow(this.seatView.on ? hubCorner.now.mine : null), before: this.seatNow(this.seatNear), spot: this.spotNear, facing: this.facing.at && { id: this.facing.at.id, name: this.facing.at.name, bot: this.facing.at.bot } } : null,
    });
  }

  private readonly clockLines = new ClockLines();

  private announceClock() {
    const line = this.clockLines.next(this.practiceBots || this.vote ? null : this.net?.match ?? null);
    if (!line) return;
    if (line === 'overtime') this.audio.sting('match-point');
    this.audio.say(line);
  }

  private matchHud(): HudState['match'] {
    const h = this.localHill;
    if (h) return { limit: h.limit, secondsLeft: h.secondsLeft, overtime: h.overtime };
    const m = this.practiceBots ? null : this.net?.match;
    if (!m) return null;
    const ms = m.endsAtClient === null ? null : Math.min(m.endsAtClient - m.startsAtClient, m.endsAtClient - Date.now());
    return { limit: m.fragLimit, secondsLeft: ms === null ? null : Math.max(0, Math.ceil(ms / 1000)), overtime: m.overtime };
  }

  private resetMatchDrama() {
    this.worstDeficit = 0;
    this.comebackAwarded = false;
    this.matchPointAnnounced = false;
    this.matchFirstBloodAwarded = false;
    this.matchFrom = this.elapsed;
  }

  // First Blood = the first kill of the match (offline) or round (online, where
  // the server is authoritative and we mirror its per-room flag). Returns true
  // exactly once per reset; later kills get false.
  private claimFirstBlood(): boolean {
    if (this.matchFirstBloodAwarded) return false;
    this.matchFirstBloodAwarded = true;
    return true;
  }

  // Match "drama" cues derived from the live scoreboard (so they work the same
  // offline vs. online): a one-shot "MATCH POINT" call when the leader is a
  // single frag from winning, and the Comeback medal when you retake the lead
  // after trailing badly. Both fire at most once per match (reset on vote/round).
  private updateMatchDrama(scores: PlayerScore[], teamScores: [number, number] | null) {
    if (this.matchOver || this.vote || this.training) return;

    // My score, the best opponent's score, and the frags needed to win — all
    // mode-aware. TDM compares team totals; FFA/Duel compare individuals.
    let mine: number;
    let oppBest: number;
    let limit: number;
    if (this.teamGame) {
      if (!teamScores || this.localTeam == null) return;
      const other = this.localTeam === 0 ? 1 : 0;
      mine = teamScores[this.localTeam];
      oppBest = teamScores[other];
      limit = TDM_FRAG_LIMIT;
    } else {
      mine = 0;
      oppBest = 0;
      for (const s of scores) {
        if (s.isLocal) mine = s.frags;
        else oppBest = Math.max(oppBest, s.frags);
      }
      limit =
        this.netMode === 'duel'
          ? this.ranked
            ? RANKED_DUEL_FRAG_LIMIT
            : DUEL_FRAG_LIMIT
          : MATCH_FRAG_LIMIT;
    }
    if (this.localHill) limit = this.localHill.limit;

    if (this.net?.match) limit = this.net.match.fragLimit;

    // "MATCH POINT": the leader (either side) needs exactly one more frag.
    if (!this.matchPointAnnounced && Math.max(mine, oppBest) === limit - 1) {
      this.matchPointAnnounced = true;
      const leadingMe = mine > oppBest;
      this.audio.sting('match-point');
      this.audio.say('match-point', {
        onShow: () => {
          if (this.matchOver || this.vote) return;
          this.banner = {
            id: this.nextEventId++,
            tier: 'multi',
            title: 'Match point',
            subtitle: this.netMode === 'hill' ? 'One second to win' : leadingMe ? 'One kill to win' : 'Hold the line',
            remaining: BANNER_DURATION_SEC,
            total: BANNER_DURATION_SEC,
          };
          this.emitHud();
        },
      });
    }

    // Comeback: track the worst hole you've been in, and award the medal the
    // moment you climb back into a clear lead from a meaningful deficit. The
    // threshold scales with the mode's frag limit (FFA 25→5, Duel 7→2, TDM 40→8).
    this.worstDeficit = Math.max(this.worstDeficit, oppBest - mine);
    const threshold = Math.max(2, Math.round(limit * 0.2));
    if (
      !this.comebackAwarded &&
      this.worstDeficit >= threshold &&
      mine > oppBest &&
      mine > 0
    ) {
      this.comebackAwarded = true;
      this.awardMedals(['comeback']);
    }
  }

  private render() {
    if (!this.worldUp || !this.drawing) return;
    if (this.taunt && (this.killcam || this.matchOver || this.vote || this.replay || this.spectator)) this.abortTaunt();
    if (this.resting.size) return;
    // A portrait or a replay has the camera, placed in its update() this frame
    // (in the live beat before the final kill, it stays where you left it). The
    // results row placed it before the frame.
    const row = this.row?.active ? this.row : null;
    this.postFx.overlay = row ?? (this.openings.active ? this.openings : this.stage);
    const posed = this.stage.active || this.openings.active || row !== null;
    const filmed = this.replay !== null || posed || this.killcam !== null;
    if (this.killcam && !this.replay && !row) this.runKillcam(this.frameDt);
    else this.light(1 - 0.9 * ramp01(this.wakeSec / WAKE_SEC));
    if (filmed) {
      // (nothing to place)
    } else if (this.spectator) {
      // First-person spectator: ride the watched player's eyes + aim. Their pose
      // comes from the interpolated remote snapshot (pitch is transmitted), so we
      // see exactly what they see — their viewmodel + crosshair sell the POV.
      // (The watched player's 3rd-person body is hidden in syncRemotePlayers so
      // we're not staring at the inside of our own mesh.)
      const snap = this.spectatedId ? this.net?.remotes.get(this.spectatedId) : null;
      if (snap) {
        this.camera.position.set(snap.pos.x, snap.pos.y + EYE_HEIGHT, snap.pos.z);
        this.camera.rotation.set(snap.pitch, snap.yaw, 0, 'YXZ');
      }
    } else {
      // Interpolate the camera between the last two 64Hz sim positions by the
      // leftover accumulator fraction, so motion is smooth at any refresh rate
      // instead of stepping at the sim rate. Snap across teleports. A click fires
      // from this drawn eye (handleFire), so what is under the crosshair is what
      // the shot goes for; aim (rotation) is exact every frame.
      const p = this.player.pos;
      const moved =
        Math.abs(p.x - this.simPrevPos.x) +
        Math.abs(p.y - this.simPrevPos.y) +
        Math.abs(p.z - this.simPrevPos.z);
      let cx = p.x;
      let cy = p.y;
      let cz = p.z;
      if (moved <= LOCAL_RENDER_TELEPORT_M) {
        const a = Math.min(1, Math.max(0, this.accumulator / TICK_DT));
        cx = this.simPrevPos.x + (p.x - this.simPrevPos.x) * a;
        cy = this.simPrevPos.y + (p.y - this.simPrevPos.y) * a;
        cz = this.simPrevPos.z + (p.z - this.simPrevPos.z) * a;
        this.stepLag *= Math.exp((this.stepLag > 0 ? -14 : -28) * this.frameDt);
        cy -= this.stepLag;
      } else this.stepLag = 0;
      this.camera.position.set(cx, cy + EYE_HEIGHT, cz);
      this.seenEye.x = cx;
      this.seenEye.y = cy;
      this.seenEye.z = cz;
      // viewKick is a transient upward view-punch on fire — visual only, so it
      // never alters the authoritative aim (player.pitch).
      this.camera.rotation.set(this.player.pitch - this.viewKick, this.player.yaw, 0, 'YXZ');
      if (this.shoulder.active) this.overShoulder(cx, cy, cz, this.stepLag);
      else if (this.taunt) this.applyTauntCamera(cx, cy + EYE_HEIGHT, cz);
      if (this.pair.active) this.pairPicture();
      else if (this.seatView.active) this.seatPicture();
      else if (this.carView.active) this.carPicture();
    }
    // Screen shake: jitter the camera position, decaying each frame. (Skipped
    // during the PoM replay — the ReplayPlayer owns the camera.)
    if (!filmed && this.shake > 1e-4) {
      this.camera.position.x += (Math.random() * 2 - 1) * this.shake;
      this.camera.position.y += (Math.random() * 2 - 1) * this.shake;
      this.camera.position.z += (Math.random() * 2 - 1) * this.shake;
      this.shake *= Math.exp(-9.05 * this.frameDt); // ≈ 0.86/frame at 60fps, fps-independent
    }
    // Zoom: ease FOV toward the ADS zoom while held, else the base FOV. A portrait
    // sets its own lens; a replay cuts straight to its outside view's.
    const zooming =
      this.wantZoom && this.locked && !this.killcam && !this.matchOver && !this.vote && !this.replay;
    const targetFov = this.replay?.fov ?? (zooming ? this.zoomFov : this.baseFov);
    if (!posed && !this.killcam && !this.pair.view.active && !this.seatView.active && !this.carView.active && Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov += (targetFov - this.camera.fov) * (this.replay ? 1 : 1 - Math.exp(-18 * this.frameDt));
      this.camera.updateProjectionMatrix();
    }
    // Scale look sensitivity with the current (lerping) FOV so zoomed aim stays
    // steady, then fold in the ADS multiplier — which eases in as you zoom (1×
    // at hipfire → zoomSensMul at full zoom) so hipfire feel is untouched.
    const fovRatio = this.baseFov > 0 ? this.camera.fov / this.baseFov : 1;
    const zoomT =
      this.baseFov > this.zoomFov
        ? Math.max(0, Math.min(1, (this.baseFov - this.camera.fov) / (this.baseFov - this.zoomFov)))
        : 0;
    this.input.lookScale = fovRatio * (1 + (this.zoomSensMul - 1) * zoomT);
    this.input.zoomT = zoomT;
    // A shot also pushes the picture out a little, round the crosshair. `zoom` and not
    // `fov`, so the look speed above never feels it.
    const out = posed || filmed || this.viewKick < 0.0004 ? 1 : 1 - this.viewKick * 1.1;
    if (this.camera.zoom !== out) {
      this.camera.zoom = out;
      this.camera.updateProjectionMatrix();
    }
    // Decay weapon feedback — exp easing keyed to real dt so the punch feels the
    // same at 60fps and uncapped (the marketed FPS-uncap would otherwise change
    // recoil/kick feel with framerate). Constants match the old /frame factors.
    const fdt = this.frameDt;
    this.viewKick *= Math.exp(-11.9 * fdt); // ≈ 0.82/frame at 60fps
    if (this.viewmodelGlow) {
      const g = 1 - Math.exp(-11.9 * fdt); // ≈ 0.18/frame approach at 60fps
      // (Inspect holds the coils glowing so the whole gun reads.)
      this.viewmodelGlow.emissiveIntensity += ((this.viewmodelMotion.inspecting ? 2.2 : 0.8) - this.viewmodelGlow.emissiveIntensity) * g;
    }
    // Viewmodel: show while actively playing in first person, OR while watching a
    // player in first-person spectator POV (so you see THEIR gun skin). The
    // motion helper layers bob / look sway / landing dip / dash lean / the
    // two-stage fire kick / zoom tuck / idle breathing on top of the base
    // position + the user's offset (viewmodel-motion.ts; all exp/spring-smoothed
    // on real dt, so the feel is identical at 60fps and uncapped).
    this.updateHub();
    this.showReadyViewmodel();
    this.applyViewmodelV3();
    if (this.viewmodelMotion.inspecting !== this.inspectShown) {
      this.inspectShown = this.viewmodelMotion.inspecting;
      this.inspectListener?.(this.inspectShown, this.currentStrangeKills());
    }
    if (this.viewmodel) {
      const specSnap =
        this.spectator && this.spectatedId ? this.net?.remotes.get(this.spectatedId) : null;
      const specPov = !!specSnap;
      // The Play of the Match shows the star's gun even if a killcam was still
      // up; the third-person killcam hides it. A freshly built gun waits for its
      // shaders (vmWarming) instead of stalling a frame.
      const rp = this.replay;
      this.viewmodel.visible =
        !this.hideViewmodel && !this.vmWarming && (this.locked || !!this.onDrawn || specPov || !!rp) && !posed && (!this.killcam || !!rp) && !rp?.isOutside && !this.taunt && !this.shoulder.active && !this.pair.view.active && !this.seatView.active && !this.carView.active;
      if (rp && this.viewmodelRail) {
        // Replay: the star's killstreak drives the gun's sheen as it climbs…
        const n = rp.starStreak;
        if (n !== this.replayVmStreak) {
          this.replayVmStreak = n;
          asV3(this.viewmodelRail).setStreak?.(n);
        }
        // …and the coils recharge from the star's last shot (match time, so
        // slow motion slows the refill too).
        this.viewmodelRail.setCharge(Math.min(1, rp.starSinceShot / RAIL_COOLDOWN));
      }
      // Local first person feeds full movement state; spectator POV gets only the
      // watched player's look (idle + sway); killcam/replay coast to rest.
      const localPov = !this.spectator && !this.killcam && !this.replay;
      const p = this.player;
      // Back in your hands after a spawn, a killcam or a taunt: the gun comes up.
      const shown = this.viewmodel.visible;
      // (The one place where its pose starts over: every respawn, and both ends of a replay.)
      const passed = this.viewmodelMotion.heldBy(rp ?? this.killcam ?? this.spectatedId);
      if (shown && localPov && (passed || !this.gunShown)) this.viewmodelMotion.onSpawn(this.reducedEffects);
      this.gunShown = shown;
      const hands = this.handsLive ? this.hands : null;
      const action = this.viewmodelRail?.sampleAction();
      const pose = this.viewmodelMotion.update({
        dt: fdt,
        yaw: rp ? rp.camYawNow : specSnap ? specSnap.yaw : p.yaw,
        pitch: rp ? rp.camPitchNow : specSnap ? specSnap.pitch : p.pitch,
        groundSpeed: localPov ? this.walkSpeed() : rp ? rp.starGroundSpeed : 0,
        lateralSpeed: localPov ? p.vel.x * Math.cos(p.yaw) - p.vel.z * Math.sin(p.yaw) : 0,
        grounded: localPov ? p.onGround : true,
        zoom: zoomT,
        reducedEffects: this.reducedEffects,
        hands: !!hands,
        verticalSpeed: localPov ? p.vel.y : 0,
        boostReady: localPov && p.boostInRange && p.boostCooldown <= 0,
        idle: localPov && this.locked,
        water: localPov ? (depthAt(mediumAt(this.map, this.matchMs()), p.pos) - SWIM.handled) / (SWIM.float - SWIM.handled) : 0,
        action,
      });
      if (this.viewmodel.visible) {
        this.viewmodel.position.set(
          VIEWMODEL_BASE.x + this.viewmodelOffset.x + pose.x,
          VIEWMODEL_BASE.y + this.viewmodelOffset.y + pose.y,
          VIEWMODEL_BASE.z + this.viewmodelOffset.z + pose.z,
        );
        this.viewmodel.rotation.set(pose.rx, pose.ry, pose.rz);
        this.viewmodel.scale.setScalar(pose.scale);
      }
      if (this.hands) this.hands.group.visible = shown && !!hands;
      if (shown && hands && action) {
        this.syncHandsLook();
        hands.update(fdt, this.viewmodel, action, this.viewmodelMotion, this.viewmodelOffset);
      }
      if (shown && this.gunHold) this.viewmodel.applyMatrix4(this.gunHold); // after the hands: they reach for its pose
      // Muzzle bloom: pops on fire, then expands as it dims. Hidden at rest so
      // it costs nothing between shots.
      if (this.viewmodelMuzzle) {
        const m = pose.muzzle;
        const on = m > 0 && this.viewmodel.visible;
        this.viewmodelMuzzle.visible = on;
        if (on) poseFlare(this.viewmodelMuzzle, m);
      }
      // Cosmetic landing dip on the camera (≤ 1.5°, zero under reduced effects),
      // added after the aim rotation was set above. The shot direction reads
      // player.pitch/yaw, never the camera, so aim is untouched.
      if (localPov && !this.taunt && !this.shoulder.active && pose.camPitch !== 0) this.camera.rotation.x += pose.camPitch;
    }
    // Track the HRTF audio listener to the (now finalized) camera so spatial
    // sounds — other players' rail fire etc. — pan to where they actually are.
    this.camera.getWorldDirection(this.tmpForward);
    this.audio.setListenerPose(
      this.camera.position.x, this.camera.position.y, this.camera.position.z,
      this.tmpForward.x, this.tmpForward.y, this.tmpForward.z,
      0, 1, 0,
    );
    // Post chain (or direct render when every pass is off / low-spec). The
    // vignette follows reduced-effects each frame; the sun's shadow box is
    // re-centred under the (now finalized) camera inside render().
    this.postFx.muteVignette(this.reducedEffects);
    this.drawHill();
    if (this.replay || posed || this.dying?.pose) this.hideLiveBodiesForReplay();
    this.syncEnemyOutlines();
    this.gateEnemyPlates();
    this.busts.shift()?.();
    if (this.stage.draws && !row) this.openings.inFrame();
    this.postFx.render();
    this.onDrawn?.(this.renderer.domElement);
    // Full screen the robot stands in front of a picture on the page (replay-cards.css).
    const front = this.stage.inFront || this.openings.active ? '35' : '0';
    if (this.canvas.style.zIndex !== front) this.canvas.style.zIndex = front;
    for (const g of this.plateHidden) g.visible = true;
    this.plateHidden.length = 0;
    for (const g of this.tauntHidden) g.visible = true;
    this.tauntHidden.length = 0;
    for (const g of this.replayHidden) g.visible = true;
    this.replayHidden.length = 0;
  }

  private handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Re-apply pixelRatio (honoring the quality settings) so moving the window to
    // a different-DPI monitor (or a browser-zoom change) re-sharpens instead of
    // staying at the mount-time DPR (#26j).
    this.applyPixelRatio();
    this.renderer.setSize(w, h, false);
    this.postFx.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private disposeScene() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      if (obj.userData.shared) return;
      const mesh = obj as THREE.Mesh & THREE.Line & THREE.Sprite;
      if (mesh.isMesh || mesh.isLine || mesh.isSprite) {
        const geom = (mesh as unknown as { geometry?: THREE.BufferGeometry })
          .geometry;
        if (geom) geometries.add(geom);
        const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] })
          .material;
        if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
        else if (mat) materials.add(mat);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }
}

// Dispose every geometry + material under a group (used when swapping the
// arena mesh on a map change). Map meshes aren't tagged `shared`, so their
// resources are ours to free.
// Registry id of a map (drives the per-map audio: room, surface, ambience).
function mapIdOf(map: ArenaMap): string {
  return MAPS.find((m) => m.map === map || m.map.name === map.name)?.id ?? map.name.toLowerCase().replace(/\s+/g, '');
}

const whereIs = (o: { pos: Vec3; yaw: number } | undefined): (Vec3 & { yaw: number }) | null => (o ? { x: o.pos.x, y: o.pos.y, z: o.pos.z, yaw: o.yaw } : null);

// A railgun finish's custom-model key ('' = the standard gun).
function gunModelKey(v: unknown): string {
  return !v || v === 'default' || v === 'standard' ? '' : String(v);
}

// Small stable string hash (for picking a per-bot spawn-effect style).
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Frees an arena that is no longer shown, but for what the next one shows too.
function dropWorld(mesh: THREE.Object3D, next?: THREE.Object3D) {
  disposeGroup(mesh);
  freeMapTextures(mesh, next);
}

function disposeGroup(group: THREE.Object3D) {
  const geoms = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geoms.add(mesh.geometry);
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => mats.add(m));
    else if (mat) mats.add(mat);
  });
  geoms.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}
