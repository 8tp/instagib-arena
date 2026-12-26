// Every row of a board says what that player wears, in the shape a match sends it.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { account, testEnv } from './helpers/server';

testEnv('board-looks');
const { sqlite } = await import('../server/sqlite');
const placed = () => sqlite.exec('UPDATE instagib_ranked SET games = 5'); // the ladder has nobody before that
const db = await import('../server/db');
const econ = await import('../server/economy');
const { ITEM_DEFS, itemDef } = await import('../src/game/items/catalog');
const { createGuest } = await import('../server/guests');
const { NO_NAME } = await import('../server/guest-color');
const { leaderboardRouter } = await import('../server/leaderboard');
const { rankedRouter } = await import('../server/ranked');
const { saveRun, weeklyRouter } = await import('../server/weekly');
const { weekOf, weekStart } = await import('../src/game/training/weekly');
// In this process, so the last test can count the queries.
const web = createServer(express().use(cookieParser()).use('/api', leaderboardRouter, rankedRouter, weeklyRouter));
await new Promise<void>((up) => web.listen(0, '127.0.0.1', up));
let cookie = '';

const week = weekOf(Date.now());
const BOARDS = [
  ...['all', 'weekly', 'daily'].flatMap((w) => ['kills', 'wins', 'accuracy', 'kd'].map((s) => `/api/leaderboard?window=${w}&sort=${s}&limit=100`)),
  '/api/ranked/leaderboard',
  '/api/weekly',
  `/api/weekly/race?week=${week}`,
];
type BoardRow = { id: string; looks?: Record<string, Record<string, unknown>> };
async function board(path: string): Promise<{ rows: BoardRow[]; mine: BoardRow | null }> {
  const d = await (await fetch(`http://127.0.0.1:${(web.address() as AddressInfo).port}${path}`, { headers: { Cookie: `igsession=${cookie}` } })).json();
  const rows: BoardRow[] = d.leaderboard ?? d.entries ?? d.board;
  // The weekly challenge says of you only your place.
  return { rows, mine: d.you?.entry ?? (d.me?.id ? d.me : rows.find((r) => r.id === 'full')) ?? null };
}

// On all boards: five full matches (the accuracy board's floor) with 100 kills (K/D's), one ranked duel, one
// weekly run, and one of "First to 20".
async function onBoards(id: string, name: string): Promise<string> {
  const token = await account(id, name);
  for (let i = 0; i < 5; i++) {
    db.recordMatch({ playerId: id, userName: name, kills: 20, deaths: 2, wins: 1, bestStreak: 2, headshots: 1, shotsFired: 10, shotsHit: 5, accuracy: 0.5, offline: false, finished: true, place: 1, players: 4, now: Date.now() });
  }
  saveRun(id, week, { points: 10, score: 10, medal: 0, ticks: 1, parted: null, gz: new Uint8Array(1) }, 0, Date.now());
  sqlite.prepare('INSERT INTO instagib_weekly_challenge (player_id, week_key, user_name, best_kills, updated_at) VALUES (?, ?, ?, 10, 1)').run(id, `s2:w:${new Date(weekStart(week)).toISOString().slice(0, 10).replaceAll('-', '')}`, name);
  return token;
}
const wear = (id: string, def: string, attrs = {}, quality: string[] = []) => {
  const it = econ.mintItem({ owner: id, def, attrs: attrs as never, quality: quality as never, origin: 'case' });
  assert.ok(econ.equipSlot(id, itemDef(def)!.slot, it.uid).ok, def);
  return it.uid;
};
const sold = (slot: string) => ITEM_DEFS.filter((d) => d.slot === slot && d.inCases);
const uids: string[] = [];

before(async () => {
  cookie = await onBoards('full', 'FullKit');
  for (const slot of ['hat', 'face', 'back', 'finish']) uids.push(wear('full', sold(slot)[0].id));
  assert.ok(econ.equipSlot('full', 'body', 'def:body.dart').ok);
  uids.push(wear('full', sold('beam')[0].id, {}, ['strange']));
  // Card parts, a title and a look that grows: owned through level, feats and rank.
  sqlite.prepare("UPDATE instagib_stats SET total_xp = 5000000 WHERE player_id = 'full'").run();
  const ents = [...econ.entitlementsFor('full')];
  for (const slot of ['card', 'cardBorder', 'cardFx', 'emblem', 'nameFont', 'title', 'announcer']) {
    const id = ents.find((e) => ITEM_DEFS.some((d) => d.id === e && d.slot === slot && !d.default && !e.endsWith('.none')));
    if (id) assert.ok(econ.equipSlot('full', slot, `def:${id}`).ok, id);
  }

  await onBoards('plain', 'PlainOne');
  await onBoards('painted', 'PaintedOne');
  assert.ok(econ.equipSlot('painted', 'dye', 'def:skin.jade').ok);
  await onBoards('fancy', 'FancyOne');
  uids.push(wear('fancy', sold('hat')[1].id, { effect: 'embers', seed: 7, tint: '#ff0000' }));
  uids.push(wear('fancy', sold('finish')[1].id, { sheen: 'x', ksEffect: 'y', seed: 3, festive: true }));

  await onBoards('staff', 'StaffOne');
  sqlite.prepare("UPDATE instagib_users SET is_admin = 1 WHERE id = 'staff'").run();
  const card = [...econ.entitlementsFor('staff')].find((e) => !econ.entitlementsFor('plain').has(e))!;
  assert.ok(econ.equipSlot('staff', ITEM_DEFS.find((d) => d.id === card)!.slot, `def:${card}`).ok);

  // Stored but no longer theirs: sold, given away, and a card part never earned.
  await onBoards('stale', 'StaleOne');
  const gone = wear('stale', sold('hat')[2].id), listed = wear('stale', sold('face')[1].id);
  sqlite.prepare("UPDATE instagib_items SET owner_id = 'plain' WHERE uid = ?").run(gone);
  sqlite.prepare("UPDATE instagib_items SET state = 'listed' WHERE uid = ?").run(listed);
  const map = { hat: gone, face: listed, card: `def:${card}`, back: 'nonsense', nope: 'x' };
  sqlite.prepare("UPDATE instagib_stats SET equipped_items = ? WHERE player_id = 'stale'").run(JSON.stringify(map));
  await onBoards('broken', 'BrokenOne');
  sqlite.prepare("UPDATE instagib_stats SET equipped_items = '{oops' WHERE player_id = 'broken'").run();

  for (const [w, l] of [['full', 'plain'], ['painted', 'fancy'], ['staff', 'stale'], ['full', 'broken']]) db.recordRankedResult(w, w, l, l);
  placed();
});
after(() => { web.close(); });

test('every row on every board wears what the player wears in a match', async () => {
  const seen = new Map<string, unknown>();
  for (const path of BOARDS) {
    const { rows, mine } = await board(path);
    assert.deepEqual(rows.map((r) => r.id).sort(), ['broken', 'fancy', 'full', 'painted', 'plain', 'staff', 'stale'], path);
    for (const r of rows) {
      if (seen.has(r.id)) assert.deepEqual(r.looks, seen.get(r.id), `${path} ${r.id}`);
      else seen.set(r.id, r.looks);
    }
    assert.equal(mine?.id, 'full', path);
    assert.deepEqual(mine?.looks, seen.get('full'), path);
  }
  // Compared last: reading one player's looks also tidies what is stored.
  for (const [id, looks] of seen) assert.deepEqual(looks, econ.looksFor(id), id);
  const full = seen.get('full') as object;
  for (const slot of ['hat', 'face', 'back', 'finish', 'beam', 'body', 'card', 'title']) assert.ok(slot in full, slot);
  assert.deepEqual(seen.get('painted'), { dye: { d: 'skin.jade' } });
  assert.deepEqual([seen.get('plain'), seen.get('stale'), seen.get('broken')], [{}, {}, {}]);
  assert.ok(Object.keys(seen.get('staff') as object).length === 1);
});

test('looks carry nothing but the look', async () => {
  for (const path of BOARDS) {
    for (const r of (await board(path)).rows) {
      const text = JSON.stringify(r.looks);
      for (const uid of uids) assert.ok(!text.includes(uid), path);
      assert.ok(!/@|\d+\.\d+\.\d+\.\d+|owner|email/.test(text), text);
      for (const look of Object.values(r.looks ?? {})) assert.deepEqual(Object.keys(look).filter((k) => !'deskfptr'.includes(k)), []);
    }
  }
});

test('a list read gives everybody the looks a match gives them, guests and strangers too', async () => {
  const guest = createGuest(NO_NAME);
  assert.ok(econ.looksFor(guest).dye);
  sqlite.prepare('DELETE FROM instagib_stats WHERE player_id = ?').run(guest);
  const ids = [guest, 'full', 'nobody', '', 'full'];
  const many = econ.loadoutsOf(ids);
  assert.deepEqual([...many.keys()], [guest, 'full', 'nobody']);
  for (const [id, looks] of many) assert.deepEqual(looks, econ.looksFor(id), id);
});

test('one query for the whole board, however long it is', async () => {
  const proto = Object.getPrototypeOf(sqlite.prepare('SELECT 1')) as Record<'all' | 'get', (...a: unknown[]) => unknown>;
  const { all, get } = proto;
  let looks = 0, total = 0;
  const watch = (run: typeof all) => function (this: { source: string }, ...a: unknown[]) {
    total++;
    if (/instagib_items|equipped_items/.test(this.source)) looks++;
    return run.apply(this, a);
  };
  const cost = async (path: string) => {
    looks = total = 0;
    proto.all = watch(all); proto.get = watch(get);
    try { await board(path); } finally { proto.all = all; proto.get = get; }
    return { looks, total };
  };
  const short: { looks: number; total: number }[] = [];
  for (const path of BOARDS) short.push(await cost(path));
  for (let i = 0; i < 40; i++) {
    await onBoards(`more${i}`, `More${i}`);
    db.recordRankedResult(`more${i}`, `More${i}`, 'plain', 'PlainOne');
  }
  placed();
  for (const [i, path] of BOARDS.entries()) {
    const long = await cost(path);
    assert.equal(long.looks, 1, path);
    assert.deepEqual(long, short[i], path);
  }
});
