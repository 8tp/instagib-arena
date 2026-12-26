// A made-up database written by the game as it was before v2 (accounts, full
// inventories, a market listing, two open trades), opened by this build. Nobody
// may lose an item, a credit or a level, and booting twice must change nothing.
//   node --import tsx --test tests/migration.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { totalXpForLevel } from '../src/game/progression';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-migration-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';
const file = join(dataDir, 'instagib.sqlite');

type Item = { uid: string; owner_id: string; def: string; state: string; tradable: number; attrs: string; quality: string; mint: number };
type Stat = { player_id: string; total_xp: number; credits: number; free_rolls: number; level: number; equipped_items: string; total_kills: number; total_wins: number };
const items = (h: Database.Database) => h.prepare('SELECT uid, owner_id, def, state, tradable, attrs, quality, mint FROM instagib_items ORDER BY uid').all() as Item[];
const stats = (h: Database.Database) => new Map((h.prepare('SELECT player_id, total_xp, credits, free_rolls, level, equipped_items, total_kills, total_wins FROM instagib_stats').all() as Stat[]).map((r) => [r.player_id, r]));

const old = new Database(file);
old.exec(readFileSync(new URL('./fixtures/old-accounts.sql', import.meta.url), 'utf8'));
old.prepare('UPDATE instagib_trades SET created_at = ?').run(Date.now() - 1000);
// Accounts that stand at a level, with the free cases the old game had given them
// by then: three to start and one every tenth level. The `reset` ones were wiped
// at level 20 and 40 in September and got 12 then. `ghost` has no account.
const STOOD = [
  { id: 'l1', level: 1, start: [1, 3], had: 3 }, { id: 'l7', level: 7, start: [1, 3], had: 3 }, { id: 'l30', level: 30, start: [1, 3], had: 6 },
  { id: 'l60', level: 60, start: [1, 3], had: 9 }, { id: 'reset_30', level: 30, start: [20, 12], had: 13 }, { id: 'reset_60', level: 60, start: [40, 12], had: 14 },
  { id: 'ghost', level: 30, start: [1, 3], had: 6 },
];
const copyRow = (table: string, idCol: string, over: Record<string, unknown>) => {
  const row = { ...(old.prepare(`SELECT * FROM ${table} WHERE ${idCol} = 'old_fresh'`).get() as object), ...over };
  old.prepare(`INSERT INTO ${table} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row));
};
for (const { id, level, start, had } of STOOD) {
  if (id !== 'ghost') copyRow('instagib_users', 'id', { id, username: id, username_lower: id });
  copyRow('instagib_stats', 'player_id', { player_id: id, user_name: id, total_xp: totalXpForLevel(level), level, road_level: level, free_rolls: had });
  old.prepare(`INSERT INTO instagib_audit (ts, event, target_id, detail) VALUES (1, 'econ.onboard', ?, ?)`).run(id, JSON.stringify({ level: start[0], credits: 325, rolls: start[1] }));
}
const was = { items: items(old), stats: stats(old), trades: old.prepare('SELECT * FROM instagib_trades ORDER BY id').all(), listings: old.prepare('SELECT * FROM instagib_market ORDER BY id').all() };
old.close();
const crashDir = mkdtempSync(join(tmpdir(), 'instagib-crash-'));
copyFileSync(file, join(crashDir, 'instagib.sqlite'));

const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const feats = await import('../src/game/achievements');
const catalog = await import('../src/game/items/catalog');
const econ = await import('../server/economy');
const market = await import('../server/market');
const trades = await import('../server/trades');
const ach = await import('../server/achievements');
const rewards = await import('../server/rewards');
const { ENTITLED_SLOTS, TIERS } = await import('../src/game/items/types');
const { FIRST_MATCH_CASES } = await import('../src/game/economy-numbers');

after(() => {
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(crashDir, { recursive: true, force: true });
});

const earnedBy = (id: string) => (sqlite.prepare('SELECT id FROM instagib_achievements WHERE player_id = ? ORDER BY id').all(id) as { id: string }[]).map((r) => r.id);
const worth = (ids: string[]) => ids.reduce((n, id) => n + feats.FEAT_CREDITS[feats.achievementById(id)!.tier], 0);

test('nobody loses an item, a credit, a roll or a level', () => {
  assert.ok(was.items.length > 100 && was.stats.size >= 5);
  const now = new Map(items(sqlite).map((r) => [r.uid, r]));
  for (const i of was.items) assert.deepEqual(now.get(i.uid), i);
  const s = stats(sqlite);
  for (const [id, b] of was.stats) {
    const a = s.get(id)!;
    assert.equal(a.total_xp, b.total_xp);
    assert.ok(a.free_rolls >= b.free_rolls, `${id} rolls`);
    assert.equal(a.credits, b.credits + worth(earnedBy(id)), `${id} credits`);
    assert.equal(a.equipped_items, b.equipped_items);
    assert.equal(db.getProfile(id).level, db.getProfile(id).level);
    assert.ok(db.getProfile(id).level >= b.level, `${id} level`);
  }
  assert.deepEqual(sqlite.prepare('SELECT * FROM instagib_trades ORDER BY id').all(), (was.trades as object[]).map((t) => ({ ...t, from_gain: 0, to_gain: 0 })));
  assert.deepEqual(sqlite.prepare('SELECT * FROM instagib_market ORDER BY id').all(), was.listings);
});

test('the catch-up gives old accounts what they had already done', () => {
  const vet = earnedBy('old_vet');
  for (const id of ['first_frag', 'frags_10', 'frags_100', 'frags_500', 'win_1', 'win_10', 'win_50', 'heads_500', 'streak_10', 'acc_35', 'days_5', 'days_20', 'modes_3', 'owned_40', 'match_25']) assert.ok(vet.includes(id), id);
  for (const id of ['frags_2500', 'streak_20', 'acc_50', 'boost_1', 'speed_30', 'odd_gg', 'worn_3']) assert.ok(!vet.includes(id), id);
  assert.ok(earnedBy('old_max').includes('streak_20'));
  assert.deepEqual(earnedBy('old_fresh'), []);
  assert.deepEqual(earnedBy('old_one'), ['first_frag', 'first_head', 'match_1']);
  const ents = econ.entitlementsFor('old_vet');
  for (const id of ['card.kiln', 'border.rivet', 'title.killswitch', 'card.glasswork']) assert.equal(ents.has(id), id !== 'title.killswitch', id);
  // Quietly: nothing in anyone's inbox but the cases of their levels.
  assert.equal((sqlite.prepare(`SELECT COUNT(*) AS n FROM instagib_inbox WHERE title NOT LIKE '% free case%'`).get() as { n: number }).n, 0);
});

type Gift = { player_id: string; kind: string; title: string; body: string; reward: string };
const GIFTS = `SELECT player_id, kind, title, body, reward FROM instagib_inbox WHERE letter IS NULL ORDER BY player_id, id`;
test('the free cases of levels already passed come as one gift', () => {
  const gifts = sqlite.prepare(GIFTS).all() as Gift[];
  const given = Object.fromEntries(gifts.map((g) => [g.player_id, JSON.parse(g.reward).rolls]));
  assert.equal(gifts.length, Object.keys(given).length, 'one each');
  assert.deepEqual(given, { l7: 2, l30: 7, l60: 20, reset_30: 9, reset_60: 24, old_mid: 5, old_vet: 19, old_max: 17, old_staff: 2 });
  assert.deepEqual(gifts.find((g) => g.player_id === 'l60'), { player_id: 'l60', kind: 'gift', title: '20 free cases', body: 'Levels 2 to 60', reward: '{"rolls":20}' });
  // With it, an old account has had exactly what a new one gets by that level. What
  // the reset gave over three was for lost items, and comes on top.
  for (const { id, level, start, had } of STOOD) {
    if (id === 'ghost') continue;
    const fresh = `fresh_${id}`;
    db.createUser({ id: fresh, username: fresh, usernameLower: fresh, pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() });
    sqlite.prepare('UPDATE instagib_stats SET total_xp = ? WHERE player_id = ?').run(totalXpForLevel(level), fresh);
    db.getProfile(fresh);
    const now = econ.econState(fresh).freeRolls + (level > 1 ? FIRST_MATCH_CASES : 0);
    const extra = start[1] - 3;
    assert.equal(had + (given[id] ?? 0), Math.max(had, now + extra), id);
    assert.equal(rewards.inboxOf(fresh).messages.length, 0, 'a new account gets no gift');
  }
});

test('the gift pays once, and only its owner', () => {
  const gift = rewards.inboxOf('l30').messages.find((m) => / free cases$/.test(m.title))!;
  const before = econ.econState('l30').freeRolls;
  assert.deepEqual(rewards.claimMessage('', gift.id), { ok: false, error: 'guest' });
  assert.deepEqual(rewards.claimMessage('l7', gift.id), { ok: false, error: 'not_found' });
  assert.ok(rewards.claimMessage('l30', gift.id).ok);
  assert.deepEqual(rewards.claimMessage('l30', gift.id), { ok: false, error: 'claimed' });
  assert.equal(econ.econState('l30').freeRolls, before + 7);
  assert.deepEqual(rewards.inboxOf('').messages, []);
});

const boot = (dir: string, print = '') =>
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `await import('./server/db.ts'); const { sqlite } = await import('./server/sqlite.ts'); ${print}; process.exit(0)`], {
    cwd: new URL('..', import.meta.url), env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8', stdio: 'pipe',
  });

test('a crash halfway gives nothing, and the next start gives it once', () => {
  const look = <T>(f: (h: Database.Database) => T): T => {
    const h = new Database(join(crashDir, 'instagib.sqlite'));
    try {
      return f(h);
    } finally {
      h.close();
    }
  };
  const road = (h: Database.Database) => ({
    gifts: h.prepare('SELECT COUNT(*) AS n FROM instagib_inbox').get(), items: h.prepare(`SELECT COUNT(*) AS n FROM instagib_items WHERE origin = 'road'`).get(),
    done: h.prepare(`SELECT COUNT(*) AS n FROM instagib_meta WHERE k = 'road_v4_at'`).get(),
  });
  const before = look((h) => {
    h.exec(`CREATE TRIGGER crash BEFORE INSERT ON instagib_inbox WHEN (SELECT COUNT(*) FROM instagib_inbox) = 3 BEGIN SELECT RAISE(ABORT, 'crash halfway'); END`);
    return road(h);
  });
  assert.throws(() => boot(crashDir), /crash halfway/);
  assert.deepEqual(look(road), before);
  look((h) => h.exec('DROP TRIGGER crash'));
  boot(crashDir);
  boot(crashDir);
  assert.deepEqual(look((h) => h.prepare(GIFTS).all()), sqlite.prepare(GIFTS).all());
  assert.deepEqual(look((h) => h.prepare('SELECT title, player_id FROM instagib_letters').all()), [{ title: 'The big update', player_id: '' }]);
});

test('the case promises start from the opens people already made', () => {
  const rows = sqlite.prepare(`SELECT e.to_id AS id, i.def AS def FROM instagib_item_events e JOIN instagib_items i ON i.uid = e.uid WHERE e.kind = 'mint' AND i.origin = 'case' ORDER BY e.id`).all() as { id: string; def: string }[];
  assert.ok(rows.length > 50);
  for (const id of new Set(rows.map((r) => r.id))) {
    const tiers = rows.filter((r) => r.id === id).map((r) => TIERS.indexOf(catalog.itemDef(r.def)!.tier));
    const since = (t: 'epic' | 'legendary' | 'relic') => tiers.length - 1 - tiers.findLastIndex((n) => n >= TIERS.indexOf(t));
    assert.deepEqual(econ.caseLuck(id), { opens: tiers.length, epic: since('epic'), legendary: since('legendary'), relic: since('relic') }, id);
  }
});

test('an achievement whose item this build does not know is kept for later', () => {
  for (const a of feats.ACHIEVEMENTS) {
    const goods = (a.gives ?? []).filter((id) => !ENTITLED_SLOTS.has(catalog.itemDef(id)?.slot ?? 'hat'));
    if (goods.length === 0 || !earnedBy('old_vet').includes(a.id)) continue;
    const due = (sqlite.prepare('SELECT items_due AS d FROM instagib_achievements WHERE player_id = ? AND id = ?').get('old_vet', a.id) as { d: number }).d;
    const unknown = goods.filter((id) => !catalog.itemDef(id));
    assert.equal(due, unknown.length > 0 ? 1 : 0, a.id);
    for (const id of goods) if (catalog.itemDef(id)) assert.equal(econ.inventoryOf('old_vet').filter((i) => i.def === id && !i.tradable).length, 1, id);
  }
  assert.doesNotThrow(() => ach.settleDueItems());
  assert.ok(db.getProfile('old_vet').level > 1);
});

test('a second boot changes nothing', () => {
  const sum = `SELECT (SELECT COUNT(*) FROM instagib_achievements) || '|' || (SELECT SUM(credits) FROM instagib_stats) || '|' || (SELECT COUNT(*) FROM instagib_items) || '|' || (SELECT SUM(free_rolls) FROM instagib_stats) || '|' || (SELECT COUNT(*) FROM instagib_inbox) || '|' || (SELECT COUNT(*) FROM instagib_letters) AS s`;
  const before = (sqlite.prepare(sum).get() as { s: string }).s;
  const out = boot(dataDir, `console.log('SUM ' + sqlite.prepare(${JSON.stringify(sum)}).get().s)`);
  assert.equal(out.match(/SUM (.*)/)?.[1], before);
});

test('the open trade and the listing still go through', () => {
  const t = (was.trades as { id: number; to_id: string }[])[0];
  const r = trades.acceptTrade(t.to_id, t.id);
  assert.equal(r.ok, true);
  const l = (was.listings as { id: number; seller_id: string; price: number; uid: string }[]).find((x) => x.seller_id === 'old_max')!;
  econ.addCredits('old_mid', 5000);
  const b = market.buyListing('old_mid', l.id);
  assert.equal(b.ok, true);
  assert.equal(econ.getItemRow(l.uid)?.owner_id, 'old_mid');
});
