// What one player does in one match, for achievements: a small tally kept on
// their connection, fed by the server's own hit, death and movement results
// (instagib-game.ts). It also spots an achievement the moment it happens, so
// the player hears about it right then. Memory only: nothing here touches the
// database. The tally is handed to recordMatch when the match is settled.
import { BY_STAT, isMet, onBots, type StatKey, type StatView } from '../src/game/achievements';
import { LONG_HOLD } from '../src/game/hill/worth';
import { boostAge, wallJumpAge, type MovementWatch } from './movement-watch';

const DOUBLE_MS = 3_000;
const TRIPLE_MS = 5_000;
const FAR_M = 50;
const BLANK_M = 1.2;
const JUST_MS = 3_000; // "right after"
const FRESH_MS = 2_000;
const DIVE_SPEED = 15; // m/s, downwards
const BOOST_AIR_S = 3;
const WALL_AIR_S = 1.6;
const LONG_MISS = 8;
const NEMESIS = 5;
export const FULL_HOUSE = 8;

// Kept as a best rather than added up.
export const BEST_STATS: ReadonlySet<StatKey> = new Set(['streak', 'speed', 'air', 'accuracy']);

export type Deeds = {
  m: StatView; // this match so far
  tricks: StatView; // done on a server bot this match: they never add up over a career
  base: StatView; // the career before this match (only what can be reached mid-match)
  earned: Set<string>; // already owned, or announced this match
  live: boolean; // an account: guests are counted but not told
  k1: number; k2: number; // times of the last two frags
  misses: number;
  behind: number; // the most frags they trailed the leader by
  fellTo: Map<string, number>; // killer's connection id → deaths to them since last fragging them
  // Last movement values looked at, so 64 uploads a second cost four compares.
  boosts: number; walls: number; speed: number; air: number;
};

export function newDeeds(): Deeds {
  return { m: {}, tricks: {}, base: {}, earned: new Set(), live: false, k1: 0, k2: 0, misses: 0, behind: 0, fellTo: new Map(), boosts: 0, walls: 0, speed: 0, air: 0 };
}

export function deedsReset(d: Deeds, career: { view: StatView; earned: Iterable<string> } | null): void {
  Object.assign(d, newDeeds());
  if (!career) return;
  d.live = true;
  d.base = career.view;
  d.earned = new Set(career.earned);
}

// Ids that were just reached, each reported once.
function reached(d: Deeds, stat: StatKey, out: string[]): void {
  if (!d.live) return;
  const list = BY_STAT.get(stat);
  if (!list) return;
  const had = d.base[stat] ?? 0;
  const now = d.m[stat] ?? 0;
  const v: StatView = { [stat]: BEST_STATS.has(stat) ? Math.max(had, now) : had + now };
  for (const a of list) {
    if (d.earned.has(a.id) || !isMet(a, v)) continue;
    d.earned.add(a.id);
    out.push(a.id);
  }
}
function add(d: Deeds, stat: StatKey, n: number, out: string[]): void {
  d.m[stat] = (d.m[stat] ?? 0) + n;
  reached(d, stat, out);
}
function best(d: Deeds, stat: StatKey, v: number, out: string[]): void {
  if (v <= (d.m[stat] ?? 0)) return;
  d.m[stat] = v;
  reached(d, stat, out);
}

export type Fighter = {
  id: string;
  deeds: Deeds;
  watch: MovementWatch;
  mStreak: number;
  admin: boolean;
  respawnAt: number;
  lastRecoverMs: number;
  lastTauntMs: number;
  looks: { hat?: { d: string } };
};

export function deedMiss(c: Fighter): void {
  c.deeds.misses += 1;
}

// Tricks that say something about you, not about whom you hit.
function* tricksOf(c: Fighter, f: { now: number; metres: number }): Generator<StatKey> {
  if (f.metres >= FAR_M) yield 'far';
  if (boostAge(c.watch) < BOOST_AIR_S) yield 'boostKills';
  if (wallJumpAge(c.watch) < WALL_AIR_S) yield 'wallKills';
  if (f.metres <= BLANK_M) yield 'pointBlank';
  if (c.deeds.misses >= LONG_MISS) yield 'drought';
  if (c.lastRecoverMs > 0 && f.now - c.lastRecoverMs < JUST_MS) yield 'fell';
  if (c.lastTauntMs > 0 && f.now - c.lastTauntMs < JUST_MS) yield 'tauntKill';
  if (c.respawnAt > 0 && f.now - c.respawnAt < FRESH_MS) yield 'fresh';
  if (c.watch.vy < -DIVE_SPEED) yield 'divebomb';
}

// A frag on a server bot: only what may be earned on one (bot-worth.ts), and
// only within this match.
export function deedBotFrag(c: Fighter, f: { now: number; metres: number; head: boolean }): string[] {
  const d = c.deeds;
  const out: string[] = [];
  const stats: StatKey[] = ['frags', ...(f.head ? (['heads'] as const) : []), ...tricksOf(c, f)];
  d.misses = 0;
  for (const stat of stats) trick(d, stat, out);
  return out;
}
function trick(d: Deeds, stat: StatKey, out: string[]): void {
  d.tricks[stat] = (d.tricks[stat] ?? 0) + 1;
  for (const a of BY_STAT.get(stat) ?? []) {
    if (!d.live || !onBots(a) || d.earned.has(a.id) || !isMet(a, d.tricks)) continue;
    d.earned.add(a.id);
    out.push(a.id);
  }
}

// A second on the hill that was fought for: the `held`th in one go. `real`:
// against people; else it is a trick on bots like any other.
export function deedHold(c: Fighter, held: number, real: boolean): string[] {
  const out: string[] = [];
  const count = (stat: StatKey) => (real ? add(c.deeds, stat, 1, out) : trick(c.deeds, stat, out));
  count('hillSeconds');
  if (held === LONG_HOLD) count('hillsHeld');
  return out;
}

// A frag that counts (never on yourself). `weight` is the repeat-victim weight
// XP uses, so farming one friend runs dry here too. `ended` = the victim's
// streak before this shot.
export function deedFrag(c: Fighter, victim: Fighter, f: { now: number; metres: number; head: boolean; weight: number; ended: number }): string[] {
  const d = c.deeds;
  const out: string[] = [];
  const once = (stat: StatKey, yes: boolean) => {
    if (yes) add(d, stat, 1, out);
  };
  add(d, 'frags', f.weight, out);
  if (f.head) add(d, 'heads', f.weight, out);
  best(d, 'streak', c.mStreak, out);
  for (const trick of [...tricksOf(c, f)]) add(d, trick, 1, out);
  d.misses = 0;
  if (f.now - d.k1 <= DOUBLE_MS) {
    if (d.k2 > 0 && f.now - d.k2 <= TRIPLE_MS) add(d, 'triples', 1, out);
    add(d, 'doubles', 1, out);
  }
  d.k2 = d.k1;
  d.k1 = f.now;
  once('enders', f.ended >= 5);
  once('staff', victim.admin);
  once('twins', !!c.looks.hat && c.looks.hat.d === victim.looks.hat?.d);
  once('nemesis', (d.fellTo.get(victim.id) ?? 0) >= NEMESIS);
  d.fellTo.delete(victim.id);
  victim.deeds.fellTo.set(c.id, (victim.deeds.fellTo.get(c.id) ?? 0) + 1);
  victim.deeds.k1 = 0;
  victim.deeds.k2 = 0;
  return out;
}

// After each accepted position.
export function deedMove(c: Fighter): string[] | null {
  const d = c.deeds;
  const w = c.watch;
  if (w.boosts === d.boosts && w.wallJumps === d.walls && w.topSpeed < d.speed + 0.25 && w.bestAir < d.air + 0.1) return null;
  const out: string[] = [];
  if (w.boosts > d.boosts) add(d, 'boosts', w.boosts - d.boosts, out);
  if (w.wallJumps > d.walls) add(d, 'wallJumps', w.wallJumps - d.walls, out);
  best(d, 'speed', w.topSpeed, out);
  best(d, 'air', w.bestAir, out);
  d.boosts = w.boosts;
  d.walls = w.wallJumps;
  d.speed = w.topSpeed;
  d.air = w.bestAir;
  return out.length ? out : null;
}

export function deedTrail(d: Deeds, behindLeader: number): void {
  if (behindLeader > d.behind) d.behind = behindLeader;
}

export const saysGg = (text: string): boolean => /^\W*(gg+|good game)(\W|wp|$)/i.test(text);
