import type { TrainingHud } from './training/hud';
import type { PartingKind } from './parting';
import type { AimKind } from './aim-kind';
import type { Twice } from './events';
import type { GameMode } from './constants';
import type { Loadout } from './items/types';

export type Vec3 = { x: number; y: number; z: number };

export type AABB = { min: Vec3; max: Vec3 };

export type EntityId = string;

export type InputState = {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressed: boolean;
  dash: boolean;
  dashPressed: boolean;
  boost: boolean;
  boostPressed: boolean;
  fire: boolean;
  firePressed: boolean;
  zoom: boolean; // held → narrow FOV
  moveX?: number; // a stick: to the right and forward, at most 1 long. The keys go before it.
  moveY?: number;
  scoreboard: boolean;
  chatPressed: boolean; // edge: the chat key was just pressed (open the composer)
  yawDelta: number;
  pitchDelta: number;
  boostAim?: { yaw: number; pitch: number }; // the view when boost was pressed (default: the current view)
};

export type BotState = {
  id: EntityId;
  name: string;
  pos: Vec3;
  alive: boolean;
  respawnTimer: number;
};

export type Medal =
  | 'first-blood'
  | 'headshot'
  | 'mid-air'
  | 'double-kill'
  | 'multi-kill'
  | 'ultra-kill'
  | 'monster-kill'
  | 'killing-spree'
  | 'rampage'
  | 'dominating'
  | 'unstoppable'
  | 'godlike'
  | 'comeback'
  // Six kills in a chain and up.
  | 'overload'
  | 'meltdown'
  | 'blackout'
  | 'extinction';

export type MedalTier = 'multi' | 'streak' | 'special';

export type PlayerScore = {
  id: EntityId;
  name: string;
  isLocal: boolean;
  frags: number;
  deaths: number;
  bestStreak: number;
  currentStreak: number;
  // Accuracy as a percent (0..100), or null when unknown (e.g. remote players —
  // the server doesn't report their shot counts).
  accuracy: number | null;
  // Team index (0 = red, 1 = blue) in TDM; null in FFA/Duel.
  team?: number | null;
  // Equipped cosmetics, used to render this player on the end-of-match podium.
  // Known for the local player + (online) remotes; absent for offline bots.
  hat?: string;
  emote?: string;
  looks?: Loadout; // everything they wear, when known (the podium dresses from it)
  // Equipped title flair text ('' / undefined = none). Shown under the name on
  // the scoreboard; broadcast for online players, local for the player themself.
  title?: string;
  // Equipped nameplate-colour cosmetic id (e.g. 'name.gold'); tints the scoreboard name.
  nameColor?: string;
  // Their name font id; undefined = the usual one.
  nameFont?: string;
  // Round-trip ping (ms) for online players; undefined for bots / offline.
  ping?: number;
  // Account moderation flags (online only): staff badge + verified blue check.
  admin?: boolean;
  verified?: boolean;
  aim?: AimKind; // what they aim with; undefined: mouse and keys
  bot?: boolean; // run by the server, not a person (online)
};

// Duel HUD: round number + each side's round wins.
export type KillfeedEntry = {
  id: number;
  killer: string;
  killerLocal: boolean;
  victim: string;
  killerFont?: string; // name fonts, when not the usual one
  victimFont?: string;
  weapon: 'rail';
  special: 'mid-air' | 'headshot' | null;
  remaining: number;
  total: number;
};

export type ToastEntry = {
  id: number;
  medal: Medal;
  title: string;
  subtitle?: string;
  tier: MedalTier;
  remaining: number;
  total: number;
};

// One line in the in-game chat log. Identity is server-authoritative; `at` is a
// Date.now() stamp used purely for the idle fade-out when the composer is closed.
export type ChatLine = {
  id: number;
  name: string;
  font?: string; // their name font
  text: string;
  admin: boolean;
  verified: boolean;
  guest: boolean;
  at: number;
};

export type BannerState = {
  id: number;
  tier: MedalTier;
  title: string;
  subtitle?: string;
  remaining: number;
  total: number;
  quiet?: boolean; // only for captions and screen readers: the screen shows it another way
};

export type HitMarker = {
  id: number;
  kind: 'hit' | 'kill' | 'headshot';
  remaining: number;
  total: number;
};

// "Gibbed <victim>" floating text when YOU score a kill.
export type KillConfirm = {
  id: number;
  victimName: string;
  headshot: boolean;
  remaining: number;
  total: number;
  xp?: KillXpPart[]; // what it paid, by reason; absent when nothing says so (an older server)
  twice?: Twice; // and what an event doubles of it
};
// One reason a kill paid XP (kill-xp.ts).
export type KillXpPart = { why: 'kill' | 'streak' | Medal; xp: number };

// Brief full-screen confirmation pulse when YOU score a kill (edge vignette, so
// it never covers the crosshair). Tinted amber for headshots, cyan otherwise.
export type KillFlash = {
  id: number;
  headshot: boolean;
  remaining: number;
  total: number;
};

// Killcam state when YOU are dead. While non-null, the camera is locked
// onto the killer and the player's input is ignored — clears when the
// timer runs out and gameplay resumes from the new spawn.
// A player's "card" shown on kill (Valorant-style kill banner): card graphic +
// level + the player's chosen career stats. Built client-side from the profile.
export type CardPayload = {
  name: string;
  level: number;
  style: string; // card cosmetic id
  stats: { label: string; value: string }[]; // up to 3
  title?: string; // equipped title flair text ('' = none); ownership-checked server-side
  verified?: boolean; // blue verified check (server-set from the account)
  admin?: boolean; // staff badge (server-set from the account)
  aim?: AimKind; // what they aim with in this match
  // The rest of the outfit (card-parts.ts ids), server-checked. Absent = plain.
  border?: string;
  fx?: string;
  emblem?: string;
  font?: string; // name font id
  nameColor?: string; // name colour id
  pins?: string[]; // up to 3 achievement ids
};

// A player as the replays' overlays (ui/replay-cards.tsx) name them.
export type ReplayStar = {
  id: string;
  name: string;
  nameColor?: string; // CSS colour, when they own one
  color: string; // '#rrggbb', what their robot is painted in
  bot: boolean;
  kills: number; // this match
  card: CardPayload;
};

// A small drawing of a player: a canvas (which the server, also reading this file,
// has no word for). ui/player-plate.tsx `Drawn` shows it.
export type Picture = { readonly width: number; readonly height: number };

// Where an overlay is in its life, for its motion: coming in, standing, over a
// running replay, going out.
export type ReplayBeat = 'enter' | 'hold' | 'clip' | 'leave';

export type KillcamState = {
  killerId: string;
  killer: ReplayStar;
  screen: PartingKind; // what they put on yours
  low: boolean; // lowest graphics
  deathPos: Vec3;
  remaining: number;
  total: number;
};

export type NetStatus = 'off' | 'idle' | 'connecting' | 'open' | 'closed' | 'error';

// End-of-match map vote (multiplayer). While non-null the pointer is released
// and the vote overlay is shown; the countdown self-ticks off `endsAtClient`
// (already converted to the local Date.now() clock).
export type MapVoteState = {
  options: string[]; // mapIds on the ballot
  modes?: GameMode[]; // what is played on each; missing: this room's mode
  endsAtClient: number; // Date.now()-domain deadline
  durationMs: number;
  counts: Record<string, number>; // mapId → votes
  myVote: string | null;
  by?: Record<string, string>; // scoreboard id → the map they picked (online)
};

// The end-of-match cinematic (replay-cinematic.ts). While non-null it has the 3D
// picture, and the results/podium/vote overlays wait in React until it clears.
export type PomState = {
  id: number; // one per part: the overlay's entrance animations key off it
  // tail = the last live moments; finale = the match-ending shot; winner = who won;
  // intro, potg, outro = the play of the game: portrait, play, last frame.
  phase: 'tail' | 'finale' | 'winner' | 'intro' | 'potg' | 'outro';
  beat: ReplayBeat;
  // A team won: which, and the final totals [red, blue]. `star` is its best player.
  team: { side: number; scores: [number, number] } | null;
  star: ReplayStar | null; // whose shot, portrait or play it is (null in the tail)
  // Who is hit in this part, in order: the overlay strikes one out per hit. `head`:
  // their picture, once there is one.
  targets: { id: string; head: Picture | null }[];
  // Bumps each time the star scores a kill in the play, so the overlay can flash
  // a hit-marker and strike the next head out. `hitHeadshot` colours it; `hitChain`
  // = how many came in one go (1 = a lone kill), for the kill badge.
  hitId: number;
  hitHeadshot: boolean;
  hitChain: number;
  outside: boolean; // the picture has left the star's eyes: no crosshair
  crosshairCode: string; // the star's own (share-code; '' = draw the viewer's)
  // Their own intro (src/game/intros) has the whole picture: the side their name comes in at,
  // whether it is there yet, and whether it has its own music.
  opening?: { side: 'left' | 'right'; named: boolean; music: boolean };
  remaining: number; // seconds left in this part
  total: number;
};

// Live net diagnostics for the in-match debug overlay (toggle). Read-only — used
// to SEE the cause of jitter in real play (TCP stalls vs clock vs render), which
// localhost can't reproduce.
export type NetDebugStats = {
  rttMs: number; // round-trip ping
  interpDelayMs: number; // current interpolation buffer delay
  snapHz: number; // measured snapshot arrival rate
  snapJitterMs: number; // arrival-interval jitter (high = bursty/TCP stalls)
  extrapPct: number; // % of frames extrapolating (the TCP head-of-line tell)
  bufferMs: number; // headroom: newest snapshot time − renderT (− = underrunning)
  clockDriftMs: number; // clock-offset wander (high = render-clock jitter)
  transport: 'ws' | 'wt'; // reliable WS today; 'wt' once datagrams are wired
  peers: number;
};

export type HudState = {
  frags: number;
  railCooldown: number;
  railCooldownTotal: number; // seconds a shot locks the rail for (shorter in Flick)
  dashCooldown: number;
  airJumpsLeft: number;
  boostReady: boolean; // a boostable surface is in range under the crosshair
  speed: number;
  locked: boolean;
  currentStreak: number;
  bestStreak: number;
  fps: number;
  scores: PlayerScore[];
  killfeed: KillfeedEntry[];
  toasts: ToastEntry[];
  banner: BannerState | null;
  // Current arena id (MAPS id), the server's join/spectate acknowledgement for
  // an online match, and the event id of the latest post-vote map switch
  // (0 = none) — the loading screen + scoreboard key off these.
  mapId: string;
  netJoined: boolean;
  mapSwitchId: number;
  hitMarker: HitMarker | null;
  killConfirm: KillConfirm | null;
  killFlash: KillFlash | null;
  damageFlash: number; // 0..1 red "you were hit" vignette intensity (decays)
  killcam: KillcamState | null;
  taunting: boolean; // the 3rd-person taunt camera is out (centre prints stand down)
  showScoreboard: boolean;
  matchOver: { won: boolean } | null; // non-null freezes the match → results screen
  netStatus: NetStatus;
  netPeers: number;
  practice: boolean; // online + alone: local practice bots are in the arena
  netRttMs: number; // round-trip time to the game server (0 when offline)
  warmupMsLeft: number; // ms left in the match-start "get ready" warmup; 0 when live
  localInvulnMs: number; // remaining server-tracked invuln; 0 when killable
  vote: MapVoteState | null; // non-null → end-of-match map vote in progress
  // Active game mode (offline defaults to 'ffa').
  mode: GameMode;
  localTeam: number | null; // your team index in TDM; null otherwise
  // TDM team frag totals [red, blue]; null outside TDM.
  teamScores: [number, number] | null;
  // Online: the score this match is played to and what is left on its clock
  // (null = not running). Overtime = time is up on a tie, the next kill that
  // breaks it wins. Null offline and in ranked's clockless race.
  match: { limit: number; secondsLeft: number | null; overtime: boolean } | null;
  hill: HillHud | null; // King of the Hill; null in every other mode
  // Training-range live stats; null outside the training range.
  training: TrainingHud | null;
  // Play of the Match cinematic; non-null → replay playing, results deferred.
  pom: PomState | null;
  // In-game chat: the composer's open state + the recent message log.
  chat: { open: boolean; lines: ChatLine[] };
  // Net-debug overlay stats when toggled on (F3); null when hidden.
  netDebug: NetDebugStats | null;
  // Spectator HUD: who you're watching + the roster you can cycle through, and
  // the watched player's crosshair (share-code). null when not spectating.
  spectator: SpectatorHud | null;
  hub: HubHud | null; // the Plaza; null in every match
};

// `facing`: the person within 3 m you are looking at. `bot`: one of ours, who lives there
// (hub/residents.ts); else `id` is the connection's, as in HubPerson.
// `trading`: with a window open; you stand, and the picture shows both of you.
// `seat`: the machine you sit at, by its number in HubPlaces.seats: the mouse is free and its
// window belongs there. `before`: the free one you could sit down at.
// trading: a window has the mouse (a trade, a battle, a car). spot: of the market, before you.
export type HubHud = { third: boolean; trading: boolean; spot: number | null; seat: { n: number; game: string } | null; before: { n: number; game: string } | null; facing: { id: string; name: string; bot: boolean } | null };

// Whose the hill is and how long it stays there.
export type HillHud = {
  id: string; // of the hill
  by: string | null; // on the scoreboard; null: nobody's
  team: number | null; // whose, in a team match
  mine: boolean; // yours, or your team's
  contested: boolean;
  color: string; // of everything about it on this screen; the other half of it while contested
  rival: string;
  secondsLeft: number;
  next: boolean; // the next one shows
  here: boolean; // you stand on it
};

export type SpectatorHud = {
  watchingId: string | null; // the player currently in view (null = none available yet)
  watchingName: string;
  index: number; // 1-based position in `players` (0 when none)
  count: number; // number of watchable players
  players: { id: string; name: string }[]; // ordered switch list
  crosshairCode: string; // watched player's crosshair share-code ('' = default)
};

export type { TrainingHud } from './training/hud';
