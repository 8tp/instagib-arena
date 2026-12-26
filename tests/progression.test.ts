// Progression, cases, achievements and player cards, against a throwaway
// database. No server process: everything here is the synchronous DB layer.
//   node --import tsx --test tests/progression.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-progression-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';

const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const ch = await import('../src/game/challenges');
const econ = await import('../server/economy');
const items = await import('../src/game/items/types');
const catalog = await import('../src/game/items/catalog');
const prog = await import('../src/game/progression');
const cosmetics = await import('../src/game/cosmetics');
const watch = await import('../server/movement-watch');
const roadMove = await import('../server/road-move');
const { Player } = await import('../src/game/player');
const { mapById } = await import('../src/game/arena-map-data');
const { ONLINE_MAP_POOL, arenaNet } = await import('../src/game/arena-data');

after(() => {
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const DAY = 86_400_000;
let seq = 0;
function account(xp = 0): string {
  const id = `p${++seq}`;
  db.createUser({ id, username: `Player${seq}`, usernameLower: `player${seq}`, pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() - 30 * DAY });
  if (xp) sqlite.prepare('UPDATE instagib_stats SET total_xp = ? WHERE player_id = ?').run(xp, id);
  return id;
}
type Delta = Parameters<typeof db.recordMatch>[0];
const match = (playerId: string, over: Partial<Delta> = {}): Delta => ({
  playerId, userName: 'x', kills: 0, deaths: 0, wins: 0, bestStreak: 0, headshots: 0,
  shotsFired: 0, shotsHit: 0, accuracy: 0, offline: false, now: Date.now(), ...over,
});
// An account whose daily set today contains the given challenge.
function accountWithDaily(id: string): string {
  for (let i = 0; i < 200; i++) {
    const p = account();
    if (ch.activeChallenges(p, ch.DAILY_CHALLENGES, ch.dailyPeriod(Date.now()), ch.DAILY_COUNT).some((c) => c.id === id)) return p;
  }
  throw new Error(`nobody drew ${id}`);
}
const daily = (p: string, id: string) => db.getChallenges(p, Date.now()).daily.find((c) => c.id === id)!;

test('vs-bots matches move only the two easiest dailies', () => {
  const p = accountWithDaily('daily:kills');
  const r = db.recordMatch(match(p, { offline: true, kills: 15, headshots: 9, bestStreak: 9, wins: 1 }));
  assert.deepEqual(r.challenges.map((c) => c.id), ['daily:kills']);
  const other = db.getChallenges(p, Date.now());
  for (const c of [...other.daily, ...other.weekly]) if (!['daily:kills', 'daily:games'].includes(c.id)) assert.equal(c.progress, 0, c.id);
});

test('two top-3 finishes or one win complete the podium daily; a top 3 of three does not count', () => {
  const p = accountWithDaily('daily:wins');
  db.recordMatch(match(p, { kills: 1, place: 3, players: 3 }));
  assert.equal(daily(p, 'daily:wins').progress, 0);
  db.recordMatch(match(p, { kills: 1, place: 3, players: 6 }));
  assert.equal(daily(p, 'daily:wins').progress, 1);
  const r = db.recordMatch(match(p, { kills: 1, place: 2, players: 6 }));
  assert.ok(r.challenges.some((c) => c.id === 'daily:wins'));
  const w = accountWithDaily('daily:wins');
  assert.ok(db.recordMatch(match(w, { kills: 1, wins: 1, place: 1, players: 2 })).challenges.some((c) => c.id === 'daily:wins'));
});

test('a row started under the old higher goal finishes at the new one, once', () => {
  const p = accountWithDaily('daily:kills');
  const period = ch.dailyPeriod(Date.now());
  sqlite.prepare(`INSERT INTO instagib_challenges (player_id, challenge, period, progress, goal, claimed) VALUES (?, 'daily:kills', ?, 14, 30, 0)`).run(p, period);
  assert.ok(db.recordMatch(match(p, { kills: 1 })).challenges.some((c) => c.id === 'daily:kills'));
  assert.ok(!db.recordMatch(match(p, { kills: 20 })).challenges.some((c) => c.id === 'daily:kills'));
});

// ── Cases ────────────────────────────────────────────────────────────────────
const rank = (t: string) => items.TIERS.indexOf(t as (typeof items.TIERS)[number]);

test('the first six opens never repeat an item, whichever case and however it is paid', () => {
  for (let n = 0; n < 60; n++) {
    const p = account();
    econ.addCredits(p, 5000);
    econ.addRolls(p, 3);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const r = econ.openCase(p, 'taunt', i === 0 ? 'daily' : i < 3 ? 'roll' : 'credits');
      assert.ok(r.ok);
      assert.ok(!seen.has(r.item.def), `repeat of ${r.item.def}`);
      seen.add(r.item.def);
    }
  }
});

test('the only item of a tier, rolled again, becomes the best new one below it', () => {
  // The Moves case holds one Relic. This rng rolls the last tier with odds, always.
  const c = econ.caseDef('taunt')!;
  const relics = econ.poolFor(c).filter((d) => d.tier === 'relic').map((d) => d.id);
  const top = (n: number): number => (n >= 1_000_000 ? n - 1 : 0);
  const again = econ.rollCase(c, top, { avoid: new Set(relics) })!;
  assert.equal(again.tier, 'legendary');
  const all = new Set(econ.poolFor(c).filter((d) => d.tier !== 'epic').map((d) => d.id));
  assert.equal(econ.rollCase(c, top, { avoid: all })!.tier, 'epic');
  // Never under a promise that is due.
  const due = econ.rollCase(c, top, { avoid: all, minTier: 'legendary' })!;
  assert.ok(rank(due.tier) >= rank('legendary'));
  // A tier with room above still moves up.
  const commons = new Set(econ.poolFor(c).filter((d) => d.tier === 'common').map((d) => d.id));
  assert.equal(econ.rollCase(c, () => 0, { avoid: commons })!.tier, 'uncommon');
});

test('Epic by the 10th, Legendary by the 40th and Relic by the 150th, always, and the counters shown are right', () => {
  const p = account();
  econ.addCredits(p, 10_000_000);
  const by = { epic: 10, legendary: 40, relic: 150 };
  const dry = { epic: 0, legendary: 0, relic: 0 };
  const worst = { epic: 0, legendary: 0, relic: 0 };
  const cases = ['hat', 'weapon', 'accessory', 'taunt', 'vault'];
  sqlite.transaction(() => {
    for (let i = 0; i < 2400; i++) {
      const left = items.luckLeft(econ.caseLuck(p));
      const r = econ.openCase(p, cases[i % 5], 'credits');
      assert.ok(r.ok);
      for (const t of ['epic', 'legendary', 'relic'] as const) {
        assert.equal(left[t], by[t] - dry[t]);
        if (left[t] === 1) assert.ok(rank(r.tier) >= rank(t), `${t} was due`);
        dry[t] = rank(r.tier) >= rank(t) ? 0 : dry[t] + 1;
        worst[t] = Math.max(worst[t], dry[t]);
      }
    }
  })();
  assert.ok(worst.epic <= 9 && worst.legendary <= 39 && worst.relic <= 149, JSON.stringify(worst));
  for (const c of econ.casesInfo().cases) for (const t of ['epic', 'legendary', 'relic'] as const) assert.ok(c.pool[t] > 0, `${c.id} has no ${t} to promise`);
});

test('a repeat is picked again once from its own tier: the tier odds do not move', () => {
  const def = econ.caseDef('weapon')!;
  const pool = econ.poolFor(def);
  // Hold half of the Commons and every Uncommon.
  const commons = pool.filter((d) => d.tier === 'common').map((d) => d.id);
  const held = new Set([...commons.slice(0, 2), ...pool.filter((d) => d.tier === 'uncommon').map((d) => d.id)]);
  const N = 60_000;
  const got: Record<string, number> = {};
  let again = 0;
  for (let i = 0; i < N; i++) {
    const r = econ.rollCase(def, undefined, { held })!;
    got[r.tier] = (got[r.tier] ?? 0) + 1;
    if (r.tier === 'common' && held.has(r.def.id)) again += 1;
  }
  const near = (n: number, of: number, want: number, what: string) =>
    assert.ok(Math.abs(n / of - want) <= 5 * Math.sqrt((want * (1 - want)) / of) + 1e-9, `${what}: ${n / of} vs ${want}`);
  for (const t of items.TIERS) near(got[t] ?? 0, N, def.odds[t], t);
  near(again, got.common, (2 / commons.length) ** 2, 'repeats left among Commons');
});

test('five spare Commons buy a case, and salvaging every open is still a loss', () => {
  assert.ok(items.TIER_META.common.salvage * 5 >= items.CASE_COST && items.TIER_META.common.salvage * 4 < items.CASE_COST);
  for (const c of items.CASES) {
    const back = items.TIERS.reduce((n, t) => n + c.odds[t] * items.TIER_META[t].salvage, 0);
    assert.ok(back < c.cost * 0.75, `${c.id} gives back ${back}`);
  }
});

test('published odds match what the server rolls, and sum to one', () => {
  for (const c of econ.casesInfo().cases) {
    const sum = Object.values(c.odds).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, c.id);
    assert.equal(c.odds.unobtainable, 0);
    assert.equal(c.pool.unobtainable, 0);
    const def = econ.caseDef(c.id)!;
    const N = 40_000;
    const got: Record<string, number> = {};
    for (let i = 0; i < N; i++) {
      const t = econ.rollCase(def)!.tier;
      got[t] = (got[t] ?? 0) + 1;
    }
    for (const t of items.TIERS) {
      const want = c.odds[t];
      const sd = Math.sqrt((want * (1 - want)) / N);
      assert.ok(Math.abs((got[t] ?? 0) / N - want) <= 5 * sd + 1e-9, `${c.id} ${t}: ${(got[t] ?? 0) / N} vs ${want}`);
    }
  }
});

test('buying takes the listed price once, never overdraws, and refuses what is not for sale', () => {
  const p = account();
  const start = econ.econState(p).credits;
  econ.addCredits(p, 300 - start);
  const rare = catalog.ITEM_DEFS.find((d) => d.slot === 'hat' && d.tier === 'rare')!;
  const r = econ.buyItem(p, rare.id);
  assert.ok(r.ok && r.price === 300 && r.credits === 0);
  assert.deepEqual(econ.buyItem(p, rare.id), { ok: false, error: 'insufficient' });
  assert.equal(econ.econState(p).credits, 0);
  assert.equal(econ.inventoryOf(p).filter((i) => i.def === rare.id).length, 1);
  econ.addCredits(p, 100_000);
  for (const d of catalog.ITEM_DEFS) {
    const sellable = econ.buyPriceOf(d) != null;
    if (d.default || !d.tradable || d.tier === 'unobtainable') assert.ok(!sellable, d.id);
    if (d.tier === 'relic' && d.inCases) assert.equal(econ.buyPriceOf(d), 6000);
    if (sellable) assert.ok(items.BUY_PRICE[d.tier]! > items.TIER_META[d.tier].salvage, d.id);
  }
  assert.equal(econ.buyItem(p, 'hat.void').ok, false);
  assert.equal(econ.buyItem(p, 'card.ember').ok, false);
  assert.equal(econ.buyItem('', rare.id).ok, false);
});

// ── First Steps, free cases, the road ────────────────────────────────────────
test('First Steps pay exactly level 2, once, and bots count', () => {
  const p = account();
  const a = db.recordMatch(match(p, { offline: true, kills: 10, boosts: 1, finished: true }));
  assert.equal(a.xpLines.filter((l) => l.key === 'steps').reduce((n, l) => n + l.xp, 0), prog.totalXpForLevel(2));
  assert.ok(a.leveledUp && a.steps!.every((s) => s.done));
  const b = db.recordMatch(match(p, { offline: true, kills: 10, boosts: 1, finished: true }));
  assert.equal(b.xpLines.filter((l) => l.key === 'steps').length, 0);
  assert.equal(b.steps, undefined);
});

test('ten frags add up across matches; a match left early is not finished', () => {
  const p = account();
  const a = db.recordMatch(match(p, { kills: 6 }));
  assert.deepEqual(a.steps!.map((s) => [s.id, s.progress, s.done]), [['frag', 1, true], ['boost', 0, false], ['frags10', 6, false], ['match', 0, false]]);
  const b = db.recordMatch(match(p, { kills: 4, finished: true }));
  assert.deepEqual(b.xpLines.filter((l) => l.key === 'steps').map((l) => l.label), ['Get 10 kills', 'Finish a match']);
});

test('a new account gets its three free cases one at a time', () => {
  const p = account();
  const rolls = () => econ.econState(p).freeRolls;
  assert.equal(rolls(), 1);
  db.recordMatch(match(p, { finished: true }));
  assert.equal(rolls(), 2);
  db.recordMatch(match(p, { finished: true }));
  assert.equal(rolls(), 2);
  const r = db.recordMatch(match(p, { kills: 10, boosts: 2 }));
  assert.ok(r.leveledUp);
  assert.equal(rolls(), 3);
});

// ── The case meter ───────────────────────────────────────────────────────────
// A match that counts: five minutes long, there for all of it, playing.
const deeds = (metres: number) => ({ m: { metres }, mapId: 'x', mode: 'ffa' as const, behind: 0, byOne: false, people: 4, rivals: [] });
const played = (playerId: string, over: Partial<Delta> = {}): Delta =>
  match(playerId, { finished: true, shotsFired: 40, presentMs: 300_000, matchMs: 300_000, deeds: deeds(900), ...over });
// An account past First Steps and the first-match case, so only the meter pays.
function regular(): string {
  const p = account(prog.totalXpForLevel(40));
  sqlite.prepare('UPDATE instagib_stats SET road_level = 40, first_steps = 31, free_rolls = 0 WHERE player_id = ?').run(p);
  return p;
}
const rollsOf = (p: string) => econ.econState(p).freeRolls;

test('every third finished match pays one case, bot rooms included', () => {
  const p = regular();
  const seen = Array.from({ length: 7 }, () => db.recordMatch(played(p)).meter);
  assert.deepEqual(seen.map((m) => [m!.have, m!.cases ?? 0]), [[1, 0], [2, 0], [0, 1], [1, 0], [2, 0], [0, 1], [1, 0]]);
  assert.equal(rollsOf(p), 2);
  assert.deepEqual(db.getProfile(p).meter, { have: 1, of: 3 });
});

test('leaving, idling or dropping in at the end fills nothing, and takes nothing away', () => {
  const p = regular();
  db.recordMatch(played(p));
  for (const over of [
    { finished: false }, // left
    { shotsFired: 3 }, // never shot
    { deeds: deeds(20) }, // never moved
    { presentMs: 100_000 }, // there for a third of it
    { presentMs: 30_000, matchMs: 30_000 }, // over before it began
  ]) {
    const m = db.recordMatch(played(p, over)).meter!;
    assert.deepEqual([m.have, m.counted], [1, false], JSON.stringify(over));
  }
  db.recordMatch(played(p));
  assert.equal(db.recordMatch(played(p)).meter!.cases, 1);
});

test('practice fills it too, up to two cases a day', () => {
  const p = regular();
  const day = Date.UTC(2027, 0, 5, 1);
  const solo = (at: number) => db.recordMatch(match(p, { offline: true, finished: true, shotsFired: 40, now: at })).meter!;
  for (let i = 0; i < 20; i++) solo(day + i * 120_000);
  assert.equal(rollsOf(p), 2);
  assert.equal(solo(day + 21 * 120_000).counted, false);
  assert.ok(solo(day + 86_400_000).counted); // a new day
  assert.equal(solo(day + 86_400_000 + 5_000).counted, false); // five seconds later
  assert.equal(solo(day + 86_400_000 + 180_000).counted, true);
  assert.equal(db.recordMatch(played(p, { now: day + 86_400_000 + 181_000 })).meter!.cases, 1); // a real match is never limited
  assert.equal(db.recordMatch(played('')).meter, undefined); // a guest has nothing to fill
});

// ── Cases from goals, levels and achievements ─────────────────────────────────
test('finishing the whole daily set pays one case and the weekly set two, once each', () => {
  const p = regular();
  const now = Date.now();
  const big = (over: Partial<Delta> = {}) => db.recordMatch(match(p, { kills: 80, headshots: 40, bestStreak: 5, wins: 1, place: 1, players: 6, now, ...over }));
  const cases = (r: ReturnType<typeof big>) => (r.extraCases ?? []).filter((c) => c.label.startsWith('All ')).map((c) => [c.label, c.n]);
  const got = [big(), big(), big(), big()].flatMap(cases);
  assert.deepEqual(got.sort(), [['All daily goals', 1], ['All weekly goals', 2]]);
  assert.ok([...db.getChallenges(p, now).daily, ...db.getChallenges(p, now).weekly].every((c) => c.claimed));
  const tomorrow = [big({ now: now + DAY }), big({ now: now + DAY }), big({ now: now + DAY })].flatMap(cases);
  assert.ok(tomorrow.some(([l]) => l === 'All daily goals'));
});

test('a reward reply accounts for every case it banked', () => {
  const p = account();
  let before = rollsOf(p);
  for (let i = 0; i < 40; i++) {
    const r = db.recordMatch(played(p, { kills: 25, headshots: 12, bestStreak: 11, wins: 1, place: 1, players: 6, boosts: 1, now: Date.now() + i * 3_600_000 }));
    const road = r.roadRewards.flatMap((s) => s.rewards).reduce((n, w) => n + (w.type === 'case' ? (w.count ?? 1) : 0), 0);
    const extra = (r.extraCases ?? []).reduce((n, c) => n + c.n, 0);
    const first = i === 0 ? 1 : 0; // the case for a first finished match
    assert.equal(rollsOf(p) - before, road + extra + (r.meter!.cases ?? 0) + first, `match ${i}`);
    before = rollsOf(p);
  }
});

test('a level case at 2, every third level to 50 and every fifth after', () => {
  const at = prog.CAREER_ROAD.filter((s) => s.rewards.some((r) => r.type === 'case')).map((s) => s.level);
  const want = [2];
  for (let l = 3; l <= 48; l += 3) want.push(l);
  for (let l = 55; l <= 100; l += 5) want.push(l);
  for (const l of want) assert.ok(at.includes(l), `level ${l}`);
});

test('every one of the first ten levels hands over a thing, and nothing sits past 50', () => {
  for (let l = 2; l <= 10; l++) assert.ok(prog.roadStepAt(l)!.rewards.some((r) => r.type === 'cosmetic'), `level ${l}`);
  for (let l = 51; l <= 100; l++) assert.ok(!prog.roadStepAt(l)!.rewards.some((r) => r.type === 'cosmetic'), `level ${l}`);
});

test('players past a moved road item get it once, bound, and keep what they had', () => {
  // Level 20 under the old road: starburst was at 21 and is now at 15; the graduate hat was paid at 19.
  const p = account(prog.totalXpForLevel(20));
  econ.grantBoundOnce(p, 'hat.graduation', 'road');
  sqlite.prepare('UPDATE instagib_stats SET road_level = 20 WHERE player_id = ?').run(p);
  const low = account(prog.totalXpForLevel(3));
  sqlite.prepare('UPDATE instagib_stats SET road_level = 3 WHERE player_id = ?').run(low);
  sqlite.prepare(`DELETE FROM instagib_meta WHERE k = 'road_v4_at'`).run();
  roadMove.settleMovedRoad();
  const defs = (id: string) => econ.inventoryOf(id).map((i) => i.def).sort();
  assert.deepEqual(defs(p), ['emote.spin', 'hat.graduation', 'rail.toxic', 'starburst']);
  assert.ok(econ.inventoryOf(p).every((i) => !i.tradable));
  assert.deepEqual(defs(low), ['name.gold']);
  assert.equal(roadMove.settleMovedRoad(), 0);
  assert.deepEqual(defs(p), ['emote.spin', 'hat.graduation', 'rail.toxic', 'starburst']);
  assert.ok(cosmetics.ALL_COSMETICS.length > 0);
});

test('the server reads boosts and wall jumps off positions alone', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let boosts = 0, seenBoosts = 0, walls = 0, seenWalls = 0, wrong = 0;
  for (const id of ONLINE_MAP_POOL) {
    const map = mapById(id) as unknown as Parameters<InstanceType<typeof Player>['step']>[2];
    const spawns = arenaNet(id).spawns;
    for (let run = 0; run < 4; run++) {
      const spawn = spawns[run % spawns.length];
      const p = new Player(spawn);
      const w = watch.newWatch();
      const input = { forward: true, back: false, left: false, right: false, jumpPressed: false, dashPressed: false, boostPressed: false } as Parameters<typeof p.step>[0];
      let lastBoost = -9, lastWall = -9;
      for (let t = 0; t < 64 * 30; t++) {
        if (t % 20 === 0) {
          input.left = rnd() < 0.4;
          input.right = !input.left && rnd() < 0.5;
          input.forward = rnd() < 0.8;
          p.yaw += (rnd() - 0.5) * 1.5;
          p.pitch = -rnd() * 1.4;
        }
        input.jumpPressed = rnd() < 0.1;
        input.dashPressed = rnd() < 0.01;
        input.boostPressed = rnd() < 0.012;
        p.step(input, 1 / 64, map);
        if (p.pos.y < -20) {
          p.pos = { ...spawn };
          p.resetMotion();
        }
        if (p.events.boosted) {
          boosts += 1;
          lastBoost = t;
        }
        if (p.events.wallJumped) {
          walls += 1;
          lastWall = t;
        }
        const b = w.boosts, j = w.wallJumps;
        watch.watchPos(w, t, p.pos.x, p.pos.y, p.pos.z);
        if ((w.boosts > b && t - lastBoost > 2) || (w.wallJumps > j && t - lastWall > 2)) wrong += 1;
      }
      seenBoosts += w.boosts;
      seenWalls += w.wallJumps;
    }
  }
  assert.ok(boosts > 200 && walls > 300, `${boosts} boosts, ${walls} wall jumps`);
  assert.ok(seenBoosts / boosts > 0.88, `saw ${seenBoosts} of ${boosts} boosts`);
  assert.ok(seenWalls / walls > 0.9, `saw ${seenWalls} of ${walls} wall jumps`);
  assert.ok(wrong <= (boosts + walls) * 0.01, `${wrong} false`);
});

test('admin: opens, repeats and ⛁ per hour played, new players against the simulation', async () => {
  const { economyPace } = await import('../server/economy-pace');
  const T = Date.now();
  sqlite.prepare(`INSERT OR REPLACE INTO instagib_meta (k, v) VALUES ('achievements_at', ?)`).run(String(T - DAY));
  const id = `p${++seq}`;
  db.createUser({ id, username: `Player${seq}`, usernameLower: `player${seq}`, pwHash: '00', pwSalt: 'x', email: null, createdAt: T - 1000 });
  econ.addRolls(id, 30);
  const row = (ts: number, ms: number, credits: number) =>
    sqlite.prepare(`INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip) VALUES (?, 'match', ?, '', '', ?, '')`).run(ts, id, JSON.stringify({ durationMs: ms, credits }));
  row(T, 1_800_000, 40);
  for (let i = 0; i < 20; i++) assert.ok(econ.openCase(id, 'hat', 'roll', T).ok);
  row(T + 60_000, 1_800_000, 60); // one hour played
  assert.ok(econ.openCase(id, 'hat', 'roll', T).ok);
  sqlite.prepare(`UPDATE instagib_audit SET ts = ? WHERE actor_id = ? AND event = 'case.open'`).run(T + 90_000, id); // all of them after that match
  row(T + 120_000, 600_000, 500); // and none of this counts to hour one
  const opened = sqlite.prepare(`SELECT json_extract(detail, '$.repeat') AS r FROM instagib_audit WHERE actor_id = ? AND event = 'case.open'`).all(id) as { r: number | null }[];
  const p = economyPace(30, T + 200_000);
  assert.deepEqual(p.marks.map((m) => [m.hours, m.players]), [[1, 1], [5, 0], [20, 0]]);
  assert.equal(p.marks[0].opens, 21);
  assert.equal(p.marks[0].paid, 100);
  assert.equal(p.marks[0].repeats, opened.filter((o) => o.r === 1).length / 21);
  const items = sqlite.prepare(`SELECT COUNT(DISTINCT def) AS n FROM instagib_items WHERE owner_id = ? AND origin = 'case'`).get(id) as { n: number };
  assert.equal(opened.filter((o) => o.r === 1).length, 21 - items.n, 'a repeat is an open of something already held');
  assert.ok(p.all.hours >= 70 / 60 && p.all.opens > 0);
});

test('kills pay as they happen: chains, repeat victims, and a cap', async () => {
  const { KillXp, killXpMedals, killXpTotal } = await import('../src/game/kill-xp');
  const { MEDAL_XP_CAP } = await import('../src/game/economy-numbers');
  // Six frags, each within 3.5 s of the last: two, three, four, five and up.
  const k = new KillXp();
  const chain = [0, 3, 6, 9, 12, 15].map((t) => k.kill(t, { headshot: false }));
  assert.deepEqual(chain.map((p) => killXpMedals(p)), [[], ['double-kill'], ['multi-kill'], ['ultra-kill'], ['monster-kill', 'killing-spree'], ['overload']]);
  assert.deepEqual(chain.map((p) => killXpTotal(p)), [14, 19, 24, 34, 49, 44]);
  assert.equal(k.paid.medals, 100);
  // A long pause or a death ends it.
  k.died();
  assert.deepEqual(k.kill(30, { headshot: true }), [{ why: 'kill', xp: 10 }, { why: 'headshot', xp: 10 }]);
  // Past the cap the medal is still said, and pays nothing.
  assert.deepEqual(k.kill(31, { headshot: false }), [{ why: 'kill', xp: 10 }, { why: 'double-kill', xp: 0 }]);
  assert.equal(k.paid.medals, MEDAL_XP_CAP);
  // The results are the same numbers, line for line.
  const shown = [...chain.flat()].reduce((n, p) => n + p.xp, 0) + 30;
  const { lines } = prog.matchXpLines({ kills: 8, headshots: 1, bestStreak: 6, won: false, accuracy: 0, earned: k }, { offline: false, firstWin: false });
  assert.equal(lines.filter((l) => ['kills', 'headshots', 'streak', 'medals'].includes(l.key)).reduce((n, l) => n + l.xp, 0), shown);
  // The same victim over and over: every part shrinks with the frag.
  const farm = new KillXp();
  for (let i = 0; i < 40; i++) farm.kill(i * 5, { headshot: false, weight: i < 5 ? 1 : 2 ** -Math.ceil((i - 4) / 5) });
  assert.deepEqual(farm.paid, { kills: 100, headshots: 0, streak: 40, medals: 15, bots: 0 });
  // On the hill each pays a fifth less, medals and streaks the same, and the results say so.
  const { HILL_KILL_XP } = await import('../src/game/hill/worth');
  const hill = new KillXp(false, HILL_KILL_XP);
  assert.deepEqual([0, 3].map((t) => killXpTotal(hill.kill(t, { headshot: t > 0 }))), [12, 25]);
  const { lines: onHill } = prog.matchXpLines({ kills: 2, headshots: 1, bestStreak: 2, won: false, accuracy: 0, earned: hill, hill: 70 }, { offline: false, firstWin: false });
  assert.deepEqual(onHill.filter((l) => ['kills', 'headshots', 'hill'].includes(l.key)).map((l) => [l.xp, l.detail]), [[16, '2 × 8'], [8, '1 × 8'], [30, '70 s']]);
  // Alone with bots: scaled, no medals, and the small parts add up to the scale.
  const solo = new KillXp(true);
  for (let i = 0; i < 25; i++) solo.kill(i * 10, { headshot: i % 5 === 0 });
  assert.deepEqual(solo.paid, { kills: 75, headshots: 15, streak: 30, medals: 0, bots: 0 });
});
