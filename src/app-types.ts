// Shared app-level types (settings, profile, progression) — split out of
// InstagibClient.tsx so the Locker, results and menu modules can import them
// without a runtime import cycle.
import type { AnnouncerPackId } from './game/audio';
import type { BotDifficulty, KeybindAction } from './game/constants';
import type { KillEffectStyle } from './game/cosmetics';
import type { RewardExtras, RoadStep } from './game/progression';
import type { ItemInstanceWire, ItemSlot, Loadout } from './game/items/types';
import type { PadSaved } from './pad/settings';
import type { MapChoice } from './game/world/flat-sets';
import type { MusicMode } from './music/signals';
import type { OwnTheme } from './screens/match/theme';
import type { Play } from './settings/play';

export type CrosshairConfig = {
  style: 'cross' | 'cross-dot' | 'dot' | 'circle';
  color: string; // hex
  size: number; // arm length px
  thickness: number; // px
  gap: number; // px from center
  dotSize: number; // px (center dot radius)
  outline: boolean; // outline for contrast
  outlineThickness: number; // outline stroke width px
  outlineColor: string; // hex
};

export type Settings = Partial<Play> & {
  // Economy v3 (docs/economy.md): the equipped item instance per slot (server
  // truth) and the resolved Looks (def + unusual/sheen/pattern attrs) the
  // renderers use. The legacy per-slot id fields below are kept in sync from
  // `looks` during the transition (runtime track).
  looks?: Loadout;
  equippedUids?: Partial<Record<ItemSlot, string>>;
  // The equipped finish INSTANCE (server truth: mint, quality, attrs incl. the
  // Strange kill count). The hub writes it together with looks; the match adds
  // this game's frags to the Strange counter and the inspect card reads it.
  finishItem?: ItemInstanceWire | null;
  sensitivity: number; // Source/CS2-style sens number
  dpi: number; // mouse DPI (feeds cm/360 readout only)
  vertScale: number; // vertical (pitch) sensitivity multiplier
  zoomSens: number; // ADS/zoom sensitivity multiplier (1 = FOV-scaled default)
  rawInput: boolean; // pointer-lock unadjustedMovement
  keybinds: Record<KeybindAction, string>; // action → KeyboardEvent.code
  fov: number;
  zoomFov: number; // FOV while the zoom bind is held
  viewmodelOffset: { x: number; y: number; z: number }; // railgun viewmodel nudge
  hideViewmodel: boolean; // hide the first-person gun
  showHands: boolean; // your robot's hands hold the first-person gun
  viewmodelMotion: number; // 0..1 bob / sway / landing-dip intensity (fire kick always stays)
  volume: number; // master
  sfxVolume: number;
  uiSounds: boolean; // menu clicks / hovers / toggles (still scaled by master × SFX)
  announcerVolume: number;
  announcerEnabled: boolean;
  announcerPack: AnnouncerPackId; // which announcer voice pack
  music: MusicMode; // everywhere, in the menus only, or off: then nothing is downloaded
  musicVolume: number; // × master
  musicShuffle: boolean;
  matchTunes: boolean; // a tune when a match is won or lost, instead of the short sting
  captions: boolean; // a11y: show announcer/medal/match callouts as on-screen text
  showFps: boolean;
  showPing: boolean; // show each player's ping in the Tab scoreboard (online)
  fpsLimit: number; // 0 = VSync (display), >0 = cap to N fps, -1 = uncapped
  resolutionScale: number; // render resolution multiplier (perf ↔ sharpness)
  lowSpec: boolean; // cap high-DPI at 1× + thin particle effects
  plainWater: boolean; // with lowSpec: pools in their cheapest form, for computers without a graphics chip
  gfxAuto?: boolean; // graphics never set by hand: the game picks and adapts them (settings/gfx-auto.ts)
  // Post-processing toggles (Game.setPostFx). Low-spec forces all four off.
  bloom: boolean;
  bloomIntensity: number; // 0..1.5 multiplier on the bloom strength (match + menu backdrop)
  shadows: boolean;
  antialias: boolean; // SMAA
  vignette: boolean;
  uiScale: number; // HUD scale multiplier
  pad?: PadSaved; // a controller; what isn't there or broken is src/pad/settings.ts's business
  killBadge?: 'top' | 'low' | 'off'; // where the kill badges land (unset: top)
  hudTheme?: string; // the colors of everything over a match (screens/match/theme.ts; unset: black)
  hudThemes?: OwnTheme[]; // the player's own ones
  showSpeed?: boolean; // your speed at the bottom left; the training range always shows it
  botsEnabled: boolean;
  multiplayer: boolean;
  serverUrl: string;
  playerName: string;
  mapId: string; // remembered Create-Match map
  difficulty: BotDifficulty;
  soloPlayers?: number; // you + bots, as last started (unset: never started one since easy became the default) // remembered Create-Match / quick-match bot difficulty
  crosshair: CrosshairConfig;
  worldColor: string; // hex tint on arena surfaces ('#ffffff' = neutral)
  worldBrightness: number; // 0..1 full-bright emissive boost on surfaces
  mapStyle?: MapChoice['mapStyle']; // arenas painted (unset) or in flat colors (game/world/flat-sets.ts)
  mapColors?: MapChoice['mapColors']; // which ones
  mapOwn?: MapChoice['mapOwn']; // the player's own four
  mapLight?: MapChoice['mapLight']; // 0..1 how much of the map's light stays on them
  enemyColor: string; // hex highlight applied to enemies when enemyBright is on
  enemyBright: boolean; // make enemies glow bright for visibility (Ratz-style)
  enemyOutline: boolean; // draw an outline around enemies (depth-tested: never through walls)
  enemyOutlineColor: string; // hex outline colour
  enemyOutlineWidth: number; // outline thickness in CSS px (ENEMY_OUTLINE_MIN..MAX)
  outlineOffered?: boolean; // the outline was switched on once for everyone (settings/codec.ts)
  killEffect: KillEffectStyle; // equipped kill-effect cosmetic (the frag explosion)
  railColor: string; // equipped rail-beam color cosmetic
  railgunFinish: string; // equipped railgun finish (first-person gun skin)
  hat: string; // equipped hat cosmetic (worn on the player model)
  unusual: string; // equipped unusual particle effect (on the hat)
  card: string; // equipped playercard style (kill banner)
  cardStats: string[]; // up to 3 career-stat keys shown on the card
  emote: string; // equipped emote (played on the end-of-match podium)
  nameColor: string; // equipped nameplate color (seen by others)
  spawnEffect: string; // equipped spawn-in effect
  title: string; // equipped title flair (shown under the name + on the scoreboard/card)
  reducedEffects: boolean; // accessibility: suppress camera shake + kill flash + heavy bursts
  hideChat: boolean; // hide the in-game chat log + disable opening the composer
  holdToHop: boolean; // holding jump hops on every landing
  gamesCorner: boolean; // the games hall of the Plaza; off: its shutters are down
  partingShots: boolean; // the killers' own (game/parting.ts) on your screen; off: always the red border
};

export type InstagibStats = {
  totalKills: number;
  totalDeaths: number;
  totalGames: number;
  totalWins: number;
  bestKillStreak: number;
  headshots: number;
  bestAccuracy: number;
};

// Progression delta returned by POST /api/stats — drives the end-of-match XP
// moment. Mirrors the server `MatchRecordResult` (minus the legacy `stats`).
// Extras are always sent by the current server; kept optional so the results
// screen degrades gracefully against an older one.
export type ProgressionResp = Partial<RewardExtras> & {
  xpGained: number; // total, incl. challenge + Career Road credits' XP lines
  creditsGained: number; // total, incl. challenge + road credits
  leveledUp: boolean;
  newUnlocks: string[];
  mode?: 'ffa' | 'duel' | 'tdm' | 'hill' | 'ranked';
  partial?: boolean; // a mid-match leave, pushed after you're back in the lobby
  progression: {
    totalXp: number;
    level: number;
    credits: number;
    unlocked: string[];
    equipped: Record<string, string>;
    caseKeys?: number;
    roadLevel?: number;
  };
};

export type InstagibProfile = {
  level: number;
  totalXp: number;
  xpIntoLevel: number;
  xpForNext: number;
  credits: number;
  unlocked: string[];
  equipped: Record<string, string>;
  stats: InstagibStats;
  ranked: { rating: number; rank: number; provisional: boolean } | null;
  caseKeys?: number; // free hat-case openings from the Career Road
  roadLevel?: number; // highest Career Road level granted
  catchUp?: RoadStep[]; // road rewards granted by this fetch (e.g. after a curve change)
};
