export const TICK_HZ = 64;
export const TICK_DT = 1 / TICK_HZ;

export const PLAYER_RADIUS = 0.4;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.6;

// Quake III / Source-flavored. The accel formula is the Q3 standard:
//   accelSpeed = ACCEL * wishspeed * dt    (capped at addSpeed = wishspeed - current)
// so ACCEL is a per-second rate constant. These are tuned for our 64Hz sim:
//   GROUND_ACCEL 14  — ramps to walk speed in ~5 ticks (≈80ms). Snappy
//                      but you can feel the kickoff.
//   AIR_ACCEL    12  — the per-tick air-accel RATE. In Source the rate term
//                      `accel * wishspeed * dt` uses the player's FULL ground
//                      speed (not the cap), so it always saturates the cap in
//                      one tick → air steering is instant + forgiving (the TF2
//                      feel). `accelerate()` now mirrors that: rate uses full
//                      WALK_SPEED, only the BUDGET below is capped. Anything
//                      ≥~8 saturates; 12 is comfy headroom.
//   AIR_WISHSPEED_CAP 1.6 — THE air-control lever: the per-tick per-axis
//                      "veer budget" (velocity component along wishdir is
//                      capped here, never total speed). 1.0 ≈ TF2 Soldier
//                      (0.10·walk); 1.6 (0.16·walk) is noticeably MORE
//                      steerable than TF2 — what the user asked for. Strafe-
//                      jumping still gains unbounded speed by turning.
//   AIR_CONTROL  2.0 — turns the flight toward the keys without adding speed,
//                      so W + mouse carves the arc. Measured over one hop with
//                      a 90° mouse turn and W held: 74° at run speed, 29° at
//                      16 m/s, 16° at 22 m/s (0.35, before: 10°, 6°, 4°; CPM is
//                      about 4.7). The strafe-jump ceiling is the same at both.
//                      See Player.airControl().
//   STOP_SPEED   3   — matches Q3's 100 ups. Friction transitions
//                      smoothly to a stop instead of sliding forever.
export const WALK_SPEED = 10;
export const GROUND_ACCEL = 14;
export const AIR_ACCEL = 12;
export const AIR_WISHSPEED_CAP = 1.6;
export const AIR_CONTROL = 2.0;
export const FRICTION = 6;
export const STOP_SPEED = 3.0;
export const GRAVITY = 25;
export const JUMP_SPEED = 9;
// Sanity cap so numerical issues / map exploits can't produce runaway
// velocity. Q3 vanilla peaks around 25 m/s with extreme strafe-jumping,
// CPMA can hit 35-40 — 50 gives plenty of headroom.
export const MAX_HORIZONTAL_SPEED = 50;

export const AIR_JUMPS = 1;
export const DASH_SPEED = 22;
export const DASH_DURATION = 0.15;
export const DASH_COOLDOWN = 2.5;
export const WALL_JUMP_NORMAL = 8;
export const WALL_JUMP_UP = 7;
export const WALL_JUMP_GRACE = 0.18;

// Ratz-style "Boost Jump" (right mouse). A damage-free rocket-jump: raycast
// the surface you're aiming at and, if it's within BOOST_RANGE, shove the
// player along that surface's normal. Aim at the floor → launch up; aim at a
// wall → launch off it horizontally; chainable for flying around the map.
//   BOOST_RANGE    4   — must be aiming at a surface within 4m to boost.
//   BOOST_IMPULSE  20  — m/s along the launch dir. ~8m straight up (v²/2g) if
//                        you aim straight down; with forward bias a floor
//                        boost arcs up+forward like a real TF2 rocket jump
//                        (~11m single-RJ is the TF2 reference).
//   BOOST_FORWARD_BIAS 0.5 — blends your look-horizontal into the launch dir,
//                        so a floor boost goes up-AND-forward (distance) like
//                        an at-feet rocket, not a boring straight-up pop. At 0
//                        it's a pure surface-normal repel.
//   BOOST_AIRCTRL_BONUS 0.4 / BOOST_AIRCTRL_TIME 0.4 — for 0.4s after a boost,
//                        the air veer budget gets +0.4 so you can hard-carve
//                        the launch — the Soldier "rocket then steer" window.
//   BOOST_COOLDOWN 0.3 — allows ~3 boosts/sec (fast wall-to-wall chaining)
//                        without letting a click-spam stack impulses to orbit.
export const BOOST_RANGE = 4;
export const BOOST_IMPULSE = 20;
export const BOOST_FORWARD_BIAS = 0.5;
export const BOOST_AIRCTRL_BONUS = 0.4;
export const BOOST_AIRCTRL_TIME = 0.4;
export const BOOST_COOLDOWN = 0.3;

export const RAIL_COOLDOWN = 1.2;
// Longer than a stock hitscan flash so the beam lingers and "reveals
// positions" Quake/ratz-style — the trail is the primary shot indicator.
export const RAIL_BEAM_DURATION = 0.9;
export const RAIL_RANGE = 200;
// Rail trail geometry (Q3 CG_RailTrail: a bright solid core + a colored
// helix spiralling around it). Scaled to our metric world.
export const RAIL_CORE_RADIUS = 0.035; // solid inner beam thickness
export const RAIL_GLOW_RADIUS = 0.11; // soft additive glow around the core
export const RAIL_HELIX_RADIUS = 0.17; // spiral offset from the axis
export const RAIL_HELIX_TURN_LEN = 0.7; // metres of beam per full spiral turn
export const RAIL_CORE_COLOR = 0xd6f4ff; // near-white cyan core
export const RAIL_HELIX_COLOR = 0x37a6ff; // blue spiral

export const MOUSE_SENS = 0.0022;
export const PITCH_LIMIT = Math.PI / 2 - 0.01;
export const FOV_DEG = 90;

// Bots
export const NUM_BOTS = 4;
export const BOT_RADIUS = 0.45;
export const BOT_HEIGHT = 1.8;
export const BOT_EYE_FRAC = 0.85; // bot "eye" height as a fraction of BOT_HEIGHT
// A hit above this share of the body's height is a headshot: 1.40 m of 1.8, just
// under every robot's head. The one number for the server, bots and training.
export const HEADSHOT_FRAC = 0.78;
export const BOT_HEADSHOT_THRESHOLD = HEADSHOT_FRAC;
// The one box shots are tested against: players, bots and practice targets, whatever
// robot they are. Never read from a model. (Bots walk with BOT_RADIUS.)
export const HIT_RADIUS = PLAYER_RADIUS;
export const HIT_HEIGHT = PLAYER_HEIGHT;
export const BOT_RESPAWN_DELAY = 1.5;

// Bot AI. Per-difficulty knobs that scale how dangerous — and how human — a
// bot feels (bot-brain.ts). Bots only know what they perceive: they see inside
// a view cone with line of sight, hear gunfire and nearby footsteps, remember
// lost enemies for a while, and — with `tactics` — know the map: power
// positions, where an enemy will respawn, pre-aiming the angle they expect you
// from. Their crosshair is a smoothed angle chasing a *perceived* target that
// trails the truth by `trackLag` (minus what they `lead`), so hits come out of
// how well they actually track you — strafing beats a weak bot, not dice.
//   sightRange  — how far they can spot + engage a target (m)
//   fov         — half-angle of the view cone they notice things in (rad)
//   nearSense   — within this range you're noticed from any direction (m)
//   reaction    — first sighting → starting to aim (s, ±25%)
//   hearing     — gunfire is heard within this radius (m)
//   memory      — how long a lost enemy stays "known" and hunted (s)
//   aimTime     — crosshair smoothing time (s); lower = snappier flicks
//   aimSpeed    — max crosshair speed (rad/s)
//   trackLag    — perception lag on a moving target (s): trails by ≈ v·lag
//   lead        — 0..1 share of that lag they compensate for by leading
//   aimNoise    — steady crosshair wobble, 1σ (rad); more while moving/airborne
//   flickErr    — fraction of a flick's angle they over/undershoot, then correct
//   fireTol     — slack around the target they accept before clicking (m)
//   clickDelay  — on-target → trigger pull (s, min/max)
//   patience    — how long they wait for a clean shot before firing anyway (s)
//   fireCooldown— seconds between a bot's shots (>= RAIL_COOLDOWN 1.2)
//   moveSpeed   — travel speed (m/s)
//   strafeSpeed — speed while fighting (m/s)
//   juke        — seconds between strafe reversals (min/max)
//   tactics     — 0..1 map knowledge: power positions, spawn reads, pre-aim,
//                 taking high ground mid-fight
// Difficulty is ONE number: -1 rookie, 0 easy, 0.5 medium, 1 hard, anything in
// between blended (botSkillAt). The names are stops on that scale.
export type BotDifficulty = 'rookie' | 'easy' | 'medium' | 'hard';
export type BotSkill = {
  sightRange: number;
  fov: number;
  nearSense: number;
  reaction: number;
  hearing: number;
  memory: number;
  aimTime: number;
  aimSpeed: number;
  trackLag: number;
  lead: number;
  aimNoise: number;
  flickErr: number;
  fireTol: number;
  clickDelay: readonly [number, number];
  patience: number;
  fireCooldown: number;
  moveSpeed: number;
  strafeSpeed: number;
  juke: readonly [number, number];
  tactics: number;
};
export const BOT_DIFFICULTY: Record<BotDifficulty, BotSkill> = {
  // Rookie: for somebody's first matches. Slow to notice, slow to shoot, easy
  // to track.
  rookie: {
    sightRange: 40, fov: 0.9, nearSense: 3, reaction: 0.8, hearing: 24, memory: 3,
    aimTime: 0.2, aimSpeed: 8, trackLag: 0.4, lead: 0, aimNoise: 0.05, flickErr: 0.28,
    fireTol: 0.5, clickDelay: [0.12, 0.3], patience: 0.5, fireCooldown: 3.2,
    moveSpeed: 5.5, strafeSpeed: 4, juke: [1.8, 3.5], tactics: 0.1,
  },
  // Easy: a real beginner — narrow attention, slow reactions, a tracker that
  // trails anything moving, loose trigger discipline. Wanders the map.
  easy: {
    sightRange: 40, fov: 0.9, nearSense: 3, reaction: 0.55, hearing: 24, memory: 3,
    aimTime: 0.2, aimSpeed: 8, trackLag: 0.3, lead: 0, aimNoise: 0.034, flickErr: 0.28,
    fireTol: 0.5, clickDelay: [0.12, 0.3], patience: 0.5, fireCooldown: 2.2,
    moveSpeed: 6.5, strafeSpeed: 5, juke: [1.2, 2.8], tactics: 0.1,
  },
  // Medium: a decent regular — tracks well, leads a little, hunts sounds,
  // sometimes reads spawns and holds good ground.
  medium: {
    sightRange: 58, fov: 1.1, nearSense: 5, reaction: 0.34, hearing: 42, memory: 6,
    aimTime: 0.14, aimSpeed: 12, trackLag: 0.2, lead: 0.15, aimNoise: 0.019, flickErr: 0.16,
    fireTol: 0.22, clickDelay: [0.06, 0.16], patience: 0.9, fireCooldown: 1.7,
    moveSpeed: 8, strafeSpeed: 6.5, juke: [0.6, 1.6], tactics: 0.5,
  },
  // Hard: a strong player, not an aimbot — quick but human reactions, leads
  // strafes, patient trigger, and plays the map (spawns, power spots, pre-aim).
  // Good movement still beats its tracking.
  hard: {
    sightRange: 76, fov: 1.3, nearSense: 7, reaction: 0.25, hearing: 62, memory: 9,
    aimTime: 0.1, aimSpeed: 16, trackLag: 0.15, lead: 0.3, aimNoise: 0.012, flickErr: 0.1,
    fireTol: 0.1, clickDelay: [0.03, 0.09], patience: 1.3, fireCooldown: 1.4,
    moveSpeed: 9, strafeSpeed: 7.5, juke: [0.35, 1.1], tactics: 0.9,
  },
};
export const DEFAULT_BOT_DIFFICULTY: BotDifficulty = 'easy';
export const BOT_LEVEL: Record<BotDifficulty, number> = { rookie: -1, easy: 0, medium: 0.5, hard: 1 };

// Blend a table of per-difficulty values (numbers, or lists of them) at `level`.
export function atBotLevel<T extends object>(table: Record<BotDifficulty, T>, level: number): T {
  const l = Math.max(-1, Math.min(1, level));
  const [a, b, t] =
    l < 0 ? [table.rookie, table.easy, l + 1] : l <= 0.5 ? [table.easy, table.medium, l * 2] : [table.medium, table.hard, l * 2 - 1];
  if (t === 0) return a;
  if (t === 1) return b;
  const mix = (x: unknown, y: unknown): unknown =>
    Array.isArray(x) ? x.map((v, i) => mix(v, (y as unknown[])[i])) : (x as number) + ((y as number) - (x as number)) * t;
  if (Array.isArray(a)) return mix(a, b) as T;
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, mix(v, (b as Record<string, unknown>)[k])])) as T;
}

// Match config
export const MAX_PLAYERS = 8; // total slots (you + bots) in a match
export const MATCH_FRAG_LIMIT = 25; // FFA: first to this many frags ends the match
export const LOCAL_RESPAWN_INVULN_SEC = 1.5; // grace after you respawn vs bots
export const LOCAL_WARMUP_SEC = 3; // offline pre-match countdown (no fragging yet)

// ── Game modes ─────────────────────────────────────────────────────────────
// Shared client+server. FFA is the original mode; duel + tdm build on the same
// room/snapshot machinery (see server/instagib-game.ts).
export type GameMode = 'ffa' | 'duel' | 'tdm' | 'hill';
export const DEFAULT_GAME_MODE: GameMode = 'ffa';
export const GAME_MODES: ReadonlyArray<{
  id: GameMode;
  label: string;
  blurb: string;
}> = [
  { id: 'ffa', label: 'Free-for-all', blurb: 'Everyone for themselves. First to the kill limit.' },
  { id: 'duel', label: 'Duel (1v1)', blurb: 'One on one. First to the kill limit.' },
  { id: 'tdm', label: 'Team Deathmatch', blurb: 'Red vs Blue. First team to the kill limit.' },
  { id: 'hill', label: 'King of the Hill', blurb: 'Hold the hill alone: a point a second.' },
];
// What came after the first three: a client says it knows them (server/known-maps.ts).
export const LATER_MODES: readonly GameMode[] = ['hill'];

// Duel (casual + ranked share one format): a single continuous 1v1 race to the
// frag limit, five minutes at most and then the next kill wins (server/match-rules.ts).
// Casual ends in the usual end-of-match map vote; ranked ends in an Elo update +
// room dissolve (server/instagib-game.ts). 15 by simulation: the better one of two
// close players wins 85 % in three minutes; 20 would be 89 % in four.
export const DUEL_FRAG_LIMIT = 15;
export const RANKED_DUEL_FRAG_LIMIT = DUEL_FRAG_LIMIT;

// Ranked Elo tiers (purely cosmetic — there is NO rating gate to play ranked).
// Shared client+server so the ladder, the playercard, and the dynamic rank title
// all label a rating the same way. Ordered high→low; the first whose `min` you
// meet is your tier. Base rating is 1000 (see server RANKED_BASE_RATING).
export type RankedTier = { name: string; min: number; color: string };
export const RANKED_TIERS: ReadonlyArray<RankedTier> = [
  { name: 'Grandmaster', min: 2000, color: '#f0abfc' },
  { name: 'Master', min: 1800, color: '#c4b5fd' },
  { name: 'Diamond', min: 1600, color: '#67e8f9' },
  { name: 'Platinum', min: 1400, color: '#5eead4' },
  { name: 'Gold', min: 1200, color: '#fbbf24' },
  { name: 'Silver', min: 1000, color: '#cbd5e1' },
  { name: 'Bronze', min: 0, color: '#d6a06a' },
];
export function rankedTier(rating: number): RankedTier {
  return RANKED_TIERS.find((t) => rating >= t.min) ?? RANKED_TIERS[RANKED_TIERS.length - 1];
}
export function rankedTierName(rating: number): string {
  return rankedTier(rating).name;
}

// TDM: two teams; first team to TDM_FRAG_LIMIT total frags wins.
export const TDM_FRAG_LIMIT = 40;
export const TEAM_COUNT = 2;
export const TEAM_NAMES = ['Red', 'Blue'] as const;
export const TEAM_COLORS = ['#ff5a5a', '#5a9bff'] as const; // index 0 = red, 1 = blue

// Total slot capacity for a room of the given mode.
export function modeCapacity(mode: GameMode): number {
  return mode === 'duel' ? 2 : MAX_PLAYERS;
}

// Screen shake (camera positional jitter, metres). Decays per render frame.
export const SHAKE_FIRE = 0.025; // recoil kick on firing the rail
export const SHAKE_KILL = 0.05; // crisp confirming kick when you land a kill
export const SHAKE_DEATH = 0.12; // big jolt when you die
export const SHAKE_MAX = 0.22;

// Full-screen kill-confirmation flash (edge vignette pulse).
export const KILL_FLASH_DURATION_SEC = 0.4;

// Medals
export const MULTIKILL_WINDOW_SEC = 3.5;

// HUD timing
export const BANNER_DURATION_SEC = 2.4;
export const TOAST_DURATION_SEC = 2.6;
export const TOAST_FADE_SEC = 0.35;
export const KILLFEED_DURATION_SEC = 5.0;
export const MAX_KILLFEED_ENTRIES = 6;
export const MAX_TOASTS = 4;
export const HIT_MARKER_DURATION_SEC = 0.32;
export const HIT_MARKER_KILL_DURATION_SEC = 0.55;
export const KILL_CONFIRM_DURATION_SEC = 1.6;
export const KILLCAM_DURATION_SEC = 2.4;

// Settings defaults (user-tunable)
// Sensitivity uses the Source/CS2 convention so the number is portable: a
// "sensitivity" of N rotates N · M_YAW_DEG degrees of yaw per mouse count.
// Internal radians/count = sens · M_YAW_DEG · π/180. DPI only feeds the cm/360
// readout (feel = sens × m_yaw, DPI-independent).
export const M_YAW_DEG = 0.022;
export const DEFAULT_SENSITIVITY = 2.5;
export const MIN_SENSITIVITY = 0.1;
export const MAX_SENSITIVITY = 10;
export const SENSITIVITY_STEP = 0.01;
export const DEFAULT_DPI = 800;
export const MIN_DPI = 100;
export const MAX_DPI = 36000;
export const DEFAULT_VERT_SCALE = 1.0; // pitch multiplier
export const MIN_VERT_SCALE = 0.3;
export const MAX_VERT_SCALE = 2.0;
export const DEFAULT_RAW_INPUT = true; // pointer-lock unadjustedMovement (no OS accel)
// Per-event glitch guard. Expressed as a MAX ROTATION (degrees) rather than raw
// counts/px so it is sensitivity-independent: a low cm/360 player legitimately
// produces tens of thousands of counts per flick, while a cursor-warp / driver
// spike implies an impossible rotation. Generous (3 full turns) so no human
// flick — even one coalesced into a single event during a frame hitch — is ever
// dropped; only degenerate (NaN/Infinity/warp) deltas are.
export const MAX_LOOK_DELTA_DEG = 1080;
export const DEFAULT_FOV = 90;
export const DEFAULT_VOLUME = 0.7;
export const MIN_FOV = 60;
export const MAX_FOV = 110;

// Zoom (hold a bind to narrow FOV for long-range rail shots). Sensitivity is
// scaled by currentFov/baseFov while zoomed so the feel stays consistent.
export const DEFAULT_ZOOM_FOV = 55;
export const MIN_ZOOM_FOV = 20;
export const MAX_ZOOM_FOV = 85;

// First-person railgun viewmodel. Base position sits the gun low and slightly
// to the right so its side profile reads and the crosshair / centre of the
// screen stays clear; the user offsets are added on top. VIEWMODEL_SCALE keeps
// the (third-person-sized) model from overflowing the view up close.
export const VIEWMODEL_BASE = { x: 0.12, y: -0.31, z: -0.5 } as const;
export const VIEWMODEL_SCALE = 0.8;
export const DEFAULT_VIEWMODEL_OFFSET = { x: 0, y: 0, z: 0 } as const;
export const MIN_VIEWMODEL_OFFSET = -0.5;
export const MAX_VIEWMODEL_OFFSET = 0.5;

// Viewmodel motion (bob / look sway / landing dip / dash lean / two-stage fire
// kick / zoom tuck / idle breathing) — driven by viewmodel-motion.ts and layered
// on top of VIEWMODEL_BASE + the user offset. Positions are camera-local units
// (the gun sits ~0.5 out, so 0.006 ≈ 6 mm on screen); angles are radians. The
// `viewmodelMotion` intensity (0–1, Game.setViewmodelMotion) scales every
// cosmetic term except the fire kick + zoom tuck. Reference feel: Diabotical /
// QC rail — tight, readable, crosshair never touched.
export const DEFAULT_VIEWMODEL_MOTION = 1;
export const VIEWMODEL_MOTION = {
  maxDt: 0.05, // per-frame dt clamp so a hitch can't launch a spring
  // Walk/run bob: figure-8 (x = sin φ, y = −|sin φ|, tiny roll). Amplitude ramps
  // (smoothstep) with ground speed up to WALK_SPEED and fades out airborne;
  // phase advances by distance travelled — one cycle per bobStrideM (1.25 Hz
  // sway / 2.5 Hz footfall at full run) — so cadence follows acceleration.
  bobAmpX: 0.006,
  bobAmpY: 0.005,
  bobRoll: 0.008, // 0.45°
  bobPitch: 0.005, // the muzzle nods with each step…
  bobYaw: 0.006, // …and swings with each stride
  bobStrideM: 8,
  bobInTau: 0.12, // s, envelope fade-in
  bobOutTau: 0.045, // s, envelope fade-out (leaving the ground)
  zoomBobCut: 0.75, // bob amplitude × (1 − cut·zoom)
  // Look sway: the gun trails mouse look (rate-based, so frame-rate independent),
  // clamped, then critically damped (swayOmega ≈ 55 ms response).
  swayRotPerRate: 0.006, // rad of lag per rad/s of turn
  swayRotMax: 0.052, // 3°
  swayPosPerRate: 0.0012, // units per rad/s
  swayPosMax: 0.012, // 12 mm
  swayRollPerRate: 0.003, // roll into the turn
  swayRollMax: 0.026, // 1.5°
  swayOmega: 18,
  zoomSwayCut: 0.5,
  // Landing dip: a velocity impulse (landKick × impact m/s, clamped) into a
  // lightly underdamped spring → ~10 mm dip from a normal jump, ~20 mm max.
  landOmega: 20,
  landZeta: 0.6,
  landKick: 0.045,
  landMinImpact: 2.5, // m/s — soft step-downs don't dip
  landMaxImpact: 18,
  landPitch: 1.2, // gun pitch (rad) per unit of dip (≈ −0.7° at 10 mm)
  landCamPitch: 0.9, // cosmetic camera pitch per unit of dip (≈ 0.5° at 10 mm)…
  landCamMax: 0.026, // …capped at 1.5°; off under reduced effects
  jumpKick: 0.15, // take-off: ~2.5 mm lag-down
  // Strafe lean + dash: roll toward the movement direction; a dash adds an
  // inertia shove (≈ 12 mm) and a roll kick (≈ 2.5°) that spring back.
  leanOmega: 14,
  leanZeta: 0.7,
  leanRoll: 0.021, // 1.2° at full strafe speed
  dashOmega: 16,
  dashZeta: 0.55,
  dashKick: 0.37,
  dashRollKick: 1.35,
  // Carried lower, and pointing a little outward, at a run.
  run: { x: 0.004, y: -0.007, pitch: -0.012, yaw: -0.018, roll: -0.03 },
  // Off the ground: up to 12 mm behind a rise, 7 mm above a fall.
  airPerSpeed: 0.0011,
  airUp: 0.012,
  airDown: 0.003, // falling lifts it toward the crosshair: barely
  airOmega: 9,
  airZeta: 0.8,
  airPitch: 1.6, // rad per unit
  // Boost brace: 1 = pulled in 30 mm. Peak ~70 ms after the push.
  braceOmega: 16,
  braceZeta: 0.6,
  braceReady: 0.35,
  // The jolt of the last part locking home when the rail is ready.
  lockKick: 42,
  lockOmega: 30,
  lockZeta: 0.42,
  // Two-stage fire kick. A: sharp back+up, exponential bleed (t½ ≈ 38 ms).
  // B: velocity impulse into an underdamped spring — rises to its peak ~60 ms
  // later, settles with a small forward overshoot and an alternating-side roll.
  // Peak travel (A + B) ≈ 0.06–0.07 back / 0.15–0.17 rad up — about the old
  // single-stage kick (0.08 / 0.22), just shaped.
  recoilA: { z: 0.06, y: 0.012, pitch: 0.17, decay: 18 },
  recoilB: { z: 0.025, y: 0.005, pitch: 0.05, roll: 0.022, kick: 35, omega: 20, zeta: 0.45 },
  muzzleDecay: 28, // muzzle bloom fade (≈ 100 ms)
  // Zoom tuck: the gun eases down + slightly right + away while zoomed.
  zoomTuck: { x: 0.02, y: -0.05, z: -0.02, pitch: -0.04 },
  zoomTuckRate: 9,
  // Idle breathing: two slow, incommensurate sines (never visibly loops).
  idle: { x: 0.0012, y: 0.0018, roll: 0.0035, pitch: 0.0018, hzA: 0.27, hzB: 0.17 },
} as const;

// Source/CS2 cm-per-360 for a sensitivity + mouse DPI (for the settings readout).
export function cm360(sensitivity: number, dpi: number): number {
  if (sensitivity <= 0 || dpi <= 0) return 0;
  return (360 / (sensitivity * M_YAW_DEG * dpi)) * 2.54;
}

// Rebindable actions. Values are KeyboardEvent.code strings, or 'Mouse0'…'Mouse4'
// (MouseEvent.button) for a mouse button. Fire and boost have a second slot, so a
// trackpad player can add a key and keep the click.
export type KeybindAction =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'dash'
  | 'zoom'
  | 'scoreboard'
  | 'chat'
  | 'taunt'
  | 'inspect'
  | 'view'
  | 'restart'
  | 'fire'
  | 'fireAlt'
  | 'boost'
  | 'boostAlt'
  | 'nextSong';

export const KEYBIND_ACTIONS: ReadonlyArray<{ id: KeybindAction; label: string; alt?: KeybindAction }> = [
  { id: 'fire', label: 'Fire', alt: 'fireAlt' },
  { id: 'boost', label: 'Boost jump', alt: 'boostAlt' },
  { id: 'forward', label: 'Move forward' },
  { id: 'back', label: 'Move back' },
  { id: 'left', label: 'Strafe left' },
  { id: 'right', label: 'Strafe right' },
  { id: 'jump', label: 'Jump' },
  { id: 'dash', label: 'Dash' },
  { id: 'zoom', label: 'Zoom (hold)' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'chat', label: 'Chat' },
  { id: 'taunt', label: 'Taunt (equipped emote)' },
  { id: 'inspect', label: 'Inspect weapon' },
  { id: 'view', label: 'First or third person (Drive-in)' },
  { id: 'restart', label: 'Restart drill (training range)' },
  { id: 'nextSong', label: 'Next song' }, // src/music hears it by itself
];

// Saved binds merged over the defaults. An action missing from the save (one
// added since) gets its default key only if no saved action already uses that
// key — otherwise it starts unbound, instead of silently taking the key away.
export function mergeKeybinds(saved: Partial<Record<KeybindAction, string>> | undefined): Record<KeybindAction, string> {
  const out = { ...DEFAULT_KEYBINDS };
  if (!saved) return out;
  const used = new Set<string>();
  for (const a of Object.keys(DEFAULT_KEYBINDS) as KeybindAction[]) {
    const code = saved[a];
    if (typeof code === 'string') {
      out[a] = code;
      if (code) used.add(code);
    }
  }
  for (const a of Object.keys(DEFAULT_KEYBINDS) as KeybindAction[]) {
    if (typeof saved[a] !== 'string' && DEFAULT_KEYBINDS[a] && used.has(DEFAULT_KEYBINDS[a])) out[a] = '';
  }
  return out;
}

export const DEFAULT_KEYBINDS: Record<KeybindAction, string> = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  dash: 'ShiftLeft',
  zoom: 'KeyC',
  scoreboard: 'Tab',
  chat: 'KeyY',
  taunt: 'KeyG',
  inspect: 'KeyF',
  view: 'KeyV',
  restart: 'KeyR',
  fire: 'Mouse0',
  fireAlt: '',
  boost: 'Mouse2',
  boostAlt: '',
  nextSong: '',
};
