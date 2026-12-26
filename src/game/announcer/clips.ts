// ── Announcer clips ──────────────────────────────────────────────────────────
// Every moment the announcer can speak on, and how it queues. No audio and no
// browser API in here, so tests and the generator script can import it.

export type AnnouncerClip =
  // Your kills: the multi-kill ladder, one word up per extra kill…
  | 'double-kill' | 'triple-kill' | 'quad-kill' | 'penta-kill'
  | 'overload' | 'meltdown' | 'blackout' | 'extinction'
  // …kills in one life…
  | 'killing-spree' | 'rampage' | 'dominating' | 'unstoppable' | 'godlike'
  // …and one-off medals.
  | 'first-blood' | 'headshot' | 'jump-shot' | 'comeback'
  // The match.
  | 'spawn' | 'match-point' | 'one-minute' | 'overtime' | 'victory' | 'defeat' | 'play-of-the-game'
  // Modes and maps.
  | 'hill-captured' | 'hill-lost' | 'hill-moved' | 'water-rising'
  // Progress.
  | 'weekly-challenge' | 'achievement'
  // The games corner.
  | 'jackpot';

/** Lines of one group replace each other while they wait; the newest wins. */
export type ClipGroup = 'multi' | 'streak' | 'flair' | 'match' | 'result' | 'objective' | 'meta';

export type ClipRule = {
  group: ClipGroup;
  /** Who speaks first when several lines wait. */
  rank: number;
  /** Always gets through: outranks and outwaits everything that isn't `must`. */
  must?: boolean;
  /** Dropped if it could only start this many seconds late. */
  late?: number;
};

/** A line that would start later than this is old news. */
export const LATE_SEC = 1.2;
/** …except a `must` line, which waits this long (a paused audio device, a long line). */
export const MUST_LATE_SEC = 6;

export const CLIP_RULES: Record<AnnouncerClip, ClipRule> = {
  'victory':          { group: 'result', rank: 200, must: true },
  'defeat':           { group: 'result', rank: 200, must: true },
  'match-point':      { group: 'match', rank: 150, must: true },
  'overtime':         { group: 'match', rank: 145, must: true },
  'one-minute':       { group: 'match', rank: 120 },
  'play-of-the-game': { group: 'match', rank: 110 }, // over before the name slams in (replay-cinematic.ts)

  'extinction':       { group: 'multi', rank: 99 },
  'blackout':         { group: 'multi', rank: 98 },
  'meltdown':         { group: 'multi', rank: 97 },
  'overload':         { group: 'multi', rank: 96 },
  'godlike':          { group: 'streak', rank: 95 },
  'unstoppable':      { group: 'streak', rank: 85 },
  'penta-kill':       { group: 'multi', rank: 80 },
  'dominating':       { group: 'streak', rank: 75 },
  'quad-kill':        { group: 'multi', rank: 70 },
  'rampage':          { group: 'streak', rank: 65 },
  'triple-kill':      { group: 'multi', rank: 60 },
  'comeback':         { group: 'flair', rank: 55 },
  'killing-spree':    { group: 'streak', rank: 50 },

  'double-kill':      { group: 'multi', rank: 49 }, // every multi-kill is above the hill's lines: those never cut one short
  'hill-captured':    { group: 'objective', rank: 48 },
  'hill-lost':        { group: 'objective', rank: 47 },
  'hill-moved':       { group: 'objective', rank: 46 },
  'water-rising':     { group: 'objective', rank: 45 },

  'first-blood':      { group: 'flair', rank: 30 },
  'headshot':         { group: 'flair', rank: 20, late: 0.4 },
  'jump-shot':        { group: 'flair', rank: 15, late: 0.4 },
  'weekly-challenge': { group: 'meta', rank: 12, late: 6 },
  'achievement':      { group: 'meta', rank: 12, late: 6 },
  'jackpot':          { group: 'meta', rank: 40 },
  'spawn':            { group: 'flair', rank: 5, late: 0.25 },
};

export const ANNOUNCER_CLIPS = Object.keys(CLIP_RULES) as AnnouncerClip[];

export function isAnnouncerClip(name: string): name is AnnouncerClip {
  return Object.hasOwn(CLIP_RULES, name);
}

/** Loaded with the pack, in this order: the first kill can come seconds in. */
export const CORE_CLIPS: readonly AnnouncerClip[] = [
  'first-blood', 'double-kill', 'triple-kill', 'jump-shot', 'headshot', 'killing-spree', 'spawn',
  'quad-kill', 'penta-kill', 'match-point', 'victory', 'defeat', 'play-of-the-game', 'rampage', 'comeback',
  'dominating', 'unstoppable', 'godlike', 'overload', 'meltdown', 'blackout', 'extinction',
];
