// Achievements: the career tally, what it has earned, and paying for it. All
// writes happen inside a transaction the caller already has open (recordMatch)
// or one opened here. An achievement is a row with (player, id) as its key, so
// it can be paid at most once, whatever asks for it.
//
// What each one counts is data (src/game/achievements.ts). The numbers come
// from the server's own match results (deeds.ts), never from the client; the
// one exception is a match against bots offline, which may only earn the few
// marked `solo`.
import {
  ACHIEVEMENTS, achievementById, featCases, featCredits, isMet, needsHall, PIN_MAX, RARITY_MIN_PLAYERS, TOUR,
  onBots, type Achievement, type AchievementEarned, type AchievementsResp, type StatKey, type StatView,
} from '../src/game/achievements';
import { itemDef } from '../src/game/items/catalog';
import { levelForXp } from '../src/game/progression';
import type { ItemInstanceWire } from '../src/game/items/types';
import { battleCounts } from './battle-rows';
import { BEST_STATS } from './deeds';
import { addCredits, addRolls, audit, ENTITLEMENT_SLOTS, equippedOf, grantBoundOnce, q } from './economy';
import { carSales, hallMarks, hubCounts, saveHall, type HallMarks } from './hub-marks';
import { sqlite } from './sqlite';

const MET_MAX = 200; // how many different opponents are remembered
const WINS_PER_RIVAL_A_DAY = 3; // two-player matches: the same pair can't mint crowns
const ELIGIBLE_MATCHES = 5; // accounts with fewer don't count towards rarity
const RARITY_TTL_MS = 10 * 60_000;

// The career tally as stored (JSON, one row per account).
type Career = {
  s: StatView;
  maps: Record<string, number>;
  won: Record<string, number>;
  met: Record<string, number>; // account id → finished matches together
  last?: number; // frags in the last match
  duel?: { day: number; n: Record<string, number> };
  day?: number; // last day played, YYYYMMDD (UTC)
  perfect?: number; // for the Top Shelf: see src/game/top-shelf.ts
  rush?: { n: number; last: string }; // the same: Rush hours they played in, and the last one
};
const emptyCareer = (): Career => ({ s: {}, maps: {}, won: {}, met: {} });

export function ensureAchievementSchema(): void {
  sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_achievements (
  player_id TEXT NOT NULL,
  id        TEXT NOT NULL,
  at        INTEGER NOT NULL,
  src       TEXT NOT NULL DEFAULT 'match', -- match | solo | account | catchup
  items_due INTEGER NOT NULL DEFAULT 0,    -- 1 = gives an item this build didn't have yet
  PRIMARY KEY (player_id, id)
);
CREATE INDEX IF NOT EXISTS idx_achievements_id ON instagib_achievements(id);
CREATE TABLE IF NOT EXISTS instagib_ach_stats (
  player_id  TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`);
}

function loadCareer(playerId: string): Career {
  const r = q(`SELECT data FROM instagib_ach_stats WHERE player_id = ?`).get(playerId) as { data: string } | undefined;
  if (!r) return emptyCareer();
  try {
    return { ...emptyCareer(), ...(JSON.parse(r.data) as Career) };
  } catch {
    return emptyCareer();
  }
}
function saveCareer(playerId: string, c: Career, now: number): void {
  q(`INSERT INTO instagib_ach_stats (player_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(player_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(playerId, JSON.stringify(c), now);
}

export function earnedOf(playerId: string): Map<string, number> {
  const rows = q(`SELECT id, at FROM instagib_achievements WHERE player_id = ?`).all(playerId) as { id: string; at: number }[];
  return new Map(rows.map((r) => [r.id, r.at]));
}

// Numbers that live elsewhere in the account.
function accountView(playerId: string, totalXp?: number): StatView {
  const r = q(
    `SELECT s.total_xp AS xp, s.case_opens AS cases,
            (SELECT COUNT(DISTINCT def) FROM instagib_items WHERE owner_id = s.player_id AND state IN ('owned','listed')) AS owned,
            (SELECT COUNT(*) FROM instagib_challenges WHERE player_id = s.player_id AND claimed = 1) AS goals
       FROM instagib_stats s WHERE s.player_id = ?`,
  ).get(playerId) as { xp: number; cases: number; owned: number; goals: number } | undefined;
  const eq = equippedOf(playerId);
  const on = (slot: 'hat' | 'face' | 'back') => (eq[slot] && !eq[slot]!.startsWith('def:') ? 1 : 0);
  return {
    level: levelForXp(totalXp ?? r?.xp ?? 0),
    cases: r?.cases ?? 0,
    owned: r?.owned ?? 0,
    goals: r?.goals ?? 0,
    worn: on('hat') + on('face') + on('back'),
  };
}
// The Drive-in and its games hall. Not looked up after a match: nothing of it happens there.
const hallView = (m: HallMarks): StatView => ({
  hallBet: m.bet, hallGames: TOUR.filter((g) => m[`game:${g}`]).length,
  hallNatural: m.natural, hallFour: m.four, hallSteady: m.steady, hallJackpot: m.jackpot, hallAhead: m.ahead,
});
function lotView(playerId: string): StatView {
  const { partners, best, medal } = hubCounts(playerId);
  return { partners, beaten: battleCounts(playerId).beaten, carSales: carSales(playerId), roofRuns: best ? 1 : 0, roofGold: medal === 3 ? 1 : 0, ...hallView(hallMarks(playerId)) };
}
function careerView(c: Career): StatView {
  const met = Object.values(c.met);
  return {
    ...c.s,
    mapsPlayed: Object.keys(c.maps).length,
    mapsWon: Object.keys(c.won).length,
    regular: Math.max(0, ...met),
    regulars: met.filter((n) => n >= 5).length,
    modes: [c.s.winsFfa, c.s.winsTdm, c.s.winsDuel].filter((n) => (n ?? 0) > 0).length,
  };
}

// The career a match starts from, for spotting achievements as they happen.
export function careerFor(playerId: string): { view: StatView; earned: Iterable<string> } | null {
  if (!playerId) return null;
  return { view: careerView(loadCareer(playerId)), earned: earnedOf(playerId).keys() };
}

// What the Top Shelf asks for (server/top-shelf.ts).
export function shelfStats(playerId: string, totalXp?: number): StatView & { perfect: number; mapsWon3: number; rushHours: number } {
  const c = loadCareer(playerId);
  return { ...careerView(c), ...accountView(playerId, totalXp), perfect: c.perfect ?? 0, rushHours: c.rush?.n ?? 0, mapsWon3: Object.values(c.won).filter((n) => n >= 3).length };
}
export function tallyPerfect(playerId: string, n: number, now: number): void {
  const c = loadCareer(playerId);
  c.perfect = (c.perfect ?? 0) + n;
  saveCareer(playerId, c, now);
}

// The odd numbers a card can show.
export function careerNumbers(playerId: string): { far: number; metres: number; speed: number; boostKills: number; feats: number } {
  const s = loadCareer(playerId).s;
  const n = (q(`SELECT COUNT(*) AS n FROM instagib_achievements WHERE player_id = ?`).get(playerId) as { n: number }).n;
  return { far: s.far ?? 0, metres: s.metres ?? 0, speed: s.speed ?? 0, boostKills: s.boostKills ?? 0, feats: n };
}

type Purse = { playerId: string; credits: number; freeRolls: number; newItems?: ItemInstanceWire[] };
const purseFor = (playerId: string): Purse => ({ playerId, credits: 0, freeRolls: 0 });
function payOut(p: Purse): void {
  if (p.credits > 0) addCredits(p.playerId, p.credits);
  if (p.freeRolls > 0) addRolls(p.playerId, p.freeRolls);
}

// Items an achievement gives, minted bound. False = this build doesn't know one
// of them yet (it comes with a later one): remembered, and handed over on the
// first boot that does.
function giveItems(playerId: string, a: Achievement, out?: ItemInstanceWire[]): boolean {
  let all = true;
  for (const id of a.gives ?? []) {
    const def = itemDef(id);
    if (!def) {
      all = false;
      continue;
    }
    if (ENTITLEMENT_SLOTS.has(def.slot)) continue; // titles, card parts, trails and marks are owned live
    const item = grantBoundOnce(playerId, id, 'feat', [], { feat: a.id });
    if (item) out?.push(item);
  }
  return all;
}

// Insert and pay whatever `view` has reached and `earned` lacks.
function award(p: Purse, view: StatView, earned: ReadonlyMap<string, number>, src: 'match' | 'solo' | 'account' | 'catchup', now: number): AchievementEarned[] {
  const out: AchievementEarned[] = [];
  for (const a of ACHIEVEMENTS) {
    if (earned.has(a.id) || !isMet(a, view) || (src === 'solo' && !onBots(a))) continue;
    const [credits, cases] = [featCredits(a), featCases(a)];
    if (p.playerId) {
      const r = q(`INSERT OR IGNORE INTO instagib_achievements (player_id, id, at, src) VALUES (?, ?, ?, ?)`).run(p.playerId, a.id, now, src);
      if (r.changes === 0) continue;
      if (!giveItems(p.playerId, a, p.newItems)) q(`UPDATE instagib_achievements SET items_due = 1 WHERE player_id = ? AND id = ?`).run(p.playerId, a.id);
    }
    p.credits += credits;
    p.freeRolls += cases;
    out.push({ id: a.id, credits, ...(cases ? { cases } : {}) });
  }
  return out;
}

// One finished (or left) match, as the game server saw it.
export type MatchDeeds = {
  m: StatView;
  tricks?: StatView; // on server bots, for this match alone
  mapId: string;
  mode: 'ffa' | 'tdm' | 'duel' | 'hill';
  behind: number; // the most frags trailed by
  byOne: boolean;
  clean?: boolean; // nobody hit them once, bots included, in a room open to everybody
  people: number; // in the room at the end
  rivals: string[]; // the others: account ids, 'guest' for the rest
};
export type AchievementInput = {
  kills: number; deaths: number; wins: number; bestStreak: number; headshots: number; shotsFired: number; accuracy: number;
  offline: boolean; finished?: boolean; boosts?: number; place?: number; players?: number; now: number;
  deeds?: MatchDeeds; rush?: string;
};

const ymd = (now: number): number => {
  const d = new Date(now);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};
const bump = (o: Record<string, number>, k: string, n = 1): void => {
  o[k] = (o[k] ?? 0) + n;
};
const MIN_SHOTS = 20;
const PERFECT_KILLS = 10;

function adder(s: StatView) {
  return {
    add: (k: StatKey, n: number) => {
      if (n > 0) s[k] = Math.round(((s[k] ?? 0) + n) * 100) / 100;
    },
    best: (k: StatKey, n: number) => {
      if (n > (s[k] ?? 0)) s[k] = Math.round(n * 100) / 100;
    },
  };
}

// `alone` = nobody real was there: the running and jumping counts, as the server
// saw it, and having played.
function mergeMatch(c: Career, d: AchievementInput, alone = false): void {
  const x = d.deeds;
  const { add, best } = adder(c.s);
  if (x) for (const [k, n] of Object.entries(x.m) as [StatKey, number][]) (BEST_STATS.has(k) ? best : add)(k, n);
  else {
    add('frags', d.kills);
    add('heads', d.headshots);
  }
  if (!alone) best('streak', d.bestStreak);
  if (!alone && d.shotsFired >= MIN_SHOTS) best('accuracy', d.accuracy);
  const today = ymd(d.now);
  if (c.day !== today) {
    add('days', 1);
    c.day = today;
  }
  if (!d.finished) return;

  add('matches', 1);
  if (x) bump(c.maps, x.mapId);
  if (alone) return;
  if (d.kills >= 10 && d.kills === d.deaths) add('even', 1);
  if (d.kills >= 5 && c.last === d.kills) add('dejaVu', 1);
  c.last = d.kills;
  if (d.place && d.place <= 3 && (d.players ?? 0) >= 4) add('podiums', 1);
  if (!x) return;
  if (x.people >= 8) add('fullHouse', 1);
  for (const id of new Set(x.rivals)) if (id !== 'guest') bump(c.met, id);
  const met = Object.entries(c.met);
  if (met.length > MET_MAX) c.met = Object.fromEntries(met.sort((a, b) => b[1] - a[1]).slice(0, MET_MAX - 20));

  if (d.wins <= 0) return;
  if (x.people === 2 && x.rivals.length === 1) {
    if (c.duel?.day !== today) c.duel = { day: today, n: {} };
    bump(c.duel.n, x.rivals[0]);
    if (x.rivals[0] !== 'guest' && c.duel.n[x.rivals[0]] > WINS_PER_RIVAL_A_DAY) return;
  }
  add('wins', 1);
  if (x.mode !== 'hill') add(x.mode === 'tdm' ? 'winsTdm' : x.mode === 'duel' ? 'winsDuel' : 'winsFfa', 1);
  bump(c.won, x.mapId);
  if (x.behind >= 5) add('comebacks', 1);
  if (x.byOne) add('byOne', 1);
}

// Inside recordMatch's transaction, on its ledger. A guest gets the same list
// for the results screen, with nothing written. `all` is the same match with the
// frags on server bots in it, and `offline` if nobody else was there.
export function recordAchievements(l: Purse & { totalXp: number }, d: AchievementInput, all: AchievementInput = d): AchievementEarned[] {
  // The starters and the one-off tricks, from this match alone, bots included.
  const first: StatView = { ...d.deeds?.tricks, frags: all.kills, heads: all.headshots, streak: all.bestStreak, boosts: all.boosts ?? 0, matches: all.finished ? 1 : 0 };
  const had = l.playerId ? earnedOf(l.playerId) : new Map<string, number>();
  const starters = all.offline || all !== d ? award(l, first, had, 'solo', d.now) : [];
  if (d.offline) return starters; // reported by the client: nothing more
  for (const a of starters) had.set(a.id, d.now);
  const c = l.playerId ? loadCareer(l.playerId) : emptyCareer();
  mergeMatch(c, d, all.offline);
  if (d.deeds?.clean && d.finished && d.wins > 0 && !all.offline && all.kills >= PERFECT_KILLS && d.kills * 2 >= all.kills) c.perfect = (c.perfect ?? 0) + 1;
  if (d.rush && d.finished && c.rush?.last !== d.rush) c.rush = { n: (c.rush?.n ?? 0) + 1, last: d.rush };
  const view = careerView(c);
  if (l.playerId) {
    saveCareer(l.playerId, c, d.now);
    Object.assign(view, accountView(l.playerId, l.totalXp));
  }
  return [...starters, ...award(l, view, had, 'match', d.now)];
}

// Things that happen in the menus and at the Drive-in: a case opened, a set worn, a level
// reached, a trade.
export function checkAccount(playerId: string, now = Date.now()): AchievementEarned[] {
  if (!playerId) return [];
  return sqlite.transaction((): AchievementEarned[] => {
    const p = purseFor(playerId);
    const got = award(p, { ...accountView(playerId), ...lotView(playerId) }, earnedOf(playerId), 'account', now);
    payOut(p);
    return got;
  })();
}

// The games hall, in the transaction of a round or of its own: what has been counted, and what
// that has earned. Titles alone, so nothing is paid (featCredits).
export function countHall(playerId: string, more: (was: HallMarks) => HallMarks, now: number): string[] {
  const was = hallMarks(playerId);
  const is = { ...was, ...more(was) };
  saveHall(playerId, was, is, now);
  const [before, after] = [hallView(was), hallView(is)];
  return ACHIEVEMENTS.filter((a) => a.cat === 'hall' && isMet(a, after) && !isMet(a, before)
    && q(`INSERT OR IGNORE INTO instagib_achievements (player_id, id, at, src) VALUES (?, ?, ?, 'account')`).run(playerId, a.id, now).changes > 0).map((a) => a.id);
}

// A one-off seen outside a match (saying gg after it).
export function earnNow(playerId: string, stat: StatKey, now = Date.now()): AchievementEarned[] {
  if (!playerId) return [];
  const earned = earnedOf(playerId);
  if (!ACHIEVEMENTS.some((a) => a.stat === stat && !earned.has(a.id))) return [];
  return sqlite.transaction((): AchievementEarned[] => {
    const c = loadCareer(playerId);
    c.s[stat] = (c.s[stat] ?? 0) + 1;
    saveCareer(playerId, c, now);
    const p = purseFor(playerId);
    const got = award(p, { [stat]: c.s[stat] }, earned, 'match', now);
    payOut(p);
    return got;
  })();
}

// ── The page ─────────────────────────────────────────────────────────────────
let rarity: { at: number; players: number; share: Map<string, number> } | null = null;
function shares(now: number): Map<string, number> | null {
  if (!rarity || now - rarity.at > RARITY_TTL_MS) {
    const players = (q(`SELECT COUNT(*) AS n FROM instagib_stats WHERE total_games >= ${ELIGIBLE_MATCHES}`).get() as { n: number }).n;
    const share = new Map<string, number>();
    if (players >= RARITY_MIN_PLAYERS) {
      for (const r of q(
        `SELECT a.id AS id, COUNT(*) AS n FROM instagib_achievements a JOIN instagib_stats s ON s.player_id = a.player_id
          WHERE s.total_games >= ${ELIGIBLE_MATCHES} GROUP BY a.id`,
      ).all() as { id: string; n: number }[]) share.set(r.id, Math.round((r.n / players) * 1000) / 1000);
    }
    rarity = { at: now, players, share };
  }
  return rarity.players >= RARITY_MIN_PLAYERS ? rarity.share : null;
}
export const shareOf = (id: string, now = Date.now()): number | undefined => {
  const s = shares(now);
  return s ? (s.get(id) ?? 0) : undefined;
};

// `hall`: false where the games hall and the case battles are closed for them.
export function achievementsOf(playerId: string, pins: string[], hall = true, now = Date.now()): AchievementsResp {
  const earned = playerId ? earnedOf(playerId) : new Map<string, number>();
  const view: StatView = playerId ? { ...careerView(loadCareer(playerId)), ...accountView(playerId), ...lotView(playerId) } : {};
  const share = shares(now);
  let hiddenLeft = 0;
  const list: AchievementsResp['list'] = [];
  for (const a of ACHIEVEMENTS) {
    if (!hall && needsHall(a)) continue;
    const at = earned.get(a.id);
    if (a.hidden && !at) {
      hiddenLeft += 1;
      continue;
    }
    list.push({ id: a.id, ...(at ? { at } : {}), have: at ? a.goal : Math.min(a.goal, view[a.stat] ?? 0), ...(share ? { share: share.get(a.id) ?? 0 } : {}) });
  }
  return { list, hiddenLeft, pins };
}

// Only what they have earned can be pinned.
export function cleanPins(playerId: string, raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const earned = earnedOf(playerId);
  const ids = raw.filter((x): x is string => typeof x === 'string' && earned.has(x) && !!achievementById(x));
  return [...new Set(ids)].slice(0, PIN_MAX);
}

// ── Boot ─────────────────────────────────────────────────────────────────────
// Once, for accounts that were here before achievements: seed the tally from
// what the database already knows and hand over what it has earned. No toasts,
// no messages; the page simply has them.
export function catchUpAchievements(now = Date.now()): { players: number; awarded: number } {
  if (q(`SELECT 1 FROM instagib_meta WHERE k = 'achievements_at'`).get()) return { players: 0, awarded: 0 };
  return sqlite.transaction(() => {
    let players = 0;
    let awarded = 0;
    const days = new Map(
      (q(`SELECT player_id AS id, COUNT(*) AS n, CAST(substr(MAX(period_key), 3) AS INTEGER) AS day FROM instagib_period_stats WHERE period_key LIKE 'd:%' GROUP BY player_id`).all() as { id: string; n: number; day: number }[]).map(
        (r) => [r.id, r],
      ),
    );
    const modes = new Map<string, StatView>();
    for (const r of q(
      `SELECT id, json_extract(d, '$.mode') AS mode, COUNT(*) AS n
         FROM (SELECT actor_id AS id, CASE WHEN json_valid(detail) THEN detail ELSE '{}' END AS d
                 FROM instagib_audit WHERE event = 'match' AND actor_id <> '')
        WHERE json_extract(d, '$.won') = 1 AND json_extract(d, '$.offline') = 0 GROUP BY id, mode`,
    ).all() as { id: string; mode: string; n: number }[]) {
      const v = modes.get(r.id) ?? {};
      if (r.mode === 'tdm') v.winsTdm = r.n;
      else if (r.mode === 'ffa') v.winsFfa = r.n;
      else if (r.mode === 'duel' || r.mode === 'ranked') v.winsDuel = (v.winsDuel ?? 0) + r.n;
      modes.set(r.id, v);
    }
    for (const r of q(
      `SELECT s.player_id AS id, total_kills AS frags, headshots AS heads, total_wins AS wins, total_games AS matches,
              best_kill_streak AS streak, best_accuracy AS accuracy
         FROM instagib_stats s JOIN instagib_users u ON u.id = s.player_id`,
    ).all() as ({ id: string } & Record<'frags' | 'heads' | 'wins' | 'matches' | 'streak' | 'accuracy', number>)[]) {
      const { id, ...s } = r;
      const c = emptyCareer();
      c.s = { ...s, days: days.get(id)?.n ?? 0, ...modes.get(id) };
      c.day = days.get(id)?.day;
      saveCareer(id, c, now);
      const p = purseFor(id);
      const got = award(p, { ...careerView(c), ...accountView(id) }, earnedOf(id), 'catchup', now);
      if (got.length === 0) continue;
      payOut(p);
      players += 1;
      awarded += got.length;
      audit({ event: 'achievements.catchup', targetId: id, detail: { n: got.length, credits: p.credits, cases: p.freeRolls } });
    }
    q(`INSERT INTO instagib_meta (k, v) VALUES ('achievements_at', ?)`).run(String(now));
    return { players, awarded };
  })();
}

// Every boot: hand over items that achievements promised before this build knew
// them (a reward made in another branch, or added later).
export function settleDueItems(): number {
  const due = q(`SELECT player_id AS p, id FROM instagib_achievements WHERE items_due = 1`).all() as { p: string; id: string }[];
  if (due.length === 0) return 0;
  return sqlite.transaction((): number => {
    let n = 0;
    for (const r of due) {
      const a = achievementById(r.id);
      if (a && !giveItems(r.p, a)) continue; // still unknown here
      q(`UPDATE instagib_achievements SET items_due = 0 WHERE player_id = ? AND id = ?`).run(r.p, r.id);
      n += 1;
    }
    return n;
  })();
}
