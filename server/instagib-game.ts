// Instagib Arena — authoritative game server, in-process with the Next app.
//
// Served at `/ws/instagib` on the main app port so it rides the existing
// Cloudflare tunnel (wss://<domain>/ws/instagib) — no separate port/process.
//
// ROOMS: every match is a Room. A socket is either a "lister" (browsing the
// lobby) or "in" exactly one room. Quick-match drops you into an open public
// room (or makes one); Create-Match makes a public ("Custom Lobby") or private
// (invite-only) room. Reaching the frag limit starts an end-of-match MAP VOTE,
// then the room resets onto the winning map.
//
// Trust model: the SERVER decides hits. The shooter sends a shot RAY plus the
// server-clock render time it was displaying others at; the server rewinds
// every other player IN THE SAME ROOM to that time (lag compensation) using a
// position history buffer and raycasts their hitboxes. Shared arena geometry
// caps every shot at the nearest wall; the client may shorten that cap.
// Spawns / out-of-bounds use the THREE-free `arena-data` table.

import { guardTimer } from './guard-timer';
import type { WebSocketServer, WebSocket, RawData } from 'ws';
import {
  MAX_HORIZONTAL_SPEED,
  TICK_HZ,
  EYE_HEIGHT,
  HEADSHOT_FRAC,
  KILLCAM_DURATION_SEC,
  TEAM_COUNT,
  modeCapacity,
  type GameMode,
} from '../src/game/constants';
import { GOOD_PLAY, PlayLog, shotFacts } from '../src/game/replay-pick';
import { killcamClock, runKillcam, strayed, tauntSec, type KillcamClock } from '../src/game/replay-clock';
import { replaysSec } from '../src/game/replay-program';
import { finalOrder, winnerOf as winnerShown } from '../src/game/standings';
import {
  ARENA_NET,
  arenaNet,
  isOutOfBounds,
  mapAllowed,
  mapPoolForMode,
  DUEL_MAP_POOL,
  RANKED_MAP_POOL,
  DEFAULT_ARENA_ID,
  FIRST_MAP_ID,
  POST_MATCH_RESET_SEC,
  ROOM_CODE_LEN,
} from '../src/game/arena-data';
import { randomBytes } from 'node:crypto';
import type { CardPayload, KillXpPart, Vec3 } from '../src/game/types';
import { KillXp } from '../src/game/kill-xp';
import {
  DEFAULT_RAIL_COLOR,
  DEFAULT_RAILGUN_FINISH,
  isCard,
  isKillEffectStyle,
  DEFAULT_KILL_EFFECT,
  isUnusual,
  titleById,
} from '../src/game/cosmetics';
import type { Loadout, Look } from '../src/game/items/types';
import { guestLoadout, resolveEquipped, resolveTokens } from './economy';
import { coinsLeft, countLoss, drawOf, newSecret } from './casino-book';
import { CasinoFloor } from './casino-floor';
import { ThreadTable } from './casino-thread';
import { Hub } from './hub';
import { HubBattles } from './hub-battle';
import { HubTrades } from './hub-trade';
import { HUB_MAP, type HubClientMessage, type HubRoom } from '../src/game/hub/protocol';
import {
  encodeState,
  encodeStateSeats,
  decodePos,
  quantizeStateCoord,
  toView,
  POS_FLAG_HOLD,
  type BinStatePlayer,
  type StickSample,
} from '../src/game/netcodec';
import {
  findUserById,
  RANKED_PLACEMENT_GAMES,
  findAccountByName,
  getRankedProfile,
  getRankedRating,
  getStats,
  levelFor,
  logEventLater,
  onSessionOver,
  recordMatch,
  recordRankedResult,
  sessionLives,
} from './db';
import { ownerFromCookieHeader } from './auth';
import { appearsOffline, areFriends } from './friends';
import { FriendDuels } from './friend-duel';
import type { DuelAsk } from '../src/game/friend-duel';
import { watchFriends } from './friends-live';
import { watchLetters } from './letters-live';
import { NO_NAME } from './guest-color';
import { onLeaving } from './account-delete';
import { muted, onStaffAction, suspended } from './moderation';
import { connectReports, oddStick, type Seen } from './reports';
import { middle, noteLine, sightToShot, Witness } from './witness';
import type { ChatLine } from '../src/admin/people';
import type { Here } from '../src/admin/desk';
import { count } from './day-totals';
import { countEvents, eventOn, rushIn, twiceNow } from './events';
import { GONE, nameOf, nameTaken } from './gone';
import { onClaimed } from './guests';
import { onSignedOut } from './password-reset';
import { containsProfanity } from './profanity';
import { clientIp, isPortalOrigin, RateLimiter } from './security';
import { openFor } from './where-open';
import type { IncomingMessage } from 'node:http';
import { mapById, type ArenaMap } from '../src/game/arena-map-data';
import { carryUnder } from '../src/game/carry';
import { rayAabb as rayBox } from '../src/game/collision';
import { NO_PULL, PULL, PULL_FAR, readStrength, type Strength } from '../src/game/pull';
import { aimed, AimTime } from './aim-counts';
import { OddSticks, StickCheck } from './stick-check';
import { duelStart } from '../src/game/duel-starts';
import {
  chooseSpawn,
  rankSpawn,
  spawnYaw,
  SPAWN_DEATH_MS,
  SPAWN_RECENT_MS,
  SPAWN_SEEN,
  type SpawnAsk,
  type SpawnMark,
  type SpawnThreat,
} from '../src/game/spawns';
import { between } from '../src/game/doors/doors';
import { moved, validPlayerMove } from './game-validation';
import { turnRankedSeason } from './ranked-season';
import { clearRankedTitles } from './ranked-title';
import { CLIENT_BUILD } from './build';
import { mapsKnown, modesKnown } from './known-maps';
import { ballot } from './ballot';
import { foughtOver, hillWire, setHill, spawnPlace, stepHill } from './hill';
import type { HillRules } from '../src/game/hill/rules';
import { HILL_KILL_XP } from '../src/game/hill/worth';
import { saveRooms, takeRoom, type SavedRoom } from './reopen';
import { noteMeeting, worthOf, type Worth } from './ranked-pairs';
import { RankedQueue, type Waiting } from './ranked-queue';
import type { RankedAsk } from '../src/game/ranked';
import { keepWal, letGoOfWal, walIsBusy } from './wal-keeper';
import { startWriteBuffer } from './write-buffer';
import { sqlite } from './sqlite';
import { died, matchOver, rankedGaveUp, rankedMet, satDown, voted } from './match-counts';
import { pickQuickRoom } from './matchmaking';
import { fragWeight, PairLedger } from './frag-value';
import { RttProbe, rewindCap } from './rewind-cap';
import { FloodGuard, type FloodState } from './flood-guard';
import { newMatch, setFighters, teamsIn, voteMs, winnerOf, clearLeader, type MatchState, type Side } from './match-rules';
import { BotBrain } from '../src/game/bot-brain';
import { looksOfBot } from '../src/game/bot-looks';
import { BOT_SOCKET, NEW_PLAYER_LEVEL, newRoomBots, ServerBots, startLevel, type RoomBots } from './bots';
import { readAimKind, type AimKind } from '../src/game/aim-kind';
import { acceptShot } from './fire-gate';
import { deedBotFrag, deedFrag, deedHold, deedMiss, deedMove, deedsReset, deedTrail, newDeeds, saysGg, type Deeds } from './deeds';
import { cardFor, dressCard, titleTextFor as resolveTitleText } from './cards';
import { careerFor, earnNow, type MatchDeeds } from './achievements';
import { newWatch, watchPos, watchReset, type MovementWatch } from './movement-watch';

// Snapshot rate, paired with the client's 64Hz sim + 64Hz position upload so
// the whole pipeline runs on one cadence. The lean-snapshot split (static
// profile moved to the on-change `meta` channel — see broadcastMeta) shrank each
// row ~60%, so even at 64Hz a full 8-player room sends FEWER bytes/sec than the
// old 32Hz fat snapshot did, while giving the client twice the interpolation
// keyframes (smoother direction changes) and finer (15.6ms) lag-comp history.
const SNAPSHOT_HZ = 64;
// Opt-in production/load-test telemetry for diagnosing snapshot cadence and
// socket queueing without logging every tick. Enable with NETCODE_DIAG=1.
const NETCODE_DIAG = process.env.NETCODE_DIAG === '1';
const NETCODE_DIAG_INTERVAL_MS = 5_000;
// State snapshots are absolute, so sending another one into a backed-up TCP
// socket only makes that viewer see older truth later. Let the queue drain and
// resume from a fresh frame instead. This budget is roughly four full 8p frames.
const MAX_SNAPSHOT_BUFFERED_BYTES = 1024;
const STALE_CLIENT_TIMEOUT_MS = 10_000;
// A dropped in-match player's slot + score are held this long for a reconnect to
// reclaim (via the resume token) before the record is reaped.
const RESUME_GRACE_MS = Number(process.env.RESUME_GRACE_MS) || 20_000;
// For the opponent to load the match, counted from the first arrival. The tests don't wait that long.
const RANKED_NO_SHOW_MS = Number(process.env.RANKED_NO_SHOW_MS) || 45_000;
const EMPTY_ROOM_GRACE_MS = 30_000; // post-match grace for a room that HAS been occupied
const FRESH_ROOM_GRACE_MS = 5 * 60_000; // never-occupied (invite) rooms live longer for slow joins
const KILL_MAX_RANGE = 220;
const SPAWN_INVULN_MS = 1_500; // spawn grace once you have control (matches offline LOCAL_RESPAWN_INVULN_SEC). Moving keeps it; firing ends it.
// A killed player can't act until their client's killcam finishes, so their
// post-frag invuln must SPAN the killcam and still leave SPAWN_INVULN_MS once
// they regain control — otherwise it elapses mid-killcam and they spawn exposed
// (and are spawn-killable while watching it). Mirrors the offline grace in
// game.ts handleLocalDeath (KILLCAM_DURATION_SEC + grace).
const KILL_RESPAWN_INVULN_MS = KILLCAM_DURATION_SEC * 1000 + SPAWN_INVULN_MS;
// Anti-spawn-kill: a freshly-killed player is HIDDEN from everyone's snapshot and
// untargetable for the length of their killcam, then "appears" at their (already
// away-from-killer) spawn with the remaining invuln. So nobody can see or camp
// the spawn while the victim is stuck watching their killcam — the big 1v1 issue.
const RESPAWN_HIDE_MS = KILLCAM_DURATION_SEC * 1000;
// The spot picked at the kill may be in somebody's view by the time the victim
// appears: look again this long before (enough for the news to reach them while
// their killcam still runs, so they never see themselves moved).
const RESPAWN_RECHECK_MS = 150;
// Which spawn, and which way they face: src/game/spawns.ts (one rule for the
// server, solo play and the bots).
// Warmup: a short "get ready" countdown at the start of a match. Reuses the
// existing `resumeAt` shot-freeze, so nobody can be fragged before it ends. Set
// on room creation and when a room fills from 1→2 players (a match begins).
const WARMUP_MS = 3_000;
const HISTORY_MS = 1_000; // how far back we keep position history for rewind
// Anti-alias resampling. A client sends its position at ~64Hz and the server
// snapshots at 64Hz on an INDEPENDENT timer, so the last-received position is
// 0–16ms stale by a VARYING amount — at 30–50 m/s (rocket-jump / air-strafe)
// that's ~0.3–0.8m of position wobble per snapshot, the dominant high-speed
// jitter. Instead of snapshotting the raw last-received pos, we resample each
// player to a single consistent instant `now − POS_LAG_MS` by interpolating
// their received-pos buffer (pure interpolation — no extrapolation/overshoot,
// since 64Hz sends keep a sample within 16ms). The SAME resampled pos feeds both
// the snapshot AND the lag-comp history, so what a viewer sees is exactly what
// the server rewinds to → smoother motion AND fewer "hit but no kill".
// The resample lag is PER PLAYER and adaptive: a clean ~40ms sender gets the
// floor; a player whose position arrives in bursts (TCP stalls on their upstream
// — what makes a high-ping player stutter for everyone) gets buffered more, so
// their motion stays smoothly INTERPOLATED instead of held-then-jumped. Sized to
// each sender's measured arrival-jitter. Low-ping players are unaffected.
const POS_LAG_MS = 20; // floor: minimal resample delay for a clean, steady sender
const POS_LAG_MAX_MS = 180; // ceiling: even a very bursty sender isn't delayed past this
const POS_LAG_JITTER_K = 2.5; // how many σ of a sender's arrival-jitter to buffer
const POS_SAMPLE_WINDOW_MS = 300; // received-pos buffer retention (legacy, receive-time stamped)
// ── Tick-stamped uploads (BIN_POS_TICK) ──────────────────────────────────
// A current client stamps every upload with its 64Hz simulation tick. Receive-
// time stamping (above) bakes the sender's FRAME timing into the motion: the
// client steps its sim inside requestAnimationFrame, so on a 60Hz display every
// ~16th frame runs two ticks and flushes two uploads together, on 144Hz the
// gaps alternate ~14/21ms, and any hitch flushes 2–5 at once. Stamped by
// arrival, each flush reads as "no time passed, then a jump" and every viewer
// sees that player micro-stutter, even at 20ms ping. Stamped by tick, samples
// are exactly 15.625ms apart on the sender's own timeline, whatever the frame
// pacing or the network did.
//
// The snapshot tick then plays each sender's timeline back at
//   simTime = now − playoutMs
// where playoutMs covers the 95th percentile of their recent arrival lateness
// (arrival − sim time, over a ~2.5s window) + one tick, so the sample after the
// playout point has almost always arrived (interpolation). The rare late ones —
// a GC pause or long frame on the sender, flushed as a burst — are bridged by a
// short capped extrapolation instead of raising everyone's view of that player
// by the hitch (a rolling MAX doubled the delay for a routine 45ms hitch).
// Clients send one unchanged sample before going quiet, so a stop is always
// visible as zero velocity and extrapolation never runs past it. playoutMs
// slews toward its target at a bounded rate — asymmetric: rises quickly for a
// sender that turns bursty, relaxes slowly — and snaps only on a large
// discontinuity, so playback speed never wobbles with arrival timing.
const TICK_MS = 1000 / TICK_HZ;
const POS_TICK_SAMPLE_WINDOW_MS = 600; // sample retention on the sim timeline
const POS_LATE_WINDOW = 160; // lateness samples kept (~2.5s at 64Hz)
const POS_LATE_PERCENTILE = 0.95;
const POS_LATE_RECOMPUTE_MS = 250;
const POS_EXTRAP_MAX_MS = 48; // bridge at most 3 ticks past the newest sample
const POS_PLAYOUT_MARGIN_MS = 2;
const POS_PLAYOUT_TICKS = 0.5; // headroom past the lateness target (the rest is bridged by extrapolation)
const POS_PLAYOUT_RISE_MS_PER_S = 80; // ≤8% slow-down while absorbing a burstier sender
const POS_PLAYOUT_FALL_MS_PER_S = 20; // ≤2% speed-up while relaxing
const POS_PLAYOUT_SNAP_MS = 400; // beyond any stall the cap allows: a real discontinuity, snap once
const POS_PLAYOUT_EXTRA_MAX_MS = 200; // max playout above the newest upload's lateness
// Anti-speedhack for tick-stamped uploads — two bounds, both on a MONOTONIC
// arrival clock (an NTP step can't trip them):
//  • per upload, the speed clamp's dt is the claimed sim dt but never more
//    than the real time since the last accepted upload + POS_DT_SLACK_MS, so
//    time banked by letting the sim clock fall behind can't be spent in one
//    blink (honest multi-tick flushes need only a tick of slack each);
//  • cumulatively, the sim clock may not run ahead of its lead baseline
//    (sim ms − arrival ms) by more than POS_LEAD_SLACK_MS; the baseline creeps
//    at POS_LEAD_CREEP_PER_S. A persistent overrun (POS_LEAD_RESEED_REJECTS in a
//    row, ~0.5s — e.g. a first upload that arrived very late behind a TCP
//    retransmit set the baseline low) re-seeds it rather than freezing an
//    honest player; that upload's clamp gets real time only.
const POS_DT_SLACK_MS = 50;
// Movement credit for the speed clamp, on every path: real time accrues per
// RECEIVED upload (so a player whose uploads were briefly rejected can still
// catch up), but a silent gap accrues at most POS_SILENT_CREDIT_MS — "go
// silent, then blink" used to allow 80 m/s × the whole silence. Honest clients
// never need more: idle ones heartbeat every 250ms without moving, and a
// stalled connection re-delivers every tick in order. Reset on each accept.
const POS_SILENT_CREDIT_MS = 100;
const POS_LEAD_SLACK_MS = 250;
const POS_LEAD_CREEP_PER_S = 20;
const POS_LEAD_RESEED_REJECTS = 32;
// Upload sanity: finite, in-arena magnitudes. A float32 yaw of ~1e30 used to
// spin the angle-wrap loop forever (the whole server hung).
const POS_MAX_COORD = 1e4;
const POS_MAX_ANGLE = 1e3;
const POS_RESAMPLE_TELEPORT = 5; // m between adjacent samples above which we DON'T lerp (respawn)
const DEFAULT_CAPACITY = 8;
// Anti-cheat / abuse guards. The server is authoritative for hits + score, so
// these are the trust boundary against modified clients.
const SHOT_ORIGIN_MAX_DIST = 3; // shot origin must be within this of the shooter's server eye
const MAX_MOVE_SPEED = MAX_HORIZONTAL_SPEED * 1.6; // reject pos deltas faster than this (m/s)
// Generous vertical cap: legit jumps/boosts/long falls peak ~45 m/s, so 80
// never flags real play but still catches noclip/fly teleports (100s of m/s).
const MAX_VERTICAL_SPEED = 80;
// Kick a player who hasn't moved or fired in this long (frees a slot in 2-cap
// duel rooms; generous so a brief alt-tab doesn't drop you).
const AFK_TIMEOUT_MS = Number(process.env.AFK_TIMEOUT_MS) || 120_000;
const AFK_MOVE_M = 0.5; // m from where they last counted as active — any walking pace does it
// The server moved a player: uploads from where they stood before are still in
// flight, and accepting one strands them (a wall can then reject every upload
// from the new spot). Ignore anything this far from the seat until their client
// has caught up, or until this long has passed.
const RESEAT_RADIUS = 4;
const RESEAT_WAIT_MS = 5_000;
// A snapshot tick this late means the process stalled (a synchronous disk write,
// a GC pause, host CPU steal): forgive what piled up meanwhile — see noteStall.
const LOOP_STALL_MS = 250;
// Global lobby chat guards. Stricter than the socket flood guard above: chat is
// the one place a client picks the content, so it's rate-limited per sender,
// length-capped, sanitized, and run through the username profanity filter.
const CHAT_MAX_LEN = 240; // hard cap after sanitize
const CHAT_RATE_WINDOW_MS = 10_000; // rolling per-sender window
const CHAT_RATE_LIMIT = 6; // messages per window before we drop + notify
const CHAT_HISTORY_MAX = 50; // recent messages replayed to a client on open
// Hitbox dims (must match the client's PLAYER_RADIUS / PLAYER_HEIGHT).
const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = 1.8;
// Server-authoritative progression (see settleClient). The flat "match played"
// base XP is pro rata by time present, full at this, so join/leave (or
// join/frag/forfeit) cycling earns ~0 base.
const PRESENCE_FULL_MS = 180_000;
// A match is only recorded at all (XP, total_games, the "games" challenge) for
// a player present at least this long, or with at least one frag/death.
const MIN_RECORD_PRESENCE_MS = 45_000;
// A TDM team win only counts for a member who was in the match at least this
// long (no joining 10s before the end to collect the win + first-win bonus).
const TDM_WIN_MIN_PRESENCE_MS = 60_000;
// A forfeit (opponent left a duel/ranked) only counts as a WIN for XP if the
// survivor had reached this fraction of the frag limit — otherwise it's a no
// contest (stops two accounts trading instant forfeits for win XP). Elo is
// unaffected (endRankedMatch decides that).
const FORFEIT_WIN_MIN_FRAC = 1 / 3;

type Vec = Vec3;
type ClientId = string;
type RoomId = string;
type HistorySample = { t: number; x: number; y: number; z: number };
// Received-pos sample used to resample to snapshot time. `t` is the RECEIVE
// time for legacy uploads, or the sender's SIM time (tick × TICK_MS) for
// tick-stamped ones — see PosTimeline.
type PosSample = { t: number; x: number; y: number; z: number; yaw: number };
// Per-sender playback state for tick-stamped uploads (see TICK_MS above).
type PosTimeline = {
  lastTick: number; // last accepted sim tick (-1 = none yet → legacy path until one arrives)
  lastArrival: number; // server ms (Date.now) of the last accepted upload
  lastMono: number; // monotonic ms (performance.now) of the last accepted upload
  leadBase: number; // anti-speedhack baseline of (sim ms − monotonic arrival ms)
  leadRejects: number; // consecutive over-lead rejections (→ re-seed)
  late: Float64Array; // ring of recent (arrival ms − sim ms)
  lateCount: number;
  lateIdx: number;
  lateTarget: number; // POS_LATE_PERCENTILE of the ring, refreshed every POS_LATE_RECOMPUTE_MS
  lateRecomputeAt: number;
  lastLate: number; // lateness of the newest upload
  playoutMs: number; // APPLIED offset: render the sim time now − playoutMs (0 = unseeded)
};

type ClientRecord = {
  id: ClientId;
  socket: WebSocket;
  name: string;
  roomId: RoomId | null; // null while browsing the lobby OR spectating
  hidden: boolean; // the player's tab is in the background: not online, no lobby traffic
  spectating: RoomId | null; // room this connection is watching (read-only); null when playing/browsing
  hub: string | null; // the Plaza they are in (hub.ts); `roomId` is null then
  portal: boolean; // their page is a portal's, not ours (where-open.ts)
  pos: Vec;
  yaw: number;
  pitch: number;
  frags: number;
  deaths: number;
  invulnUntilMs: number;
  respawnCheckAt: number; // >0 → look at the picked spawn once more at this time (recheckSpawn)
  respawnAt: number; // >0 and in the future → hidden + untargetable (killcam window); 0 = live
  killcam: (KillcamClock & { by: ClientId }) | null; // how long theirs still stays (holdShield)
  taunt: { until: number; from: Vec } | null; // the one they are in the middle of
  connectedAt: number;
  lastSeen: number;
  lastActiveMs: number; // last meaningful input (real movement or a shot) — for AFK
  activeX: number; // where they stood at that moment
  activeZ: number;
  reseatUntil: number; // >0: waiting for the client to act on a server-ordered move
  rttMs: number; // client-reported round-trip ping, echoed to the scoreboard
  rtt: RttProbe; // the same, measured by us (caps how far a shot may rewind)
  resumeToken: string; // opaque token a reconnecting client presents to reclaim this slot
  disconnectedAt: number; // ms timestamp the socket dropped (0 = connected); resume grace
  lastRecoverMs: number; // last void-recovery time (debounces stale OOB positions)
  shotReadyMs: number; // server-side fire-rate gate (fire-gate.ts)
  lastPosMs: number; // for the pos-update speed clamp
  lastPosRxMono: number; // monotonic ms of the last RECEIVED pos (accepted or not)
  posCreditMs: number; // movement time the speed clamp allows (see POS_SILENT_CREDIT_MS)
  flood: FloodState; // inbound message budget (see flood-guard.ts)
  roomWindowStart: number; // room-creation rate window start
  roomCount: number; // rooms created in the current window
  chatWindowStart: number; // global-chat rate window start
  chatCount: number; // chat messages sent in the current window
  history: HistorySample[]; // ascending by t (RESAMPLED positions — see snapshot tick)
  posSamples: PosSample[]; // received-pos buffer (receive- or sim-time stamped) for resampling
  posTl: PosTimeline; // tick-stamped playback timeline (unused by legacy uploads)
  renderPos: { x: number; y: number; z: number; yaw: number }; // resampled pos for snapshot + history
  posGapEma: number; // EMA of inter-arrival gap of this player's pos (while moving)
  posGapJitterEma: number; // EMA of that gap's deviation → sizes their adaptive resample lag
  // Rolling aim stats for the outlier log (decayed each window).
  aimShots: number;
  aimHits: number;
  aimFlagged: boolean; // currently a statistical outlier (logged once, see recordAim)
  mSight: number[]; // per frag on a person: ms from first seeing them to the shot (witness.ts)
  said: ChatLine[]; // the last lines they wrote in this match, kept only if somebody reports them
  // Per-match counters for server-authoritative progression. Reset with
  // frags/deaths (join, map-vote reset), carried over on resume, consumed by
  // settleClient at match end / mid-match leave.
  // What the scoreboard and the results show: every accepted shot with a live
  // opponent around, person or bot, and the ones that hit. The career numbers
  // below leave bots out.
  mFired: number;
  mLanded: number;
  mShots: number; // accepted shots (past the fire-rate/origin/warmup gates), minus shots spent on non-counting victims
  mHits: number; // shots that landed a counting frag
  mKills: number; // counting frags: anyone but your own account
  mKillWeight: number; // Σ repeat-victim weights of those frags (≤ mKills)
  mVictims: Map<string, number>; // victim identity (identityKey) → counting frags on them this match
  mHeadshots: number; // frags that were headshots
  mStreak: number; // current kill streak (reset on death)
  mBestStreak: number;
  mXp: KillXp; // what those frags have paid so far
  mHill: number; // seconds on the hill that were fought for (hill/worth.ts)
  mStartedAt: number; // ms: when this player's current match began (join / reset)
  // Fights with bots, kept apart: they pay a little XP and touch nothing else.
  mBotKills: number;
  mBotHeadshots: number;
  mBotDeaths: number;
  brain: BotBrain | null; // a server bot (see bots.ts); null = a person
  maps: ReadonlySet<string>; // the maps this person's client has (known-maps.ts)
  modes: ReadonlySet<string>; // …and the modes
  aim: AimKind; // what they aim with, as their client says
  aimAt: number; // when it said so
  aimTime: AimTime; // … and for how long in this match
  check: StickCheck; // does their view turn like the stick that gets help
  readsSeats: boolean; // their client takes the smaller snapshot (BIN_STATE_SEATS)
  seat: number; // their number in the room, for that snapshot
  botLevel: number; // how good the bots should be for this person
  botRun: number; // fights won (+) or lost (-) in a row against them
  mSettled: boolean; // this match is already saved or waiting for a retry
  watch: MovementWatch; // boosts, wall jumps and speed, read off accepted positions
  deeds: Deeds; // this match's tally for achievements
  undeliveredProgression: object | null; // a `progression` push that found the socket closed (resent on resume)
  team: number | null; // team index (0/1) in TDM; null otherwise
  hat: string; // equipped hat cosmetic id (echoed to other players in snapshots)
  unusual: string; // equipped unusual-effect cosmetic id
  emote: string; // equipped podium-emote cosmetic id
  nameColor: string; // equipped nameplate-color cosmetic id (echoed in snapshots)
  spawnEffect: string; // equipped spawn-in-effect cosmetic id (echoed in snapshots)
  killEffect: string; // equipped finisher (kill-effect style) — stamped on this player's kills
  title: string; // equipped title cosmetic id (flair under the name; echoed in snapshots)
  railColor: string; // equipped rail-beam color cosmetic id (echoed so others/spectators see your beam)
  railgunFinish: string; // equipped railgun-finish (gun skin) cosmetic id (echoed for the 3rd-person gun)
  looks: Loadout; // v3: resolved Looks of the equipped items (broadcast in `meta`)
  strangeUids: string[]; // equipped Strange instances that earn this match's counted frags
  lastTauntMs: number; // taunt rate-limit
  lastLoadoutMs: number; // loadout re-resolve throttle (see queueLoadout)
  pendingLoadout: (() => { looks: Loadout; strangeUids: string[] }) | null;
  loadoutTimer: ReturnType<typeof setTimeout> | null;
  crosshair: string; // equipped crosshair as a share-code string ('' = default); echoed for spectators
  card: CardPayload | null; // playercard shown on the victim's killcam
  playerId: string; // whose progress this is, from the igsession cookie on the WS upgrade ('' = nobody's)
  guest: boolean; // not signed up: no playerId, or one that owns something but has no account (guests.ts)
  session: string; // which session said so (db.ts sessionKey). '': none
  signedOut: boolean; // it is over: they are who they were until this match ends, and nothing else
  netId: string; // client network identity (IP) from the WS upgrade — see netIdFrom
  admin: boolean; // account is_admin — drives the staff badge (echoed in snapshots)
  verified: boolean; // account is_verified — drives the blue check (echoed in snapshots)
};

type Room = {
  id: RoomId;
  name: string;
  mode: GameMode;
  home: GameMode; // the mode it was made with: most of what the vote offers
  teams: boolean; // two sides in this match (see teamsIn)
  mapId: string;
  isPublic: boolean;
  // Ranked Duel: a single first-to-N 1v1 (no rounds, no map vote). Reuses the
  // duel room machinery (capacity 2, 1v1 maps + spawns) but ends via Elo update +
  // room dissolve instead of rounds/vote. Kept out of the public lobby list.
  isRanked: boolean;
  pair: readonly string[] | null; // ranked: the two accounts matched here. Nobody else gets a seat
  worth: Worth | null; // ranked: how much it counts (see ranked-pairs.ts)
  rematch: boolean; // ranked: both can be asked for another one, and this isn't that one already
  quitter: ClientRecord | null; // ranked: who left while the other one was away. They lose if the other comes back
  result: { winnerId: ClientId; loserId: ClientId | null } | null; // ranked: the message that ended it, for a player who was dropped just then
  capacity: number;
  hostId: ClientId | null;
  members: Set<ClientId>;
  spectators: Set<ClientId>; // read-only observers; not players (never in snapshots/shots/teams/votes)
  state: 'active' | 'voting';
  vote: {
    options: string[];
    modes: GameMode[]; // what is played on each of them
    votes: Map<ClientId, string>;
    endsAt: number;
    durationMs: number; // decided once, when it opens
    winnerId: ClientId | null;
    winnerTeam: number | null;
  } | null;
  resumeAt: number; // ms timestamp; shots ignored until then (post-vote breather)
  matchStartAt: number; // when the current match went live (its warmup end)
  match: MatchState; // score to reach, clock, overtime (see match-rules.ts)
  matchSent: string; // the last `match` message, so changes go out once
  firstBloodAwarded: boolean; // first kill of the current match has landed
  plays: PlayLog; // every kill of the match, scored → the one play the whole room watches
  emptySince: number; // ms timestamp it became empty, 0 if occupied
  wasEverOccupied: boolean; // distinguishes a never-joined invite room from a post-match empty
  createdAt: number;
  // Recently-used spawn spots (anti-camp): pickSpawn penalizes candidates near
  // these so a camper can't farm the same spawn. Pruned by age (SPAWN_RECENT_MS).
  recentSpawns: SpawnMark[];
  recentDeaths: SpawnMark[]; // where people just died: not a place to appear
  peakPlayers: number; // most people in this match so far, bots aside → which maps the vote offers
  // Players who already left this match with a recorded partial — they still
  // count as opponents for the "someone else played" win rule. Reset per match.
  matchLeft: Participant[];
  teamBase: number[]; // TDM: frags scored this match by people and bots who have left
  bots: RoomBots;
  hill: HillRules | null; // King of the Hill (see hill.ts)
  hillSent: string; // the last `hill` message
};
type Participant = Identity & { id: ClientId; team: number | null };

// What a suspended player can't ask for. Watching and the menu stay.
const PLAYS_ONLINE: ReadonlySet<string> = new Set(['create', 'quickmatch', 'join', 'resume', 'ranked-queue', 'ranked-ready', 'duel-ask', 'duel-reply', 'hub-enter']);

type ClientMessage =
  | { type: 'hello'; name?: string; maps?: unknown; modes?: unknown; seats?: unknown; aim?: unknown }
  | { type: 'aim'; kind?: unknown }
  | { type: 'stick'; settings?: unknown }
  | { type: 'list' }
  | { type: 'visible'; on?: boolean }
  | { type: 'create'; name?: string; mapId?: string; isPublic?: boolean; capacity?: number; mode?: string; bots?: boolean }
  | { type: 'quickmatch'; name?: string; mode?: string; first?: boolean; map?: string }
  | RankedAsk
  | DuelAsk
  | { type: 'ranked-rooms' }
  | { type: 'join'; roomId?: string; name?: string }
  | { type: 'spectate'; roomId?: string; name?: string }
  | { type: 'resume'; token?: string; roomId?: string; name?: string }
  | { type: 'leave' }
  | { type: 'vote'; mapId?: string }
  | { type: 'hat'; id?: string }
  | { type: 'unusual'; id?: string }
  | { type: 'emote'; id?: string }
  | { type: 'nameColor'; id?: string }
  | { type: 'spawnEffect'; id?: string }
  | { type: 'killEffect'; id?: string }
  | { type: 'title'; id?: string }
  | { type: 'railColor'; id?: string }
  | { type: 'railgunFinish'; id?: string }
  | { type: 'loadout'; uids?: unknown }
  | { type: 'taunt' }
  | { type: 'crosshair'; code?: string }
  | { type: 'card'; card?: unknown }
  | { type: 'chat'; text?: string }
  | { type: 'pos'; x: number; y: number; z: number; yaw: number; pitch?: number; tick?: number; flags?: number; stick?: StickSample }
  | { type: 'ping'; ts: number; rtt?: number }
  | HubClientMessage
  | {
      type: 'shoot';
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      maxDist?: number;
      renderTime?: number;
    };

// Server→client lobby social payloads (presence list + global chat). Identity
// fields are SERVER-set from the account, never the client, so chat can't be
// used to impersonate or to inject an unmoderated name.
type PresencePlayer = { name: string; admin: boolean; verified: boolean; inMatch: boolean };
type PresenceBroadcast = {
  type: 'presence';
  online: number; // distinct accounts + guest sockets currently connected
  guests: number; // connected sockets without an account
  players: PresencePlayer[]; // registered, deduped by account, name-sorted
  hub: number; // in the Plaza
};
type ChatBroadcast = {
  type: 'chat';
  id: number;
  name: string; // account username, or "Guest N" for anonymous senders
  font?: string; // the sender's equipped name font
  text: string; // sanitized + length-capped
  ts: number;
  admin: boolean;
  verified: boolean;
  guest: boolean;
  spectator?: boolean; // true when the sender is watching, not playing
};

// Economy v3: what a player wears is a set of Looks resolved SERVER-SIDE from
// their equipped item instances (server/economy.ts) — the client only names the
// uids it wants shown ({type:'loadout'}), and each is ownership-checked. The
// legacy per-slot fields on ClientRecord (hat, railColor…) are derived from the
// Looks so pre-v3 code paths keep working.
const TAUNT_COOLDOWN_MS = 3_000;
// The help for sticks, for everybody at once. Nothing set: as it is in pull.ts; 0 and 0: none.
const env = (name: string): number | undefined => (process.env[name]?.trim() ? Number(process.env[name]) : undefined);
const HELP: Strength = readStrength({ pull: env('PAD_PULL'), slow: env('PAD_SLOW') }, PULL);
const helpIn = (room: { isRanked: boolean }): Strength => (room.isRanked ? NO_PULL : HELP);
const AIM_AGAIN_MS = 1_000; // a client waits three seconds (aim-kind.ts); each change goes to the whole room

// Unusual-effect id ('fx.embers') → the legacy per-slot unusual id, if one exists.
function legacyUnusual(look: Look | undefined): string {
  const id = look?.e ? `unusual.${look.e.replace(/^fx\./, '')}` : '';
  return id && isUnusual(id) ? id : 'unusual.none';
}

// Copy resolved Looks onto a record (+ the derived legacy fields).
function applyLooks(c: ClientRecord, looks: Loadout, strangeUids: string[]): void {
  c.looks = looks;
  c.strangeUids = strangeUids;
  c.hat = looks.hat?.d ?? 'hat.none';
  c.unusual = legacyUnusual(looks.hat);
  c.emote = looks.emote?.d ?? 'emote.cheer';
  c.nameColor = looks.nameColor?.d ?? 'name.default';
  c.spawnEffect = looks.spawn?.d ?? 'spawn.beam';
  const fin = looks.finisher?.d;
  c.killEffect = fin && isKillEffectStyle(fin) ? fin : DEFAULT_KILL_EFFECT;
  c.title = looks.title?.d ?? 'title.none';
  c.railColor = looks.beam?.d ?? DEFAULT_RAIL_COLOR;
  c.railgunFinish = looks.finish?.d ?? DEFAULT_RAILGUN_FINISH;
  // Keep the killcard in step with the equipped card + title.
  if (c.card) {
    const cardId = looks.card?.d;
    c.card.style = cardId && isCard(cardId) ? cardId : 'card.slate';
    c.card.title = titleById(c.title).text;
  }
}

// Per-connection room-creation budget: a client may mint at most ROOM_BUDGET
// rooms per ROOM_WINDOW_MS. Stops `create`/`quickmatch` spam from flooding the
// room map with phantom lobbies (each otherwise lives out a reap grace window).
const ROOM_WINDOW_MS = 15_000;
const ROOM_BUDGET = 8;
function chargeRoomCreate(record: ClientRecord, ts: number): boolean {
  if (ts - record.roomWindowStart > ROOM_WINDOW_MS) {
    record.roomWindowStart = ts;
    record.roomCount = 0;
  }
  if (record.roomCount >= ROOM_BUDGET) return false;
  record.roomCount += 1;
  return true;
}

// Sanitize a client-sent playercard into a bounded, trusted shape before we
// relay it to other players (cosmetic-only). The NAME is forced to the
// server-known name (clients can't impersonate on the killcam), the LEVEL to
// the account's real level (guests 1), the STYLE is
// ownership-checked, the TITLE is forced from the player's server-validated
// equipped title (never the client payload), and stat strings are length-clamped.
function sanitizeCard(
  raw: unknown,
  serverName: string,
  equippedStyle: string,
  flags: { admin: boolean; verified: boolean; title: string; level: number },
): CardPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = serverName.slice(0, 24);
  // The account's real (XP-derived) level — never the client's claim.
  const level = flags.level;
  // The card style is the server-validated equipped card, never the client's claim.
  const style = isCard(equippedStyle) ? equippedStyle : 'card.slate';
  const stats: { label: string; value: string }[] = [];
  if (Array.isArray(o.stats)) {
    for (const s of o.stats.slice(0, 3)) {
      if (s && typeof s === 'object') {
        const ss = s as Record<string, unknown>;
        stats.push({
          label: typeof ss.label === 'string' ? ss.label.slice(0, 16) : '',
          value: typeof ss.value === 'string' ? ss.value.slice(0, 12) : '',
        });
      }
    }
  }
  // verified/admin/title are SERVER-set (from the account + validated equipped
  // title), never the client payload, so a modified client can't fake a blue
  // check, staff badge, or a title it hasn't earned on its killcard.
  return { name, level, style, stats, title: flags.title, verified: flags.verified, admin: flags.admin };
}

// The WS upgrade request, as far as this module reads it.
type UpgradeReq = IncomingMessage;

function netIdFrom(req?: UpgradeReq): string {
  return req ? clientIp(req) : 'unknown';
}

type Identity = { playerId: string; guest: boolean; netId: string };

const sameAccount = (a: Identity, b: Identity): boolean => a.playerId !== '' && a.playerId === b.playerId;

// A guest and anyone else behind the same address: a classroom, a household, or
// your own second tab. Their frags on each other count at a decayed rate.
const sharedAddress = (a: Identity, b: Identity): boolean => (a.guest || b.guest) && sameNetwork(a, b);

// Could these be one person? Decides who counts as a genuine opponent for a WIN
// (see settleRoom), which stays strict: beating your own guest tab is no win.
// Two DIFFERENT accounts on one network are different players. An undeterminable
// address never matches.
const samePerson = (a: Identity, b: Identity): boolean => sameAccount(a, b) || sharedAddress(a, b);

function sameNetwork(a: Identity, b: Identity): boolean {
  return a.netId !== 'unknown' && a.netId === b.netId;
}

// Stable per-player key for repeat-victim decay: the account, else the network.
function identityKey(c: Identity): string {
  return c.guest ? `ip:${c.netId}` : `a:${c.playerId}`;
}

function genId(len = 8): ClientId {
  return Math.random().toString(36).slice(2, 2 + len);
}

// Cryptographically-strong token for slot reclaim — it's the only secret
// guarding the resume path, so it must not come from predictable Math.random().
// Wrap an angle to [-π, π] in closed form (a subtract-2π loop never ends for
// huge inputs).
function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

function newPosTimeline(): PosTimeline {
  return {
    lastTick: -1,
    lastArrival: 0,
    lastMono: 0,
    leadBase: 0,
    leadRejects: 0,
    late: new Float64Array(POS_LATE_WINDOW),
    lateCount: 0,
    lateIdx: 0,
    lateTarget: 0,
    lateRecomputeAt: 0,
    lastLate: 0,
    playoutMs: 0,
  };
}

function genToken(): string {
  return randomBytes(24).toString('base64url');
}

function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function clampInt(v: unknown, lo: number, hi: number, fb: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function parseMode(v: unknown): GameMode {
  return v === 'duel' || v === 'tdm' || v === 'hill' ? v : 'ffa';
}

// Ray vs axis-aligned box; returns entry distance t (along a unit dir) or null.
function rayAabb(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  min: Vec, max: Vec,
): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const lo = [min.x, min.y, min.z];
  const hi = [max.x, max.y, max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return null;
    } else {
      const inv = 1 / d[i];
      let t1 = (lo[i] - o[i]) * inv;
      let t2 = (hi[i] - o[i]) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  if (tmax < 0) return null;
  return tmin < 0 ? 0 : tmin;
}

export function attachInstagibWs(wss: WebSocketServer) {
  try { turnRankedSeason(Date.now()); } catch (err) { console.error('[ranked] the new season has not begun', err); }
  const controlHits = new RateLimiter(30, 10_000);
  const flood = new FloodGuard();
  const pairLedger = new PairLedger();
  const clients = new Map<ClientId, ClientRecord>();
  const sendPayload = (socket: WebSocket, data: string | Uint8Array) => {
    if (socket.readyState !== socket.OPEN) return;
    if (socket.bufferedAmount > 256 * 1024) { socket.terminate(); return; }
    socket.send(data);
  };
  const rooms = new Map<RoomId, Room>();
  // The process was frozen: players could not reach us, so no timer that judges
  // them by silence may count that time. Runs once per stall, whichever sees it
  // first (a message handler or the late tick).
  let lastTickAt = 0; // last snapshot tick (wall clock)
  let stallNotedFor = 0;
  const noteStall = (now: number): void => {
    if (stallNotedFor === lastTickAt) return;
    stallNotedFor = lastTickAt;
    const ms = now - lastTickAt;
    flood.stalled(ms);
    for (const c of clients.values()) {
      c.lastSeen = now;
      if (c.disconnectedAt > 0) c.disconnectedAt += ms;
    }
  };
  const listers = new Set<ClientId>();
  // Looking for a ranked duel (ranked-queue.ts). A place belongs to an account; it is
  // asked on every open connection, and the one that answers goes into the match.
  const linesOf = (playerId: string): ClientRecord[] =>
    [...clients.values()].filter((c) => c.playerId === playerId && !c.brain && c.disconnectedAt === 0 && c.socket.readyState === c.socket.OPEN);
  const linesFor = (w: Waiting): ClientRecord[] => linesOf(w.id).filter((c) => w.asks || c.id === w.conn);
  const ranked = new RankedQueue({
    here: (w) => linesFor(w).some((c) => w.asks || (!c.roomId && !c.spectating)),
    send: (w, msg) => { for (const c of linesFor(w)) sendRaw(c.socket, msg); },
    opponent: (w) => {
      const c = clients.get(w.conn) ?? linesOf(w.id)[0];
      const p = getRankedProfile(w.id);
      return { name: c?.name ?? '', looks: c?.looks ?? {}, rating: p && !p.provisional ? p.rating : null, aim: c?.roomId ? shownAim(c) : w.aim };
    },
    placement: (w) => {
      const games = getRankedProfile(w.id)?.games ?? 0;
      return games < RANKED_PLACEMENT_GAMES ? { n: games + 1, of: RANKED_PLACEMENT_GAMES } : undefined;
    },
    worth: worthOf,
    maps: RANKED_MAP_POOL,
    start: ({ players, mapId, struck, worth, rematch }) => {
      if (!rematch) rankedMet(players.map((w) => Date.now() - w.since), Math.abs(players[0].rating - players[1].rating));
      const room = createRoom({ name: 'Ranked Duel', mode: 'duel', mapId, isPublic: false, capacity: 2, hostId: null, isRanked: true, pair: players.map((w) => w.id), worth, rematch: !rematch && players.every((w) => w.asks) });
      for (const w of players) {
        const lines = linesFor(w);
        const goes = lines.find((c) => c.id === w.conn) ?? lines[0]; // nobody just now: `waitsFor` tells them when they are back
        if (goes) leaveRoom(goes, true);
        for (const c of lines) sendRaw(c.socket, c === goes ? { type: 'matched', roomId: room.id, mapId: room.mapId, ranked: true, struck } : { type: 'ranked-status', state: 'idle' });
      }
    },
  });
  // The ranked match an account was just put into and hasn't reached: the message got
  // lost with its connection.
  const waitsFor = (playerId: string): Room | undefined =>
    [...rooms.values()].find((r) => r.isRanked && r.state === 'active' && !r.quitter && !!r.pair?.includes(playerId)
      && Date.now() - r.createdAt < RANKED_NO_SHOW_MS && ![...r.members].some((id) => clients.get(id)?.playerId === playerId));
  // Is this account already in a live ranked match (on any of its connections)?
  // Stops queueing a second tab while playing ranked.
  const accountInRankedMatch = (playerId: string): boolean => {
    for (const c of clients.values()) {
      if (c.playerId !== playerId || !c.roomId) continue;
      const r = rooms.get(c.roomId);
      if (r?.isRanked && r.state === 'active' && r.members.has(c.id)) return true;
    }
    return false;
  };

  // A friend, unrated (friend-duel.ts). Not somebody in the middle of a ranked match.
  const duels = new FriendDuels({
    send: (playerId, msg) => {
      const lines = linesOf(playerId);
      for (const c of lines) sendRaw(c.socket, msg);
      return lines.length > 0;
    },
    nameOf,
    reach: (from, name) => {
      const id = findAccountByName(name.toLowerCase())?.id;
      return id && areFriends(from, id) && !appearsOffline(id) && !accountInRankedMatch(id) ? id : null;
    },
    friends: areFriends,
    start: (askId, players) => {
      const goes = players.map((p) => { const lines = linesOf(p.id); return lines.find((c) => c.id === p.conn) ?? lines[0]; });
      if (goes.some((c) => !c || accountInRankedMatch(c.playerId)) || rooms.size >= 256) return false;
      const maps = DUEL_MAP_POOL.filter((m) => goes.every((c) => c.maps.has(m)));
      if (maps.length === 0) return false;
      const room = createRoom({ name: `${goes[0].name}'s Private Match`, mode: 'duel', mapId: maps[Math.floor(Math.random() * maps.length)], isPublic: false, capacity: 2, hostId: null });
      for (const g of goes) {
        leaveRoom(g, true);
        for (const c of linesOf(g.playerId)) sendRaw(c.socket, { type: 'duel-answer', id: askId, ...(c === g && { roomId: room.id, mapId: room.mapId }) });
      }
      return true;
    },
  });

  // ── Global lobby presence + chat ──────────────────────────────────────
  // One global room. Recent chat is kept in memory only (cleared on restart)
  // and replayed to a client when it opens the menu. `listers` (clients that
  // sent `list`, i.e. are sitting in the menu) is both the chat audience and
  // the set allowed to send — in-match sockets aren't listers.
  const chatHistory: ChatBroadcast[] = [];
  let chatSeq = 0;
  let presenceTimer: ReturnType<typeof setTimeout> | null = null;

  // Strip control chars, zero-width, and BiDi-override characters, collapse
  // whitespace, and length-cap. Returns null for empty/non-string. React escapes
  // on render, so this is defense-in-depth (anti spoofing / layout abuse), not
  // the sole XSS guard.
  const sanitizeChat = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const cleaned = raw
      // eslint-disable-next-line no-control-regex -- intentionally stripping control chars
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned ? cleaned.slice(0, CHAT_MAX_LEN) : null;
  };

  // Online presence for the menu: registered players are deduped by account
  // (multi-tab → one entry) and listed by name; guests are only counted, never
  // named (anonymous → indistinguishable, and a name list would be a slur vector).
  const buildPresence = (): PresenceBroadcast => {
    const byAccount = new Map<string, PresencePlayer>();
    const unnamed = new Set<string>(); // appear offline: counted like a guest
    let guests = 0;
    for (const c of clients.values()) {
      if (c.disconnectedAt > 0 || c.hidden || c.brain) continue; // dropped, a background tab, or a bot — not a live player
      if (!c.guest && appearsOffline(c.playerId)) unnamed.add(c.playerId);
      else if (!c.guest) {
        const seen = byAccount.get(c.playerId);
        if (seen) seen.inMatch = seen.inMatch || c.roomId != null;
        else
          byAccount.set(c.playerId, {
            name: c.name,
            admin: c.admin,
            verified: c.verified,
            inMatch: c.roomId != null,
          });
      } else {
        guests += 1;
      }
    }
    const players = [...byAccount.values()].sort((a, b) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
    );
    guests += unnamed.size;
    return { type: 'presence', online: players.length + guests, guests, players, hub: hub.count };
  };

  const broadcastPresence = () => {
    if (listers.size === 0) return;
    const payload = JSON.stringify(buildPresence());
    for (const id of listers) {
      const c = clients.get(id);
      if (c && !c.hidden && c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, payload);
    }
  };

  // Coalesce bursts (e.g. a room emptying mid-sweep) into one presence push.
  const schedulePresence = () => {
    friends.touch();
    if (presenceTimer) return;
    presenceTimer = setTimeout(guardTimer('presence', () => {
      presenceTimer = null;
      broadcastPresence();
    }), 200);
    presenceTimer.unref?.();
  };

  const sendRaw = (socket: WebSocket, msg: unknown) => {
    sendPayload(socket, JSON.stringify(msg));
  };
  const friends = watchFriends<ClientRecord, Room>({ clients, rooms, listers, humansIn: (room) => humansIn(room), send: sendRaw, hidingChanged: schedulePresence, blocked: (by, whom) => hub.blocked(by, whom) });
  const letters = watchLetters<ClientRecord>({ clients, listers, send: sendRaw });
  const broadcastRoom = (room: Room, msg: unknown, ...except: ClientId[]) => {
    const data = JSON.stringify(msg);
    for (const id of room.members) {
      if (except.includes(id)) continue;
      const c = clients.get(id);
      if (c && c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, data);
    }
    // Spectators receive the same room broadcasts (meta/beam/kill/vote/chat/peer)
    // so the watched match looks identical to what players see. They never appear
    // in members, so they're excluded from snapshots, shots, teams, and votes.
    for (const id of room.spectators) {
      if (except.includes(id)) continue;
      const c = clients.get(id);
      if (c && c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, data);
    }
  };

  // ── Transport seam (UDP plan Phase 1 — docs/NETCODE-UDP-PLAN.md §4) ────
  // The two hot, loss-tolerant message types — `pos` up, `state` down — cross
  // this seam instead of touching the WebSocket directly. Both are idempotent
  // absolute state, so a lost frame needs no recovery: the next one fully
  // replaces it. Today the seam is backed by the same WS (TCP) and behavior is
  // unchanged; Phase 2 points these two functions at an unreliable datagram
  // channel (WebTransport) per client, while everything that must not be lost
  // or reordered (join/meta/kill/vote/chat…) stays on the WS.

  // Decode one unreliable client→server frame, whatever pipe it arrived on
  // (today: the 64Hz binary pos riding the WS as a binary frame).
  const decodeUnreliable = (raw: RawData): ClientMessage | null => {
    const data = Array.isArray(raw) ? Buffer.concat(raw as Buffer[]) : (raw as Buffer);
    const p = decodePos(toView(data));
    if (!p) return null; // unknown/garbage binary → ignore
    return { type: 'pos', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, tick: p.tick, flags: p.flags, stick: p.stick };
  };

  // Fan one server→client state frame out to a single client. Backpressure: a
  // socket already holding a backlog gets this frame SKIPPED rather than queued
  // behind it (absolute state — the next frame fully replaces this one).
  // Diag counters live here so player and spectator sends are tallied alike;
  // they're initialized before the snapshot timer ever fires.
  const sendUnreliable = (c: ClientRecord, buf: Uint8Array): void => {
    if (c.socket.readyState !== c.socket.OPEN) return;
    if (NETCODE_DIAG) snapshotDiagBufferedMax = Math.max(snapshotDiagBufferedMax, c.socket.bufferedAmount);
    if (c.socket.bufferedAmount > MAX_SNAPSHOT_BUFFERED_BYTES) {
      if (NETCODE_DIAG) snapshotDiagSkipped += 1;
      return;
    }
    sendPayload(c.socket, buf);
  };

  // ── Room lifecycle ────────────────────────────────────────────────────
  const genRoomCode = (): RoomId => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no easily-confused chars
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LEN; i++) {
        code += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return genId(ROOM_CODE_LEN).toUpperCase();
  };

  const isKnownArena = (id: string | undefined): id is string =>
    typeof id === 'string' && Object.prototype.hasOwnProperty.call(ARENA_NET, id);

  const createRoom = (opts: {
    name: string;
    mode: GameMode;
    mapId: string;
    isPublic: boolean;
    capacity: number;
    hostId: ClientId | null;
    isRanked?: boolean;
    pair?: readonly string[];
    worth?: Worth;
    rematch?: boolean;
    bots?: boolean | null; // the host's choice (null = public rooms yes, private no)
    id?: RoomId; // a room being opened again after a restart
    home?: GameMode;
  }): Room => {
    // Duel is locked to 2; ffa/tdm clamp the requested capacity to the mode max.
    const maxCap = modeCapacity(opts.mode);
    const capacity =
      opts.mode === 'duel' ? 2 : clampInt(opts.capacity, 2, maxCap, maxCap);
    const room: Room = {
      id: opts.id ?? genRoomCode(),
      name: opts.name,
      mode: opts.mode,
      home: opts.home ?? opts.mode,
      teams: teamsIn(opts.mode, 0),
      isRanked: opts.isRanked === true,
      pair: opts.pair ?? (opts.isRanked ? [] : null), // written down by an older server: nobody's
      worth: opts.pair?.length === 2 ? opts.worth ?? worthOf(opts.pair[0], opts.pair[1], Date.now()) : null,
      rematch: opts.rematch === true,
      quitter: null,
      result: null,
      // A duel keeps to the 1v1 arenas whatever the client asked for; an FFA or
      // TDM room may be made on any map (the card says how many it's best for).
      mapId:
        isKnownArena(opts.mapId) && mapAllowed(opts.mode, opts.mapId)
          ? opts.mapId
          : mapPoolForMode(opts.mode, 2)[0] ?? DEFAULT_ARENA_ID,
      isPublic: opts.isPublic,
      capacity,
      hostId: opts.hostId,
      members: new Set(),
      spectators: new Set(),
      state: 'active',
      vote: null,
      resumeAt: Date.now() + WARMUP_MS, // initial get-ready before the first frag
      matchStartAt: Date.now() + WARMUP_MS,
      match: newMatch(opts.mode, 0, 0),
      matchSent: '',
      firstBloodAwarded: false,
      plays: new PlayLog(),
      emptySince: Date.now(),
      wasEverOccupied: false,
      createdAt: Date.now(),
      recentSpawns: [],
      recentDeaths: [],
      peakPlayers: 0,
      matchLeft: [],
      teamBase: new Array<number>(TEAM_COUNT).fill(0),
      bots: newRoomBots(opts.bots ?? null),
      hill: null,
      hillSent: '',
    };
    setHill(room);
    rooms.set(room.id, room);
    return room;
  };

  // The room behind a code, opened again if it was live when the server restarted.
  const findRoom = (id: RoomId | undefined): Room | undefined => {
    if (!id) return undefined;
    const live = rooms.get(id);
    if (live || rooms.size >= 256) return live;
    const saved = takeRoom(id, Date.now());
    return saved ? createRoom({ ...saved, hostId: null }) : undefined;
  };

  // Give a guest a per-room display name "Guest N". N is the smallest positive
  // integer not already taken by another guest in the room (held/disconnected
  // members still count, so a reconnecting peer can't collide), so a lobby reads
  // Guest 1 / Guest 2 / Guest 3 …. Logged-in players keep their account username.
  const assignGuestName = (room: { members: ReadonlySet<ClientId> }, record: ClientRecord) => {
    const used = new Set<number>();
    for (const memberId of room.members) {
      if (memberId === record.id) continue;
      const c = clients.get(memberId);
      if (!c?.guest) continue; // only other guests claim a number
      const m = /^Guest (\d+)$/.exec(c.name);
      if (m) used.add(Number(m[1]));
    }
    let n = 1;
    while (used.has(n)) n += 1;
    record.name = `Guest ${n}`;
  };

  // ── Teams ───────────────────────────────────────────────────────
  // Assign the joining player to the smaller team (ties → team 0) so sides
  // stay balanced. People are shared out first, whatever the bots are doing;
  // bots only fill up numbers. Returns null when it is everyone for themselves.
  const assignTeam = (room: Room, bot = false): number | null => {
    if (!room.teams) return null;
    const counts = new Array<number>(TEAM_COUNT).fill(0);
    for (const id of room.members) {
      const c = clients.get(id);
      if (c && c.team != null) counts[c.team] += c.brain || bot ? 1 : 100;
    }
    let team = 0;
    for (let i = 1; i < TEAM_COUNT; i++) if (counts[i] < counts[team]) team = i;
    return team;
  };

  // A new match: two sides or none, whatever the last one had. Who had a side keeps it.
  const dealTeams = (room: Room): void => {
    room.teams = teamsIn(room.mode, humansIn(room));
    const here = [...room.members].flatMap((id) => clients.get(id) ?? []);
    if (!room.teams) for (const c of here) c.team = null;
    else for (const c of here) c.team ??= assignTeam(room, c.brain !== null);
    for (const c of here) if (c.brain) c.brain.team = c.team;
  };

  const teamFrags = (room: Room, team: number): number => {
    let total = room.teamBase[team] ?? 0;
    for (const id of room.members) {
      const c = clients.get(id);
      if (c && c.team === team) total += c.frags;
    }
    return total;
  };

  // Aim outlier watch: a rolling, decayed hit rate per shooter. Past 95% over 40
  // shots it writes ONE audit row for a person to look at. It never touches the
  // match: dropping kills on a statistic silently robbed good aim. (Headshot
  // share is not a signal here: anyone holding head height is near 100%.)
  const recordAim = (s: ClientRecord, hit: boolean) => {
    if (s.brain) return;
    s.aimShots += 1;
    if (hit) s.aimHits += 1;
    if (s.aimShots < 40) return;
    const hitRate = s.aimHits / s.aimShots;
    const outlier = hitRate > 0.95;
    if (outlier && !s.aimFlagged) {
      console.warn(`[instagib] aim outlier ${s.id}: hit rate ${hitRate.toFixed(2)} over ${s.aimShots} shots`);
      logEventLater({ event: 'aim.outlier', actorId: s.playerId, detail: { hitRate: Number(hitRate.toFixed(2)), shots: s.aimShots, room: s.roomId } });
    }
    s.aimFlagged = outlier;
    // Halve the window so it stays recent-weighted (and re-arms the log).
    s.aimShots = Math.floor(s.aimShots / 2);
    s.aimHits = Math.floor(s.aimHits / 2);
  };

  // ── The match: score, clock, finish (see match-rules.ts) ────────────────
  // Who is competing, and with what. A mode with its own scoring starts here.
  const sidesOf = (room: Room): Side[] => {
    if (room.teams) return room.teamBase.map((_, team) => ({ key: String(team), score: teamFrags(room, team) }));
    const sides: Side[] = [];
    for (const id of room.members) sides.push({ key: id, score: clients.get(id)?.frags ?? 0 });
    return sides;
  };

  // What everyone in the room should know about it; also part of `joined`.
  const matchInfo = (room: Room) => ({
    fragLimit: room.match.limit,
    startsAt: room.matchStartAt, // server clock, like every time here
    endsAt: room.match.endsAt, // 0 = no clock running
    overtime: room.match.overtime,
    teams: room.mode === 'hill' ? room.teams : undefined, // the other modes say so themselves
    teamBase: room.teams ? room.teamBase : undefined, // frags of people who have left still count for their team
  });

  const syncMatch = (room: Room): void => {
    const msg = JSON.stringify({ type: 'match', ...matchInfo(room) });
    if (msg === room.matchSent) return;
    room.matchSent = msg;
    broadcastRoom(room, JSON.parse(msg));
  };

  // Who has the hill, where it is and where it goes: when it changes, and once to
  // everyone who arrives. In a room without one: nothing.
  const syncHill = (room: Room): void => {
    const wire = hillWire(room);
    const msg = wire ? JSON.stringify(wire) : '';
    if (msg === room.hillSent) return;
    room.hillSent = msg;
    if (wire) broadcastRoom(room, wire);
  };
  const tellHill = (room: Room, to: ClientRecord): void => {
    const wire = hillWire(room);
    if (wire) sendRaw(to.socket, wire);
  };

  // King of the Hill, every tick: a point for each full second alone on it.
  const holdHill = (room: Room, now: number, dtMs: number): void => {
    if (!room.hill || room.state !== 'active') return;
    let scored = false;
    for (const e of stepHill(room, [...room.members].map((id) => clients.get(id)), now, dtMs)) {
      const c = e.kind === 'point' ? clients.get(e.id) : undefined;
      if (!c || e.kind !== 'point') continue;
      c.frags += 1;
      scored = true;
      if (c.brain || !foughtOver(room, now)) continue;
      c.mHill += 1;
      announceFeats(c, deedHold(c, e.held, opponentsOf(room, c, now)));
    }
    syncHill(room);
    if (!scored) return;
    noteTrailing(room);
    refereeMatch(room, now);
  };

  // After every kill, and a few times a second for the clock.
  const refereeMatch = (room: Room, now: number): void => {
    if (room.state !== 'active' || (room.isRanked && room.members.size < 2)) return;
    const sides = sidesOf(room);
    setFighters(room.match, room.mode, room.members.size, sides, now);
    const winner = winnerOf(room.match, sides, now);
    if (winner === null) syncMatch(room);
    else if (room.isRanked) endRankedMatch(room, clients.get(winner)!);
    else if (room.teams) startVote(room, null, Number(winner));
    else startVote(room, winner);
  };

  // ── Server-authoritative progression ─────────────────────────────────────
  // Every online match is recorded HERE from server-known counters (frags,
  // deaths, accepted shots, frag hits, headshots, streaks) — the client reports
  // nothing. Accounts are persisted; guests get the same computation as a
  // preview (saved: false). Each player is sent `{ type: 'progression', … }`.
  const resetMatchStats = (c: ClientRecord, now: number, room: Room) => {
    const { mode } = room;
    const doubted = c.check.out;
    c.check.fresh(helpIn(room));
    c.aimTime = new AimTime(c.aim, now);
    if (doubted) sendRaw(c.socket, { type: 'assist', assist: helpIn(room) });
    c.mSight = [];
    c.said = [];
    c.mFired = 0;
    c.mLanded = 0;
    c.mShots = 0;
    c.mHits = 0;
    c.mKills = 0;
    c.mKillWeight = 0;
    c.mVictims.clear();
    c.mHeadshots = 0;
    c.mStreak = 0;
    c.mBestStreak = 0;
    c.mBotKills = 0;
    c.mBotHeadshots = 0;
    c.mBotDeaths = 0;
    c.mXp = new KillXp(false, mode === 'hill' ? HILL_KILL_XP : undefined);
    c.mHill = 0;
    c.mStartedAt = now;
    c.mSettled = false;
    watchReset(c.watch);
    deedsReset(c.deeds, careerFor(c.playerId));
    // A push held for a resume belongs to the match that just ended — never
    // deliver it into the next one.
    c.undeliveredProgression = null;
  };

  // ── What a report about somebody is told (witness.ts) ───────────────────
  const witness = new Witness();
  const oddSticks = new OddSticks();
  const seenOf = (c: ClientRecord, room: Room | null, now: number, left: 'quit' | 'dropped' | '' = ''): Seen => ({
    playerId: c.playerId,
    name: c.name,
    bot: c.brain !== null,
    ip: c.netId,
    said: c.said,
    match: room && {
      mode: room.isRanked ? 'ranked' : room.mode,
      map: room.mapId,
      ranked: room.isRanked,
      began: c.mStartedAt,
      secs: Math.max(0, Math.round((now - c.mStartedAt) / 1000)),
      frags: c.frags,
      best: Math.max(0, ...[...room.members].map((id) => clients.get(id)?.frags ?? 0)),
      kills: c.mKills,
      deaths: Math.max(0, c.deaths - c.mBotDeaths),
      headshots: c.mHeadshots,
      shots: c.mShots,
      hits: c.mHits,
      streak: c.mBestStreak,
      sight: c.mSight.length > 0 ? { n: c.mSight.length, ms: middle(c.mSight) } : null,
      ping: Math.round(c.rttMs),
      left,
      idle: Math.max(0, Math.round((now - c.lastActiveMs) / 1000)),
    },
  });
  const JUST_BEGUN_MS = 30_000; // a report this early in a match is about the one before
  connectReports({
    byId(connection) {
      const now = Date.now();
      const id = witness.current(connection);
      const c = clients.get(id);
      const kept = witness.of(id, now);
      const room = c?.roomId ? rooms.get(c.roomId) ?? null : null;
      if (c?.hub) return seenOf(c, null, now);
      if (!c || (kept && (!room || room.state !== 'active' || now - c.mStartedAt < JUST_BEGUN_MS))) return kept;
      return seenOf(c, room, now);
    },
    // Not from a match: what they wrote in the menu's chat.
    byPlayer: (_id, name) => chatHistory.filter((m) => !m.guest && m.name === name).map((m) => ({ at: m.ts, text: m.text, menu: true as const })),
  });

  // Did this player take part enough for a match to count (total_games, the
  // "games" challenge, any XP)? ≥ MIN_RECORD_PRESENCE_MS present, or at least
  // one frag/death. Applies to every settle path (end, forfeit, leave).
  const recordable = (c: ClientRecord, now: number): boolean =>
    now - c.mStartedAt >= MIN_RECORD_PRESENCE_MS || c.frags > 0 || c.deaths > 0;

  // Was a genuine opponent in this match: somebody who took part (still here, or
  // left with a recorded partial), is not you (your account, your network) and,
  // in a team match, was on the other side? A win (and with it the first-win
  // bonus) needs one, so you can't win against yourself or against bots.
  const opponentsOf = (room: Room, me: ClientRecord, now: number): boolean => {
    const other = (p: Participant) => p.id !== me.id && !samePerson(p, me) && (me.team == null || p.team !== me.team);
    if (room.matchLeft.some(other)) return true;
    for (const id of room.members) {
      const c = clients.get(id);
      if (c && !c.brain && recordable(c, now) && other(c)) return true;
    }
    return false;
  };

  const tagOf = (room: Room): string => (room.isRanked ? 'ranked' : room.mode);
  // By how much the first is ahead of the second, as a part of what it takes to win.
  const aheadBy = (room: Room): number => {
    const [first = 0, second = 0] = (room.teams ? [teamFrags(room, 0), teamFrags(room, 1)] : [...room.members].map((id) => clients.get(id)?.frags ?? 0)).sort((a, b) => b - a);
    return (first - second) / Math.max(1, room.match.limit);
  };
  // Freeze the result before the next match resets the counters. Only the
  // destination of a reward can change (a dropped socket may resume).
  const finish = (c: ClientRecord, room: Room, won: boolean, partial: boolean, now: number, forfeit: boolean, called: boolean) => {
    const contested = opponentsOf(room, c, now);
    const people = humansIn(room);
    const botsOnly = !contested && c.mKills === 0 && people < room.members.size;
    const deaths = c.deaths - c.mBotDeaths; // what bots do to you is not on your record
    const mode = tagOf(room);
    const accuracy = c.mShots > 0 ? (c.mHits / c.mShots) * 100 : 0;
    const kind = c.aimTime.mostly(now);
    const odd = c.check.out;
    const group: Parameters<typeof aimed>[0] | null = odd ? 'odd' : !room.isRanked && !botsOnly ? (kind === 'pad' ? c.check.how : kind) : null;
    return {
      clientId: c.id,
      delta: {
        playerId: c.playerId,
        userName: c.name,
        // Frags on your own account never count — see handleShoot.
        kills: c.mKills,
        deaths,
        wins: won && contested ? 1 : 0,
        bestStreak: c.mBestStreak,
        headshots: c.mHeadshots,
        shotsFired: c.mShots,
        shotsHit: c.mHits,
        accuracy,
        offline: false,
        now,
        // Base XP is always pro rata by time present (full at PRESENCE_FULL_MS).
        presence: Math.max(0, Math.min(1, (now - c.mStartedAt) / PRESENCE_FULL_MS)),
        earned: { paid: { ...c.mXp.paid }, won: { ...c.mXp.won }, each: c.mXp.each },
        hill: c.mHill,
        ...((contested || botsOnly) && !partial && !forfeit ? placingOf(room, c) : {}),
        finished: !partial,
        called,
        boosts: c.watch.boosts,
        presentMs: Math.max(0, now - c.mStartedAt),
        matchMs: Math.max(0, now - room.matchStartAt),
        deeds: matchDeeds(c, room, won && contested),
        twice: twiceNow(c.mStartedAt, now),
        rush: rushIn(c.mStartedAt, now),
        bots: { only: botsOnly, kills: c.mBotKills, headshots: c.mBotHeadshots, won: won && !partial, mixed: c.mFired !== c.mShots, fired: c.mFired, streak: c.mXp.bestStreak },
      },
      detail: {
        kills: c.mKills,
        deaths,
        won: won && contested,
        ...(c.mBotKills || c.mBotDeaths ? { botKills: c.mBotKills, botDeaths: c.mBotDeaths, botsOnly } : {}),
        headshots: c.mHeadshots,
        accuracy: Math.round(accuracy), // on people, as the career has it
        shots: c.mFired, // as the scoreboard had it, bots included
        landed: c.mLanded,
        offline: false,
        durationMs: Math.max(0, now - c.mStartedAt), // this player's time in the match
        ...(partial ? {} : { matchMs: Math.max(0, now - room.matchStartAt) }), // the match itself, start → end
        people: Math.max(room.peakPlayers, people), bots: room.members.size - people, // the most people at once, whoever left before the end; the bots as it ended
        mode,
        src: 'ws',
        partial,
        ...(called && { called }),
      },
      strangeKills: Math.round(c.mKillWeight),
      strangeUids: [...c.strangeUids],
      group,
      went: { ms: now - c.mStartedAt, shots: c.mFired, hits: c.mLanded, kills: c.mKills + c.mBotKills, deaths: c.deaths },
      report: c.playerId && (odd || c.check.rounds > 0) && oddSticks.after(c.playerId, odd) ? seenOf(c, room, now) : null,
    };
  };
  type Settlement = ReturnType<typeof finish>;
  type Reward = ReturnType<typeof recordMatch>;

  const paid = (job: Settlement, reply: Reward) => {
    const { mode, partial } = job.detail;
    const c = clients.get(job.clientId);
    if (c) {
      if (reply.saved && c.card) c.card.level = reply.progression.level;
      const msg = { type: 'progression' as const, mode, partial, ...reply };
      c.undeliveredProgression = msg;
      if (c.socket.readyState === c.socket.OPEN) {
        sendRaw(c.socket, msg);
        c.undeliveredProgression = null;
      }
    }
    if (reply.twice && job.delta.playerId) countEvents(reply.twice, job.delta.now);
    if (job.group) aimed(job.group, reply.progression.level, job.went);
    if (job.report) oddStick(job.report, job.delta.now);
  };

  // Keep one commit per room. recordMatch has its own savepoint, so a bad
  // row can fail alone. A disk error can also roll back the entire transaction.
  const write = sqlite.transaction((batch: Settlement[], save?: () => void) => {
    const replies: (Reward | undefined)[] = [];
    for (const job of batch) {
      try {
        replies.push(recordMatch(job.delta, job));
      } catch (err) {
        if (!sqlite.inTransaction) throw err;
        console.error('[instagib] recordMatch failed', err);
        replies.push(undefined);
      }
    }
    save?.();
    return replies;
  });

  // Memory only: a crash loses pending results. A planned stop tries each
  // one separately so even a whole-room rollback cannot cost others their pay.
  const pending = new Map<Settlement, NodeJS.Timeout>();
  const attempt = (batch: Settlement[], save?: () => void, tries = 0, closing = false) => {
    let replies: (Reward | undefined)[] = [];
    try {
      replies = write(batch, save);
    } catch (err) {
      console.error('[instagib] match settle failed', err);
    }
    batch.forEach((job, i) => {
      const reply = replies[i];
      if (reply) {
        // A failed push must never cause a second payment.
        try { paid(job, reply); } catch (err) { console.error('[instagib] after settlement failed', err); }
        return;
      }
      const wait = [1000, 5000, 30_000][tries] ?? 60_000;
      if (closing || Date.now() + wait > job.delta.now + 15 * 60_000) {
        console.error('[instagib] could not save match before retry deadline');
        return;
      }
      pending.set(job, setTimeout(() => {
        pending.delete(job);
        attempt([job], undefined, tries + 1);
      }, wait).unref());
    });
  };

  const settleClient = (c: ClientRecord, room: Room, won: boolean, partial: boolean, now: number, batch?: Settlement[], forfeit = false, called = false): boolean => {
    if (c.mSettled) return false;
    c.mSettled = true;
    if (!c.brain) witness.keep(c.id, seenOf(c, room, now, !partial ? '' : c.disconnectedAt > 0 ? 'dropped' : 'quit'), now);
    if (c.brain || !recordable(c, now)) return false; // a bot, or a bounce: not a match
    satDown(room.mapId, tagOf(room), partial && !called);
    const job = finish(c, room, won, partial, now, forfeit, called);
    if (batch) batch.push(job);
    else attempt([job]);
    return true;
  };

  // Tell a player what they just earned. It is saved when the match is settled.
  const announceFeats = (c: ClientRecord, ids: readonly string[] | null) => {
    if (ids?.length) sendRaw(c.socket, { type: 'achievement', ids });
  };

  // This match as achievements count it (achievements.ts).
  const matchDeeds = (c: ClientRecord, room: Room, won: boolean): MatchDeeds => {
    const others = [...room.members].flatMap((id) => {
      const o = clients.get(id);
      return o && o !== c ? [o] : [];
    });
    const second = Math.max(0, ...others.map((o) => o.frags));
    const people = others.filter((o) => !o.brain);
    return {
      m: { ...c.deeds.m, metres: Math.round(c.watch.metres) },
      tricks: { ...c.deeds.tricks },
      mapId: room.mapId,
      mode: room.mode,
      behind: c.deeds.behind,
      byOne:
        won && !room.hill && others.length > 0 && // by one kill
        (room.teams && c.team != null ? teamFrags(room, c.team) - teamFrags(room, 1 - c.team) === 1 : c.frags - second === 1),
      clean: c.deaths === 0 && (room.isPublic || room.isRanked),
      people: people.length + 1,
      rivals: people.map((o) => o.playerId || 'guest'),
    };
  };

  // Where a player finished by frags (ties share the better place).
  const placingOf = (room: Room, c: ClientRecord): { place: number; players: number } => {
    let place = 1;
    let players = 0;
    for (const id of room.members) {
      const o = clients.get(id);
      if (!o) continue;
      players += 1;
      if (o !== c && o.frags > c.frags) place += 1;
    }
    return { place, players };
  };

  const didWin = (c: ClientRecord, winner: string | null, teams: boolean, now: number): boolean =>
    teams ? String(c.team) === winner && now - c.mStartedAt >= TDM_WIN_MIN_PRESENCE_MS : c.id === winner;

  // Match over: record every member. `winnerId` (FFA/duel/ranked) or
  // `winnerTeam` (TDM) decides `won`; `forfeit` = the opponent left.
  const settleRoom = (
    room: Room,
    winnerId: ClientId | null,
    winnerTeam: number | null,
    forfeit: boolean,
  ) => {
    const now = Date.now();
    const minForfeitFrags = Math.ceil(room.match.limit * FORFEIT_WIN_MIN_FRAC);
    const batch: Settlement[] = [];
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c) continue;
      let won = didWin(c, winnerTeam == null ? winnerId : String(winnerTeam), winnerTeam != null, now);
      if (won && forfeit && c.frags < minForfeitFrags) won = false; // no contest
      settleClient(c, room, won, false, now, batch, forfeit);
    }
    if (batch.length) attempt(batch);
  };

  // People holding a slot in `room` (a dropped one keeps theirs for the resume grace).
  const humansIn = (room: Room): number => {
    let n = 0;
    for (const id of room.members) if (!clients.get(id)?.brain) n += 1;
    return n;
  };
  const isFull = (room: Room, record: ClientRecord): boolean => humansIn(room) >= room.capacity && !room.members.has(record.id);
  // Can their client draw this room, and whatever it may vote for next?
  const hasMaps = (room: Room, record: ClientRecord): boolean =>
    [room.mapId, ...(room.vote?.options ?? [])].every((m) => record.maps.has(m)) && [room.mode, ...(room.vote?.modes ?? [])].every((m) => record.modes.has(m));

  // Somebody this player could be shooting at right now (`people`: not a bot).
  const facing = (room: Room, me: ClientRecord, now: number, people: boolean): boolean => {
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c || c === me || (people && c.brain) || c.disconnectedAt > 0 || c.respawnAt > now) continue;
      if (me.team != null && c.team === me.team) continue;
      return true;
    }
    return false;
  };

  // An account already holding a slot in `room` on another connection.
  const sameAccountMember = (room: Room, record: ClientRecord): ClientRecord | null => {
    if (!record.playerId) return null;
    for (const id of room.members) {
      const c = clients.get(id);
      if (c && c !== record && c.playerId === record.playerId) return c;
    }
    return null;
  };

  // Pick a spawn for `forClient` and the way it faces. Out of every live enemy's
  // sight and away from where someone just died if any spawn is; never on top of
  // another body, including a killcam-hidden one about to appear there.
  // `avoid` is an extra point to stay away from (the killer's pos on a frag).
  const spawnAsk = (
    room: Room,
    forClient: ClientRecord | null,
    avoid: Vec | null,
    placed?: ReadonlySet<ClientId>, // only these are on this map yet (a new match being dealt out)
  ): SpawnAsk => {
    const now = Date.now();
    const threats: SpawnThreat[] = [];
    const bodies: { x: number; z: number }[] = [];
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c) continue;
      if (forClient && c.id === forClient.id) continue;
      if (placed && !placed.has(c.id)) continue;
      if (c.disconnectedAt > 0) continue; // gone (awaiting resume) → not present, gets its own pick
      bodies.push({ x: c.pos.x, z: c.pos.z });
      if (c.respawnAt > now) continue; // hidden: takes up room, sees nothing
      if (room.teams && forClient && c.team != null && c.team === forClient.team) continue;
      threats.push({ pos: c.pos, yaw: c.yaw });
    }
    if (avoid) threats.push({ pos: avoid, yaw: null });
    room.recentSpawns = room.recentSpawns.filter((r) => now - r.t < SPAWN_RECENT_MS);
    room.recentDeaths = room.recentDeaths.filter((r) => now - r.t < SPAWN_DEATH_MS);
    return { map: mapById(room.mapId), threats, bodies, recent: room.recentSpawns, deaths: room.recentDeaths, now, place: spawnPlace(room) };
  };

  const pickSpawn = (
    room: Room,
    forClient: ClientRecord | null,
    avoid: Vec | null,
    placed?: ReadonlySet<ClientId>,
  ): Vec & { yaw: number } => {
    const ask = spawnAsk(room, forClient, avoid, placed);
    const map = ask.map;
    // A duel opens from the map's two starting places, to the centimetre.
    const others = ask.bodies ?? [];
    const opening = room.mode === 'duel' && (!others.length || Date.now() < room.resumeAt);
    const start = opening ? duelStart(map, others, Math.random()) : null;
    const chosen = start ?? map.spawns[chooseSpawn(ask)];
    if (!chosen) return { x: 0, y: 0.05, z: 0, yaw: 0 };
    room.recentSpawns.push({ x: chosen.x, z: chosen.z, t: Date.now() });
    // Small jitter so simultaneous respawns don't perfectly overlap.
    const loose = start ? 0 : 1;
    return {
      x: chosen.x + (Math.random() - 0.5) * loose,
      y: chosen.y,
      z: chosen.z + (Math.random() - 0.5) * loose,
      yaw: spawnYaw(map, chosen),
    };
  };

  // Just before a killed player reappears: if an enemy can now see the spot (or
  // someone stands on it) and another spawn is clear, use that one instead.
  const recheckSpawn = (c: ClientRecord, room: Room) => {
    c.respawnCheckAt = 0;
    if (room.state !== 'active') return;
    const ask = spawnAsk(room, c, null);
    const here = rankSpawn(ask, c.pos).tier;
    if (here < SPAWN_SEEN) return;
    if (Math.min(...ask.map.spawns.map((s) => rankSpawn(ask, s).tier)) >= here) return;
    const spot = pickSpawn(room, c, null);
    reseat(c, spot, Date.now());
    sendRaw(c.socket, { type: 'respawn', x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, reason: 'spawn' });
  };

  // The shield of somebody who appears now: nobody moves or fires before a countdown is
  // over, so it counts from there.
  const shieldEnd = (room: Room, now: number): number => Math.max(now, room.resumeAt) + SPAWN_INVULN_MS;

  // Put a live player somewhere the server chose, mid-stream.
  const reseat = (c: ClientRecord, spawn: Vec & { yaw: number }, now: number): void => {
    c.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    c.yaw = spawn.yaw;
    c.history.length = 0;
    c.posSamples.length = 0;
    c.reseatUntil = now + RESEAT_WAIT_MS;
  };

  // Nobody else is really there. The client then fills the arena with its own
  // practice bots, which this server never hears of: they kill and respawn the
  // player locally. Holding that player to our spawns would leave them standing
  // in a wall for everyone who joins later, and get them kicked as idle.
  const alone = (room: Room, me: ClientRecord): boolean => {
    if (room.isRanked) return false;
    for (const id of room.members) {
      const c = clients.get(id);
      if (c && c !== me && c.disconnectedAt === 0) return false;
    }
    return true;
  };

  // Into the room's members, with the lowest number nobody there has. The names go out
  // (`broadcastMeta`) before the next snapshot, so a client always knows whose it is.
  const takeSeat = (record: ClientRecord, room: Room) => {
    const taken = new Set([...room.members].map((id) => clients.get(id)?.seat));
    record.seat = 0;
    while (taken.has(record.seat)) record.seat += 1;
    room.members.add(record.id);
  };

  const joinRoom = (record: ClientRecord, room: Room) => {
    hub.leave(record, 'match');
    leaveRoom(record); // ensure single-room invariant
    listers.delete(record.id);
    bots.makeRoom(room, Date.now());
    record.roomId = room.id;
    record.team = assignTeam(room); // null outside TDM
    takeSeat(record, room);
    room.peakPlayers = Math.max(room.peakPlayers, humansIn(room));
    // Guests get a per-room "Guest N" label; logged-in players keep their
    // account username (set on connect). Assigned before the joined/peer-joined
    // broadcasts below so everyone sees the final name immediately.
    if (record.guest && /^Guest( \d+)?$/.test(record.name)) assignGuestName(room, record);
    room.emptySince = 0;
    room.wasEverOccupied = true;
    if (!room.hostId) room.hostId = record.id;
    // A match begins the moment a room fills from 1→2: both players get a
    // get-ready warmup (the existing resumeAt shot-freeze) and a spawn of our
    // choosing, wherever the first one had wandered while practising. The warmup
    // is for a FRESH match (the waiting player has no frags, nobody has left it)
    // so a leave→rejoin (2→1→2) can't re-freeze a live game; later joiners drop
    // into the live match (covered by spawn invuln) without freezing it.
    const now = Date.now();
    const first = room.members.size === 1 && room.state === 'active' && bots.allowed(room);
    if (first) {
      // Bots will be here in a moment: this is a match from the start.
      room.resumeAt = now + WARMUP_MS;
      room.matchStartAt = room.resumeAt;
      room.firstBloodAwarded = false;
      room.matchLeft.length = 0;
      room.teamBase.fill(0);
    }
    const others = [...room.members].filter((id) => id !== record.id).map((id) => clients.get(id));
    const waiting = others.length === 1 && !others[0]?.brain ? others[0] : undefined;
    if (room.state === 'active' && waiting) {
      if (waiting.frags === 0 && room.matchLeft.length === 0) {
        room.resumeAt = now + WARMUP_MS;
        room.matchStartAt = room.resumeAt;
        room.match = newMatch(room.mode, 2, room.resumeAt, room.teams);
        setHill(room);
        waiting.deaths = 0; // falls while practising
        resetMatchStats(waiting, now, room);
      }
      if (waiting.disconnectedAt === 0) {
        reseat(waiting, pickSpawn(room, waiting, null, new Set()), now); // the other has no place yet
        waiting.respawnAt = 0;
        waiting.invulnUntilMs = shieldEnd(room, now);
        sendRaw(waiting.socket, { type: 'respawn', ...waiting.pos, yaw: waiting.yaw, reason: 'match' });
      }
    }
    // Spawn into the room's current map.
    const spawn = pickSpawn(room, record, null);
    record.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    record.yaw = spawn.yaw;
    record.pitch = 0;
    record.frags = 0;
    record.deaths = 0;
    resetMatchStats(record, Date.now(), room);
    record.invulnUntilMs = shieldEnd(room, now);
    record.history.length = 0;
    resetPosTimeline(record);
    if (first) {
      bots.open(room, now);
      room.match = newMatch(room.mode, room.members.size, room.resumeAt, room.teams);
      setHill(room);
    } else bots.relevel(room);
    sendRaw(record.socket, {
      type: 'joined',
      roomId: room.id,
      mode: room.mode,
      ranked: room.isRanked,
      team: record.team,
      mapId: room.mapId,
      spawn,
      state: room.state,
      ...matchInfo(room),
      resumeAt: room.resumeAt, // warmup/breather end (server clock)
      assist: helpIn(room),
    });
    syncMatch(room);
    tellHill(room, record);
    // Late joiner during an end-of-match vote: replay the ballot so they get
    // the overlay + pointer release instead of running around firing dead shots.
    if (room.state === 'voting' && room.vote) {
      sendRaw(record.socket, {
        type: 'vote-start',
        options: room.vote.options,
        endsAt: room.vote.endsAt,
        durationMs: room.vote.durationMs,
        modes: room.vote.modes,
        by: votesBy(room),
      });
    }
    broadcastRoom(room, { type: 'peer-joined', clientId: record.id, name: record.name }, record.id);
    broadcastRoomList();
    // Ship the full room profile so the joiner sees everyone's name/cosmetics/
    // team immediately and peers get the joiner's. The joiner's own cosmetics
    // arrive moments later (after the welcome handshake) and re-broadcast via
    // bumpMeta — see the cosmetic setters.
    broadcastMeta(room);
  };

  // Reclaim a dropped player's slot: migrate the OLD record's match state onto
  // the new connection `record`, swap the room bookkeeping over, and resume the
  // client right where it was (score intact). Returns false if not resumable.
  const resumeMatch = (record: ClientRecord, old: ClientRecord): boolean => {
    const room = old.roomId ? rooms.get(old.roomId) : null;
    if (!room || !room.members.has(old.id)) return false;
    // They were nobody and now own something (first case, sign-up): same person,
    // same slot, but with the name and looks they have now.
    const became = !old.playerId && !!record.playerId && !sameAccountMember(room, record);
    if (record.playerId !== old.playerId && !became) return false;
    hub.leave(record, 'match');
    leaveRoom(record); // the fresh conn isn't in a room, but keep the invariant
    listers.delete(record.id);
    record.roomId = room.id;
    record.team = old.team;
    if (!became || record.name === NO_NAME) record.name = old.name; // keep the held slot's name (account username / "Guest N")
    record.pos = { ...old.pos };
    record.yaw = old.yaw;
    record.pitch = old.pitch;
    record.frags = old.frags;
    record.deaths = old.deaths;
    record.mFired = old.mFired;
    record.mLanded = old.mLanded;
    record.mShots = old.mShots;
    record.mHits = old.mHits;
    record.mKills = old.mKills;
    record.mKillWeight = old.mKillWeight;
    record.mVictims = old.mVictims;
    record.mHeadshots = old.mHeadshots;
    record.mStreak = old.mStreak;
    record.mBestStreak = old.mBestStreak;
    record.mBotKills = old.mBotKills;
    record.mBotHeadshots = old.mBotHeadshots;
    record.mBotDeaths = old.mBotDeaths;
    record.botLevel = old.botLevel;
    record.botRun = old.botRun;
    record.mXp = old.mXp;
    record.mHill = old.mHill;
    record.mStartedAt = old.mStartedAt;
    record.mSettled = old.mSettled;
    record.watch = old.watch;
    record.deeds = old.deeds;
    record.mSight = old.mSight;
    record.check.carry(old.check);
    record.aimTime = old.aimTime;
    record.aimTime.now(record.aim, Date.now());
    record.said = old.said;
    witness.moved(old.id, record.id);
    for (const job of pending.keys()) if (job.clientId === old.id) job.clientId = record.id;
    if (!became) {
      record.hat = old.hat;
      record.unusual = old.unusual;
      record.emote = old.emote;
      record.nameColor = old.nameColor;
      record.spawnEffect = old.spawnEffect;
      record.killEffect = old.killEffect;
      record.title = old.title;
      record.railColor = old.railColor;
      record.railgunFinish = old.railgunFinish;
      record.looks = old.looks;
      record.strangeUids = old.strangeUids;
    }
    record.crosshair = old.crosshair;
    record.lastTauntMs = old.lastTauntMs;
    record.card = old.card;
    record.invulnUntilMs = shieldEnd(room, Date.now()); // brief grace on return
    record.history.length = 0;
    resetPosTimeline(record);
    // Hand the old slot's room bookkeeping to the new id.
    room.members.delete(old.id);
    takeSeat(record, room);
    if (room.hostId === old.id) room.hostId = record.id;
    room.hill?.rename(old.id, record.id);
    if (room.vote?.votes.has(old.id)) {
      room.vote.votes.set(record.id, room.vote.votes.get(old.id)!);
      room.vote.votes.delete(old.id);
    }
    clients.delete(old.id);
    sendRaw(record.socket, {
      type: 'joined',
      roomId: room.id,
      mode: room.mode,
      ranked: room.isRanked,
      team: record.team,
      mapId: room.mapId,
      spawn: { ...record.pos, yaw: record.yaw },
      state: room.state,
      ...matchInfo(room),
      resumeAt: room.resumeAt,
      assist: record.check.out ? NO_PULL : helpIn(room),
    });
    tellHill(room, record);
    if (room.state === 'voting' && room.vote) {
      // The match ended while they were gone: who was in it, how it stands, vote.
      sendRaw(record.socket, roomMeta(room));
      sendRaw(record.socket, {
        type: 'vote-start',
        options: room.vote.options,
        endsAt: room.vote.endsAt,
        durationMs: room.vote.durationMs,
        modes: room.vote.modes,
        standings: standingsOf(room),
        by: votesBy(room),
      });
      broadcastVotes(room); // their vote is under a new id now
    }
    broadcastRoom(room, { type: 'peer-joined', clientId: record.id, name: record.name }, record.id);
    broadcastRoomList();
    broadcastMeta(room); // reclaimed slot: refresh the room profile for everyone
    // The match ended while they were dropped: deliver the result and the rewards they missed.
    if (room.result) {
      const { winnerId, loserId } = room.result;
      sendRaw(record.socket, { ...room.result, winnerId: winnerId === old.id ? record.id : winnerId, loserId: loserId === old.id ? record.id : loserId, standings: standingsOf(room) });
      if (record.playerId) ranked.tell(record.playerId); // and whether they want a rematch
    }
    if (old.undeliveredProgression) sendRaw(record.socket, old.undeliveredProgression);
    settleQuit(room);
    return true;
  };

  // One account, one slot per room. If this account already holds a slot in
  // `room`: a dropped one (a reconnect that lost its resume token — same
  // account, so the same player) is reclaimed via resumeMatch; a live one (a
  // second tab) is refused with join-failed 'duplicate'. Returns true when it
  // handled the join (the caller stops).
  const handleSameAccount = (record: ClientRecord, room: Room): boolean => {
    const dup = sameAccountMember(room, record);
    if (!dup) return false;
    if (dup.disconnectedAt > 0 && resumeMatch(record, dup)) return true;
    sendRaw(record.socket, { type: 'join-failed', reason: 'duplicate' });
    return true;
  };

  // A ranked match is for the two accounts it was made for, and only until it is
  // over. Watching it is open to all, but a watcher asks for a seat like anybody.
  const keptOut = (record: ClientRecord, room: Room): boolean => {
    if (!room.pair) return false;
    const theirs = room.pair.includes(record.playerId);
    if (theirs && room.state === 'active' && room.quitter?.playerId !== record.playerId) return false;
    sendRaw(record.socket, { type: 'join-failed', reason: theirs ? 'gone' : 'ranked' });
    return true;
  };

  // Ranked: going away is a loss, to somebody who is there. If the other one is away
  // too (or hasn't moved for a while), the match waits for them: back in time they win,
  // else it was nobody's.
  const settleQuit = (room: Room) => {
    if (!room.quitter || room.state !== 'active') return;
    const other = clients.get([...room.members][0]);
    if (!other) room.state = 'voting'; // over, without a result
    else if (other.disconnectedAt === 0 && Date.now() - other.lastActiveMs <= AFK_TIMEOUT_MS / 2) endRankedMatch(room, other, room.quitter);
  };

  // Somebody waits in a ranked match and the other one never came (with a quitter it
  // did begin). No result, no rating.
  const callOffNoShows = (now: number) => {
    for (const room of rooms.values()) {
      settleQuit(room); // the one who sat idle has woken up
      if (!room.isRanked || room.state !== 'active' || room.members.size !== 1 || room.quitter) continue;
      const c = clients.get([...room.members][0]);
      if (!c || now - c.mStartedAt < RANKED_NO_SHOW_MS) continue;
      room.state = 'voting'; // over, as after a result, so nothing is recorded either
      sendRaw(c.socket, { type: 'join-failed', reason: 'no-show' });
      leaveRoom(c);
    }
  };

  // `called`: their ranked match is on. Not a loss, and whoever stays isn't one short.
  const leaveRoom = (record: ClientRecord, called = false) => {
    hub.leave(record, called ? 'match' : 'left');
    if (!record.roomId) return;
    const room = rooms.get(record.roomId);
    // Leaving a live match (leave button, AFK/stale kick, resume grace expiry,
    // joining elsewhere) records what they played so far as a loss.
    if (room && room.state === 'active' && room.members.has(record.id)) {
      if (settleClient(record, room, false, true, Date.now(), undefined, false, called)) {
        room.matchLeft.push({ id: record.id, playerId: record.playerId, guest: record.guest, netId: record.netId, team: record.team });
      }
      if (record.team != null) room.teamBase[record.team] += record.frags; // the team keeps them
    }
    record.roomId = null;
    record.team = null;
    if (!room) return;
    if (room.result) ranked.noRematch(record.playerId, Date.now());
    room.members.delete(record.id);
    if (humansIn(room) === 0) bots.clear(room);
    else if (called) bots.fill(room, Date.now());
    else bots.relevel(room);
    syncMatch(room); // the team's score, before the roster loses them
    broadcastRoom(room, { type: 'peer-left', clientId: record.id });
    broadcastMeta(room); // refresh the roster profile sans the departed player
    // Drop their ballot so a departed player can't skew the tally or trip the
    // "everyone voted" early-resolve. Re-check resolution after pruning.
    if (room.vote) {
      room.vote.votes.delete(record.id);
      if (room.state === 'voting' && room.members.size > 0) {
        if (everyoneVoted(room)) resolveVote(room);
        else broadcastVotes(room);
      }
    }
    if (room.members.size === 0) {
      room.emptySince = Date.now();
      room.hostId = null;
      // No players left to watch → release any spectators back to the menu (the
      // room is now empty and will be reaped shortly).
      endSpectators(room);
    } else if (room.hostId === record.id) {
      room.hostId = [...room.members].find((id) => !clients.get(id)?.brain) ?? null;
    }
    // Duel: a player bailing mid-match forfeits — the lone survivor wins and the
    // map vote opens (size === 1 means the room had 2 and one just left).
    if (room.mode === 'duel' && !room.isRanked && room.state === 'active' && room.members.size === 1) {
      const remaining = room.members.values().next().value;
      if (remaining) startVote(room, remaining, null, true);
    }
    if (room.isRanked && room.members.size > 0) room.quitter = record;
    settleQuit(room);
    broadcastRoomList();
    schedulePresence(); // this player's inMatch flag just cleared
  };

  // Stop watching: remove this connection from its room's spectator set. Safe to
  // call when not spectating (no-op).
  const leaveSpectate = (record: ClientRecord) => {
    if (!record.spectating) return;
    const room = rooms.get(record.spectating);
    record.spectating = null;
    room?.spectators.delete(record.id);
    schedulePresence();
  };

  // Release every spectator of a room back to the menu (the match ended / the
  // room is being reaped). Tells each client so its SpectatorView returns to the
  // lobby instead of freezing on a stale final frame.
  const endSpectators = (room: Room) => {
    for (const id of room.spectators) {
      const c = clients.get(id);
      if (c) c.spectating = null;
      if (c && c.socket.readyState === c.socket.OPEN) {
        sendPayload(c.socket, JSON.stringify({ type: 'spectate-ended' }));
      }
    }
    room.spectators.clear();
  };

  // Socket dropped: if mid-match, HOLD the slot + score for a reconnect (the
  // client presents its resume token within RESUME_GRACE_MS); during the map
  // vote, only until it ends (see resolveVote). Otherwise reap immediately.
  const handleDisconnect = (rec: ClientRecord, since = Date.now()) => {
    if (rec.disconnectedAt > 0) return; // already handled (error then close)
    if (rec.playerId) {
      if (botLevels.size >= 5_000) botLevels.clear();
      botLevels.set(rec.playerId, rec.botLevel);
    }
    const room = rec.roomId ? rooms.get(rec.roomId) : null;
    if (room && (room.state === 'active' || room.vote) && room.members.has(rec.id)) {
      rec.disconnectedAt = since;
      schedulePresence(); // held for resume, but hidden from the live list meanwhile
      if (everyoneVoted(room)) resolveVote(room); // the rest need not wait for them
      return;
    }
    leaveRoom(rec);
    leaveSpectate(rec);
    listers.delete(rec.id);
    clients.delete(rec.id);
    schedulePresence();
  };

  // ── Lobby listing ─────────────────────────────────────────────────────
  const publicRoomList = () =>
    [...rooms.values()]
      .filter((r) => r.isPublic && r.members.size > 0)
      .sort((a, b) => humansIn(b) - humansIn(a) || a.createdAt - b.createdAt)
      .map((r) => ({
        id: r.id,
        name: r.name,
        mode: r.mode,
        mapId: r.mapId,
        players: humansIn(r),
        bots: r.members.size - humansIn(r),
        capacity: r.capacity,
        spectators: r.spectators.size,
        state: r.state,
        joinable: humansIn(r) < r.capacity,
      }));

  const broadcastRoomList = () => {
    friends.touch(); // somebody may have got the last seat
    if (listers.size === 0) return;
    const payload = JSON.stringify({ type: 'rooms', rooms: publicRoomList() });
    for (const id of listers) {
      const c = clients.get(id);
      if (c && !c.hidden && c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, payload);
    }
  };

  // ── Snapshots ─────────────────────────────────────────────────────────
  // The high-rate snapshot: ONLY the fields that change per tick. Everything
  // static (name, team, cosmetics, badges) rides the `meta` channel below, sent
  // on change, so it isn't re-serialized + re-parsed 40×/sec for no reason.
  // `now` defaults to the wall clock; the snapshot tick passes ITS `now` so the
  // frame's timestamp is exactly the one the lag-comp history was stamped with.
  const roomSnapshot = (room: Room, now = Date.now()) => {
    const players: object[] = [];
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c) continue;
      if (c.disconnectedAt > 0) continue; // dropped (awaiting resume) → hidden, untargetable
      if (c.respawnAt > now) continue; // dead, watching killcam → hidden (anti-spawn-camp)
      players.push({
        id: c.id,
        seat: c.seat,
        // Resampled, anti-aliased pose (set on the snapshot tick before this runs);
        // matches what the lag-comp history recorded so render == rewind.
        x: c.renderPos.x,
        y: c.renderPos.y,
        z: c.renderPos.z,
        yaw: c.renderPos.yaw,
        pitch: c.pitch,
        frags: c.frags,
        deaths: c.deaths,
        invulnMs: Math.max(0, c.invulnUntilMs - now),
        ping: Math.round(c.rttMs),
      });
    }
    return { type: 'state' as const, t: now, players, resumeAt: room.resumeAt };
  };

  // The slow-changing per-player profile, factored out of the snapshot. Sent as
  // a full room roster whenever something here changes (join, leave, resume, a
  // cosmetic equip) — not per tick. Safe because the WebSocket is TCP (reliable
  // + ordered): a send-on-change update can never be lost on a live connection,
  // and Node's single-threaded loop guarantees this is flushed before any
  // snapshot that could reference a newly-joined player (members.add and
  // broadcastMeta run without an await between them). The client merges these
  // onto the dynamic snapshot, defaulting gracefully if a profile hasn't arrived.
  const shownAim = (c: ClientRecord): AimKind | undefined => (c.brain || c.aim === 'keys' || c.check.out ? undefined : c.aim);

  // How fast anybody near the crosshair can have gone across the view, rad/s: they were
  // seen a moment ago, so the quickest of the last half second.
  const crossing = (room: Room, me: ClientRecord, now: number): number => {
    let most = 0;
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c || c === me || (room.teams && c.team !== null && c.team === me.team)) continue;
      const dx = c.pos.x - me.pos.x, dz = c.pos.z - me.pos.z;
      const far = Math.hypot(dx, dz);
      if (far > PULL_FAR + 5) continue;
      const off = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - me.yaw));
      if (off > 0.2 + Math.atan(6 / Math.max(far, 0.1))) continue; // they may have run a good way since
      const h = c.history;
      for (let i = h.length - 1; i > 0 && h[i].t > now - 500; i--) {
        const dt = (h[i].t - h[i - 1].t) / 1000;
        if (dt <= 0) continue;
        const v = Math.hypot(h[i].x - h[i - 1].x, h[i].y - h[i - 1].y, h[i].z - h[i - 1].z) / dt;
        if (v < MAX_MOVE_SPEED) most = Math.max(most, v / Math.max(1, far - 3));
      }
    }
    return most;
  };
  const playerMeta = (c: ClientRecord) => ({
    id: c.id,
    seat: c.seat,
    name: c.name,
    bot: c.brain ? true : undefined,
    team: c.team,
    hat: c.hat,
    unusual: c.unusual,
    emote: c.emote,
    nameColor: c.nameColor,
    spawnEffect: c.spawnEffect,
    title: c.title,
    // Live-resolved flair text (dynamic ranked title → "#N"/tier). The client
    // prefers this over the static manifest text for the id.
    titleText: resolveTitleText(c.playerId, c.title),
    railColor: c.railColor,
    railgunFinish: c.railgunFinish,
    looks: c.looks,
    crosshair: c.crosshair,
    admin: c.admin,
    verified: c.verified,
    aim: shownAim(c),
    // Where the count stands for somebody who just got here. From then on every
    // shot brings the new one (see `beam` and `tally`).
    shots: c.mFired,
    landed: c.mLanded,
  });

  const roomMeta = (room: Room) => {
    const players: object[] = [];
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c || c.disconnectedAt > 0) continue;
      players.push(playerMeta(c));
    }
    return { type: 'meta' as const, players };
  };

  const broadcastMeta = (room: Room) => broadcastRoom(room, roomMeta(room));

  // Everyone's final numbers, sent with "match over": the frag that ended it is
  // not in any snapshot yet, and the results are read at that moment.
  const standingOf = (c: ClientRecord) => ({ id: c.id, frags: c.frags, kills: c.mKills + c.mBotKills, deaths: c.deaths, shots: c.mFired, landed: c.mLanded });
  const standingsOf = (room: Room) => [...room.members].flatMap((id) => clients.get(id) ?? []).filter((c) => c.disconnectedAt === 0).map(standingOf);

  // Re-broadcast a player's room profile after a meta field changed (cosmetic
  // equip). No-op while they're browsing the lobby (not in a room yet).
  const bumpMeta = (c: ClientRecord) => {
    if (c.hub) return hub.told(c.id);
    if (!c.roomId) return;
    const room = rooms.get(c.roomId);
    if (room) broadcastMeta(room);
  };

  // Loadout changes re-resolve ownership and re-broadcast the room meta, so they
  // are coalesced: at most one apply per LOADOUT_MIN_MS per player, and the
  // LATEST request in a burst always wins (a trailing apply is scheduled).
  const LOADOUT_MIN_MS = 400;
  const queueLoadout = (c: ClientRecord, resolve: () => { looks: Loadout; strangeUids: string[] }): void => {
    c.pendingLoadout = resolve;
    if (c.loadoutTimer) return;
    const run = (): void => {
      c.loadoutTimer = null;
      const fn = c.pendingLoadout;
      c.pendingLoadout = null;
      if (!fn || clients.get(c.id) !== c) return; // gone (or replaced on resume)
      c.lastLoadoutMs = Date.now();
      const res = fn();
      const before = JSON.stringify(c.looks);
      applyLooks(c, res.looks, res.strangeUids);
      if (JSON.stringify(c.looks) !== before) bumpMeta(c);
      if (c.hub) hub.dressed(c.id);
    };
    const wait = c.lastLoadoutMs + LOADOUT_MIN_MS - Date.now();
    if (wait <= 0) run();
    else c.loadoutTimer = setTimeout(guardTimer('loadout', run), wait);
  };

  // Record a tick-stamped sender's arrival lateness; a few times a second,
  // refresh their percentile target (one shared scratch buffer — no allocation).
  const lateScratch = new Float64Array(POS_LATE_WINDOW);
  const noteLateness = (tl: PosTimeline, arrival: number, late: number): void => {
    tl.late[tl.lateIdx] = late;
    tl.lateIdx = (tl.lateIdx + 1) % POS_LATE_WINDOW;
    if (tl.lateCount < POS_LATE_WINDOW) tl.lateCount += 1;
    tl.lastLate = late;
    if (tl.lateCount === 1) tl.lateTarget = late;
    if (arrival < tl.lateRecomputeAt) return;
    tl.lateRecomputeAt = arrival + POS_LATE_RECOMPUTE_MS;
    const n = tl.lateCount;
    const view = lateScratch.subarray(0, n);
    view.set(tl.late.subarray(0, n));
    view.sort();
    tl.lateTarget = view[Math.min(n - 1, Math.floor(n * POS_LATE_PERCENTILE))];
  };
  // How far a sender's newest upload trails their best one of the last ~2.5s: a
  // retransmit holding up their stream shows here before it shows in the RTT.
  const uploadLateness = (tl: PosTimeline): number => {
    let best = tl.lastLate;
    for (let i = 0; i < tl.lateCount; i++) if (tl.late[i] < best) best = tl.late[i];
    return tl.lastLate - best;
  };
  // Advance a sender's applied playout offset toward its target by one snapshot
  // tick (`dtMs`), at the bounded rates above; returns the sim time to render.
  const playoutSimTime = (tl: PosTimeline, now: number, dtMs: number): number => {
    // A lone long stall shouldn't delay this sender for everyone: cap how far
    // the playout may sit behind their current lateness (it then holds briefly).
    const late = Math.min(tl.lateTarget, tl.lastLate + POS_PLAYOUT_EXTRA_MAX_MS);
    const target = late + TICK_MS * POS_PLAYOUT_TICKS + POS_PLAYOUT_MARGIN_MS;
    if (tl.playoutMs === 0 || Math.abs(target - tl.playoutMs) > POS_PLAYOUT_SNAP_MS) {
      tl.playoutMs = target;
    } else if (target > tl.playoutMs) {
      tl.playoutMs = Math.min(target, tl.playoutMs + (POS_PLAYOUT_RISE_MS_PER_S * dtMs) / 1000);
    } else {
      tl.playoutMs = Math.max(target, tl.playoutMs - (POS_PLAYOUT_FALL_MS_PER_S * dtMs) / 1000);
    }
    return now - tl.playoutMs;
  };
  // Forget a sender's upload timeline (new room / resumed slot): their next
  // upload re-seeds it.
  const resetPosTimeline = (c: ClientRecord): void => {
    c.posSamples.length = 0;
    c.posTl = newPosTimeline();
    c.check.forget();
  };

  // Resample a received-pos buffer at server-clock time `t` — pure interpolation
  // between the two straddling samples (clamped to the ends). Across a
  // teleport-sized gap (respawn) it returns the newer sample instead of sliding.
  const sampleAt = (samples: PosSample[], t: number): PosSample | null => {
    const n = samples.length;
    if (n === 0) return null;
    if (t <= samples[0].t) return samples[0];
    if (t >= samples[n - 1].t) return samples[n - 1];
    for (let i = n - 1; i > 0; i--) {
      const a = samples[i - 1];
      const b = samples[i];
      if (t >= a.t && t <= b.t) {
        if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > POS_RESAMPLE_TELEPORT) return b;
        const span = b.t - a.t || 1;
        const f = (t - a.t) / span;
        const dyaw = wrapAngle(b.yaw - a.yaw);
        return {
          t,
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          z: a.z + (b.z - a.z) * f,
          yaw: a.yaw + dyaw * f,
        };
      }
    }
    return samples[n - 1];
  };

  // sampleAt for a tick-stamped timeline: past the newest sample (a late burst
  // from a sender hitch) it extrapolates from the last two samples for at most
  // POS_EXTRAP_MAX_MS instead of freezing, then holds. A stop is always two
  // equal samples (clients send one unchanged tick before going quiet), so this
  // never coasts past where the player actually stopped.
  const sampleAtTick = (samples: PosSample[], t: number, out: PosSample): PosSample | null => {
    const n = samples.length;
    if (n === 0) return null;
    const b = samples[n - 1];
    if (t <= b.t || n < 2) return sampleAt(samples, t);
    const a = samples[n - 2];
    const span = b.t - a.t;
    if (span <= 0 || span > TICK_MS * 4 || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > POS_RESAMPLE_TELEPORT) {
      return b;
    }
    const k = Math.min(t - b.t, POS_EXTRAP_MAX_MS) / span;
    out.t = t;
    out.x = b.x + (b.x - a.x) * k;
    out.y = b.y + (b.y - a.y) * k;
    out.z = b.z + (b.z - a.z) * k;
    out.yaw = b.yaw; // angle overshoot reads worse than a still head
    return out;
  };
  const extrapScratch: PosSample = { t: 0, x: 0, y: 0, z: 0, yaw: 0 };

  // Interpolate a player's position at a past server-clock time `t`. History now
  // holds RESAMPLED positions (what viewers actually render), so the clamps must
  // return the newest/oldest HISTORY entry — NOT the raw c.pos, which a viewer
  // never sees. Returning raw c.pos for `t >= newest` was a latent ghost-miss:
  // the client renders the resampled (delayed) pos but the server would rewind to
  // the raw (ahead) pos. Raw c.pos is only the fallback when there's no history.
  // (Through a noclip door both do the same sum: doors.ts `between`.)
  const rewind = (c: ClientRecord, t: number, map: ArenaMap): Vec => {
    const h = c.history;
    if (h.length === 0) return { ...c.pos };
    const last = h[h.length - 1];
    if (t >= last.t) return { x: last.x, y: last.y, z: last.z };
    if (t <= h[0].t) return { x: h[0].x, y: h[0].y, z: h[0].z };
    for (let i = h.length - 1; i > 0; i--) {
      const b = h[i];
      const a = h[i - 1];
      if (t >= a.t && t <= b.t) {
        const span = b.t - a.t || 1;
        const f = (t - a.t) / span;
        const through = between(map, a, b, f);
        if (through) return { x: through.x, y: through.y, z: through.z };
        return {
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          z: a.z + (b.z - a.z) * f,
        };
      }
    }
    return { x: last.x, y: last.y, z: last.z };
  };

  // ── Map voting ────────────────────────────────────────────────────────
  // `winnerId` is the client who reached the frag limit — the match winner. It
  // rides the vote-start so each client can latch its own win/loss for stats
  // (the match "ends" the moment the vote opens).
  const startVote = (
    room: Room,
    winnerId: ClientId | null = null,
    winnerTeam: number | null = null,
    forfeit = false,
  ) => {
    room.state = 'voting';
    matchOver(room.mapId, tagOf(room), Date.now() - room.matchStartAt, forfeit ? null : aheadBy(room));
    // Three maps, and on one of them another mode (see ballot.ts). Only what
    // everybody here can draw and knows how to play.
    const people = [...room.members].flatMap((id) => clients.get(id) ?? []).filter((c) => !c.brain);
    const hill = people.every((c) => c.modes.has('hill'));
    const choices = ballot({
      // Hill night: the rooms Play leads to offer two hills instead of one.
      home: hill && room.isPublic && room.home !== 'duel' && eventOn('hill') ? 'hill' : room.home,
      mapId: room.mapId,
      people: Math.max(room.peakPlayers, humansIn(room)),
      hasMap: (m) => people.every((c) => c.maps.has(m)),
      hill,
      week: eventOn('map')?.map,
    });
    const options = choices.map((c) => c.mapId);
    const modes = choices.map((c) => c.mode);
    // One play for the whole room, and the cards of everyone the end-of-match
    // replays name (a card otherwise only reaches people through a kill).
    const byKill = !forfeit && !room.hill && (winnerTeam != null || winnerId === room.plays.lastKillerId);
    const onHill = room.hill && { won: (id: string) => (winnerTeam != null ? clients.get(id)?.team === winnerTeam : id === winnerId), at: Date.now() };
    const play = room.plays.pick(byKill, onHill ?? undefined);
    // The vote runs underneath the replays, for the whole of the break: as long as
    // these replays need (see BREAK_SEC). Nobody has to answer, and everyone voting
    // ends it early.
    const seen = play && { times: play.times.map((t) => t / 1000), good: play.times.length > 1 || play.score >= GOOD_PLAY };
    const durationMs = voteMs(replaysSec(room.plays.lastKillerId !== null, seen));
    const endsAt = Date.now() + durationMs;
    room.vote = {
      options,
      modes,
      votes: new Map(),
      endsAt,
      durationMs,
      winnerId,
      winnerTeam,
    };
    // The final standings: the last frag is in no snapshot yet, and every client
    // draws its podium from these and names the same winner.
    const here = [...room.members].flatMap((id) => clients.get(id) ?? []).filter((c) => c.disconnectedAt === 0);
    const standings = finalOrder(here, winnerId);
    const cards: Record<ClientId, CardPayload> = {};
    for (const id of new Set([play?.starId, room.plays.lastKillerId, winnerShown(standings, winnerTeam)])) {
      const c = id ? clients.get(id) : undefined;
      if (c?.card) cards[c.id] = { ...c.card, title: resolveTitleText(c.playerId, c.title) };
    }
    broadcastRoom(room, {
      type: 'vote-start',
      options,
      modes,
      endsAt,
      durationMs,
      winnerId,
      winnerTeam,
      play,
      cards,
      standings: standings.map(standingOf),
    });
    // The match is over the moment the vote opens: record everyone's match and
    // push their rewards (after vote-start, so "match over" lands first).
    settleRoom(room, winnerId, winnerTeam, forfeit);
    broadcastRoomList();
  };

  const resolveVote = (room: Room) => {
    if (!room.vote) return;
    const counts = new Map<string, number>();
    for (const opt of room.vote.options) counts.set(opt, 0);
    for (const choice of room.vote.votes.values()) {
      counts.set(choice, (counts.get(choice) ?? 0) + 1);
    }
    voted(counts);
    const { options, modes } = room.vote;
    const modeOn = (map: string): GameMode => modes[options.indexOf(map)] ?? room.mode;
    let winner = options[0];
    let bestN = -1;
    const tied: string[] = [];
    for (const [opt, n] of counts) {
      if (n > bestN) {
        bestN = n;
        tied.length = 0;
        tied.push(opt);
      } else if (n === bestN) {
        tied.push(opt);
      }
    }
    // Nobody chose: not the same map again (the map of the week is offered even then), and
    // among friends the room goes on with what it was made for.
    const others = tied.filter((m) => m !== room.mapId);
    const fresh = bestN === 0 && others.length > 0 ? others : tied;
    const kept = bestN === 0 && !room.isPublic ? fresh.filter((m) => modeOn(m) === room.home) : fresh;
    winner = kept[Math.floor(Math.random() * kept.length)] ?? winner;
    const mode = modeOn(winner);
    const opened = room.vote.endsAt - room.vote.durationMs;
    room.vote = null;
    // Whoever dropped during the vote and isn't back is not in the next match.
    for (const id of [...room.members]) {
      const c = clients.get(id);
      if (!c || c.disconnectedAt < opened) continue;
      leaveRoom(c);
      clients.delete(id);
    }

    room.mapId = winner;
    room.mode = mode;
    room.state = 'active';
    room.resumeAt = Date.now() + POST_MATCH_RESET_SEC * 1000;
    room.matchStartAt = room.resumeAt;
    room.firstBloodAwarded = false;
    room.plays.reset();
    room.matchLeft.length = 0;
    room.teamBase.fill(0);
    room.peakPlayers = humansIn(room);
    room.recentSpawns.length = 0; // these were on the old map
    room.recentDeaths.length = 0;

    // Reset scoreboard + reposition everyone onto the new map.
    const now = Date.now();
    dealTeams(room);
    bots.open(room, now);
    room.match = newMatch(room.mode, room.members.size, room.matchStartAt, room.teams);
    setHill(room);
    const placed = new Set<ClientId>(); // the rest still stand where the old map left them
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c) continue;
      c.frags = 0;
      c.deaths = 0;
      resetMatchStats(c, now, room);
      c.history.length = 0;
      reseat(c, pickSpawn(room, c, null, placed), now);
      placed.add(c.id);
      c.invulnUntilMs = now + SPAWN_INVULN_MS + POST_MATCH_RESET_SEC * 1000;
      c.respawnCheckAt = 0;
      c.respawnAt = 0; // fresh match — everyone visible
    }
    // Per-client so each gets their OWN server-assigned spawn — otherwise every
    // client would self-pick the same default spot and stack on one spawn.
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c) continue;
      sendRaw(c.socket, {
        type: 'vote-result',
        mapId: winner,
        mode: room.mode,
        team: c.team,
        resumeAt: room.resumeAt,
        spawn: { ...c.pos, yaw: c.yaw },
      });
    }
    broadcastMeta(room); // bots may have come or gone
    syncMatch(room);
    // Spectators follow the rotation too (no spawn — they don't play). Without
    // this they'd keep rendering the old arena while players move on the new one.
    for (const id of room.spectators) {
      const c = clients.get(id);
      if (c) sendRaw(c.socket, { type: 'vote-result', mapId: winner, mode: room.mode, resumeAt: room.resumeAt });
    }
    syncHill(room); // after everybody's vote-result, which clears the last one
    broadcastRoomList();
  };

  // Ranked match over (score reached, time up, or a forfeit). Applies the
  // server-authoritative Elo update, broadcasts the result (rating deltas) to
  // both players + spectators, and freezes the room so no more shots land — the
  // clients show the result then return to the lobby and the room reaps empty.
  // `loserOverride` is the departed player on a forfeit (already out of members).
  const endRankedMatch = (room: Room, winner: ClientRecord, loserOverride?: ClientRecord) => {
    if (room.state !== 'active') return; // guard against double-resolve
    const loserId = loserOverride ? null : [...room.members].find((id) => id !== winner.id);
    const loser = loserOverride ?? (loserId ? clients.get(loserId) : undefined);
    // Only move Elo between two DISTINCT accounts (a self-match moves nothing).
    const legit = !!loser && !winner.guest && !loser.guest && winner.playerId !== loser.playerId;
    // The same two again today: it counts less, and from the fourth on nothing.
    const counts = legit ? room.worth?.counts ?? 1 : 0;
    const rating =
      legit && loser && counts > 0
        ? recordRankedResult(winner.playerId, winner.name, loser.playerId, loser.name, Date.now(), counts)
        : null;
    if (legit && loser && room.worth) noteMeeting(winner.playerId, loser.playerId, room.worth.day);
    clearRankedTitles(); // everyone's standing may have moved
    room.state = 'voting'; // reuse the shot-freeze guard; no actual map vote for ranked
    room.vote = null;
    matchOver(room.mapId, 'ranked', Date.now() - room.matchStartAt, loserOverride ? null : aheadBy(room));
    const payload = {
      type: 'ranked-result' as const,
      winnerId: winner.id,
      winnerName: winner.name,
      loserId: loser?.id ?? null,
      loserName: loser?.name ?? null,
      forfeit: !!loserOverride,
      winnerFrags: winner.frags,
      loserFrags: loser?.frags ?? 0,
      fragLimit: room.match.limit,
      reduced: counts < 1, // for clients that don't know `counts`
      counts,
      standings: standingsOf(room),
      rating, // { winner: { rating, delta, rank }, loser: {...} } | null (guests/missing)
    };
    room.result = payload;
    broadcastRoom(room, payload);
    // Record the match for everyone still in it (a forfeiting loser was already
    // recorded as a partial loss by leaveRoom).
    settleRoom(room, winner.id, null, !!loserOverride);
    broadcastRoomList(); // room left the joinable/active set
    if (room.rematch && legit && loser && !loserOverride) {
      const [a, b] = [winner, loser].map((c) => ({ id: c.playerId, conn: c.id, asks: true, maps: c.maps, rating: getRankedRating(c.playerId) }));
      ranked.rematch(a, b, Date.now());
    }
  };

  // Remember the most each player has trailed the leader by, for comebacks.
  const noteTrailing = (room: Room) => {
    const list = [...room.members].flatMap((id) => clients.get(id) ?? []);
    const worth = room.hill ? 0.25 : 1; // points on the hill come faster than kills
    if (room.teams) {
      const gap = teamFrags(room, 0) - teamFrags(room, 1);
      for (const c of list) if (c.team != null) deedTrail(c.deeds, (c.team === 0 ? -gap : gap) * worth);
      return;
    }
    const top = Math.max(0, ...list.map((c) => c.frags));
    for (const c of list) deedTrail(c.deeds, (top - c.frags) * worth);
  };

  // ── Shooting ──────────────────────────────────────────────────────────
  const handleShoot = (
    shooter: ClientRecord,
    msg: Extract<ClientMessage, { type: 'shoot' }>,
  ) => {
    if (!shooter.roomId || shooter.respawnAt > Date.now()) return;
    const room = rooms.get(shooter.roomId);
    if (!room || room.state !== 'active') return;
    const now = Date.now();
    if (now < room.resumeAt) return; // post-vote breather

    // Fire-rate gate (#2): RAIL_COOLDOWN is only client-enforced, so a modified
    // client could stream shots. Drop anything faster than the cooldown.
    const nextReadyMs = acceptShot(shooter.shotReadyMs, now);
    if (nextReadyMs === null) return;

    let { dx, dy, dz } = msg;
    const dl = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(dl) || dl < 1e-6) return;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    if (![msg.ox, msg.oy, msg.oz].every(Number.isFinite)) return;

    // Bound the uploaded eye position to the shooter, then check both the
    // eye displacement and the shot against the shared collision geometry.
    // Lag compensation rewinds targets, while walls remain static.
    // (Just through a noclip door: measured from the threshold it came out of.)
    const eye = moved(room.mapId, shooter.pos, { x: msg.ox, y: msg.oy - EYE_HEIGHT, z: msg.oz });
    if (Math.hypot(eye.by.x, eye.by.y, eye.by.z) > SHOT_ORIGIN_MAX_DIST) return;
    const ex = eye.near.x;
    const ey = eye.near.y + EYE_HEIGHT;
    const ez = eye.near.z;
    shooter.shotReadyMs = nextReadyMs;
    shooter.check.fired(dx, dy, dz);
    shooter.lastActiveMs = now; // firing counts as activity (AFK timer)
    // Firing ends your own spawn invuln — you can't shoot from behind protection.
    if (shooter.invulnUntilMs > now) shooter.invulnUntilMs = 0;
    shooter.killcam = null;

    let wallCap = Number.isFinite(msg.maxDist)
      ? Math.min(KILL_MAX_RANGE, Math.max(0, msg.maxDist as number))
      : KILL_MAX_RANGE;
    const origin = { x: msg.ox, y: msg.oy, z: msg.oz };
    const direction = { x: dx, y: dy, z: dz };
    const originDelta = { x: msg.ox - ex, y: msg.oy - ey, z: msg.oz - ez };
    for (const box of mapById(room.mapId).boxes) {
      // The client eye may lead a received position, but cannot cross a wall.
      const crossed = rayBox({ x: ex, y: ey, z: ez }, originDelta, box);
      if (crossed !== null && crossed <= 1) return;
      const hit = rayBox(origin, direction, box);
      if (hit !== null) wallCap = Math.min(wallCap, hit);
    }
    const maxRewind = rewindCap(shooter.rtt.worst(), uploadLateness(shooter.posTl));
    const rt = Number.isFinite(msg.renderTime)
      ? Math.max(now - maxRewind, Math.min(now, msg.renderTime as number))
      : now - maxRewind;

    let bestId: ClientId | null = null;
    let bestT = Infinity;
    let bestHeadshot = false;
    let bestPos: Vec | null = null;
    let nearestAim = -Infinity; // whoever is closest to the line of fire: who this shot was for
    let atBot = false;

    for (const id of room.members) {
      if (id === shooter.id) continue;
      const victim = clients.get(id);
      if (!victim) continue;
      // No friendly fire: teammates can't be hit.
      if (room.teams && victim.team != null && victim.team === shooter.team) continue;
      if (victim.invulnUntilMs > now) continue;
      if (victim.respawnAt > now) continue; // hidden during their killcam → untargetable
      if (victim.disconnectedAt > 0) continue; // dropped player can't be fragged mid-grace
      const pp = rewind(victim, rt, mapById(room.mapId));
      const tx = pp.x - msg.ox, ty = pp.y + PLAYER_HEIGHT / 2 - msg.oy, tz = pp.z - msg.oz;
      const aim = (tx * dx + ty * dy + tz * dz) / (Math.hypot(tx, ty, tz) || 1);
      if (aim > nearestAim) {
        nearestAim = aim;
        atBot = victim.brain !== null;
      }
      const min: Vec = { x: pp.x - PLAYER_RADIUS, y: pp.y, z: pp.z - PLAYER_RADIUS };
      const max: Vec = { x: pp.x + PLAYER_RADIUS, y: pp.y + PLAYER_HEIGHT, z: pp.z + PLAYER_RADIUS };
      const t = rayAabb(msg.ox, msg.oy, msg.oz, dx, dy, dz, min, max);
      if (t === null || t <= 0 || t >= wallCap || t >= bestT) continue;
      bestT = t;
      bestId = id;
      bestPos = pp;
      const hitY = msg.oy + dy * t;
      bestHeadshot = hitY >= pp.y + PLAYER_HEIGHT * HEADSHOT_FRAC;
    }

    // Final range backstop against the REWOUND hit point (bestPos), not the
    // victim's live pos — otherwise a fast-moving victim could dodge/eat a hit
    // that was legitimately in range at the rewound render time.
    const victim = bestId && bestPos && dist(shooter.pos, bestPos) <= KILL_MAX_RANGE + 5 ? clients.get(bestId) : undefined;

    // Accuracy only counts shots with a live opponent around: popping off while
    // you wait for somebody says nothing about your aim. A career leaves shots
    // at bots out too.
    if (facing(room, shooter, now, false)) shooter.mFired += 1;
    if (victim) shooter.mLanded += 1;
    const counted = !atBot && facing(room, shooter, now, true);
    if (counted) shooter.mShots += 1;
    const tally = { shots: shooter.mFired, landed: shooter.mLanded };

    // Broadcast the rail beam to the rest of the room (the shooter already drew
    // their own) so other players SEE + HEAR the shot, hit or miss. The beam ends
    // at the victim if hit, else at the wall (wallCap). Sent before the miss
    // return below so a missed shot still shows.
    const beamLen = bestId ? bestT : wallCap;
    bots.heard(room, origin, { x: msg.ox + dx * beamLen, y: msg.oy + dy * beamLen, z: msg.oz + dz * beamLen }, shooter.id, shooter.team);
    broadcastRoom(
      room,
      {
        type: 'beam',
        id: shooter.id,
        ox: msg.ox,
        oy: msg.oy,
        oz: msg.oz,
        ex: msg.ox + dx * beamLen,
        ey: msg.oy + dy * beamLen,
        ez: msg.oz + dz * beamLen,
        ...tally,
        t: now, // when: a replay puts the shot on the same clock as the bodies
      },
      shooter.id,
    );
    if (!shooter.brain) sendRaw(shooter.socket, { type: 'tally', ...tally });

    recordAim(shooter, !!victim);
    if (!victim || !bestPos) {
      deedMiss(shooter);
      return;
    }

    if (!room.hill) shooter.frags += 1; // on the hill only the seconds count
    victim.deaths += 1;
    if (!victim.brain) died(room.mapId, tagOf(room), now - victim.respawnAt - SPAWN_INVULN_MS);
    // Progression counters. Bots have their own; between people a frag counts
    // unless the victim is your own account.
    // Its XP value depends on how often you've fragged them (see frag-value.ts).
    // A shot spent on a non-counting victim leaves accuracy untouched (out of
    // hits and shots).
    const firstBlood = !room.firstBloodAwarded;
    room.firstBloodAwarded = true;
    let xp: KillXpPart[] = []; // what this frag pays, for the one who made it
    if (shooter.brain || victim.brain) {
      if (!shooter.brain) {
        shooter.mBotKills += 1;
        if (bestHeadshot) shooter.mBotHeadshots += 1;
        if (counted) shooter.mShots = Math.max(0, shooter.mShots - 1); // meant for a person, hit a bot
        announceFeats(shooter, deedBotFrag(shooter, { now, metres: bestT, head: bestHeadshot }));
        xp = shooter.mXp.killBot(now / 1000, { headshot: bestHeadshot, firstBlood });
        bots.fought(room, shooter, true);
      } else if (!victim.brain) {
        victim.mBotDeaths += 1;
        bots.fought(room, victim, false);
      }
    } else if (!sameAccount(victim, shooter)) {
      shooter.mKills += 1;
      shooter.mHits += 1;
      const vKey = identityKey(victim); // decay per victim identity (account, else network)
      const n = (shooter.mVictims.get(vKey) ?? 0) + 1;
      shooter.mVictims.set(vKey, n);
      const weight = pairLedger.take(
        identityKey(shooter),
        vKey,
        fragWeight(n, {
          duel: room.mode === 'duel',
          sameNetwork: sameNetwork(victim, shooter),
          sharedAddress: sharedAddress(victim, shooter),
        }),
        now,
      );
      shooter.mKillWeight += weight;
      if (bestHeadshot) shooter.mHeadshots += 1;
      const sight = sightToShot(mapById(room.mapId), shooter.posSamples, victim.history, rt);
      if (sight !== null && shooter.mSight.length < 200) shooter.mSight.push(sight);
      shooter.mStreak += 1;
      if (shooter.mStreak > shooter.mBestStreak) shooter.mBestStreak = shooter.mStreak;
      announceFeats(shooter, deedFrag(shooter, victim, { now, metres: bestT, head: bestHeadshot, weight, ended: victim.mStreak }));
      xp = shooter.mXp.kill(now / 1000, { headshot: bestHeadshot, firstBlood, weight });
    } else {
      if (counted) shooter.mShots = Math.max(0, shooter.mShots - 1);
    }
    noteTrailing(room);
    victim.mStreak = 0;
    victim.mXp.died();
    room.recentDeaths.push({ x: victim.pos.x, z: victim.pos.z, t: now });
    const respawnPos = pickSpawn(room, victim, shooter.pos);
    // What the shot was (range, speed, off the ground, flick): the killcam's facts
    // and the play-of-the-match score. Read from the server's own positions.
    const shotTrack = shooter.posSamples.map((p) => ({ ...p, t: p.t / 1000 }));
    const shot = shotFacts({
      boxes: mapById(room.mapId).boxes,
      t: shotTrack.length ? shotTrack[shotTrack.length - 1].t : 0,
      from: { x: msg.ox, y: msg.oy - EYE_HEIGHT, z: msg.oz },
      at: bestPos,
      shooter: shotTrack,
      victim: victim.history.filter((h) => h.t <= rt).map((h) => ({ ...h, t: h.t / 1000 })),
    });
    const hill = room.hill?.killAt(shooter.id, victim.id, now);
    room.plays.add(shooter.id, victim.id, bestHeadshot, now, shot, hill);
    const kill = {
      type: 'kill',
      killerId: shooter.id,
      killerName: shooter.name,
      victimId: victim.id,
      victimName: victim.name,
      killerBot: shooter.brain ? true : undefined,
      victimBot: victim.brain ? true : undefined,
      headshot: bestHeadshot,
      firstBlood,
      victimPos: { ...victim.pos },
      // Where the victim comes back is their business: everyone else gets the
      // spot they died on (older clients need the field to be there).
      respawnPos: { ...victim.pos },
      finisher: shooter.killEffect, // the killer's finisher → how the victim dies, for everyone
      // The killer's playercard → victim's killcam. Re-resolve the title here so a
      // live ranked title (#N) on the card reflects the killer's CURRENT standing,
      // not whatever it was when they last equipped the card.
      killerCard: shooter.card
        ? { ...dressCard(shooter.card, shooter.looks), title: resolveTitleText(shooter.playerId, shooter.title), aim: shownAim(shooter) }
        : shooter.card,
      shot,
      hill,
      hitPos: bestPos, // where the victim was hit (the rewound spot the shooter saw)
      t: now,
    };
    broadcastRoom(room, kill, victim.id, shooter.id);
    sendRaw(victim.socket, { ...kill, respawnPos });
    const twice = xp.length > 0 ? twiceNow(shooter.mStartedAt, now) : null;
    sendRaw(shooter.socket, { ...kill, xp, ...((twice?.xp || twice?.coins) && { twice }) });
    victim.pos = { x: respawnPos.x, y: respawnPos.y, z: respawnPos.z };
    victim.yaw = respawnPos.yaw;
    victim.history.length = 0;
    victim.posSamples.length = 0; // reappear cleanly at the spawn (no resample slide)
    // Hide the victim (snapshot + targeting) for their killcam, so nobody can see
    // or spawn-camp them while they're stuck watching it. They reappear at the
    // (already away-from-killer) spawn when it ends — see RESPAWN_HIDE_MS.
    victim.respawnAt = now + RESPAWN_HIDE_MS;
    victim.respawnCheckAt = victim.respawnAt - RESPAWN_RECHECK_MS;
    // Invuln spans the killcam + a full spawn grace after they reappear (see
    // KILL_RESPAWN_INVULN_MS) so they're protected the whole time they can't act.
    victim.invulnUntilMs = now + KILL_RESPAWN_INVULN_MS;
    victim.killcam = room.isRanked || victim.brain ? null : { ...killcamClock(), by: shooter.id }; // (ranked: it doesn't follow them)
    if (shooter.brain && !victim.brain) bots.gloat(room, shooter, victim, now);

    refereeMatch(room, now);
  };

  // The killcam stays a little longer to see its killer taunt, and the shield waits just as
  // long: by the taunts that went out from here, and only until its owner moves or fires.
  const tauntBegins = (c: ClientRecord, now: number) => { c.taunt = { until: now + tauntSec(c.looks.emote?.d) * 1000, from: { ...c.pos } }; };
  const inTaunt = (c: ClientRecord | undefined, now: number): boolean =>
    !!c?.taunt && c.taunt.until > now && c.respawnAt <= now && c.disconnectedAt === 0 && !strayed(c.pos, c.taunt.from);
  const holdShield = (c: ClientRecord, now: number, dtMs: number) => {
    if (!c.killcam) return;
    const by = clients.get(c.killcam.by);
    c.invulnUntilMs += runKillcam(c.killcam, dtMs / 1000, by?.roomId === c.roomId && inTaunt(by, now)) * 1000;
    if (c.killcam.left <= 0) c.killcam = null;
  };

  // Out-of-bounds recovery: if a live player has fallen out of the world, snap
  // them to a spawn (counts as a death) and tell only them to reposition.
  const recoverIfOob = (c: ClientRecord, room: Room, now: number) => {
    if (room.state !== 'active') return;
    if (!isOutOfBounds(c.pos, arenaNet(room.mapId))) return;
    // Debounce: stale OOB positions can keep arriving for a few frames after we
    // teleport the client, before its respawn applies — only recover once.
    if (now - c.lastRecoverMs < 1500) return;
    c.lastRecoverMs = now;
    const spawn = pickSpawn(room, c, null);
    reseat(c, spawn, now);
    c.deaths += 1;
    c.mStreak = 0;
    c.mXp.died();
    c.invulnUntilMs = shieldEnd(room, now);
    sendRaw(c.socket, { type: 'respawn', x: spawn.x, y: spawn.y, z: spawn.z, yaw: spawn.yaw, reason: 'void' });
  };

  // ── The Plaza (hub.ts) ──────────────────────────────────────────────────
  // The big board there: public matches, and who plays in them. Whoever appears
  // offline, and guests, are only counted.
  const boardRooms = (): HubRoom[] =>
    [...rooms.values()].filter((r) => (r.isPublic || r.isRanked) && humansIn(r) > 0).slice(0, 24).map((r) => {
      const people = [...r.members].flatMap((id) => clients.get(id) ?? []).filter((c) => !c.brain && c.disconnectedAt === 0);
      const names = people.filter((c) => !c.guest && !appearsOffline(c.playerId)).map((c) => c.name);
      return { id: r.id, mode: r.mode, mapId: r.mapId, players: names, more: people.length - names.length, bots: r.members.size - humansIn(r), seats: r.capacity, ranked: r.isRanked, join: !r.isRanked && humansIn(r) < r.capacity };
    });
  const hub = new Hub<ClientRecord>({
    clients,
    send: (c, msg) => sendRaw(c.socket, msg),
    sendAll(to, msg) {
      if (to.length === 0) return;
      const data = JSON.stringify(msg);
      for (const c of to) if (c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, data);
    },
    frame: (c, buf) => sendUnreliable(c, buf),
    profile: (c) => playerMeta(c),
    nameGuest: (c, members) => { if (/^Guest( \d+)?$/.test(c.name)) assignGuestName({ members }, c); },
    place(c, spot, now) {
      reseat(c, spot, now);
      resetPosTimeline(c);
      c.respawnAt = 0;
    },
    pose: (c, now, dtMs) => poseAt(c, now, dtMs),
    dress(c) {
      const id = c.playerId;
      queueLoadout(c, () => resolveEquipped(id));
    },
    board: () => ({ online: buildPresence().online, searching: ranked.size, rooms: boardRooms() }),
    changed: () => schedulePresence(),
  });
  const casino = new CasinoFloor({ corner: hub.corner, send: (conn, msg) => { const c = clients.get(conn); if (c) sendRaw(c.socket, msg); }, feats: (conn, ids) => { const c = clients.get(conn); if (c) announceFeats(c, ids); }, begins: keepWal, waits: walIsBusy, table: (host) => new ThreadTable(host) });
  hub.battles.run({ newSecret, drawOf, coinsLeft, countLoss }); // the case battles draw with the same numbers, and count toward the same limit

  type Account = ReturnType<typeof findUserById>;
  const newRecord = (id: ClientId, socket: WebSocket, playerId: string, netId: string, account: Account, now: number): ClientRecord => ({
    guest: !account || account.isGuest,
    id,
    socket,
    name: account?.username ?? NO_NAME,
    roomId: null,
    hidden: false,
    spectating: null,
    hub: null,
    portal: false,
    pos: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    frags: 0,
    deaths: 0,
    invulnUntilMs: 0,
    respawnCheckAt: 0,
    respawnAt: 0,
    killcam: null,
    taunt: null,
    connectedAt: now,
    lastSeen: now,
    lastActiveMs: now,
    activeX: 0,
    activeZ: 0,
    reseatUntil: 0,
    rttMs: 0,
    rtt: new RttProbe(),
    resumeToken: genToken(),
    disconnectedAt: 0,
    lastRecoverMs: 0,
    shotReadyMs: 0,
    lastPosMs: 0,
    lastPosRxMono: 0,
    posCreditMs: 0,
    flood: flood.open(now),
    roomWindowStart: now,
    roomCount: 0,
    chatWindowStart: now,
    chatCount: 0,
    hat: 'hat.none',
    unusual: 'unusual.none',
    emote: 'emote.cheer',
    nameColor: 'name.default',
    spawnEffect: 'spawn.beam',
    killEffect: DEFAULT_KILL_EFFECT,
    title: 'title.none',
    railColor: DEFAULT_RAIL_COLOR,
    railgunFinish: DEFAULT_RAILGUN_FINISH,
    looks: {},
    strangeUids: [],
    lastTauntMs: 0,
    lastLoadoutMs: 0,
    pendingLoadout: null,
    loadoutTimer: null,
    crosshair: '',
    card: null,
    playerId,
    session: '',
    signedOut: false,
    netId,
    admin: !!account?.isAdmin,
    verified: !!account?.isVerified,
    history: [],
    posSamples: [],
    posTl: newPosTimeline(),
    renderPos: { x: 0, y: 0, z: 0, yaw: 0 },
    posGapEma: 0,
    posGapJitterEma: 0,
    aimShots: 0,
    aimHits: 0,
    aimFlagged: false,
    mSight: [],
    said: [],
    mFired: 0,
    mLanded: 0,
    mShots: 0,
    mHits: 0,
    mKills: 0,
    mKillWeight: 0,
    mVictims: new Map(),
    mHeadshots: 0,
    mStreak: 0,
    mBestStreak: 0,
    mXp: new KillXp(),
    mHill: 0,
    watch: newWatch(),
    deeds: newDeeds(),
    mStartedAt: now,
    mBotKills: 0,
    mBotHeadshots: 0,
    mBotDeaths: 0,
    brain: null,
    maps: mapsKnown(),
    modes: modesKnown(),
    aim: 'keys',
    aimAt: 0,
    aimTime: new AimTime('keys', Date.now()),
    check: new StickCheck(),
    readsSeats: false,
    seat: 0,
    botLevel: NEW_PLAYER_LEVEL,
    botRun: 0,
    mSettled: false,
    undeliveredProgression: null,
    team: null,
  });

  // ── Server bots (see bots.ts) ───────────────────────────────────────────
  const botLevels = new Map<string, number>(); // account → the level that suited them
  const bots = new ServerBots<ClientRecord, Room>({
    clients,
    rooms,
    seat(room, name, level) {
      const now = Date.now();
      const id = genId();
      const c = newRecord(id, BOT_SOCKET, '', `bot:${id}`, undefined, now);
      c.name = name;
      applyLooks(c, looksOfBot(name), []);
      c.roomId = room.id;
      c.team = assignTeam(room, true);
      clients.set(id, c);
      takeSeat(c, room);
      const spot = pickSpawn(room, c, null);
      c.pos = { x: spot.x, y: spot.y, z: spot.z };
      c.invulnUntilMs = shieldEnd(room, now);
      c.brain = new BotBrain(id, c.pos, level);
      c.brain.team = c.team;
      c.brain.respawn(c.pos, mapById(room.mapId));
      return c;
    },
    unseat(room, c, tell) {
      if (c.team != null && room.state === 'active') room.teamBase[c.team] += c.frags;
      room.members.delete(c.id);
      clients.delete(c.id);
      if (!tell) return;
      syncMatch(room);
      broadcastRoom(room, { type: 'peer-left', clientId: c.id });
      broadcastMeta(room);
    },
    announce(room) {
      broadcastMeta(room);
      broadcastRoomList();
    },
    shoot(c, shot, now) {
      const { origin: o, dir: d } = shot;
      handleShoot(c, { type: 'shoot', ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z, renderTime: now });
    },
    recover: (c, room, now) => recoverIfOob(c, room, now),
    taunt(c, room) {
      tauntBegins(c, Date.now());
      broadcastRoom(room, { type: 'taunt', id: c.id, look: c.looks.emote ?? { d: 'emote.cheer' } });
    },
  });

  // Every session of an account has ended (a new password): its connections go too, and
  // nothing they still send is read. Whoever is still signed in comes back at once, into
  // the same match.
  onSignedOut((playerId) => {
    for (const c of [...clients.values()]) {
      if (c.playerId !== playerId || c.disconnectedAt > 0) continue;
      c.socket.removeAllListeners('message');
      handleDisconnect(c);
      c.socket.terminate();
    }
  });

  // One session has ended (signed out, or pushed out by newer ones): what came with it goes
  // with it, on whichever page it is. Out of the Plaza this moment, with whatever was open
  // there; the browser comes back as whoever its cookie says. Only a match that is running
  // goes on to its end as it is.
  const playing = (c: ClientRecord): boolean => !!c.roomId && rooms.get(c.roomId)?.state === 'active';
  const cutLine = (c: ClientRecord): void => {
    c.socket.removeAllListeners('message');
    hub.remove(c, 'left');
    leaveRoom(c);
    handleDisconnect(c);
    c.socket.close();
  };
  onSessionOver((key, now) => {
    for (const c of [...clients.values()]) {
      if (c.session !== key || c.brain) continue;
      if (now) c.session = now;
      else if (c.disconnectedAt === 0 && !playing(c)) cutLine(c);
      else c.signedOut = true;
    }
  });

  // A guest signed up, perhaps in the middle of a match: same slot, new name.
  onClaimed((playerId, username) => {
    for (const c of clients.values()) {
      if (c.playerId !== playerId) continue;
      c.guest = false;
      c.name = username;
      bumpMeta(c);
    }
    schedulePresence();
  });

  // An account is being deleted: out of its match (counted as leaving, so an
  // opponent keeps the win) and off every connection, on every device. No slot is
  // held for a comeback, and nothing it still sends is read.
  onLeaving((playerId, username) => {
    for (const c of [...clients.values()]) {
      if (c.playerId !== playerId) continue;
      if (c.disconnectedAt === 0) sendRaw(c.socket, { type: 'join-failed', reason: 'deleted' });
      leaveRoom(c);
      leaveSpectate(c);
      listers.delete(c.id);
      clients.delete(c.id);
      c.playerId = '';
      c.socket.removeAllListeners('message');
      c.socket.close();
    }
    // Never recreate the stats of a deleted account.
    for (const [job, timer] of pending) {
      if (job.delta.playerId !== playerId) continue;
      clearTimeout(timer);
      pending.delete(job);
    }
    botLevels.delete(playerId);
    hub.forget(playerId);
    witness.forget(playerId);
    ranked.cancel(playerId, Date.now(), true);
    duels.forget(playerId);
    // Their lines in the menu's chat, and rooms called after them or made for them.
    for (let i = chatHistory.length - 1; i >= 0; i--) if (!chatHistory[i].guest && chatHistory[i].name === username) chatHistory.splice(i, 1);
    for (const room of rooms.values()) {
      if (room.name.startsWith(`${username}'s `)) room.name = room.isPublic ? 'Lobby' : 'Private Match';
      if (room.pair?.includes(playerId)) room.pair = room.pair.map((id) => (id === playerId ? GONE : id));
      if (room.quitter?.name === username) { // whoever they left has nobody to win against any more
        room.quitter = null;
        room.state = 'voting';
      }
    }
    schedulePresence();
    broadcastRoomList();
  });

  // Staff did something about a player (moderation.ts).
  // Suspended: out of the match, counted as leaving, and out of every line. The
  // connection stays: a page that is closed on comes back at once and asks again.
  const tellSuspended = (c: ClientRecord, now: number): boolean => {
    const stop = suspended(c.playerId, now);
    if (stop) sendRaw(c.socket, { type: 'join-failed', reason: 'suspended', until: stop.until, why: stop.reason });
    return stop !== null;
  };
  onStaffAction((playerId, { kind, name, old }) => {
    const now = Date.now();
    const theirs = [...clients.values()].filter((c) => c.playerId === playerId);
    if (kind === 'name') {
      for (const c of theirs) {
        c.name = name;
        const room = c.roomId ? rooms.get(c.roomId) : undefined;
        if (room && name === NO_NAME) assignGuestName(room, c);
        if (c.card) c.card = { ...c.card, name: c.name };
        bumpMeta(c);
      }
      for (const m of chatHistory) if (m.name === old && !m.guest) m.name = name;
      for (const room of rooms.values()) if (room.name.startsWith(`${old}'s `)) room.name = `${name}${room.name.slice(old.length)}`;
      broadcastRoomList();
    }
    if ((kind === 'mute' && muted(playerId, now)) || (kind === 'suspend' && suspended(playerId, now))) {
      for (let i = chatHistory.length - 1; i >= 0; i--) if (chatHistory[i].name === name) chatHistory.splice(i, 1); // not for whoever opens the menu next
    }
    if (kind === 'suspend' && suspended(playerId, now)) {
      ranked.cancel(playerId, now, true);
      duels.forget(playerId);
      for (const c of theirs) {
        if (c.roomId || c.hub) tellSuspended(c, now);
        hub.remove(c);
        leaveRoom(c);
        if (c.disconnectedAt > 0) clients.delete(c.id); // a slot held for a comeback
      }
    }
    schedulePresence();
  });

  // ── Connection ────────────────────────────────────────────────────────
  wss.on('connection', (socket: WebSocket, req?: UpgradeReq) => {
    const id = genId();
    const now = Date.now();
    // The progression identity (the logged-in account behind the httpOnly
    // `igsession` cookie) rides the WS upgrade on the same origin — we use it to
    // ownership-check cosmetic equips. Guests resolve to '' (defaults only).
    const { id: playerId, session } = ownerFromCookieHeader(req?.headers?.cookie);
    // The display name is SERVER-AUTHORITATIVE — never taken from the client.
    // A logged-in player gets their account username (moderated at registration,
    // see server/profanity.ts); a guest starts as "Guest" and is renumbered to a
    // per-room "Guest N" on join (assignGuestName). This is the only name other
    // players ever see, so a modified client can't inject a slur via `name`.
    const account = playerId ? findUserById(playerId) : undefined;
    const record = newRecord(id, socket, playerId, netIdFrom(req), account, now);
    record.portal = isPortalOrigin(req?.headers.origin);
    record.session = session;
    // A guest picks a name without reserving it: whoever registers it since has it.
    if (account?.isGuest && nameTaken(account.username.toLowerCase())) record.name = NO_NAME;
    if (playerId) record.botLevel = botLevels.get(playerId) ?? startLevel(getStats(playerId));
    // Start from the account's persisted equipment (guests: stock defaults) so
    // even a client that never sends `loadout` is shown correctly.
    if (playerId) {
      try {
        const eq = resolveEquipped(playerId);
        applyLooks(record, eq.looks, eq.strangeUids);
      } catch (err) {
        console.error('[instagib] resolveEquipped failed', err);
      }
    }
    clients.set(id, record);
    sendRaw(socket, { type: 'welcome', clientId: id, serverTime: now, resumeToken: record.resumeToken, build: CLIENT_BUILD ?? undefined, ...(!openFor(record.portal) && { noHall: true }) });
    letters.arrived(record);
    schedulePresence(); // a new socket bumps the online count for everyone in the menu

    socket.on('message', (raw, isBinary) => {
      const ts = Date.now();
      // Inbound flood guard (#2). Messages read before the overdue tick fires
      // are the first sign of a stall, so check here as well as on the tick.
      if (lastTickAt > 0 && ts - lastTickAt > LOOP_STALL_MS) noteStall(ts);
      const verdict = flood.admit(record.flood, ts);
      if (verdict !== 'ok') {
        if (verdict === 'close') {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }
        return;
      }
      let msg: ClientMessage;
      if (isBinary) {
        // The only binary frame a client sends is the hot 64Hz position update;
        // it crosses the transport seam (see decodeUnreliable above).
        const decoded = decodeUnreliable(raw);
        if (!decoded) return;
        msg = decoded;
      } else {
        try {
          const parsed: unknown = JSON.parse(raw.toString());
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof (parsed as { type?: unknown }).type !== 'string') return;
          msg = parsed as ClientMessage;
        } catch {
          return;
        }
      }
      if (record.signedOut && (!playing(record) || PLAYS_ONLINE.has(msg.type))) return cutLine(record);
      // Counted there, and answered.
      const live = (HubTrades.takes(msg.type) && hub.trades.has(record.id)) || (HubBattles.takes(msg.type) && hub.battles.onTerms(record.id))
        || (CasinoFloor.takes(msg.type) && hub.corner.sits(record.id));
      if (!['pos', 'ping', 'shoot'].includes(msg.type) && !live && !controlHits.allow(record.id, ts)) return;
      record.lastSeen = ts;
      if (PLAYS_ONLINE.has(msg.type) && tellSuspended(record, ts)) {
        if (msg.type === 'ranked-queue') sendRaw(socket, { type: 'ranked-status', state: 'idle' });
        return;
      }
      switch (msg.type) {
        case 'hello':
          // Names are server-authoritative (set on connect from the account, or
          // assigned as "Guest N" on join), so the client's name is ignored.
          record.maps = mapsKnown(msg.maps);
          record.modes = modesKnown(msg.modes);
          record.readsSeats = msg.seats === true;
          record.aim = readAimKind(msg.aim);
          break;

        case 'aim': {
          const kind = readAimKind(msg.kind);
          if (kind === record.aim || (kind !== 'keys' && ts - record.aimAt < AIM_AGAIN_MS)) break;
          record.aim = kind;
          record.aimAt = ts;
          record.aimTime.now(kind, ts);
          bumpMeta(record);
          break;
        }

        case 'stick':
          record.check.set(msg.settings);
          break;

        case 'list':
          listers.add(record.id);
          sendRaw(socket, { type: 'rooms', rooms: publicRoomList() });
          // Opening the menu: seed the live online list + recent chat, then
          // refresh everyone else (this client's inMatch flag just cleared).
          sendRaw(socket, buildPresence());
          if (chatHistory.length > 0) sendRaw(socket, { type: 'chat-history', messages: chatHistory });
          friends.menuOpened(record);
          if (record.playerId) {
            ranked.tell(record.playerId);
            duels.tell(record.playerId);
          }
          schedulePresence();
          break;

        case 'visible':
          // Coming back, the client asks for the `list` again to catch up.
          if (record.hidden === (msg.on === false)) break;
          record.hidden = msg.on === false;
          schedulePresence();
          break;

        case 'chat': {
          // Three contexts share this message: a player IN A ROOM → match chat
          // (everyone in the match, GMod-style); a SPECTATOR → the watched room's
          // match chat (tagged so players can tell it's an observer); a menu
          // client (lister) → the global lobby chat. Identity is server-
          // authoritative; content is sanitized, length-capped, profanity-
          // filtered, and rate-limited for all. In-room/spectating take priority.
          const inRoom = !!record.roomId || !!record.hub;
          const isSpectator = !inRoom && !!record.spectating;
          const inLobby = !inRoom && !isSpectator && listers.has(record.id);
          if (!inRoom && !isSpectator && !inLobby) break;
          const text = sanitizeChat(msg.text);
          if (!text) break;
          const quiet = muted(record.playerId, ts);
          if (quiet) {
            sendRaw(socket, { type: 'chat-rejected', reason: 'muted', until: quiet.until, why: quiet.reason });
            break;
          }
          // Global lobby chat is accounts-only — anonymous broadcast is the abuse
          // vector. Match chat (playing OR spectating) allows everyone (guests
          // show as their room/"Guest N" name).
          if (!inRoom && !isSpectator && record.guest) {
            sendRaw(socket, { type: 'chat-rejected', reason: 'account' });
            break;
          }
          if (ts - record.chatWindowStart >= CHAT_RATE_WINDOW_MS) {
            record.chatWindowStart = ts;
            record.chatCount = 0;
          }
          record.chatCount += 1;
          if (record.chatCount > CHAT_RATE_LIMIT) {
            sendRaw(socket, { type: 'chat-rejected', reason: 'rate' });
            break;
          }
          if (containsProfanity(text)) {
            sendRaw(socket, { type: 'chat-rejected', reason: 'blocked' });
            break;
          }
          const out: ChatBroadcast = {
            type: 'chat',
            id: (chatSeq += 1),
            name: record.name, // server-authoritative (account username or "Guest N")
            font: record.looks.nameFont?.d,
            text,
            ts,
            admin: record.admin,
            verified: record.verified,
            guest: record.guest,
            spectator: isSpectator, // UI shows a "spec" tag on observer lines
          };
          if (inRoom || isSpectator) {
            const room = rooms.get(record.roomId ?? record.spectating ?? '');
            noteLine(record.said, text, ts);
            if (record.hub) {
              record.lastActiveMs = ts;
              hub.around(record, out, true);
            }
            if (room) broadcastRoom(room, out); // sender included (member or spectator) → sees own line
            if (inRoom && room?.state === 'voting' && record.playerId && saysGg(text)) {
              announceFeats(record, earnNow(record.playerId, 'gg').map((a) => a.id));
            }
          } else {
            chatHistory.push(out);
            if (chatHistory.length > CHAT_HISTORY_MAX) chatHistory.shift();
            const payload = JSON.stringify(out);
            for (const lid of listers) {
              const c = clients.get(lid);
              if (c && !c.hidden && c.socket.readyState === c.socket.OPEN) sendPayload(c.socket, payload);
            }
          }
          break;
        }

        case 'create': {
          ranked.elsewhere(record.playerId);
          if (rooms.size >= 256 || !chargeRoomCreate(record, ts)) {
            sendRaw(socket, { type: 'join-failed', reason: 'rate' });
            break;
          }
          const isPublic = msg.isPublic !== false; // default public
          const mode = parseMode(msg.mode);
          const label =
            isPublic ? `${record.name}'s Lobby` : `${record.name}'s Private Match`;
          const room = createRoom({
            name: label,
            mode,
            mapId: typeof msg.mapId === 'string' ? msg.mapId : DEFAULT_ARENA_ID,
            isPublic,
            capacity: clampInt(msg.capacity, 2, DEFAULT_CAPACITY, DEFAULT_CAPACITY),
            hostId: record.id,
            bots: typeof msg.bots === 'boolean' ? msg.bots : null,
          });
          sendRaw(socket, {
            type: 'created',
            roomId: room.id,
            mode: room.mode,
            mapId: room.mapId,
            isPublic: room.isPublic,
          });
          break;
        }

        case 'quickmatch': {
          // `mode: 'any'` (the "Play Now" super-queue) matches ANY mode so a small
          // population concentrates instead of fragmenting three ways; otherwise
          // the SAME mode only. A room JUST created (empty during the matched→join
          // handoff) counts as a target too (#9), so two players quick-matching
          // within ~1s land together instead of in two empties.
          const anyMode = msg.mode === 'any';
          const night = anyMode && record.modes.has('hill') && eventOn('hill') !== undefined; // Hill night: Play is for the hill
          const mode = night ? 'hill' : anyMode ? 'ffa' : parseMode(msg.mode); // 'any' creates FFA if nothing's live
          const open = [...rooms.values()]
            .filter((r) => !sameAccountMember(r, record)) // this account is already in there (another tab)
            .filter((r) => hasMaps(r, record))
            .map((r) => ({
              room: r,
              isPublic: r.isPublic,
              mode: r.mode,
              state: r.state,
              humans: humansIn(r),
              capacity: r.capacity,
              openSlots: r.capacity - humansIn(r), // bots yield
              reserved: r.members.size === 0 && !r.wasEverOccupied && ts - r.emptySince < 8_000, // create→join window
              createdAt: r.createdAt,
            }));
          let target: Room | null = pickQuickRoom(open, anyMode && !night ? 'any' : mode)?.room ?? null;
          // Nobody on a hill: to where people are, its next vote has one. An empty room next door would split them.
          if (!target && mode === 'hill') target = pickQuickRoom(open, 'any')?.room ?? null;
          if (!target) {
            if (rooms.size >= 256 || !chargeRoomCreate(record, ts)) {
              sendRaw(socket, { type: 'join-failed', reason: 'rate' });
              break;
            }
            // A fresh room starts with one player: the small maps. The vote
            // moves on to bigger ones as it fills. `map`: the one shown on Play.
            const pool = mapPoolForMode(mode, 1).filter((m) => record.maps.has(m));
            const shown = msg.first === true ? FIRST_MAP_ID : msg.map;
            const mapId = pool.find((m) => m === shown) ?? pool[Math.floor(Math.random() * pool.length)];
            target = createRoom({
              name: mode === 'duel' ? 'Quick Duel' : mode === 'tdm' ? 'Quick TDM' : mode === 'hill' ? 'Quick Hill' : 'Quick Match',
              mode,
              home: night ? 'ffa' : undefined, // tomorrow it is a room like any other
              mapId,
              isPublic: true,
              capacity: modeCapacity(mode),
              hostId: null,
            });
          }
          ranked.elsewhere(record.playerId);
          sendRaw(socket, { type: 'matched', roomId: target.id, mapId: target.mapId });
          break;
        }

        case 'ranked-queue': {
          // Ranked Duel is account-only — a guest has no persistent rating.
          if (record.guest) {
            sendRaw(socket, { type: 'ranked-status', state: 'idle', reason: 'account' });
            break;
          }
          if (msg.ready !== true && (record.roomId || record.spectating)) break; // an older client can't be asked there
          // Not while already playing a ranked match in another tab.
          if (accountInRankedMatch(record.playerId)) {
            sendRaw(socket, { type: 'ranked-status', state: 'idle', reason: 'in-match' });
            break;
          }
          const theirs = waitsFor(record.playerId);
          if (theirs) sendRaw(socket, { type: 'matched', roomId: theirs.id, mapId: theirs.mapId, ranked: true, struck: [] });
          else ranked.join({ id: record.playerId, conn: record.id, asks: msg.ready === true, maps: record.maps, rating: getRankedRating(record.playerId), aim: readAimKind(msg.aim) }, ts);
          break;
        }

        case 'ranked-cancel': {
          if (ranked.searching(record.playerId)) rankedGaveUp();
          if (ranked.has(record.playerId)) ranked.cancel(record.playerId, ts);
          else sendRaw(socket, { type: 'ranked-status', state: 'idle' });
          break;
        }

        case 'ranked-ready':
          ranked.ready(record.playerId, record.id, record.maps, msg.id, msg.strike);
          break;

        case 'duel-ask':
          if (!record.guest && typeof msg.name === 'string' && msg.name.length <= 40 && !accountInRankedMatch(record.playerId)) duels.ask({ id: record.playerId, conn: record.id }, msg.name, ts);
          break;

        case 'duel-cancel':
          duels.cancel(record.playerId, ts);
          break;

        case 'duel-reply':
          if (!record.guest) duels.reply({ id: record.playerId, conn: record.id }, msg.id, msg.yes === true, ts);
          break;

        case 'ranked-rooms': {
          // Live ranked duels available to spectate (the ladder side-panel).
          const list: {
            id: string;
            mapId: string;
            spectators: number;
            players: { name: string; frags: number }[];
          }[] = [];
          for (const r of rooms.values()) {
            if (!r.isRanked || r.members.size === 0 || r.state !== 'active') continue;
            const players: { name: string; frags: number }[] = [];
            for (const mid of r.members) {
              const c = clients.get(mid);
              if (c) players.push({ name: c.name, frags: c.frags });
            }
            list.push({ id: r.id, mapId: r.mapId, spectators: r.spectators.size, players });
          }
          sendRaw(socket, { type: 'ranked-rooms', rooms: list });
          break;
        }

        case 'join': {
          ranked.elsewhere(record.playerId);
          const room = findRoom(msg.roomId);
          if (!room) {
            sendRaw(socket, { type: 'join-failed', reason: 'gone' });
            break;
          }
          if (keptOut(record, room)) break;
          if (handleSameAccount(record, room)) break; // reclaimed own slot, or 'duplicate'
          if (isFull(room, record) || !hasMaps(room, record)) {
            sendRaw(socket, { type: 'join-failed', reason: 'full' });
            break;
          }
          joinRoom(record, room);
          break;
        }

        case 'spectate': {
          // Watch a live match read-only. No capacity check — full matches are
          // exactly what you can't join but should be able to watch. Spectators
          // never enter members, so they're excluded from snapshots, shots,
          // teams, and votes; they only receive the room's broadcasts + state.
          const room = findRoom(msg.roomId);
          if (!room || !hasMaps(room, record)) {
            sendRaw(socket, { type: 'spectate-failed', reason: 'gone' });
            break;
          }
          ranked.elsewhere(record.playerId);
          leaveRoom(record); // can't be a player and a spectator at once
          leaveSpectate(record); // single-spectate invariant
          // If THIS connection was the room's last member, leaveRoom just emptied
          // it (and released any other spectators) — there's nothing live to
          // watch, so refuse rather than freeze on a 0-member room until reap.
          if (room.members.size === 0) {
            sendRaw(socket, { type: 'spectate-failed', reason: 'gone' });
            break;
          }
          listers.delete(record.id);
          record.spectating = room.id;
          room.spectators.add(record.id);
          sendRaw(socket, {
            type: 'spectating',
            roomId: room.id,
            mode: room.mode,
            mapId: room.mapId,
            state: room.state,
            ...matchInfo(room),
          });
          // Ship the current roster immediately so names/cosmetics resolve before
          // the first state frame, and replay an in-progress vote (mirrors join).
          sendRaw(socket, roomMeta(room));
          tellHill(room, record);
          if (room.state === 'voting' && room.vote) {
            sendRaw(socket, {
              type: 'vote-start',
              options: room.vote.options,
              endsAt: room.vote.endsAt,
              durationMs: room.vote.durationMs,
              modes: room.vote.modes,
              by: votesBy(room),
            });
          }
          broadcastRoomList(); // spectator count changed
          schedulePresence();
          break;
        }

        case 'resume': {
          // A reconnecting client presents its previous resume token to reclaim
          // its in-match slot + score. On miss/expiry, fall back to a fresh join.
          const token = typeof msg.token === 'string' ? msg.token : '';
          let old: ClientRecord | null = null;
          if (token) {
            for (const c of clients.values()) {
              if (c !== record && (c.disconnectedAt > 0 || c.roomId) && c.resumeToken === token) {
                old = c;
                break;
              }
            }
          }
          // Their old line can still look open here (they changed networks, say). Only that
          // very client has its token, so it is the same one, and the old line is dead.
          const open = old?.disconnectedAt === 0;
          if (old && (open || Date.now() - old.disconnectedAt <= RESUME_GRACE_MS) && resumeMatch(record, old)) {
            if (open) {
              old.disconnectedAt = Date.now();
              old.socket.removeAllListeners('message');
              old.socket.terminate();
            }
            break;
          }
          // No resumable slot → behave like a normal join (or fail).
          const room = findRoom(msg.roomId);
          if (!room) {
            sendRaw(socket, { type: 'join-failed', reason: 'gone' });
            break;
          }
          if (keptOut(record, room)) break;
          if (handleSameAccount(record, room)) break; // reclaimed own slot, or 'duplicate'
          if (isFull(room, record) || !hasMaps(room, record)) {
            sendRaw(socket, { type: 'join-failed', reason: 'full' });
            break;
          }
          joinRoom(record, room);
          break;
        }

        // The Plaza (hub.ts). A search for a match goes on meanwhile.
        case 'hub-enter':
          leaveRoom(record);
          leaveSpectate(record);
          listers.delete(record.id);
          hub.enter(record, msg.with, ts);
          break;

        case 'leave':
          leaveRoom(record);
          leaveSpectate(record); // also covers a spectator stopping watching
          broadcastRoomList(); // refresh players/spectator counts in the lobby
          break;

        case 'vote': {
          if (!record.roomId) break;
          const room = rooms.get(record.roomId);
          if (!room || room.state !== 'voting' || !room.vote) break;
          if (typeof msg.mapId === 'string' && room.vote.options.includes(msg.mapId)) {
            room.vote.votes.set(record.id, msg.mapId);
            broadcastVotes(room);
            if (everyoneVoted(room)) resolveVote(room);
          }
          break;
        }

        // Economy v3 loadout: the client names the equipped tokens (instance uids,
        // or `def:<id>` for defaults / entitlements); the server checks ownership
        // and resolves the Looks itself. Signed out: stock, and the free robots and colors.
        case 'loadout': {
          const tokens = Array.isArray(msg.uids) ? (msg.uids as unknown[]).filter((u): u is string => typeof u === 'string') : [];
          if (!record.playerId) {
            queueLoadout(record, () => guestLoadout(tokens.slice(0, 32)));
            break;
          }
          const pid = record.playerId;
          queueLoadout(record, () => resolveTokens(pid, tokens.slice(0, 32)));
          break;
        }

        // Pre-v3 per-slot cosmetic messages: the payload is ignored (ownership is
        // instance-based now) — re-read the account's persisted equipment instead.
        case 'hat':
        case 'unusual':
        case 'emote':
        case 'nameColor':
        case 'spawnEffect':
        case 'killEffect':
        case 'title':
        case 'railColor':
        case 'railgunFinish': {
          if (!record.playerId) break;
          const pid = record.playerId;
          queueLoadout(record, () => resolveEquipped(pid));
          break;
        }

        case 'taunt': {
          // Plays the equipped emote for everyone in the room. Alive players only,
          // 3 s cooldown; the payload carries the emote Look (incl. an unusual effect).
          if ((!record.roomId && !record.hub) || record.disconnectedAt > 0) break;
          const room = record.roomId ? rooms.get(record.roomId) : undefined;
          if (!record.hub && (!room || !room.members.has(record.id) || room.state !== 'active')) break;
          if (record.respawnAt > ts) break; // dead / in the killcam
          if (ts - record.lastTauntMs < TAUNT_COOLDOWN_MS) break;
          record.lastTauntMs = ts;
          tauntBegins(record, ts);
          const taunt = { type: 'taunt', id: record.id, look: record.looks.emote ?? { d: 'emote.cheer' } };
          if (room) broadcastRoom(room, taunt);
          else hub.around(record, taunt, true);
          break;
        }

        case 'crosshair': {
          // Crosshair as an opaque share-code string (the client encodes/decodes
          // it). Not an unlockable, so no ownership check — just length-cap it.
          // Echoed via meta so a spectator can render the watched player's reticle.
          const next = typeof msg.code === 'string' ? msg.code.slice(0, 200) : '';
          if (next !== record.crosshair) { record.crosshair = next; bumpMeta(record); }
          break;
        }

        case 'card':
          record.card = record.playerId
            ? cardFor(
                record.playerId,
                { name: record.name, admin: record.admin, verified: record.verified, title: resolveTitleText(record.playerId, record.title), level: levelFor(record.playerId) },
                record.looks,
                (msg.card as { stats?: unknown } | null | undefined)?.stats,
              )
            : sanitizeCard(msg.card, record.name, 'card.slate', { admin: false, verified: false, title: '', level: 1 });
          break;

        case 'pos': {
          if (
            (!record.roomId && !record.hub) ||
            record.respawnAt > ts ||
            !Number.isFinite(msg.x) ||
            !Number.isFinite(msg.y) ||
            !Number.isFinite(msg.z) ||
            !Number.isFinite(msg.yaw) ||
            Math.abs(msg.x) > POS_MAX_COORD ||
            Math.abs(msg.y) > POS_MAX_COORD ||
            Math.abs(msg.z) > POS_MAX_COORD ||
            Math.abs(msg.yaw) > POS_MAX_ANGLE
          ) {
            break;
          }
          const movementRoom = record.roomId ? rooms.get(record.roomId) : undefined; // none: the Plaza
          if (!movementRoom && !record.hub) break;
          if (record.hub && hub.corner.sits(record.id)) break; // their body is on the seat until they get up
          const mapId = movementRoom?.mapId ?? HUB_MAP;
          if (record.reseatUntil > ts) {
            if (dist(msg, record.pos) > RESEAT_RADIUS) break; // sent before they heard they were moved
            record.reseatUntil = 0;
          }
          // Alone, any spot inside the arena goes (see `alone`).
          const free = !!movementRoom && alone(movementRoom, record) && !isOutOfBounds(msg, arenaNet(mapId));
          if ((movementRoom ? !free : hub.strict(record)) && !validPlayerMove(mapId, record.pos, msg)) break;
          // Only a well-formed u32 tick opts into the tick timeline (JSON uploads
          // could otherwise carry negative / huge / fractional ticks).
          const hasTick = msg.tick !== undefined;
          const ticked =
            hasTick && Number.isInteger(msg.tick) && (msg.tick as number) >= 0 && (msg.tick as number) <= 0xffffffff;
          if (hasTick && !ticked) break;
          const flags = Number.isInteger(msg.flags) ? (msg.flags as number) & 0xff : 0;
          const yaw = wrapAngle(msg.yaw);
          {
            const tl = record.posTl;
            const prevPosMs = record.lastPosMs;
            // Movement credit (see POS_SILENT_CREDIT_MS): real time since the
            // previous RECEIVED upload, silence capped. The speed clamp below
            // allows at most this much movement time since the last ACCEPTED pos.
            const mono = performance.now();
            if (record.lastPosRxMono > 0) {
              record.posCreditMs += Math.min(mono - record.lastPosRxMono, POS_SILENT_CREDIT_MS);
            }
            record.lastPosRxMono = mono;
            // Elapsed movement time for the clamp. Tick-stamped uploads use the
            // sender's SIM dt, bounded by the credit + POS_DT_SLACK_MS (the old
            // receive-time dt read a flush of several ticks landing ~1ms apart as
            // 100+ m/s and DROPPED legitimate movement); legacy uploads use the credit.
            let clampMs = record.posCreditMs;
            let simMs = ts;
            let hold: PosSample | null = null;
            if (ticked) {
              const tick = msg.tick as number;
              simMs = tick * TICK_MS;
              const lead = simMs - mono;
              if (tl.lastTick >= 0) {
                if (tick <= tl.lastTick) break; // stale/duplicate (a reordered datagram)
                const creep = ((mono - tl.lastMono) / 1000) * POS_LEAD_CREEP_PER_S;
                if (lead > tl.leadBase + creep + POS_LEAD_SLACK_MS) {
                  // Sim clock ahead of real time: drop — unless it persists, which
                  // is a genuine shift (see POS_LEAD_RESEED_REJECTS), not a hack.
                  tl.leadRejects += 1;
                  if (tl.leadRejects < POS_LEAD_RESEED_REJECTS) break;
                  tl.leadBase = lead;
                  tl.leadRejects = 0;
                  // (the re-seed upload's clamp gets the real-time credit only)
                } else {
                  tl.leadRejects = 0;
                  tl.leadBase = Math.max(tl.leadBase, Math.min(lead, tl.leadBase + creep));
                  clampMs = Math.min((tick - tl.lastTick) * TICK_MS, record.posCreditMs + POS_DT_SLACK_MS);
                }
                // The sender skipped uploads because nothing changed (or its sim
                // froze): hold the last pose up to the tick before this one
                // instead of gliding across the gap.
                const last = record.posSamples[record.posSamples.length - 1];
                if ((flags & POS_FLAG_HOLD) !== 0 && tick - tl.lastTick > 1 && last) {
                  hold = { t: simMs - TICK_MS, x: last.x, y: last.y, z: last.z, yaw: last.yaw };
                }
              } else {
                // First tick-stamped upload of this timeline: seed the baseline
                // (the clamp uses the real-time credit).
                tl.leadBase = lead;
                tl.leadRejects = 0;
              }
            }
            // Speed clamp (#3): reject implausible teleports/speedhacks — these
            // positions feed both the snapshot broadcast and lag-comp rewind, so
            // a spoof would poison what every other player sees + shoots.
            // Respawns already assign the new position server-side, so every
            // upload is bounded, including the first and those after a respawn.
            {
              if (prevPosMs === 0) clampMs = Math.max(clampMs, POS_SILENT_CREDIT_MS);
              const { by, near } = moved(mapId, record.pos, msg);
              if (near !== record.pos) record.check.forget(); // through a door, which turns them
              const horiz = Math.hypot(by.x, by.z);
              const vert = Math.abs(by.y);
              const dtSec = Math.max(clampMs, 1) / 1000;
              // Clamp BOTH axes — vertical was previously untrusted, letting a
              // client fly/noclip straight up (moving its hitbox + snapshot).
              if (!free && (horiz / dtSec > MAX_MOVE_SPEED || vert / dtSec > MAX_VERTICAL_SPEED)) {
                break; // drop, keep last good pos (credit keeps accruing)
              }
            }
            record.posCreditMs = 0;
            record.lastPosMs = ts;
            if (ticked) {
              tl.lastTick = msg.tick as number;
              tl.lastArrival = ts;
              tl.lastMono = mono;
              noteLateness(tl, ts, ts - simMs);
            }
            // Count real movement as activity (resets the AFK timer; pings don't).
            // Being carried by the floor (the Plaza) is none.
            if (Math.hypot(msg.x - record.activeX, msg.z - record.activeZ) > AFK_MOVE_M && !(record.hub && carryUnder(mapById(mapId).boxes, msg))) {
              record.lastActiveMs = ts;
              record.activeX = msg.x;
              record.activeZ = msg.z;
            }
            // Legacy uploads: track this sender's arrival cadence ONLY while
            // moving (idle-dedup heartbeats would otherwise inflate the gap).
            // Drives their adaptive resample lag at snapshot time.
            if (!ticked && prevPosMs > 0 && Math.hypot(msg.x - record.pos.x, msg.z - record.pos.z) > 0.1) {
              const gap = ts - prevPosMs;
              if (gap > 0 && gap < 500) {
                record.posGapEma =
                  record.posGapEma === 0 ? gap : record.posGapEma + (gap - record.posGapEma) * 0.1;
                record.posGapJitterEma += (Math.abs(gap - record.posGapEma) - record.posGapJitterEma) * 0.1;
              }
            }
            const from = { ...record.pos };
            record.pos.x = msg.x;
            record.pos.y = msg.y;
            record.pos.z = msg.z;
            if (record.killcam && dist(from, record.pos) > 0.05) record.killcam = null; // back in their robot
            if (ticked && movementRoom) {
              watchPos(record.watch, msg.tick as number, msg.x, msg.y, msg.z);
              announceFeats(record, deedMove(record));
            }
            record.yaw = yaw;
            if (typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)) {
              record.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, msg.pitch));
            }
            if (ticked && movementRoom && record.check.on) {
              const fastest = msg.stick ? crossing(movementRoom, record, ts) : 0;
              record.check.look(msg.tick as number, yaw, record.pitch, msg.stick, fastest, (flags & POS_FLAG_HOLD) !== 0);
              if (record.check.out) {
                sendRaw(record.socket, { type: 'assist', assist: NO_PULL });
                bumpMeta(record);
              }
            }
            // Buffer the sample (sim- or receive-time stamped) so the snapshot
            // tick can resample to a consistent instant (see POS_LAG_MS / TICK_MS).
            if (hold) record.posSamples.push(hold);
            record.posSamples.push({ t: simMs, x: msg.x, y: msg.y, z: msg.z, yaw });
            const sCut = simMs - (ticked ? POS_TICK_SAMPLE_WINDOW_MS : POS_SAMPLE_WINDOW_MS);
            while (record.posSamples.length > 2 && record.posSamples[0].t < sCut) {
              record.posSamples.shift();
            }
            // (Lag-comp history is sampled — from the RESAMPLED pos — on the snapshot tick.)
            if (movementRoom) recoverIfOob(record, movementRoom, ts);
            else hub.moved(record, from, ticked ? (msg.tick as number) : null, ts);
          }
          break;
        }

        case 'ping':
          if (typeof msg.rtt === 'number' && msg.rtt >= 0 && msg.rtt < 2000) {
            record.rttMs = msg.rtt; // client-measured ping, echoed in snapshots
          }
          sendRaw(socket, { type: 'pong', ts: msg.ts, serverTime: Date.now() });
          break;

        case 'shoot':
          if (record.hub) hub.shoot(record, msg, ts);
          else handleShoot(record, msg);
          break;

        default:
          if (!casino.take(record, msg, ts)) hub.take(record, msg, ts);
          break;
      }
    });

    // Browsers answer pings below the page, so a background tab whose timers are
    // throttled still proves it is there. (Liveness used to need a message, and
    // the lobby socket of a hidden tab was dropped and reopened all day.)
    socket.on('pong', (data) => {
      record.lastSeen = Date.now();
      record.rtt.pong(data);
    });
    socket.on('close', () => handleDisconnect(record));
    socket.on('error', () => handleDisconnect(record));
  });

  const tallyVotes = (room: Room): Record<string, number> => {
    const counts: Record<string, number> = {};
    if (!room.vote) return counts;
    for (const opt of room.vote.options) counts[opt] = 0;
    for (const choice of room.vote.votes.values()) {
      counts[choice] = (counts[choice] ?? 0) + 1;
    }
    return counts;
  };
  // Who picked what: ids of members, so never a spectator.
  const votesBy = (room: Room): Record<ClientId, string> => Object.fromEntries(room.vote?.votes ?? []);
  const broadcastVotes = (room: Room) => broadcastRoom(room, { type: 'vote-update', counts: tallyVotes(room), by: votesBy(room) });
  // Everybody who is here to vote has: no need to wait for the clock.
  const everyoneVoted = (room: Room): boolean => {
    if (!room.vote) return false;
    let here = 0;
    for (const id of room.members) {
      const c = clients.get(id);
      if (!c || c.brain || c.disconnectedAt > 0) continue;
      if (!room.vote.votes.has(id)) return false;
      here += 1;
    }
    return here > 0;
  };

  // ── Timers ────────────────────────────────────────────────────────────
  let snapshotDiagLastTick = 0;
  let snapshotDiagStarted = Date.now();
  let snapshotDiagTicks = 0;
  let snapshotDiagTickGapTotal = 0;
  let snapshotDiagTickGapMax = 0;
  let snapshotDiagFrames = 0;
  let snapshotDiagBytes = 0;
  let snapshotDiagBufferedMax = 0;
  let snapshotDiagSkipped = 0;

  // Always-on event-loop health gauge (vs NETCODE_DIAG which is opt-in + log-only).
  // The 64Hz tick is the canary: ANY synchronous stall on the shared event loop —
  // a slow better-sqlite3 query, a GC pause, host CPU steal/throttling on the
  // platform — delays the NEXT tick, and with it every player's pong, which is
  // exactly the "all players' ping spiked at once" symptom. Measuring how late
  // each tick fires surfaces that class of problem regardless of its source.
  // Surfaced via liveCounts() → /api/live so it can be read without a redeploy.
  const TICK_INTERVAL_MS = 1000 / SNAPSHOT_HZ;
  let loopLagEmaMs = 0; // smoothed recent lag (~150ms time constant)
  let loopLagMaxMs = 0; // peak lag over a rolling ≤30s window
  let loopLagMaxResetAt = 0;
  let loopLagWarnAt = 0;

  // Where somebody stands for the others at `now`: `renderPos`.
  const poseAt = (c: ClientRecord, now: number, tickDtMs: number): void => {
    // Resample to a consistent instant (anti-alias). The SAME resampled pos
    // is what the snapshot sends AND what the lag-comp history records, so a
    // viewer's render and the server's rewind agree exactly. Falls back to
    // the raw latest pos until a sample buffer exists (just-joined / respawn).
    // PER-PLAYER lag: buffer a bursty sender enough to stay interpolating
    // (smooth) instead of holding-then-jumping; clean senders get the floor.
    let sp: PosSample | null;
    if (c.posTl.lastTick >= 0) {
      // Tick-stamped sender: play their own sim timeline back at a bounded-
      // rate playout offset (see TICK_MS / playoutSimTime).
      sp = sampleAtTick(c.posSamples, playoutSimTime(c.posTl, now, tickDtMs), extrapScratch);
    } else {
      const lag = Math.max(
        POS_LAG_MS,
        Math.min(POS_LAG_MAX_MS, c.posGapEma + POS_LAG_JITTER_K * c.posGapJitterEma),
      );
      sp = sampleAt(c.posSamples, now - lag);
    }
    if (sp) {
      c.renderPos.x = sp.x; c.renderPos.y = sp.y; c.renderPos.z = sp.z; c.renderPos.yaw = sp.yaw;
    } else {
      c.renderPos.x = c.pos.x; c.renderPos.y = c.pos.y; c.renderPos.z = c.pos.z; c.renderPos.yaw = c.yaw;
    }
  };

  const snapshotTimer = setInterval(guardTimer('snapshot', () => {
    const now = Date.now();
    const tickDtMs = lastTickAt > 0 ? Math.min(100, now - lastTickAt) : TICK_INTERVAL_MS;
    if (lastTickAt > 0) {
      const lag = Math.max(0, now - lastTickAt - TICK_INTERVAL_MS);
      loopLagEmaMs += (lag - loopLagEmaMs) * 0.1;
      if (now - loopLagMaxResetAt > 30_000) {
        loopLagMaxMs = 0;
        loopLagMaxResetAt = now;
      }
      if (lag > loopLagMaxMs) loopLagMaxMs = lag;
      if (lag > LOOP_STALL_MS) noteStall(now);
      if (lag >= 50 && now - loopLagWarnAt > 2_000) {
        loopLagWarnAt = now;
        count('tech.slow', 1, now);
        console.warn(
          `[loop-lag] tick fired ${Math.round(lag)}ms late (event loop stalled) — clients:${clients.size} rooms:${rooms.size}`,
        );
      }
    }
    lastTickAt = now;
    bots.step(now, tickDtMs, loopLagEmaMs);
    if (NETCODE_DIAG) {
      if (snapshotDiagLastTick > 0) {
        const gap = now - snapshotDiagLastTick;
        snapshotDiagTickGapTotal += gap;
        snapshotDiagTickGapMax = Math.max(snapshotDiagTickGapMax, gap);
      }
      snapshotDiagLastTick = now;
      snapshotDiagTicks += 1;
    }
    for (const room of rooms.values()) {
      if (room.members.size === 0) continue;
      // Record each member's pose into the lag-comp history AT SNAPSHOT TIME (not
      // at pos-receive time). Clients interpolate remotes by snapshot timestamp,
      // so stamping history on the same timeline makes a rewind reconstruct the
      // exact position the shooter saw — hits land where you aimed regardless of
      // the target's ping (a high-ping target is no longer harder to hit).
      for (const id of room.members) {
        const c = clients.get(id);
        if (!c || c.disconnectedAt > 0) continue;
        if (c.respawnCheckAt > 0 && now >= c.respawnCheckAt) recheckSpawn(c, room);
        holdShield(c, now, tickDtMs);
        poseAt(c, now, tickDtMs);
        // Snap the outgoing position to the wire grid BEFORE recording history.
        // The browser decodes these exact values, so lag-comp rewinds to the
        // same pose the shooter rendered (render == rewind stays intact).
        c.renderPos.x = quantizeStateCoord(c.renderPos.x);
        c.renderPos.y = quantizeStateCoord(c.renderPos.y);
        c.renderPos.z = quantizeStateCoord(c.renderPos.z);
        c.history.push({ t: now, x: c.renderPos.x, y: c.renderPos.y, z: c.renderPos.z });
        const cutoff = now - HISTORY_MS;
        while (c.history.length > 2 && c.history[0].t < cutoff) c.history.shift();
      }
      holdHill(room, now, tickDtMs); // before the snapshot: a point is in the one of its own tick
      // Encode the snapshot ONCE as a binary frame and fan it out (vs JSON per
      // tick). ~3× smaller and no JSON.parse on the client's hot path. Clients from
      // before the smaller frame get the old one.
      const snap = roomSnapshot(room, now);
      const frames: { [kind in 'seats' | 'ids']?: Uint8Array } = {};
      const frameFor = (c: ClientRecord): Uint8Array => {
        const kind = c.readsSeats ? 'seats' : 'ids';
        const made = frames[kind];
        if (made) return made;
        const buf = (c.readsSeats ? encodeStateSeats : encodeState)(snap.t, snap.players as unknown as BinStatePlayer[], snap.resumeAt ?? 0);
        if (NETCODE_DIAG) {
          snapshotDiagFrames += 1;
          snapshotDiagBytes += buf.byteLength;
        }
        return (frames[kind] = buf);
      };
      for (const id of room.members) {
        const c = clients.get(id);
        if (c && !c.brain) sendUnreliable(c, frameFor(c));
      }
      // Spectators get the same state frames (they observe but don't appear in
      // the snapshot, since they're not in members).
      for (const id of room.spectators) {
        const c = clients.get(id);
        if (c) sendUnreliable(c, frameFor(c));
      }
    }
    if (NETCODE_DIAG && now - snapshotDiagStarted >= NETCODE_DIAG_INTERVAL_MS) {
      console.log('[netcode-diag]', JSON.stringify({
        elapsedMs: now - snapshotDiagStarted,
        rooms: rooms.size,
        clients: clients.size,
        tickHz: Number((snapshotDiagTicks * 1000 / (now - snapshotDiagStarted)).toFixed(1)),
        tickGapMeanMs: Number((snapshotDiagTickGapTotal / Math.max(1, snapshotDiagTicks - 1)).toFixed(1)),
        tickGapMaxMs: snapshotDiagTickGapMax,
        frameBytesMean: Math.round(snapshotDiagBytes / Math.max(1, snapshotDiagFrames)),
        socketBufferedMax: snapshotDiagBufferedMax,
        snapshotsSkipped: snapshotDiagSkipped,
      }));
      snapshotDiagStarted = now;
      snapshotDiagTicks = 0;
      snapshotDiagTickGapTotal = 0;
      snapshotDiagTickGapMax = 0;
      snapshotDiagFrames = 0;
      snapshotDiagBytes = 0;
      snapshotDiagBufferedMax = 0;
      snapshotDiagSkipped = 0;
    }
  }), 1000 / SNAPSHOT_HZ);

  const voteTimer = setInterval(guardTimer('vote', () => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.state === 'voting' && room.vote && now >= room.vote.endsAt) resolveVote(room);
      else if (room.members.size > 0) refereeMatch(room, now);
    }
  }), 250);

  const rankedTimer = setInterval(guardTimer('ranked', () => {
    const now = Date.now();
    callOffNoShows(now);
    ranked.tick(now);
    duels.tick(now);
  }), 500);

  const botTimer = setInterval(guardTimer('bots', () => bots.tend(Date.now())), 500);

  // Ping every socket: players every 2 s (their round trip caps lag comp), the
  // lobby every 6 s (well inside the silence limit).
  let pingRound = 0;
  const pingTimer = setInterval(() => {
    pingRound += 1;
    for (const c of clients.values()) {
      if (!c.brain && c.disconnectedAt === 0 && (c.roomId || pingRound % 3 === 0)) c.rtt.ping(c.socket);
    }
  }, 2_000);

  const sweepTimer = setInterval(guardTimer('sweep', () => {
    const now = Date.now();
    // Drop stale clients (socket dead) and AFK players (alive socket but no real
    // input in a while — pings alone keep `lastSeen` fresh but not `lastActiveMs`,
    // so an idle client used to hold a slot, e.g. blocking a 2-cap duel room).
    for (const [id, c] of clients) {
      if (c.brain) continue; // bots.ts sees to its own
      // Dropped-but-held for a possible resume: reap once the grace expires
      // (skip the stale/AFK paths — its socket is already gone).
      if (c.disconnectedAt > 0) {
        if (now - c.disconnectedAt > RESUME_GRACE_MS) {
          leaveRoom(c);
          leaveSpectate(c);
          listers.delete(id);
          clients.delete(id);
        }
        continue;
      }
      // Over, and their match too; or ended by another process (scripts/set-password.ts).
      if ((c.signedOut && !playing(c)) || (c.hub && c.session && !sessionLives(c.session))) {
        cutLine(c);
        continue;
      }
      const stale = now - c.lastSeen > STALE_CLIENT_TIMEOUT_MS;
      const afk = c.roomId != null && now - c.lastActiveMs > AFK_TIMEOUT_MS;
      if (stale) { // a dead line is a dropped one: a player has as long to come back as any other
        handleDisconnect(c, c.lastSeen);
        c.socket.terminate();
      } else if (afk) {
        try {
          sendRaw(c.socket, { type: 'error', message: 'Kicked for inactivity' });
          c.socket.close();
        } catch {
          // ignore
        }
        leaveRoom(c);
        leaveSpectate(c);
        listers.delete(id);
        clients.delete(id);
      }
    }
    // Reap rooms that have been empty past the grace window. A room that has
    // never been joined (a private invite waiting for its first player) gets a
    // much longer grace so sharing a code over chat doesn't race a 30s reap (#16).
    for (const [rid, room] of rooms) {
      if (room.members.size !== 0 || room.emptySince <= 0) continue;
      // Long grace ONLY for never-occupied PRIVATE invite rooms (a shared code
      // waiting for a slow join). Public/quickmatch rooms that nobody joined are
      // phantoms — reap them on the short window so spam can't pile them up.
      const grace =
        !room.wasEverOccupied && !room.isPublic ? FRESH_ROOM_GRACE_MS : EMPTY_ROOM_GRACE_MS;
      if (now - room.emptySince > grace) {
        if (room.spectators.size > 0) endSpectators(room); // release stragglers before delete
        rooms.delete(rid);
      }
    }
    // Catch-all so the menu's online list reflects in-match joins/leaves and any
    // reaped sockets even on paths that don't call schedulePresence() directly.
    broadcastPresence();
  }), 5000);

  snapshotTimer.unref?.();
  voteTimer.unref?.();
  rankedTimer.unref?.();
  sweepTimer.unref?.();
  pingTimer.unref?.();
  botTimer.unref?.();

  // A live match with people in it: the disk can wait (see write-buffer.ts).
  startWriteBuffer(() => {
    for (const r of rooms.values()) if (r.state === 'active' && r.members.size > 1) return true;
    return false;
  });

  // The process is about to stop (see shutdown.ts). Everyone keeps what they
  // played so far; whoever was ahead wins if the match was far enough along, and
  // no rating moves. The rooms open again in the next process.
  const close = () => {
    for (const t of [snapshotTimer, voteTimer, rankedTimer, botTimer, pingTimer, sweepTimer]) clearInterval(t);
    void letGoOfWal(); // shutdown.ts waits for it
    hub.close(); // trades end, and nothing has changed hands
    const now = Date.now();
    const batch: Settlement[] = [];
    const saved: SavedRoom[] = [];
    for (const room of rooms.values()) {
      if (humansIn(room) === 0 && room.wasEverOccupied) continue;
      if (room.isRanked && room.state !== 'active') continue; // it has its result
      if (room.state === 'active') {
        const ahead = clearLeader(sidesOf(room), Math.ceil(room.match.limit * FORFEIT_WIN_MIN_FRAC));
        for (const id of room.members) {
          const c = clients.get(id);
          if (c) settleClient(c, room, didWin(c, ahead, room.teams, now), true, now, batch);
        }
      }
      const { id, name, mode, home, mapId, isPublic, capacity, isRanked, pair, worth } = room;
      saved.push({ id, name, mode, home, mapId, isPublic, capacity, isRanked, ...(pair && { pair }), ...(worth && { worth }), bots: room.bots.asked });
    }
    attempt(batch, () => saveRooms(saved, now));
    for (const [job, timer] of pending) {
      clearTimeout(timer);
      pending.delete(job);
      attempt([job], undefined, 0, true);
    }
    casino.stop(); // after the matches: it may have to wait
    for (const c of clients.values()) if (!c.brain) c.socket.removeAllListeners('message'); // it is over
  };

  // Live counts for the lobby/landing "N playing now" social-proof readout.
  return {
    close,
    corner: hub.corner, // for the games there: who sits where, and what happened
    battles: hub.battles,
    casino,
    // For the staff page: who is on, by name, unless they chose to appear offline.
    whoIsHere() {
      const byWho = new Map<string, Here>();
      const hidden = new Set<string>();
      for (const c of clients.values()) {
        if (c.hidden || c.disconnectedAt > 0 || c.brain) continue;
        if (!c.guest && appearsOffline(c.playerId)) {
          hidden.add(c.playerId);
          continue;
        }
        const room = rooms.get(c.roomId ?? c.spectating ?? '');
        const key = c.guest ? c.id : c.playerId;
        const old = byWho.get(key); // two tabs: the one that plays
        if (old && old.at === 'match') continue;
        byWho.set(key, {
          id: c.playerId, name: c.name, at: c.roomId ? 'match' : c.spectating ? 'watching' : c.hub ? 'hub' : 'menu',
          mode: room?.mode ?? '', map: room?.mapId ?? '', ranked: !!room?.isRanked, since: Math.min(c.connectedAt, old?.since ?? Infinity),
        });
      }
      return { here: [...byWho.values()].sort((a, b) => a.since - b.since), hidden: hidden.size };
    },
    liveCounts() {
      let online = 0;
      let inMatch = 0;
      for (const c of clients.values()) {
        if (c.hidden || c.disconnectedAt > 0 || c.brain) continue;
        online++;
        if (c.roomId) inMatch++;
      }
      let activeRooms = 0;
      for (const r of rooms.values()) if (r.members.size > 0) activeRooms++;
      return {
        online,
        inMatch,
        hub: hub.count,
        rooms: activeRooms,
        bots: bots.count,
        loopLagMs: Math.round(loopLagEmaMs), // smoothed event-loop lag
        loopLagMaxMs: Math.round(loopLagMaxMs), // peak lag, rolling ≤30s window
      };
    },
  };
}
