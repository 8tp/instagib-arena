import type { AimKind } from './aim-kind';
import { heardBuild } from './new-build';
import { ONLINE_MAP_POOL } from './arena-data';
import type { CasinoSaid } from './casino/table';
import { hubHere } from './hub/here';
import { HUB_MAP, HUB_MODE, type HubClientMessage, type HubJoined, type HubPerson, type HubServerMessage } from './hub/protocol';
import { LATER_MODES, type GameMode } from './constants';
import type { HillWire } from './hill/wire';
import type { ProgressionResp } from '../app-types';
import type { CardPayload, KillXpPart, NetDebugStats } from './types';
import { decodeState, encodePos, encodePosTick, toView, type StickSample } from './netcodec';
import { NO_PULL, readStrength, type Strength } from './pull';
import { cleanStick, type StickSettings } from './stick-look';
import type { Loadout, Look } from './items/types';
import { between, type DoorPair } from './doors/doors';
import type { HillKill, PlayPick, ShotFacts } from './replay-pick';
import type { Twice } from './events';
import type { FriendNews, FriendsNews } from './friends';
import { restrictionIn, type ActionReason, type Restriction, type Standing } from './moderation';
import type { MailCount, MailNews } from './letters';
import { hearNow } from './now-line';
import { looksToLegacy } from './look-legacy';
import { announceFeats } from '../profile/feat-bus';
import { rankedLine, type RankedLine, type RankedTo } from './ranked-line';

const NO_DOORS = {};

export type Vec3 = { x: number; y: number; z: number };

export type RemotePlayerSnapshot = {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
  frags: number;
  deaths: number;
  invulnMs: number; // remaining spawn-protection ms, 0 = killable
  team: number | null; // team index in TDM; null otherwise
  hat: string; // equipped hat cosmetic id
  unusual: string; // equipped unusual-effect cosmetic id
  emote: string; // equipped podium-emote cosmetic id
  nameColor: string; // equipped nameplate-color cosmetic id
  spawnEffect: string; // equipped spawn-in-effect cosmetic id
  title: string; // equipped title cosmetic id (resolved to flair text client-side)
  titleText?: string; // server-resolved flair text (dynamic ranked title → "#N"/tier); overrides the id
  railColor: string; // equipped rail-beam color id (used for this player's beam + spectator viewmodel)
  railgunFinish: string; // equipped railgun finish id (3rd-person gun skin + spectator viewmodel)
  crosshair: string; // equipped crosshair share-code string ('' = default); rendered when spectating
  looks?: Loadout; // v3: the player's resolved equipped Looks (meta channel); falls back to the legacy ids above
  ping: number; // this player's reported round-trip ping (ms)
  admin: boolean; // staff badge
  verified: boolean; // verified blue check
  aim?: AimKind; // what they aim with
  bot?: boolean; // run by the server, not a person
  receivedAt: number;
};

// A scoreboard-ready row for every player in the room, built from the meta
// roster (so killed players hidden from snapshots during their killcam still
// have a row) merged with their last-known dynamic stats.
export type RosterEntry = {
  id: string;
  name: string;
  team: number | null;
  hat: string;
  emote: string;
  title: string;
  titleText?: string; // server-resolved flair (dynamic ranked title → "#N"/tier)
  nameColor: string; // equipped nameplate-colour cosmetic id
  looks?: Loadout;
  nameFont?: string; // equipped name font id
  admin: boolean;
  verified: boolean;
  aim?: AimKind;
  bot?: boolean; // run by the server, not a person
  frags: number;
  deaths: number;
  ping: number;
  shots?: number; // counted by the server: shots at a live opponent, and those that hit
  landed?: number;
};

// A spawn, and which way to face there (absent from an older server).
export type SpawnPoint = Vec3 & { yaw?: number };

export type KillEvent = {
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  headshot: boolean;
  firstBlood: boolean;
  victimPos: Vec3;
  respawnPos: SpawnPoint;
  killerBot?: boolean;
  victimBot?: boolean;
  killerCard?: CardPayload;
  finisher?: string; // the killer's equipped finisher (kill-effect style) — validate before use
  shot?: ShotFacts; // what the shot was (absent from an older server)
  hill?: HillKill; // it cleared the hill, or came from it
  hitPos?: Vec3; // the victim's feet where the shooter saw and hit them
  xp?: KillXpPart[]; // yours only: what it paid, by reason
  twice?: Twice; // yours only: what an event doubles in this match
  t: number;
};

// The per-tick dynamic snapshot row. Static identity/cosmetics moved to
// PlayerMeta (the `meta` channel), so this is now all numbers — smaller on the
// wire and cheaper to JSON.parse 40×/sec.
type StatePlayer = {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  frags: number;
  deaths: number;
  invulnMs: number;
  ping?: number;
};

// The slow-changing per-player profile, delivered on the `meta` channel (sent
// on join/leave/resume/cosmetic-change, not per tick) and merged onto the
// dynamic snapshot in upsertRemote.
type PlayerMeta = {
  id: string;
  seat?: number; // their number in the snapshots (see BIN_STATE_SEATS)
  name: string;
  team: number | null;
  hat: string;
  unusual: string;
  emote: string;
  nameColor: string;
  spawnEffect: string;
  title: string;
  titleText?: string; // server-resolved flair (dynamic ranked title)
  railColor: string;
  railgunFinish: string;
  crosshair: string;
  looks?: Loadout; // v3: server-resolved Looks per slot
  bot?: boolean; // run by the server, not a person
  admin: boolean;
  verified: boolean;
  aim?: AimKind; // absent: mouse and keys
  shots?: number; // see RosterEntry; kept current by `beam`
  landed?: number;
};

type WelcomeMessage = { type: 'welcome'; clientId: string; serverTime: number; resumeToken?: string; build?: string; noHall?: true };
type StateMessage = { type: 'state'; t: number; players: StatePlayer[]; resumeAt?: number };
type MetaMessage = { type: 'meta'; players: PlayerMeta[] };
// A player's taunt (relayed by the server to the whole room): `look` is their equipped emote Look.
type TauntBroadcast = { type: 'taunt'; id: string; look?: Look };
type KillBroadcast = {
  type: 'kill';
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  headshot: boolean;
  firstBlood?: boolean;
  victimPos: Vec3;
  respawnPos: SpawnPoint;
  killerBot?: boolean;
  victimBot?: boolean;
  killerCard?: CardPayload;
  finisher?: string;
  shot?: ShotFacts;
  hitPos?: Vec3;
  xp?: KillXpPart[]; // only to the player who made it
  twice?: Twice; // the same: what an event doubles in this match
  t: number;
};
type JoinedMessage = {
  type: 'joined';
  roomId: string;
  mode?: GameMode;
  ranked?: boolean; // ranked Duel (first-to-N, no rounds/vote)
  team?: number | null;
  mapId: string;
  spawn: SpawnPoint;
  state: 'active' | 'voting';
  resumeAt?: number; // warmup/breather end (server clock)
  assist?: Strength; // how much help a stick gets in here
  hub?: HubJoined; // the Plaza: `mode` is then none of the match's
} & MatchInfo;
// The match everyone is in: on joining, and again whenever any of it changes.
// Times are the server's clock.
type MatchInfo = {
  fragLimit: number;
  startsAt?: number;
  endsAt?: number; // 0 = no clock running
  overtime?: boolean;
  teamBase?: number[]; // TDM: frags of people who have left still count for their team
  teams?: boolean; // King of the Hill: two teams this time?
};
type MatchMessage = { type: 'match' } & MatchInfo;
export type LiveMatch = { fragLimit: number; startsAtClient: number; endsAtClient: number | null; overtime: boolean; teamBase: number[]; teams?: boolean };

// Per-side rating change after a ranked match (mirrors server db.ts RankedResult).
export type RankedSide = {
  id: string;
  userName: string;
  rating: number;
  delta: number;
  rank: number;
  placement?: { n: number; of: number }; // a placement match: which one
};
type RankedResultMessage = {
  type: 'ranked-result';
  winnerId: string;
  winnerName: string;
  loserId: string | null;
  loserName: string | null;
  forfeit: boolean;
  winnerFrags: number;
  loserFrags: number;
  fragLimit: number;
  reduced?: boolean; // it counted less (repeat opponent)
  counts?: number; // how much: 1, 0.5, 0.25, or 0 = unrated (the fourth match of the same two today)
  standings?: StandingRow[];
  rating: { winner: RankedSide; loser: RankedSide } | null; // null if a guest slipped in
};
// What the Game forwards to the UI for the ranked end-of-match overlay.
export type RankedResult = {
  won: boolean;
  forfeit: boolean;
  reduced: boolean;
  counts?: number; // 0 = unrated today; `rating` is null then
  winnerName: string;
  loserName: string | null;
  winnerFrags: number;
  loserFrags: number;
  fragLimit: number;
  rating: { winner: RankedSide; loser: RankedSide } | null;
};
// Confirmation that this connection is now watching a room (read-only). No spawn
// or team — a spectator never plays. The client adopts the room's map + mode.
type SpectatingMessage = {
  type: 'spectating';
  roomId: string;
  mode?: GameMode;
  mapId: string;
  state: 'active' | 'voting';
} & MatchInfo;
type VoteStartMessage = {
  type: 'vote-start';
  options: string[];
  modes?: GameMode[]; // what is played on each of them (absent: this room's mode)
  endsAt: number; // server-clock ms
  durationMs: number;
  winnerId?: string | null; // client who reached the frag limit (match winner)
  winnerTeam?: number | null; // winning team index in TDM
  standings?: StandingRow[];
  by?: Record<string, string>; // votes already in, for whoever arrives during the vote
  play?: PlayPick | null; // the one play the whole room watches
  cards?: Record<string, CardPayload>; // of the star, the last killer and the winner
};
type VoteUpdateMessage = { type: 'vote-update'; counts: Record<string, number>; by?: Record<string, string> }; // by: player → map
type VoteResultMessage = { type: 'vote-result'; mapId: string; resumeAt: number; spawn?: SpawnPoint; mode?: GameMode; team?: number | null };
export type LiveHill = Omit<HillWire, 'type' | 'movesAt'> & { movesAtClient: number };
type RespawnMessage = { type: 'respawn'; x: number; y: number; z: number; yaw?: number; reason?: string };
// In-game (room) chat broadcast — same shape as the lobby ChatMessage.
type ChatBroadcastMessage = { type: 'chat' } & ChatMessage;
// A rail beam fired by another player (origin → end), so we can render + sound it.
type BeamMessage = {
  type: 'beam';
  id: string;
  ox: number; oy: number; oz: number;
  ex: number; ey: number; ez: number;
  shots?: number; // the shooter's count, this one included
  landed?: number;
  t?: number; // server time of the shot
};
// Your own count, after each shot the server took.
type TallyMessage = { type: 'tally'; shots: number; landed: number };
// Final, the last frag and the last shot included.
type StandingRow = { id: string; frags: number; kills?: number; deaths: number; shots?: number; landed?: number };
// The server's authoritative end-of-match reward for an online match (the same
// shape as the offline POST /api/stats reply — ProgressionResp in app-types).
type ProgressionMessage = { type: 'progression' } & ProgressionResp;
type AssistMessage = { type: 'assist'; assist: Strength }; // from now on, in this match
type FeatMessage = { type: 'achievement'; ids: string[] }; // earned mid-match

type ServerMessage =
  | ProgressionMessage
  | FeatMessage
  | AssistMessage
  | WelcomeMessage
  | StateMessage
  | MetaMessage
  | TallyMessage
  | MatchMessage
  | TauntBroadcast
  | KillBroadcast
  | JoinedMessage
  | SpectatingMessage
  | VoteStartMessage
  | VoteUpdateMessage
  | VoteResultMessage
  | HillWire
  | RankedResultMessage
  | RespawnMessage
  | BeamMessage
  | ChatBroadcastMessage
  | { type: 'join-failed'; reason: string; until?: number; why?: ActionReason }
  | { type: 'chat-rejected'; reason: string; until?: number; why?: ActionReason }
  | { type: 'spectate-failed'; reason: string }
  | { type: 'spectate-ended' }
  | { type: 'peer-joined'; clientId: string; name: string }
  | { type: 'peer-left'; clientId: string }
  | { type: 'pong'; ts: number; serverTime: number }
  | { type: 'error'; message: string };

export type NetStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export type NetListener = (
  remotes: Map<string, RemotePlayerSnapshot>,
  meta: { status: NetStatus; clientId: string | null; peers: number },
) => void;

export type KillListener = (ev: KillEvent) => void;

// Room / match lifecycle events the Game subscribes to.
export type NetEvents = {
  onKill: KillListener;
  onJoined?: (info: {
    roomId: string;
    mapId: string;
    spawn: SpawnPoint;
    state: 'active' | 'voting';
    mode: GameMode;
    ranked: boolean;
    team: number | null;
    hub: HubJoined | null; // the Plaza, no match
  }) => void;
  onHub?: (m: HubServerMessage) => void; // what the Plaza says beside what a match does (docs/hub.md)
  onCasino?: (m: { type: string }) => void; // the machine you sit at (docs/casino.md)
  onHubLeft?: (id: string) => void;
  onHubLost?: () => void; // the connection: whatever was open there has ended
  // Ranked match resolved (frag limit or forfeit): rating deltas for the overlay.
  onRankedResult?: (r: RankedResult) => void;
  // Server-recorded XP / credits / Career Road rewards for this match.
  onProgression?: (p: ProgressionResp) => void;
  onJoinFailed?: (reason: string, stop?: Restriction) => void; // `stop`: suspended
  onMuted?: (stop: Restriction) => void; // what you wrote went nowhere
  // Spectating confirmed: adopt the watched room's map/mode (no spawn — read-only).
  onSpectating?: (info: { mapId: string; mode: GameMode; state: 'active' | 'voting' }) => void;
  // The watched match ended / the room was reaped → return to the lobby.
  onSpectateEnded?: () => void;
  onRespawn?: (pos: SpawnPoint, reason: string) => void;
  onVoteStart?: (v: {
    options: string[];
    modes?: GameMode[];
    endsAtClient: number;
    durationMs: number;
    winnerId: string | null;
    winnerTeam: number | null;
    by?: Record<string, string>;
    play?: PlayPick | null; // undefined = an older server: the client picks
    cards?: Record<string, CardPayload>;
  }) => void;
  onVoteUpdate?: (counts: Record<string, number>, by?: Record<string, string>) => void;
  onVoteResult?: (r: { mapId: string; resumeAtClient: number; spawn?: SpawnPoint; mode: GameMode; team: number | null }) => void;
  onChat?: (m: ChatMessage) => void; // in-game (room) chat broadcast
  onTaunt?: (id: string, look: Look | undefined) => void; // another player's (or our own echoed) taunt
  onBeam?: (b: {
    id: string;
    ox: number; oy: number; oz: number;
    ex: number; ey: number; ez: number;
    t?: number;
  }) => void; // another player's rail beam → render + sound it
};

const RECONNECT_DELAY_MS = 1500;
const PING_INTERVAL_MS = 1000;
// Keep-alive for the lobby socket while its tab is in front. In the background
// the page goes quiet: the server pings the socket itself (the browser answers
// below the page) and sends no lobby traffic until the tab is back.
const LOBBY_PING_MS = 5000;
// Keep showing the last "online" status through a brief drop+reconnect so a
// transient blip doesn't flash the chip to "offline". If we're still down after
// this, surface it.
const LOBBY_STATUS_GRACE_MS = 4000;

const tabHidden = (): boolean => typeof document !== 'undefined' && document.hidden;
const onTabVisibility = (fn: () => void): (() => void) => {
  if (typeof document === 'undefined') return () => {};
  document.addEventListener('visibilitychange', fn);
  return () => document.removeEventListener('visibilitychange', fn);
};
// Bounded dead-reckoning when the snapshot buffer runs dry (packet loss / a
// frame hitch): extrapolate a remote from its last known velocity for up to this
// long instead of freezing in place, then snapping when data resumes.
const EXTRAPOLATION_CAP_MS = 120;
// FIXED interpolation delay — render remote players this far in the past. A
// fixed delay is the key to smoothness: renderT = serverNow − CONST advances at
// exactly real time, so playback never speeds up or slows down. (We tried sizing
// it adaptively from measured snapshot-arrival jitter, but our transport is TCP,
// where snapshots arrive in BURSTS after any head-of-line stall — so the measured
// "jitter" spiked, the delay wobbled, and that wobble became the dominant jitter
// source. Lesson: don't drive the playback clock off arrival timing.) Keep the
// delay deterministic between roster changes, but give larger rooms more fixed
// headroom because their state frames consume more of a constrained TCP link.
// The server rewinds shots to exactly the active delay, so favor-the-shooter
// hit-reg is unaffected by the value; it only trades a little peeker's advantage.
const INTERP_DELAY_MIN_MS = 110;
const INTERP_DELAY_MAX_MS = 170;
const INTERP_DELAY_MAX_PLAYERS = 8;
const interpDelayForPlayerCount = (players: number): number => {
  const extraPlayers = Math.max(0, Math.min(INTERP_DELAY_MAX_PLAYERS, players) - 2);
  return INTERP_DELAY_MIN_MS +
    (extraPlayers / (INTERP_DELAY_MAX_PLAYERS - 2)) * (INTERP_DELAY_MAX_MS - INTERP_DELAY_MIN_MS);
};
// Ping-aware interpolation delay (the default since the tick-stamped uplink).
// The fixed delay above ignores the one thing that sets how far behind the
// snapshot stream really is: this client's own one-way latency. At 20ms ping
// 110ms was ~70ms of pure lag; at 150ms ping it underran into extrapolation.
// Instead, measure each snapshot's AGE on arrival (estimatedServerNow − t, in
// the same clock the delay is applied in, so clock-estimate error cancels),
// take a robust windowed max (the 3rd-largest of the last ~4s — one lone stall
// yields a brief extrapolation rather than raising the delay for seconds), and
// add one snapshot interval + margin. Unlike the reverted adaptive buffer (EMAs
// of arrival jitter that moved every frame), the target is a windowed statistic
// and the APPLIED delay moves at a bounded, asymmetric rate: it rises ≤4%
// (slower playback while absorbing a worse link) and falls ≤2%, so renderT never
// wobbles with arrival timing. `?interp=fixed` restores the fixed schedule.
const AGE_WINDOW = 256; // ~4s of 64Hz snapshots
const AGE_ROBUST_RANK = 3; // use the Nth-largest age in the window
const AGE_RECOMPUTE_MS = 250;
const INTERP_ADAPTIVE_MIN_MS = 55;
// The server rewinds uplink + this delay (≈ RTT + ~30ms); MAX_REWIND_MS (500)
// keeps exact lag comp to ~470ms RTT at this ceiling.
const INTERP_ADAPTIVE_MAX_MS = 220;
const INTERP_ADAPTIVE_MARGIN_MS = 10;
const INTERP_SNAPSHOT_MS = 1000 / 64;
// The Plaza sends fewer frames (HubJoined.down): the same, with its own interval.
const HUB_AGES = 64; // ~4 s of them
const INTERP_RISE_MS_PER_S = 40;
const INTERP_FALL_MS_PER_S = 20; // ≤2% speed-up; a stall-raised delay relaxes in ~5s
// Clock sync keeps this many recent pong samples and trusts the one with the
// lowest RTT (least queueing → the most symmetric, accurate offset), NTP-style,
// instead of an EMA that averages queueing noise into the offset.
const CLOCK_SAMPLES = 8;
// How fast the APPLIED interp delay moves toward the roster-scaled target
// (ms per second). A roster change used to snap the delay, which shifts renderT
// by up to 60ms in one frame — every remote visibly hitched on join/leave.
// Slewing instead bends playback speed by at most ~12% for under half a second,
// which is imperceptible. Still roster-driven (never arrival-timing-driven —
// see the FIXED-delay rationale above), and the shot renderTime always reports
// the applied value, so server rewind matches what was rendered mid-slew too.
const INTERP_DELAY_SLEW_MS_PER_S = 120;
const SNAP_BUFFER_MS = 1200;
// How fast the applied clock offset eases toward the ping-refined target (per
// second). Small ongoing corrections slew imperceptibly; a big gap snaps once.
const CLOCK_SLEW_HZ = 3;
const CLOCK_SLEW_SNAP_MS = 250;

type BufferedSnapshot = { t: number; players: Map<string, StatePlayer> };

export class NetClient {
  private ws: WebSocket | null = null;
  private url: string;
  private name: string;
  private roomId: string;
  // When true this connection WATCHES the room (sends `spectate`, never `pos`/
  // `shoot`/`join`) and renders every player as a remote (no local player).
  private spectate: boolean;
  private readonly hub: { with?: string } | null; // into the Plaza instead of a match
  place: HubJoined | null = null; // … and what it is like there, once in
  private frameMs = INTERP_SNAPSHOT_MS;
  private listener: NetListener;
  private events: NetEvents;
  clientId: string | null = null;
  status: NetStatus = 'idle';
  // Interpolated view of remote players, refreshed by interpolate() each frame.
  remotes = new Map<string, RemotePlayerSnapshot>();
  // Ids touched in the current interpolate() pass. We update `remotes` IN PLACE
  // (mark-and-sweep against this set) instead of allocating a fresh Map + N
  // snapshot objects every render frame — that steady per-frame garbage was a
  // source of GC pauses that show up as micro-stutter at high refresh rates.
  private scratchSeen = new Set<string>();
  // Slow-changing per-player profile (name, team, cosmetics, badges) from the
  // `meta` channel, merged onto each dynamic snapshot in upsertRemote. Persists
  // between snapshots — meta is only re-sent on change, not per tick.
  private metaById = new Map<string, PlayerMeta>();
  private seats = new Map<number, string>(); // whose number is whose, from the same message
  // Last-known dynamic stats (frags/deaths/ping) per remote, retained even while
  // a player is hidden from snapshots during their killcam — so their scoreboard
  // row keeps its score instead of vanishing. Swept alongside metaById.
  private lastStatsById = new Map<string, { frags: number; deaths: number; ping: number }>();
  localHat = 'hat.none'; // equipped hat id, sent to the server so remotes render it
  localUnusual = 'unusual.none'; // equipped unusual-effect id
  localEmote = 'emote.cheer'; // equipped podium-emote id (shown on the results podium)
  localNameColor = 'name.default'; // equipped nameplate-color id (seen by others)
  localSpawnEffect = 'spawn.beam'; // equipped spawn-in-effect id (seen by others)
  localKillEffect = 'pulse'; // equipped finisher (stamped by the server on our kills)
  localTitle = 'title.none'; // equipped title id (flair shown under the name, seen by others)
  localTitleText = ''; // server-resolved flair for our own title (dynamic ranked → "#N"/tier)
  localRailColor = 'rail.cyan'; // equipped rail-beam color id (echoed so others see your beam)
  localRailgunFinish = 'gun.stock'; // equipped railgun finish id (echoed for the 3rd-person gun)
  localCrosshair = ''; // equipped crosshair share-code (echoed so spectators can render it)
  localUids: string[] | null = null; // v3 equipped tokens: an instance uid or `def:<id>` per slot (server resolves Looks)
  localCard: CardPayload | null = null; // playercard shown on the victim's killcam
  localFrags = 0;
  localDeaths = 0;
  localShots = 0; // the server's count of our shots at a live opponent, and those that hit
  localLanded = 0;
  localInvulnMs = 0;
  localName = ''; // your SERVER-ASSIGNED name (account username, or "Guest N"); from snapshots
  localDye: string | null = null; // the dye the others see on you: yours, or the color the server gave somebody without a name
  localAdmin = false; // your staff badge (server-authoritative; from snapshots)
  localAim: AimKind = 'keys'; // what the others see you aim with
  private aim: AimKind = 'keys'; // … and what we said
  localVerified = false; // your verified blue check (server-authoritative; from snapshots)
  localTeam: number | null = null; // your team index in TDM; null otherwise
  match: LiveMatch | null = null; // score to reach, clock, overtime
  hill: LiveHill | null = null; // King of the Hill: where it is and whose
  mode: GameMode = 'ffa';
  ranked = false; // this room is a ranked Duel (first-to-N, no rounds/vote)
  assist: Strength = NO_PULL; // the help a stick gets, as the server says
  private stick: StickSettings | null = null; // how it is set, as we last said
  rttMs = 0;
  // Warmup / breather end, converted to the local clock. `warmupMsLeft` drives
  // the client's "GET READY" countdown; 0 once play is live.
  private warmupUntilClient = 0;
  // serverClock - performance.now() (ms). `clockOffset` is the APPLIED value
  // (used by estimatedServerNow); it slews toward `clockOffsetTarget` (the
  // ping-refined estimate) a little each frame so the interpolation render-time
  // advances smoothly instead of hitching ~1×/sec when a pong nudges the
  // estimate. We deliberately key the offset off the MONOTONIC performance.now()
  // clock, not Date.now(): Date.now() is wall-clock, so an NTP step or its
  // coarse (1ms) quantization can jump the derived render time and pop every
  // remote's position. performance.now() only ever moves forward, smoothly.
  private clockOffset = 0;
  private clockOffsetTarget = 0;
  private clockSeeded = false;
  // Fixed interpolation delay (see interpDelayForPlayerCount). Also reported as the shot
  // renderTime so the server rewinds to exactly what we rendered. The applied
  // value slews toward the roster-scaled target in interpolate() (see
  // INTERP_DELAY_SLEW_MS_PER_S); only the first roster of a connection snaps.
  private interpDelayMs = INTERP_DELAY_MIN_MS;
  private interpDelayTargetMs = INTERP_DELAY_MIN_MS;
  // Ping-aware delay state (see AGE_WINDOW). `fixedInterp` = the legacy
  // roster-scaled schedule (`?interp=fixed`).
  private readonly fixedInterp =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('interp') === 'fixed';
  private ageRing = new Float32Array(AGE_WINDOW);
  private ageCount = 0;
  private ageIdx = 0;
  private ageTop = new Float32Array(AGE_ROBUST_RANK);
  private ageRecomputeAt = 0;
  // Recent pong samples for min-RTT clock sync (ring; rtt = Infinity = empty).
  private clockRtt = new Float64Array(CLOCK_SAMPLES).fill(Infinity);
  private clockSample = new Float64Array(CLOCK_SAMPLES);
  private clockIdx = 0;
  // True when the last interpolate() pass had to EXTRAPOLATE (buffer underrun):
  // the rendered remotes are then ahead of the server's truth, so the Game skips
  // predicted hitmarkers that frame (they'd "hit" something the server won't).
  extrapolating = false;
  // Server time the last interpolate() posed `remotes` at (0 = never).
  private viewTime = 0;
  // Read-only diagnostics for the in-match net-debug overlay (telemetry only —
  // none of this drives behavior; it exists because localhost probes can't
  // reproduce real-match feel). EMAs of snapshot arrival timing, extrapolation
  // rate, buffer headroom, and clock-offset stability.
  private dbgSnapIntervalMs = 0;
  private dbgSnapJitterMs = 0;
  private dbgLastArrival = 0;
  private dbgExtrapEma = 0;
  private dbgBufferMs = 0;
  private dbgClockMeanMs = 0;
  private dbgClockDriftMs = 0;
  private snapBuffer: BufferedSnapshot[] = [];
  private disposed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  // Resume token from the last welcome — kept across reconnects so we can reclaim
  // our in-match slot + score instead of re-joining fresh (zeroed).
  private resumeToken: string | null = null;
  // Set when the server removed us (AFK kick): no auto-reconnect.
  private noReconnect = false;
  private hurry = false; // the drop was ours: reconnect without waiting
  // A background tab doesn't count as somebody online.
  private readonly offVisibility = onTabVisibility(() => this.send({ type: 'visible', on: !tabHidden() }));

  private readonly line: RankedLine; // where they stand in the ranked queue, whatever this match is
  private readonly rankedWire = (ask: object) => this.send(ask);
  private ahead = 0; // the server's clock minus Date.now(), for the ranked question and a friend's

  constructor(opts: {
    url: string;
    name: string;
    roomId: string;
    line?: RankedLine;
    spectate?: boolean;
    hub?: { with?: string } | null; // `with`: a friend's name
    listener?: NetListener;
    events: NetEvents;
  }) {
    this.url = opts.url;
    this.name = opts.name;
    this.roomId = opts.roomId;
    this.spectate = opts.spectate ?? false;
    this.hub = opts.hub ?? null;
    this.listener = opts.listener ?? (() => {});
    this.events = opts.events;
    this.line = opts.line ?? rankedLine;
  }

  connect() {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    try {
      this.setStatus('connecting');
      this.ws = new WebSocket(this.url);
      // Receive binary frames as ArrayBuffer (synchronous decode) rather than the
      // default Blob — the state snapshot arrives as a binary frame at 64Hz.
      this.ws.binaryType = 'arraybuffer';
    } catch (err) {
      console.warn('[instagib-net] failed to construct WebSocket', err);
      this.setStatus('error');
      this.scheduleReconnect();
      return;
    }
    this.ws.onopen = () => {
      this.setStatus('open');
      this.send({ type: 'hello', maps: this.hub ? [...ONLINE_MAP_POOL, HUB_MAP] : ONLINE_MAP_POOL, modes: LATER_MODES, seats: true, aim: this.aim }); // before asking for a room (server/known-maps.ts)
      if (this.hub) {
        this.sendHub({ type: 'hub-enter', name: this.name, ...(this.hub.with && { with: this.hub.with }) });
      } else if (this.spectate) {
        // Read-only observer: ask to watch the room (no slot, no score, no resume).
        this.send({ type: 'spectate', roomId: this.roomId, name: this.name });
      } else if (this.resumeToken) {
        // A held resume token means this is a RECONNECT — try to reclaim our slot;
        // the server falls back to a fresh join if the grace window has lapsed.
        this.send({ type: 'resume', token: this.resumeToken, roomId: this.roomId, name: this.name });
      } else {
        this.send({ type: 'join', name: this.name, roomId: this.roomId });
      }
      if (tabHidden()) this.send({ type: 'visible', on: false });
      if (this.line.asks) this.line.open(this.rankedWire);
      this.line.duel.open(this.rankedWire);
      this.startPing();
    };
    this.ws.onmessage = (e) => {
      try {
        if (typeof e.data === 'string') {
          this.handle(JSON.parse(e.data) as ServerMessage);
        } else if (e.data instanceof ArrayBuffer) {
          // The hot state snapshot rides a binary frame across the transport
          // seam (see onUnreliableBytes).
          this.onUnreliableBytes(e.data);
        }
      } catch {
        // ignore malformed
      }
    };
    this.ws.onclose = () => {
      this.ws = null;
      this.line.close(this.rankedWire);
      this.line.duel.close(this.rankedWire);
      this.clientId = null;
      if (this.place) this.events.onHubLost?.();
      this.place = null;
      this.remotes.clear();
      this.metaById.clear();
      this.lastStatsById.clear();
      this.snapBuffer.length = 0;
      this.ageCount = 0;
      this.ageIdx = 0;
      // A reconnect may land on a new host / after a clock step: re-seed the
      // clock from the next welcome instead of trusting old pong samples.
      this.clockRtt.fill(Infinity);
      this.clockSeeded = false;
      this.stopPing();
      this.setStatus('closed');
      this.scheduleReconnect();
    };
    this.ws.onerror = () => {
      this.setStatus('error');
    };
  }

  dispose() {
    this.disposed = true;
    this.offVisibility();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.line.close(this.rankedWire);
    this.line.duel.close(this.rankedWire);
    this.stopPing();
    if (this.ws) {
      // Tell the server we're leaving so the slot frees now — a bare close
      // holds it for the resume grace (the room showed a ghost for ~20 s and
      // a Duel forfeit waited on it).
      if (this.ws.readyState === WebSocket.OPEN) this.send({ type: 'leave' });
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  setAim(kind: AimKind): void {
    if (kind === this.aim) return;
    this.aim = kind;
    this.send({ type: 'aim', kind }); // no connection right now: the next one's `hello` has it
  }

  // `tick` is the sender's 64Hz simulation tick for this pose; with it the server
  // stamps the sample on our own sim timeline instead of its arrival time (see
  // BIN_POS_TICK). `flags` carries POS_FLAG_HOLD when uploads were skipped
  // because nothing changed. Without a tick, the legacy frame is sent.
  // `stick`: what the stick did since the last one, if it was all that turned the view, and
  // how it is set: the server looks whether the two fit (server/stick-check.ts).
  sendPosition(x: number, y: number, z: number, yaw: number, pitch: number, tick?: number, flags = 0, stick: StickSample | null = null, set: StickSettings | null = null) {
    if (this.spectate) return; // observers have no position
    if (stick && set && set !== this.stick) {
      this.stick = set;
      this.send({ type: 'stick', settings: cleanStick(set) });
    }
    // The hottest client→server message (64Hz) — a compact binary frame across
    // the transport seam (the server decodes it back to a `pos` message).
    this.sendUnreliable(
      tick === undefined ? encodePos(x, y, z, yaw, pitch) : encodePosTick(x, y, z, yaw, pitch, tick, flags, stick),
    );
  }

  // ── Transport seam (UDP plan Phase 1 — docs/NETCODE-UDP-PLAN.md §4) ────
  // The two hot, loss-tolerant message types — `pos` up, `state` down — cross
  // this seam instead of touching the WebSocket directly. Both are idempotent
  // absolute state: a lost or stale frame is simply skipped, the next one
  // fully replaces it. Today the seam is backed by the same WS (TCP), so
  // behavior is unchanged; Phase 2 routes these through an unreliable datagram
  // channel (WebTransport) with auto-fallback to the WS, while everything that
  // must not be lost or reordered (join/meta/kill/vote/chat…) stays on the WS.
  private sendUnreliable(bytes: Uint8Array<ArrayBuffer>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(bytes);
    }
  }

  // Decode + dispatch one unreliable server→client frame, whatever pipe it
  // arrived on (today: a WS binary frame; Phase 2: a datagram).
  private onUnreliableBytes(data: ArrayBuffer) {
    const dec = decodeState(toView(data), this.seats);
    if (dec) this.handle({ type: 'state', t: dec.t, players: dec.players, resumeAt: dec.resumeAt });
  }

  sendHub(m: HubClientMessage | CasinoSaid): void {
    this.send(m);
  }

  sendVote(mapId: string) {
    this.send({ type: 'vote', mapId });
  }

  // In-game chat to the match room. Server sanitizes/profanity-filters/rate-limits
  // and stamps the authoritative sender identity, then broadcasts to the room
  // (sender included), so we render our own line from the echo.
  sendChat(text: string) {
    this.send({ type: 'chat', text });
  }

  // Server-authoritative, lag-compensated shot. We send the ray + the wall
  // distance cap (so the server needn't own the geometry) + the server-clock
  // render time we were displaying others at, so the server rewinds to match.
  sendShot(origin: Vec3, dir: Vec3, maxDist: number) {
    if (this.spectate) return; // observers can't fire
    this.send({
      type: 'shoot',
      ox: origin.x,
      oy: origin.y,
      oz: origin.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
      maxDist,
      // The EXACT time `remotes` are posed at, so the server rewinds targets to
      // precisely what was on our screen (favor-the-shooter).
      renderTime: this.viewTime || this.estimatedServerNow() - this.interpDelayMs,
    });
  }

  // Seconds until the bodies on screen (drawn a little in the past) reach server
  // time `t` — by default, the moment a message arriving now was sent.
  secondsUntilShown(t = this.estimatedServerNow() - this.rttMs / 2): number {
    return Math.max(0, Math.min(1, (t - (this.estimatedServerNow() - this.interpDelayMs)) / 1000));
  }

  // How far you are ahead of the others on your own screen: your pose now is the
  // one the server puts next to theirs this much later.
  get localLeadSec(): number {
    return (this.interpDelayMs + this.rttMs / 2) / 1000;
  }

  estimatedServerNow(): number {
    return performance.now() + this.clockOffset;
  }

  // Snapshot of live net diagnostics for the debug overlay (read-only).
  getDebugStats(): NetDebugStats {
    return {
      rttMs: Math.round(this.rttMs),
      interpDelayMs: Math.round(this.interpDelayMs),
      snapHz: this.dbgSnapIntervalMs > 0 ? Math.round(1000 / this.dbgSnapIntervalMs) : 0,
      snapJitterMs: Math.round(this.dbgSnapJitterMs),
      extrapPct: Math.round(this.dbgExtrapEma * 100),
      bufferMs: Math.round(this.dbgBufferMs),
      clockDriftMs: Math.round(this.dbgClockDriftMs),
      transport: 'ws',
      peers: this.remotes.size,
    };
  }

  // Equip a hat: remember it and tell the server (which echoes it in snapshots so
  // other players render it). Safe to call before connect — sent on the next hello.
  setLocalHat(id: string): void {
    this.localHat = id;
  }

  setLocalUnusual(id: string): void {
    this.localUnusual = id;
  }

  setLocalEmote(id: string): void {
    this.localEmote = id;
  }

  setLocalNameColor(id: string): void {
    this.localNameColor = id;
  }

  setLocalSpawnEffect(id: string): void {
    this.localSpawnEffect = id;
  }

  setLocalKillEffect(id: string): void {
    this.localKillEffect = id;
  }

  setLocalTitle(id: string): void {
    this.localTitle = id;
  }

  // Rail-beam color / railgun finish / crosshair: echoed to the server so other
  // players + spectators render this player's weapon loadout (previously local).
  setLocalRailColor(id: string): void {
    this.localRailColor = id;
  }

  setLocalRailgunFinish(id: string): void {
    this.localRailgunFinish = id;
  }

  // v3: tell the server which owned item instances are equipped; it validates
  // ownership and resolves the compact Looks it broadcasts in `meta`. Sent on
  // welcome and on every change. (The legacy per-slot messages above are still
  // sent until the server drops them.)
  setLocalLoadout(tokens: string[] | undefined): void {
    // An empty / undefined set (logout, unequip-all) is still sent, so the server drops
    // the stale loadout instead of keeping it.
    this.localUids = tokens ?? [];
    this.send({ type: 'loadout', uids: this.localUids });
  }

  // Play our equipped emote for the room (server rate-limits + relays).
  sendTaunt(): void {
    this.send({ type: 'taunt' });
  }

  setLocalCrosshair(code: string): void {
    this.localCrosshair = code;
    this.send({ type: 'crosshair', code });
  }

  // The weapon cosmetics a remote player has equipped (from the meta roster), so
  // the renderer can color their beam / build their gun. Null if unknown yet.
  cosmeticsOf(id: string): { railColor: string; railgunFinish: string; crosshair: string } | null {
    const m = this.metaById.get(id);
    if (!m) return null;
    if (m.looks) {
      const l = looksToLegacy(m.looks);
      return { railColor: l.railColor, railgunFinish: l.railgunFinish, crosshair: m.crosshair };
    }
    return { railColor: m.railColor, railgunFinish: m.railgunFinish, crosshair: m.crosshair };
  }

  setLocalCard(card: CardPayload): void {
    this.localCard = card;
    this.send({ type: 'card', card });
  }

  // ms until the current warmup/breather ends (0 once play is live).
  get warmupMsLeft(): number {
    return Math.max(0, this.warmupUntilClient - Date.now());
  }

  // Convert a server-clock `resumeAt` to the local clock and stash it.
  private setResume(serverResumeAt: number | undefined) {
    if (typeof serverResumeAt === 'number' && Number.isFinite(serverResumeAt)) {
      this.warmupUntilClient = Date.now() + (serverResumeAt - this.estimatedServerNow());
      this.matchStartServer = serverResumeAt;
    }
  }

  private setMatch(m: MatchInfo): void {
    if (typeof m.fragLimit !== 'number') return;
    const local = (t: number) => Date.now() + (t - this.estimatedServerNow());
    this.match = {
      fragLimit: m.fragLimit,
      startsAtClient: local(m.startsAt ?? 0),
      endsAtClient: m.endsAt ? local(m.endsAt) : null,
      overtime: m.overtime === true,
      teamBase: m.teamBase ?? [],
      teams: m.teams,
    };
  }

  // The match clock: ms since this match went live, on the server's clock, so
  // everyone in the room agrees (the tide on Deep End runs on it).
  private matchStartServer = 0;
  get matchElapsedMs(): number {
    return this.matchStartServer > 0 ? Math.max(0, this.estimatedServerNow() - this.matchStartServer) : 0;
  }

  // Record one snapshot's age on arrival and, a few times a second, retarget the
  // ping-aware interpolation delay from the window's robust max (see AGE_WINDOW).
  private noteSnapshotAge(ageMs: number, now: number): void {
    if (this.fixedInterp || !Number.isFinite(ageMs)) return;
    this.ageRing[this.ageIdx] = ageMs;
    this.ageIdx = (this.ageIdx + 1) % (this.place ? HUB_AGES : AGE_WINDOW);
    const most = this.place ? HUB_AGES : AGE_WINDOW;
    if (this.ageCount < most) this.ageCount += 1;
    if (this.ageCount < most / 8 || now < this.ageRecomputeAt) return; // ~0.5s of data first
    this.ageRecomputeAt = now + AGE_RECOMPUTE_MS;
    const top = this.ageTop;
    top.fill(-Infinity);
    for (let i = 0; i < this.ageCount; i++) {
      const a = this.ageRing[i];
      if (a <= top[AGE_ROBUST_RANK - 1]) continue;
      let j = AGE_ROBUST_RANK - 1;
      while (j > 0 && top[j - 1] < a) {
        top[j] = top[j - 1];
        j -= 1;
      }
      top[j] = a;
    }
    const robust = top[AGE_ROBUST_RANK - 1];
    this.interpDelayTargetMs = Math.max(
      INTERP_ADAPTIVE_MIN_MS,
      Math.min(INTERP_ADAPTIVE_MAX_MS - INTERP_SNAPSHOT_MS + this.frameMs, robust + this.frameMs + INTERP_ADAPTIVE_MARGIN_MS),
    );
  }

  // Rebuild `remotes` as the interpolated view at (serverNow - interpDelayMs).
  // Call once per render frame before reading positions; `dt` is the real frame
  // delta (s), used to slew the clock smoothly.
  // `map`: somebody between two snapshots may have gone through a noclip door.
  interpolate(dt = 0, map: { doors?: readonly DoorPair[] } = NO_DOORS) {
    // Ease the applied clock offset toward the ping-refined target so renderT
    // advances smoothly. A large gap (first good ping after a bad seed, a big
    // drift) snaps once rather than slewing for seconds.
    if (Math.abs(this.clockOffsetTarget - this.clockOffset) > CLOCK_SLEW_SNAP_MS) {
      this.clockOffset = this.clockOffsetTarget;
    } else if (dt > 0) {
      this.clockOffset += (this.clockOffsetTarget - this.clockOffset) * (1 - Math.exp(-CLOCK_SLEW_HZ * dt));
    }
    // Ease the applied interp delay toward the roster-scaled target at a bounded
    // rate, so a join/leave bends playback speed briefly instead of teleporting
    // every remote by the delay delta (a constant-rate ramp caps the time-
    // dilation, unlike an exponential ease whose first frame carries most of it).
    if (dt > 0 && this.interpDelayMs !== this.interpDelayTargetMs) {
      const gap = this.interpDelayTargetMs - this.interpDelayMs;
      const rate = this.fixedInterp
        ? INTERP_DELAY_SLEW_MS_PER_S
        : gap > 0 ? INTERP_RISE_MS_PER_S : INTERP_FALL_MS_PER_S;
      const step = rate * dt;
      this.interpDelayMs += Math.abs(gap) <= step ? gap : Math.sign(gap) * step;
    }
    // Read-only diagnostics for the net-debug overlay (no behavior impact):
    // clock-offset stability + how often we extrapolate (the TCP-stall tell).
    this.dbgClockMeanMs =
      this.dbgClockMeanMs === 0 ? this.clockOffset : this.dbgClockMeanMs + (this.clockOffset - this.dbgClockMeanMs) * 0.02;
    this.dbgClockDriftMs += (Math.abs(this.clockOffset - this.dbgClockMeanMs) - this.dbgClockDriftMs) * 0.05;
    this.dbgExtrapEma += ((this.extrapolating ? 1 : 0) - this.dbgExtrapEma) * 0.05; // last frame's value
    const renderT = this.estimatedServerNow() - this.interpDelayMs;
    this.viewTime = renderT;
    const buf = this.snapBuffer;
    const now = performance.now();
    const seen = this.scratchSeen;
    seen.clear();
    this.extrapolating = false;

    if (buf.length === 0) {
      this.remotes.clear();
      return;
    }

    // Buffer underrun (packet loss / a render hitch): renderT is past our newest
    // snapshot. Dead-reckon each remote from the last two snapshots' velocity for
    // a short, capped window so they keep gliding instead of freezing then
    // snapping when data resumes. Yaw holds at the latest — extrapolated angle
    // overshoot reads worse than a still head.
    const newest = buf[buf.length - 1];
    this.dbgBufferMs = newest.t - renderT; // headroom: + = buffered ahead of renderT
    if (renderT > newest.t && buf.length >= 2) {
      this.extrapolating = true; // rendering ahead of the newest snapshot
      const prev = buf[buf.length - 2];
      const dtPrev = newest.t - prev.t;
      const ahead = Math.min(renderT - newest.t, EXTRAPOLATION_CAP_MS);
      const k = dtPrev > 0 ? ahead / dtPrev : 0;
      for (const [id, b] of newest.players) {
        if (id === this.clientId) continue;
        const a = prev.players.get(id);
        const door = a && between(map, a, b, 1 + k);
        const px = door ? door.x : a ? b.x + (b.x - a.x) * k : b.x;
        const py = door ? door.y : a ? b.y + (b.y - a.y) * k : b.y;
        const pz = door ? door.z : a ? b.z + (b.z - a.z) * k : b.z;
        this.upsertRemote(b, px, py, pz, b.yaw, now, seen, b.pitch);
      }
      this.sweepUnseen(seen);
      return;
    }

    // Find the two snapshots straddling renderT.
    let older: BufferedSnapshot | null = null;
    let newer: BufferedSnapshot | null = null;
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].t <= renderT) {
        older = buf[i];
        newer = buf[i + 1] ?? buf[i];
        break;
      }
    }
    if (!older) {
      // renderT is before everything buffered — use the oldest snapshot.
      older = buf[0];
      newer = buf[0];
    }
    const span = newer!.t - older!.t;
    const f = span > 0 ? Math.max(0, Math.min(1, (renderT - older!.t) / span)) : 0;

    for (const [id, b] of newer!.players) {
      if (id === this.clientId) continue;
      const a = older!.players.get(id);
      const door = a && between(map, a, b, f);
      const px = door ? door.x : a ? a.x + (b.x - a.x) * f : b.x;
      const py = door ? door.y : a ? a.y + (b.y - a.y) * f : b.y;
      const pz = door ? door.z : a ? a.z + (b.z - a.z) * f : b.z;
      const yaw = door ? door.yaw : a ? lerpAngle(a.yaw, b.yaw, f) : b.yaw;
      const pitch = a ? (a.pitch ?? 0) + ((b.pitch ?? 0) - (a.pitch ?? 0)) * f : b.pitch;
      this.upsertRemote(b, px, py, pz, yaw, now, seen, pitch);
    }
    this.sweepUnseen(seen);
  }

  // Update (or create) the public remote snapshot for `b` IN PLACE from a
  // resolved position/yaw (interpolated or extrapolated), reusing the existing
  // object + its `pos` so a steady-state frame allocates nothing. `seen` records
  // that this id is still live this pass. Centralized so the interp and
  // dead-reckoning paths stay in sync.
  private upsertRemote(
    b: StatePlayer,
    px: number,
    py: number,
    pz: number,
    yaw: number,
    now: number,
    seen: Set<string>,
    pitch: number | undefined,
  ): void {
    seen.add(b.id);
    // Static fields come from the meta channel; default gracefully if a profile
    // hasn't landed yet (shouldn't happen — the server flushes meta before any
    // snapshot referencing a new player — but a one-frame default is harmless).
    const m = this.metaById.get(b.id);
    let s = this.remotes.get(b.id);
    if (!s) {
      s = { id: b.id, name: m?.name ?? b.id, pos: { x: px, y: py, z: pz }, yaw, pitch: 0,
        frags: 0, deaths: 0, invulnMs: 0, team: null, hat: 'hat.none', unusual: 'unusual.none',
        emote: 'emote.cheer', nameColor: 'name.default', spawnEffect: 'spawn.beam', title: 'title.none',
        railColor: 'rail.cyan', railgunFinish: 'gun.stock', crosshair: '', looks: undefined,
        ping: 0, admin: false, verified: false, receivedAt: now };
      this.remotes.set(b.id, s);
    }
    // Dynamic (per-tick snapshot):
    s.pos.x = px;
    s.pos.y = py;
    s.pos.z = pz;
    s.yaw = yaw;
    s.pitch = pitch ?? 0;
    s.frags = b.frags ?? 0;
    s.deaths = b.deaths ?? 0;
    s.invulnMs = b.invulnMs ?? 0;
    s.ping = b.ping ?? 0;
    // Static (meta channel):
    s.name = m?.name ?? b.id;
    s.team = m?.team ?? null;
    s.hat = m?.hat ?? 'hat.none';
    s.unusual = m?.unusual ?? 'unusual.none';
    s.emote = m?.emote ?? 'emote.cheer';
    s.nameColor = m?.nameColor ?? 'name.default';
    s.spawnEffect = m?.spawnEffect ?? 'spawn.beam';
    s.title = m?.title ?? 'title.none';
    s.titleText = m?.titleText;
    s.railColor = m?.railColor ?? 'rail.cyan';
    s.railgunFinish = m?.railgunFinish ?? 'gun.stock';
    s.crosshair = m?.crosshair ?? '';
    s.looks = m?.looks;
    s.admin = m?.admin ?? false;
    s.verified = m?.verified ?? false;
    s.aim = m?.aim ?? 'keys';
    s.receivedAt = now;
  }

  // Drop any remote not refreshed this interpolate() pass (left the room / fell
  // out of fresh snapshots). Deleting during Map iteration is safe per spec.
  private sweepUnseen(seen: Set<string>): void {
    for (const id of this.remotes.keys()) {
      if (!seen.has(id)) this.remotes.delete(id);
    }
  }

  private startPing() {
    this.stopPing();
    // Report our latest measured RTT with each ping so the server can echo every
    // player's ping in the scoreboard (the server can't measure it itself).
    const ping = () => this.send({ type: 'ping', ts: Date.now(), rtt: Math.round(this.rttMs) });
    ping();
    this.pingTimer = setInterval(ping, PING_INTERVAL_MS);
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private send(msg: object) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private handle(msg: ServerMessage) {
    if (hearNow(msg)) return;
    if (this.line.hear(msg, this.ahead) || this.line.duel.hear(msg, this.ahead)) return;
    if ((msg as { type: string }).type === 'matched') { // called away from this match, or from watching one
      const { roomId, mapId } = msg as unknown as RankedTo;
      this.noReconnect = true;
      this.line.matched({ roomId, mapId });
      return;
    }
    if (msg.type === 'welcome') {
      this.ahead = msg.serverTime - Date.now();
      heardBuild(msg.build);
      hubHere.noHall = msg.noHall === true;
      this.clientId = msg.clientId;
      if (msg.resumeToken) this.resumeToken = msg.resumeToken; // for the next reconnect
      // Tell the server our equipped cosmetics so it echoes them to other players.
      // (The per-slot hat/unusual/emote/... messages are gone: the server resolves
      // Looks from `loadout` — the equipped item tokens — below.)
      this.send({ type: 'crosshair', code: this.localCrosshair });
      if (this.localUids) this.send({ type: 'loadout', uids: this.localUids });
      if (this.localCard) this.send({ type: 'card', card: this.localCard });
      // Seed the clock from the welcome (ignores one-way latency; pings refine).
      // Keyed off performance.now() to match estimatedServerNow().
      if (!this.clockSeeded) {
        this.clockOffset = msg.serverTime - performance.now();
        this.clockOffsetTarget = this.clockOffset;
        this.clockSeeded = true;
      }
      this.emit();
      return;
    }
    if (msg.type === 'pong') {
      const rtt = Date.now() - msg.ts;
      if (rtt >= 0 && rtt < 5000) {
        this.rttMs = this.rttMs === 0 ? rtt : this.rttMs * 0.8 + rtt * 0.2;
        // serverTime was the server clock when it replied (~ rtt/2 ago). Refine
        // the TARGET; the applied offset slews toward it in interpolate() so the
        // correction doesn't land as a one-frame jump. Keyed off performance.now()
        // (monotonic) to match estimatedServerNow().
        const sample = msg.serverTime + rtt / 2 - performance.now();
        this.clockRtt[this.clockIdx] = rtt;
        this.clockSample[this.clockIdx] = sample;
        this.clockIdx = (this.clockIdx + 1) % CLOCK_SAMPLES;
        let best = 0;
        for (let i = 1; i < CLOCK_SAMPLES; i++) if (this.clockRtt[i] < this.clockRtt[best]) best = i;
        this.clockOffsetTarget = this.clockSample[best];
        if (!this.clockSeeded) this.clockOffset = this.clockOffsetTarget;
        this.clockSeeded = true;
      }
      return;
    }
    if (msg.type === 'state') {
      this.setResume(msg.resumeAt);
      // Telemetry: snapshot arrival interval + jitter (EMA), for the overlay.
      const arr = performance.now();
      if (this.dbgLastArrival > 0) {
        const gap = arr - this.dbgLastArrival;
        if (gap > 0 && gap < 500) {
          this.dbgSnapIntervalMs =
            this.dbgSnapIntervalMs === 0 ? gap : this.dbgSnapIntervalMs + (gap - this.dbgSnapIntervalMs) * 0.1;
          this.dbgSnapJitterMs += (Math.abs(gap - this.dbgSnapIntervalMs) - this.dbgSnapJitterMs) * 0.1;
        }
      }
      this.dbgLastArrival = arr;
      const players = new Map<string, StatePlayer>();
      for (const p of msg.players) {
        players.set(p.id, p);
        if (p.id === this.clientId) {
          // Dynamic self-state. Identity (name/admin/verified/team) now arrives
          // on the `meta` channel instead — see the 'meta' handler.
          this.localFrags = p.frags ?? 0;
          this.localDeaths = p.deaths ?? 0;
          this.localInvulnMs = p.invulnMs ?? 0;
        } else {
          // Retain each remote's latest score so their scoreboard row survives
          // the killcam window when they're temporarily absent from snapshots.
          this.lastStatsById.set(p.id, {
            frags: p.frags ?? 0,
            deaths: p.deaths ?? 0,
            ping: p.ping ?? 0,
          });
        }
      }
      // Keep buffer ordered by server time. A frame at or behind the newest
      // buffered one is DROPPED: snapshots are idempotent absolute state, so a
      // stale frame carries nothing the newer one didn't. Never happens over
      // the WS (TCP is ordered + the server stamp is monotonic), but the
      // transport seam allows reordered/duplicated datagram delivery (Phase 2),
      // and interpolate()'s straddle search requires sorted entries.
      const newestT = this.snapBuffer.length > 0 ? this.snapBuffer[this.snapBuffer.length - 1].t : -Infinity;
      if (msg.t <= newestT) return;
      // (In the Plaza, after a rest: how old the last still frame is says nothing about the line.)
      const rested = this.place !== null && msg.t - newestT > this.frameMs * 1.5;
      if (this.clockSeeded && !rested) this.noteSnapshotAge(this.estimatedServerNow() - msg.t, arr);
      this.snapBuffer.push({ t: msg.t, players });
      const cutoff = msg.t - SNAP_BUFFER_MS;
      while (this.snapBuffer.length > 2 && this.snapBuffer[0].t < cutoff) {
        this.snapBuffer.shift();
      }
      return;
    }
    if (msg.type === 'meta') {
      // Full room roster of slow-changing profiles. Replace ours wholesale, then
      // sweep anyone no longer present (a leaver) so metaById stays authoritative.
      // Cold path (only on join/leave/equip), so a local set is fine here.
      // This is also the stable source for the player-count-scaled FIXED
      // interpolation delay: unlike state snapshots, the roster does not wobble
      // when a dead player is temporarily hidden during their killcam. Set the
      // TARGET; interpolate() slews the applied delay toward it. The first
      // roster of a connection snaps — nothing has been rendered yet, and
      // metaById is empty both on a fresh join and after a reconnect (onclose
      // clears it), so a stale carried-over delay can't survive into a new room.
      if (this.fixedInterp) {
        this.interpDelayTargetMs = interpDelayForPlayerCount(msg.players.length);
        if (this.metaById.size === 0) this.interpDelayMs = this.interpDelayTargetMs;
      }
      const seen = new Set<string>();
      this.seats.clear();
      for (const p of msg.players) {
        seen.add(p.id);
        this.metaById.set(p.id, p);
        if (p.seat !== undefined) this.seats.set(p.seat, p.id);
        if (p.id === this.clientId) {
          if (p.name) this.localName = p.name; // server's authoritative name for us
          this.localDye = p.looks?.dye?.d ?? null;
          this.localAdmin = !!p.admin;
          this.localVerified = !!p.verified;
          this.localAim = p.aim ?? 'keys';
          this.localTeam = p.team ?? null;
          this.localTitleText = p.titleText ?? ''; // live #N/tier for our own scoreboard row
          this.localShots = p.shots ?? 0;
          this.localLanded = p.landed ?? 0;
        }
      }
      for (const id of this.metaById.keys()) {
        if (!seen.has(id)) {
          this.metaById.delete(id);
          this.lastStatsById.delete(id);
        }
      }
      if (this.place) this.events.onHub?.({ type: 'hub-meta', players: msg.players as unknown as HubPerson[] });
      this.emit();
      return;
    }
    if (this.place && (msg.type as string).startsWith('casino')) return this.events.onCasino?.(msg);
    if (this.place && msg.type.startsWith('hub-')) {
      const m = msg as unknown as HubServerMessage;
      if (m.type === 'hub-out') this.noReconnect = true; // (the server means it)
      if (m.type === 'hub-meta') this.handle({ type: 'meta', players: this.merged(m.players) });
      else this.events.onHub?.(m);
      return;
    }
    if (msg.type === 'tally') {
      this.localShots = msg.shots;
      this.localLanded = msg.landed;
      return;
    }
    if (msg.type === 'taunt') {
      if (typeof msg.id === 'string') this.events.onTaunt?.(msg.id, msg.look);
      return;
    }
    if (msg.type === 'kill') {
      this.events.onKill({
        killerId: msg.killerId,
        killerName: msg.killerName,
        victimId: msg.victimId,
        victimName: msg.victimName,
        headshot: msg.headshot,
        firstBlood: !!msg.firstBlood,
        victimPos: msg.victimPos,
        respawnPos: msg.respawnPos,
        killerBot: msg.killerBot === true,
        victimBot: msg.victimBot === true,
        killerCard: msg.killerCard,
        finisher: typeof msg.finisher === 'string' ? msg.finisher : undefined,
        shot: msg.shot,
        hitPos: msg.hitPos,
        xp: Array.isArray(msg.xp) ? msg.xp : undefined,
        twice: msg.twice,
        t: msg.t,
      });
      return;
    }
    if (msg.type === 'joined') {
      this.place = (msg.mode as string) === HUB_MODE ? msg.hub ?? null : null;
      if (this.place) {
        this.frameMs = 1000 / Math.max(1, this.place.down);
        this.interpDelayMs = this.interpDelayTargetMs = this.frameMs * 2 + INTERP_ADAPTIVE_MARGIN_MS;
      }
      this.mode = this.place ? 'ffa' : msg.mode ?? 'ffa';
      this.ranked = msg.ranked === true;
      this.assist = readStrength(msg.assist, NO_PULL);
      this.stick = null; // a new line, or a new room: how it is set is said again
      this.localTeam = msg.team ?? null;
      this.hill = null; // told right after this, if there is one
      this.setResume(msg.resumeAt);
      if (!this.place) this.setMatch(msg);
      this.events.onJoined?.({
        roomId: msg.roomId,
        mapId: msg.mapId,
        spawn: msg.spawn,
        state: msg.state,
        mode: this.mode,
        ranked: this.ranked,
        team: this.localTeam,
        hub: this.place,
      });
      return;
    }
    if (msg.type === 'assist') {
      this.assist = readStrength(msg.assist, NO_PULL);
      return;
    }
    if (msg.type === 'achievement') {
      announceFeats(msg.ids);
      return;
    }
    if (msg.type === 'progression') {
      const { type: _type, ...p } = msg;
      void _type;
      if (p.saved !== false) announceFeats(p.achievements); // also those no message came for: the first win
      if (typeof p.xpGained === 'number' && p.progression) this.events.onProgression?.(p);
      return;
    }
    if (msg.type === 'ranked-result') {
      this.noReconnect = true; // the room is over, there is nothing to come back to
      this.noteStandings(msg.standings);
      const won = msg.winnerId === this.clientId;
      this.events.onRankedResult?.({
        won,
        forfeit: msg.forfeit,
        reduced: msg.reduced === true,
        counts: msg.counts ?? (msg.reduced === true ? 0.5 : 1),
        winnerName: msg.winnerName,
        loserName: msg.loserName,
        winnerFrags: msg.winnerFrags,
        loserFrags: msg.loserFrags,
        fragLimit: msg.fragLimit,
        rating: msg.rating,
      });
      return;
    }
    if (msg.type === 'join-failed') {
      // Already in this room in another tab: never auto-rejoin into the refusal.
      if (msg.reason === 'duplicate' || msg.reason === 'deleted') this.noReconnect = true;
      this.events.onJoinFailed?.(msg.reason, restrictionIn(msg));
      return;
    }
    if (msg.type === 'chat-rejected') {
      const stop = restrictionIn(msg);
      if (stop) this.events.onMuted?.(stop);
      return;
    }
    if (msg.type === 'error') {
      // The server kicked us (AFK) and is closing the socket. Don't auto-
      // reconnect — that silently rejoined as a fresh player, undoing the kick
      // (and in a Duel re-entered the room after the forfeit).
      if (/inactivity/i.test(msg.message ?? '')) {
        this.noReconnect = true;
        this.events.onJoinFailed?.('afk');
      }
      return;
    }
    if (msg.type === 'match') {
      this.setMatch(msg);
      return;
    }
    if (msg.type === 'hill') {
      const { type: _type, movesAt, ...h } = msg;
      void _type;
      this.hill = { ...h, movesAtClient: Date.now() + (movesAt - this.estimatedServerNow()) };
      return;
    }
    if (msg.type === 'spectating') {
      this.mode = msg.mode ?? 'ffa';
      this.hill = null;
      this.setMatch(msg);
      this.events.onSpectating?.({ mapId: msg.mapId, mode: this.mode, state: msg.state });
      return;
    }
    if (msg.type === 'spectate-failed') {
      this.events.onJoinFailed?.(msg.reason); // surfaced by the same overlay
      return;
    }
    if (msg.type === 'spectate-ended') {
      this.events.onSpectateEnded?.();
      return;
    }
    if (msg.type === 'respawn') {
      this.events.onRespawn?.({ x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw }, msg.reason ?? 'void');
      return;
    }
    if (msg.type === 'vote-start') {
      // Convert the server-clock deadline to our local clock for the overlay.
      const endsAtClient = Date.now() + (msg.endsAt - this.estimatedServerNow());
      this.noteStandings(msg.standings);
      this.events.onVoteStart?.({
        options: msg.options,
        modes: msg.modes,
        endsAtClient,
        durationMs: msg.durationMs,
        winnerId: msg.winnerId ?? null,
        winnerTeam: msg.winnerTeam ?? null,
        by: msg.by,
        play: msg.play,
        cards: msg.cards,
      });
      return;
    }
    if (msg.type === 'vote-update') {
      this.events.onVoteUpdate?.(msg.counts, msg.by);
      return;
    }
    if (msg.type === 'vote-result') {
      this.setResume(msg.resumeAt);
      this.localShots = 0; // a new match (the roster that follows says so for everyone)
      this.localLanded = 0;
      const resumeAtClient = Date.now() + (msg.resumeAt - this.estimatedServerNow());
      this.mode = msg.mode ?? this.mode;
      if (msg.team !== undefined) this.localTeam = msg.team;
      this.hill = null;
      this.events.onVoteResult?.({ mapId: msg.mapId, resumeAtClient, spawn: msg.spawn, mode: this.mode, team: this.localTeam });
      return;
    }
    if (msg.type === 'peer-left') {
      // Interpolation drops them once they fall out of fresh snapshots.
      this.remotes.delete(msg.clientId);
      this.metaById.delete(msg.clientId);
      this.lastStatsById.delete(msg.clientId);
      if (this.place) { // (the next frame may be a second away: out of the ones that are here, too)
        for (const f of this.snapBuffer) f.players.delete(msg.clientId);
        this.events.onHubLeft?.(msg.clientId);
      }
      this.emit();
      return;
    }
    if (msg.type === 'chat') {
      this.events.onChat?.({
        id: msg.id,
        name: msg.name,
        font: msg.font,
        text: msg.text,
        ts: msg.ts,
        admin: msg.admin,
        verified: msg.verified,
        guest: msg.guest,
        spectator: msg.spectator,
      });
      return;
    }
    if (msg.type === 'beam') {
      if (msg.shots !== undefined) this.noteShots(msg.id, msg.shots, msg.landed ?? 0);
      this.events.onBeam?.({
        id: msg.id,
        ox: msg.ox, oy: msg.oy, oz: msg.oz,
        ex: msg.ex, ey: msg.ey, ez: msg.ez,
        t: msg.t,
      });
      return;
    }
  }

  private noteStandings(rows: StandingRow[] = []) {
    for (const p of rows) {
      if (p.id === this.clientId) {
        this.localFrags = p.frags;
        this.localDeaths = p.deaths;
        this.localShots = p.shots ?? this.localShots;
        this.localLanded = p.landed ?? this.localLanded;
        continue;
      }
      this.lastStatsById.set(p.id, { frags: p.frags, deaths: p.deaths, ping: this.lastStatsById.get(p.id)?.ping ?? 0 });
      if (p.shots !== undefined) this.noteShots(p.id, p.shots, p.landed ?? 0);
    }
  }

  // The Plaza only says who is new or changed; what is missing there is not so any more.
  private merged(some: readonly HubPerson[]): PlayerMeta[] {
    const all = new Map(this.metaById);
    for (const p of some) all.set(p.id, p as unknown as PlayerMeta);
    return [...all.values()];
  }

  // Somebody else's count, from their last shot.
  private noteShots(id: string, shots: number, landed: number) {
    const m = this.metaById.get(id);
    if (m) {
      m.shots = shots;
      m.landed = landed;
    }
  }

  // The session cookie changed (a guest got their first item, somebody signed
  // up): come back at once so the server sees it. Slot and score are kept.
  refreshIdentity() {
    this.hurry = true;
    this.ws?.close();
  }

  private scheduleReconnect() {
    if (this.disposed || this.noReconnect) return;
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, this.hurry ? 50 : RECONNECT_DELAY_MS);
    this.hurry = false;
  }

  // How many OTHER players share this room, by the authoritative `meta` roster
  // (not the interpolated `remotes` view). A killed player is hidden from
  // snapshots for their killcam — so `remotes.size` briefly drops to 0 in a 1v1
  // — but they're still in the room. Presence/"waiting for opponents" must key
  // off membership, not visibility, or the match falsely pauses mid-killcam.
  otherPeers(): number {
    let n = 0;
    for (const id of this.metaById.keys()) {
      if (id !== this.clientId) n++;
    }
    return n;
  }

  // Scoreboard rows for every OTHER player in the room, from the meta roster (so
  // a player hidden mid-killcam keeps their row + last-known score) merged with
  // retained dynamic stats. Use this for the scoreboard instead of `remotes`,
  // which only holds currently-visible players.
  roster(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (const [id, m] of this.metaById) {
      if (id === this.clientId) continue;
      const s = this.lastStatsById.get(id);
      out.push({
        id,
        name: m.name,
        team: m.team,
        hat: m.hat,
        emote: m.emote,
        title: m.title,
        titleText: m.titleText,
        nameColor: m.nameColor,
        looks: m.looks,
        nameFont: m.looks?.nameFont?.d,
        admin: m.admin,
        verified: m.verified,
        aim: m.aim,
        bot: m.bot,
        frags: s?.frags ?? 0,
        deaths: s?.deaths ?? 0,
        ping: s?.ping ?? 0,
        shots: m.shots,
        landed: m.landed,
      });
    }
    return out;
  }

  private setStatus(s: NetStatus) {
    this.status = s;
    this.emit();
  }

  private emit() {
    this.listener(this.remotes, {
      status: this.status,
      clientId: this.clientId,
      peers: this.remotes.size,
    });
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/* ───────────────────────── Lobby browser / matchmaking ───────────────────────── */

export type LobbyRoom = {
  id: string;
  name: string;
  mode: GameMode;
  mapId: string;
  players: number;
  capacity: number;
  spectators: number; // how many are currently watching this room
  state: 'active' | 'voting';
  joinable: boolean;
};

export type LobbyStatus = 'connecting' | 'open' | 'closed' | 'error';

// Live menu presence + global chat (server-authoritative; see server/instagib-game.ts).
export type PresencePlayer = { name: string; admin: boolean; verified: boolean; inMatch: boolean };
export type PresenceState = { online: number; guests: number; players: PresencePlayer[]; hub?: number }; // hub: in the Plaza
export type ChatMessage = {
  id: number;
  name: string;
  font?: string; // the sender's name font id (absent = the usual one)
  text: string;
  ts: number;
  admin: boolean;
  verified: boolean;
  guest: boolean;
  spectator?: boolean; // sender is watching the match, not playing
};
export type ChatRejectReason = 'rate' | 'blocked' | 'account';

// Ranked queue status pushed by the server (searching / idle). `reason` explains
// an idle rejection: 'account' = a guest tried to queue (login-only); 'in-match' =
// already in a ranked match in another tab.
export type RankedStatus = {
  state: 'searching' | 'idle';
  size?: number; // players currently in the ranked queue
  since?: number; // server-clock ms the search began
  reason?: 'account' | 'in-match';
};
// A live ranked duel available to spectate (the ladder side-panel).
export type RankedRoom = {
  id: string;
  mapId: string;
  spectators: number;
  players: { name: string; frags: number }[];
};

// Lightweight WS client for the main menu: lists public rooms and runs the
// create / quick-match handshakes. It does NOT join gameplay — once it resolves
// a roomId, the menu starts a match whose Game opens its own NetClient.
export class LobbyClient {
  private ws: WebSocket | null = null;
  private url: string;
  private name: string;
  private disposed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private uiStatus: LobbyStatus = 'connecting'; // last status surfaced to onStatus
  private ahead = 0; // the server's clock minus this one's
  private readonly rankedWire = (ask: object) => this.send(ask);
  private soon: object | null = null; // Play pressed before the line was open
  private readonly offVisibility = onTabVisibility(() => this.onVisibility());
  onRooms: (rooms: LobbyRoom[]) => void = () => {};
  onStatus: (s: LobbyStatus) => void = () => {};
  onResolved: (info: { roomId: string; mapId: string; kind: 'created' | 'matched'; isPublic?: boolean }) => void =
    () => {};
  onStopped: (what: keyof Standing, stop: Restriction) => void = () => {}; // staff said no chat, or no online play, for a while
  onRefused: () => void = () => {}; // no new match: too many of them, here or in all
  onPresence: (p: PresenceState) => void = () => {};
  onChat: (m: ChatMessage) => void = () => {};
  onChatHistory: (m: ChatMessage[]) => void = () => {};
  onChatRejected: (reason: ChatRejectReason) => void = () => {};
  onRankedStatus: (s: RankedStatus) => void = () => {};
  onRankedRooms: (rooms: RankedRoom[]) => void = () => {};
  onFriends: (news: FriendsNews) => void = () => {}; // the button's number; the lists changed
  onFriend: (news: FriendNews) => void = () => {}; // one friend came, went or entered a match
  onMail: (n: MailCount) => void = () => {}; // a letter came

  // `quiet`: only for ranked, without the menu's news (training has no line of its own).
  constructor(url: string, name: string, private readonly ranked: RankedLine = rankedLine, private readonly quiet = false) {
    this.url = url;
    this.name = name;
  }

  setName(name: string) {
    this.name = name;
  }

  // Hidden: tell the server to hold the room list, presence and chat, and stop
  // pinging. Back in front: reopen a socket that dropped meanwhile, or catch up.
  private onVisibility() {
    if (this.disposed) return;
    if (tabHidden()) {
      this.stopHeartbeat();
      this.send({ type: 'visible', on: false });
    } else if (this.ws?.readyState === WebSocket.OPEN) {
      this.startHeartbeat();
      this.send({ type: 'visible', on: true });
      if (!this.quiet) this.send({ type: 'list' });
    } else if (!this.ws) {
      this.connect();
    }
  }

  // Surface a status to the UI at most once per change.
  private setStatus(s: LobbyStatus) {
    if (this.uiStatus === s) return;
    this.uiStatus = s;
    this.onStatus(s);
  }

  connect() {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    // Only show "connecting" on a cold start — during a brief reconnect we keep
    // the last "open" status (covered by the grace timer) so the chip doesn't
    // flicker to "linking"/"offline" and back.
    if (this.uiStatus !== 'open') this.setStatus('connecting');
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.handleDrop();
      return;
    }
    this.ws.onopen = () => {
      if (this.graceTimer) {
        clearTimeout(this.graceTimer);
        this.graceTimer = null;
      }
      this.setStatus('open');
      this.send({ type: 'hello', name: this.name, maps: ONLINE_MAP_POOL, modes: LATER_MODES });
      if (!this.quiet) this.send({ type: 'list' });
      this.ranked.open(this.rankedWire);
      this.ranked.duel.open(this.rankedWire);
      if (this.soon) this.send(this.soon);
      this.soon = null;
      if (tabHidden()) this.send({ type: 'visible', on: false });
      else this.startHeartbeat();
    };
    this.ws.onmessage = (e) => {
      let msg: {
        type?: string;
        rooms?: LobbyRoom[];
        roomId?: string;
        mapId?: string;
        isPublic?: boolean;
        online?: number;
        guests?: number;
        hub?: number;
        players?: PresencePlayer[];
        messages?: ChatMessage[];
        reason?: ChatRejectReason;
        state?: string; // ranked-status
        size?: number; // ranked queue size
        since?: number; // ranked search start (server clock)
        until?: number; // muted, suspended
        why?: ActionReason;
      } & Partial<ChatMessage>;
      try {
        msg = JSON.parse(typeof e.data === 'string' ? e.data : '');
      } catch {
        return;
      }
      if (hearNow(msg)) return;
      if (!this.ranked.hear(msg, this.ahead)) this.ranked.duel.hear(msg, this.ahead);
      switch (msg.type) {
        case 'welcome':
          heardBuild((msg as { build?: string }).build);
          hubHere.noHall = (msg as { noHall?: true }).noHall === true;
          this.ahead = ((msg as { serverTime?: number }).serverTime ?? Date.now()) - Date.now();
          break;
        case 'rooms':
          if (Array.isArray(msg.rooms)) this.onRooms(msg.rooms);
          break;
        case 'created':
          if (msg.roomId && msg.mapId)
            this.onResolved({ roomId: msg.roomId, mapId: msg.mapId, kind: 'created', isPublic: msg.isPublic });
          break;
        case 'matched':
          if (!this.ranked.asks) this.ranked.drop();
          if (!msg.roomId || !msg.mapId) break;
          if (this.ranked.asks && (msg as { ranked?: boolean }).ranked) this.ranked.matched({ roomId: msg.roomId, mapId: msg.mapId });
          else this.onResolved({ roomId: msg.roomId, mapId: msg.mapId, kind: 'matched' });
          break;
        case 'join-failed': // or 'deleted': this account just was, here or in another tab
          if (msg.reason === 'rate') this.onRefused();
          else if (msg.why) this.onStopped('suspended', restrictionIn(msg)!);
          break;
        case 'presence':
          if (typeof msg.online === 'number' && Array.isArray(msg.players))
            this.onPresence({ online: msg.online, guests: msg.guests ?? 0, players: msg.players, hub: msg.hub });
          break;
        case 'chat':
          if (typeof msg.id === 'number' && typeof msg.name === 'string' && typeof msg.text === 'string')
            this.onChat({
              id: msg.id,
              name: msg.name,
              font: msg.font,
              text: msg.text,
              ts: msg.ts ?? 0,
              admin: !!msg.admin,
              verified: !!msg.verified,
              guest: !!msg.guest,
            });
          break;
        case 'chat-history':
          if (Array.isArray(msg.messages)) this.onChatHistory(msg.messages);
          break;
        case 'friends':
          this.onFriends(msg as unknown as FriendsNews);
          break;
        case 'friend':
          this.onFriend(msg as unknown as FriendNews);
          break;
        case 'mail':
          this.onMail(msg as unknown as MailNews);
          break;
        case 'chat-rejected':
          if (msg.why) this.onStopped('muted', restrictionIn(msg)!);
          else this.onChatRejected(
            msg.reason === 'rate' ? 'rate' : msg.reason === 'account' ? 'account' : 'blocked',
          );
          break;
        case 'ranked-status': { // the page of before; a new one reads `rankedLine`
          const reason = (msg as { reason?: string }).reason;
          this.onRankedStatus({
            state: msg.state === 'searching' ? 'searching' : 'idle',
            size: typeof msg.size === 'number' ? msg.size : undefined,
            since: typeof msg.since === 'number' ? msg.since : undefined,
            reason: reason === 'account' ? 'account' : reason === 'in-match' ? 'in-match' : undefined,
          });
          break;
        }
        case 'ranked-rooms': {
          const rr = (msg as unknown as { rooms?: RankedRoom[] }).rooms;
          this.onRankedRooms(Array.isArray(rr) ? rr : []);
          break;
        }
      }
    };
    this.ws.onclose = () => {
      this.ws = null;
      this.ranked.close(this.rankedWire);
      this.ranked.duel.close(this.rankedWire);
      this.handleDrop();
    };
    this.ws.onerror = () => {
      // onclose follows onerror; let handleDrop there do the work (with grace).
    };
  }

  // Socket dropped: keep the heartbeat off, hold "online" for a grace window so a
  // quick reconnect doesn't flicker the chip, and schedule the reconnect.
  private handleDrop() {
    this.stopHeartbeat();
    if (this.disposed) return;
    if (this.uiStatus === 'open') {
      if (!this.graceTimer) {
        this.graceTimer = setTimeout(() => {
          this.graceTimer = null;
          this.setStatus('closed');
        }, LOBBY_STATUS_GRACE_MS);
      }
    } else {
      this.setStatus('closed');
    }
    this.scheduleReconnect();
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.send({ type: 'ping', ts: Date.now() });
    }, LOBBY_PING_MS);
  }

  private stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  refresh() {
    this.send({ type: 'list' });
  }

  // "Try again": now, instead of when the next try is due.
  retry() {
    if (this.disposed || this.ws) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.setStatus('connecting');
    this.connect();
  }

  // Send a global-chat message. The server sanitizes, length-caps, profanity-
  // filters, rate-limits, and stamps the authoritative sender identity, then
  // echoes it back via onChat (so we render our own message from the broadcast,
  // never optimistically).
  sendChat(text: string) {
    this.send({ type: 'chat', text });
  }

  // `mode: 'any'` is the mode-agnostic "Play Now" super-queue (joins the fullest
  // live public room of any mode; concentrates a small population).
  // `map`: what a fresh room opens on, if one has to be made.
  quickMatch(mode: GameMode | 'any' = 'ffa', map?: string) {
    const ask = { type: 'quickmatch', name: this.name, mode, map };
    if (this.ws?.readyState === WebSocket.OPEN) this.send(ask);
    else this.soon = ask;
  }
  forgetQuick() {
    this.soon = null;
  }

  // `bots`: fill the free places with bots; not said, the server's own rule counts.
  createRoom(opts: { mapId: string; isPublic: boolean; capacity: number; mode: GameMode; bots?: boolean }) {
    this.send({ type: 'create', name: this.name, ...opts });
  }

  // Enter the ranked Duel queue (server pairs you with the closest-rated waiter →
  // a 'matched' resolves the room, same as quick-match). Login-only server-side.
  rankedQueue() {
    this.ranked.join(); // not connected yet: gets in line when it is
  }
  rankedCancel() {
    this.ranked.cancel();
  }
  // Ask for the list of live ranked duels to spectate (the ladder side-panel).
  requestRankedRooms() {
    this.send({ type: 'ranked-rooms' });
  }

  private send(msg: object) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer || (tabHidden() && !this.ranked.seeking)) return; // onVisibility reopens it
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, RECONNECT_DELAY_MS);
  }

  dispose() {
    this.disposed = true;
    this.offVisibility();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
    this.stopHeartbeat();
    this.ranked.close(this.rankedWire);
    this.ranked.duel.close(this.rankedWire);
    if (!this.ranked.asks) this.ranked.drop(); // leaving the menu leaves the queue
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
