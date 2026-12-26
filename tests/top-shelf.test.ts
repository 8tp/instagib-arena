// The Top Shelf: earned first, then bought, then bound. What nobody may get around.
//   node --import tsx --test tests/top-shelf.test.ts
import assert from 'node:assert/strict';
import { after, before as first, test } from 'node:test';
import { account, ORIGIN, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('top-shelf');
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const shelf = await import('../server/top-shelf');
const { listItem } = await import('../server/market');
const { createOffer } = await import('../server/trades');
const { createGuest, claimGuest } = await import('../server/guests');
const { wavedashAccount } = await import('../server/wavedash');
const { ON_SHELF, TOP_SHELF, shelfThing } = await import('../src/game/top-shelf');
const { itemDef, casePoolFor } = await import('../src/game/items/catalog');
const { CASES } = await import('../src/game/items/types');
const { totalXpForLevel } = await import('../src/game/progression');
const { CARS, DEFAULT_CAR } = await import('../src/game/hub/cars');

let server: TestServer;
first(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

type Delta = Parameters<typeof db.recordMatch>[0];
type Deeds = NonNullable<Delta['deeds']>;
const deeds = (over: Partial<Deeds> = {}): Deeds => ({ m: {}, mapId: 'causeway', mode: 'ffa', behind: 0, byOne: false, people: 5, rivals: ['x1', 'x2', 'guest'], ...over });
const match = (playerId: string, over: Partial<Delta> = {}): Delta => ({
  playerId, userName: 'x', kills: 0, deaths: 3, wins: 0, bestStreak: 0, headshots: 0, shotsFired: 0, shotsHit: 0, accuracy: 0,
  offline: false, finished: true, place: 5, players: 5, now: Date.now(), deeds: deeds(), ...over,
});
let seq = 0;
const player = (coins = 0): string => {
  const id = `shelf${++seq}`;
  db.createUser({ id, username: `Shelf${seq}`, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() - 90 * 86_400_000 });
  econ.ensureOnboarded(id);
  sqlite.prepare('UPDATE instagib_stats SET credits = ? WHERE player_id = ?').run(coins, id);
  return id;
};
const coinsOf = (id: string) => econ.econState(id).credits;
const row = (id: string, thing: string) => shelf.shelfOf(id).list.find((r) => r.id === thing);
const play = (id: string, n: number, over: Partial<Delta> = {}) => { let r!: ReturnType<typeof db.recordMatch>; for (let i = 0; i < n; i++) r = db.recordMatch(match(id, over)); return r; };
const itemsOf = (id: string) => sqlite.prepare('SELECT uid, def, tradable, state FROM instagib_items WHERE owner_id = ?').all(id) as { uid: string; def: string; tradable: number; state: string }[];
const setXp = (id: string, xp: number) => sqlite.prepare('UPDATE instagib_stats SET total_xp = ? WHERE player_id = ?').run(xp, id);

test('nothing on the shelf is in a case, for sale by itself, or may change hands', () => {
  for (const t of TOP_SHELF) {
    const d = itemDef(t.id);
    assert.ok(d, `${t.id} is an item`);
    assert.deepEqual([d.tradable, d.inCases, econ.buyPriceOf(d)], [false, false, null], t.id);
    for (const c of CASES) assert.ok(!casePoolFor(c.slots).some((x) => x.id === t.id), `${t.id} in ${c.id}`);
  }
});

test('given by staff it is bound as well, whatever box they tick', () => {
  const p = player();
  setXp(p, totalXpForLevel(20));
  sqlite.prepare('UPDATE instagib_stats SET total_games = 50 WHERE player_id = ?').run(p);
  for (const t of TOP_SHELF) {
    const r = econ.adminMint('staff', { player: p, def: t.id, bound: false } as never);
    assert.ok(r.ok, t.id);
    assert.equal(r.items[0].tradable, false, t.id);
    assert.deepEqual(listItem(p, r.items[0].uid, 5000), { ok: false, error: 'bound' });
    assert.equal(econ.salvageItems(p, [r.items[0].uid]).ok, false);
  }
  // Nor through any other door that makes items.
  assert.equal(econ.mintItem({ owner: p, def: 'gun.repeater', origin: 'admin', tradable: true }).tradable, false);
});

test('Curtains: 25 ended streaks, then it is bought, worn and theirs for good', () => {
  const p = player(2_000);
  const ends = { deeds: deeds({ m: { enders: 1 } }) };
  play(p, 24, ends);
  assert.deepEqual([row(p, 'parting.curtains')?.have, shelf.buyFromShelf(p, 'parting.curtains')], [24, { ok: false, error: 'not_earned' }]);
  assert.ok(play(p, 1, ends).shelf?.includes('parting.curtains'), 'the results say so');
  const r = shelf.buyFromShelf(p, 'parting.curtains');
  assert.ok(r.ok, JSON.stringify(r));
  const [mine] = itemsOf(p).filter((i) => i.def === 'parting.curtains');
  assert.equal(mine.tradable, 0);
  assert.ok(econ.equipSlot(p, 'parting', mine.uid).ok);
  assert.equal(econ.getInventory(p).looks.parting?.d, 'parting.curtains');
});

test('not without having earned it, whatever one pays', () => {
  const p = player(99_999);
  for (const t of TOP_SHELF) {
    const r = shelf.buyFromShelf(p, t.id);
    assert.deepEqual(r, { ok: false, error: t.stat === 'firstWave' ? 'unknown_def' : 'not_earned' }, t.id);
    assert.equal(econ.buyItem(p, t.id).ok, false, `${t.id} at the other counter`);
  }
  assert.deepEqual([shelf.buyFromShelf(p, 'hat.cap'), shelf.buyFromShelf(p, ''), shelf.buyFromShelf(p, '__proto__')].map((r) => !r.ok && r.error), ['unknown_def', 'unknown_def', 'unknown_def']);
  assert.equal(coinsOf(p), 99_999);
  assert.deepEqual(itemsOf(p).filter((i) => ON_SHELF.has(i.def)), []);
});

test('ten matches: said once, bought once, paid once, and then theirs for good', () => {
  const p = player(150);
  assert.equal(shelf.shelfNews(p), null);
  assert.equal(play(p, 9).shelf, undefined);
  assert.deepEqual(row(p, 'face.incognito'), { id: 'face.incognito', have: 9 });
  assert.deepEqual(play(p, 1).shelf, ['face.incognito'], 'the results say so');
  assert.equal(play(p, 1).shelf, undefined, 'once');
  assert.equal(shelf.shelfNews(p), 1);
  assert.deepEqual(row(p, 'face.incognito'), { id: 'face.incognito', have: 10, fresh: true });
  shelf.seeShelf(p);
  assert.equal(shelf.shelfNews(p), 0);

  sqlite.prepare('UPDATE instagib_stats SET credits = 199 WHERE player_id = ?').run(p);
  assert.deepEqual(shelf.buyFromShelf(p, 'face.incognito'), { ok: false, error: 'insufficient' });
  assert.equal(coinsOf(p), 199);
  sqlite.prepare('UPDATE instagib_stats SET credits = 450 WHERE player_id = ?').run(p);
  const r = shelf.buyFromShelf(p, 'face.incognito');
  assert.ok(r.ok);
  assert.deepEqual([r.credits, coinsOf(p), r.item.tradable], [250, 250, false]);
  assert.deepEqual(shelf.buyFromShelf(p, 'face.incognito'), { ok: false, error: 'already_owned' });
  assert.equal(coinsOf(p), 250, 'paid once');
  assert.deepEqual(row(p, 'face.incognito'), { id: 'face.incognito', have: 10, own: true });

  // Not sold, not traded, not salvaged.
  const other = player(9_999);
  const mine = itemsOf(p).filter((i) => i.def === 'face.incognito');
  assert.equal(mine.length, 1);
  const { uid } = mine[0];
  play(p, 30, { kills: 9 });
  play(other, 40, { kills: 9 });
  sqlite.prepare('UPDATE instagib_stats SET credits = 250 WHERE player_id = ?').run(p);
  assert.deepEqual(listItem(p, uid, 100), { ok: false, error: 'bound' });
  const offer = (from: string, o: object) => { const t = createOffer(from, { giveItems: [], giveCredits: 0, getItems: [], getCredits: 0, to: '', ...o }); return t.ok || t.error; };
  assert.equal(offer(p, { to: other.replace('s', 'S'), giveItems: [uid], getCredits: 10 }), 'item_bound');
  assert.equal(offer(other, { to: p.replace('s', 'S'), giveCredits: 10, getItems: [uid] }), 'partner_item_bound');
  const s = econ.salvageItems(p, [uid]);
  assert.deepEqual([s.ok, !s.ok && s.error, coinsOf(p)], [false, 'not_salvageable', 250]);
  assert.deepEqual(itemsOf(p).filter((i) => i.def === 'face.incognito'), [{ uid, def: 'face.incognito', tradable: 0, state: 'owned' }]);
  // And it can be worn.
  assert.equal(econ.equipSlot(p, 'face', uid).ok, true);
});

test('two at the same moment: one item, one price; and nothing for a guest or a stranger', async () => {
  const me = { id: 'shelfhttp', cookie: `igsession=${await account('shelfhttp', 'ShelfHttp')}` };
  econ.ensureOnboarded(me.id);
  play(me.id, 10);
  sqlite.prepare('UPDATE instagib_stats SET credits = 1000 WHERE player_id = ?').run(me.id);
  const post = (path: string, body: object, cookie = me.cookie) =>
    fetch(`${server.http}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const [a, b, none] = await Promise.all([post('/shelf/buy', { id: 'face.incognito' }), post('/shelf/buy', { id: 'face.incognito' }), post('/shelf/buy', { id: 'face.incognito' }, '')]);
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  assert.equal(none.status, 401);
  assert.equal(coinsOf(me.id), 800);
  assert.equal(itemsOf(me.id).filter((i) => i.def === 'face.incognito').length, 1);
  assert.equal((await post('/shelf/buy', { id: { $gt: '' } })).status, 400);
  // Somebody who isn't signed in sees all of it, but for the hat.
  const seen = await (await fetch(`${server.http}/api/shelf`)).json() as { list: { id: string; have: number }[] };
  assert.deepEqual(seen.list.map((r) => r.id), TOP_SHELF.filter((t) => t.stat !== 'firstWave').map((t) => t.id));
  assert.ok(seen.list.every((r) => r.have === (shelfThing(r.id)?.stat.startsWith('level') ? 1 : 0)), 'nobody is level 0');
});

test('what one did before counts, and a goal that is raised later takes nothing away', () => {
  const p = player();
  assert.equal(row(p, 'gun.pencil')?.have, 1, 'levels start at 1');
  setXp(p, totalXpForLevel(7));
  assert.equal(row(p, 'gun.pencil')?.have, 7);
  setXp(p, totalXpForLevel(60));
  assert.deepEqual(row(p, 'gun.repeater'), { id: 'gun.repeater', have: 60, fresh: true });
  setXp(p, 0);
  assert.equal(row(p, 'gun.repeater')?.have, 60, 'written down');
});

test('a perfect match: won, never hit, ten kills, at most half of them on bots, where anybody could come in', () => {
  const p = player();
  const had = () => row(p, 'gun.rosewindow')!.have;
  const good = { kills: 10, deaths: 0, wins: 1, deeds: deeds({ clean: true }) };
  play(p, 1, { ...good, kills: 9 });
  play(p, 1, { ...good, wins: 0 });
  play(p, 1, { ...good, deeds: deeds({ clean: false }) }); // hit once, or behind a closed door
  play(p, 1, { ...good, finished: false });
  play(p, 1, { ...good, offline: true });
  play(p, 1, { ...good, kills: 6, bots: { only: false, kills: 7, headshots: 0, won: true } } as never);
  play(p, 1, { ...good, kills: 0, wins: 0, bots: { only: true, kills: 20, headshots: 0, won: true } } as never);
  assert.equal(had(), 0);
  assert.ok(play(p, 1, { ...good, kills: 6, bots: { only: false, kills: 6, headshots: 0, won: true } } as never).shelf?.includes('gun.rosewindow'));
  assert.equal(had(), 1);
});

test('three wins on each map, and the best rank ever, once there is one', () => {
  const p = player();
  for (const m of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) play(p, 3, { kills: 5, wins: 1, deeds: deeds({ mapId: m }) });
  play(p, 2, { kills: 5, wins: 1, deeds: deeds({ mapId: 'h' }) });
  assert.equal(row(p, 'gun.shipinabottle')?.have, 7);
  play(p, 1, { kills: 5, wins: 1, deeds: deeds({ mapId: 'h' }) });
  assert.equal(row(p, 'gun.shipinabottle')?.have, 8);

  const rank = (games: number, peak: number) => sqlite.prepare(`INSERT INTO instagib_ranked (player_id, user_name, rating, peak, games, created_at, updated_at) VALUES (?, 'x', 1000, ?, ?, 1, 1)
    ON CONFLICT(player_id) DO UPDATE SET peak = excluded.peak, games = excluded.games`).run(p, peak, games);
  assert.equal(row(p, 'hat.laurels')?.have, 0);
  rank(4, 1300);
  assert.equal(row(p, 'hat.laurels')?.have, 0, 'still being placed');
  rank(5, 1199);
  assert.equal(row(p, 'hat.laurels')?.have, 2);
  sqlite.prepare('INSERT INTO instagib_ranked_seasons (player_id, season, rating, best, games, ended_at) VALUES (?, 0, 1100, 1200, 30, 1)').run(p);
  assert.equal(row(p, 'hat.laurels')?.have, 3, 'an older season counts');
});

// ── The First Wave Hat ───────────────────────────────────────────────────────
const RELEASE = Date.now() - 40 * 86_400_000;
const log = (id: string, ts: number, detail: object) => sqlite.prepare(`INSERT INTO instagib_audit (ts, event, actor_id, detail) VALUES (?, 'match', ?, ?)`).run(ts, id, JSON.stringify(detail));
const hat = 'hat.firstwave';

test('the hat is for who had played a match by the release, decided once', () => {
  // In the first three days after the release, opening this empty database has decided it already.
  sqlite.prepare(`DELETE FROM instagib_meta WHERE k = 'first_wave_at'`).run();
  const before = player(), left = player(), late = player(), careerOnly = player(), caughtUp = player(), none = player(), leftTwice = player();
  const guest = createGuest('Early Guest', RELEASE - 5_000);
  // Most players come through Wavedash: an account of its own, made at the first launch.
  const wave = wavedashAccount('wave-early', 'Surfer').id, waveLate = wavedashAccount('wave-late', 'Tourist').id;
  assert.match(wave, /^wd_/);
  for (const [id, at] of [[wave, RELEASE - 1], [waveLate, RELEASE + 1]] as const) {
    log(id, at, { kills: 1, partial: false });
    // Both have played since: their stats say nothing about who was here first.
    econ.ensureOnboarded(id);
    sqlite.prepare('UPDATE instagib_stats SET total_games = 9, updated_at = ? WHERE player_id = ?').run(Date.now(), id);
  }
  log(before, RELEASE - 1, { kills: 1, offline: true }); // the old version said nothing about `partial` for these
  log(left, RELEASE - 1, { kills: 1, partial: true });
  log(late, RELEASE, { kills: 1, partial: false });
  log(guest, RELEASE - 1, { kills: 1, partial: false });
  sqlite.prepare('UPDATE instagib_stats SET total_games = 2, updated_at = ? WHERE player_id = ?').run(RELEASE - 1, careerOnly);
  sqlite.prepare(`INSERT INTO instagib_achievements (player_id, id, at, src) VALUES (?, 'match_1', 1, 'catchup')`).run(caughtUp);
  // Known three times over: still one hat.
  for (const at of [RELEASE - 3, RELEASE - 2]) log(leftTwice, at, { kills: 1, partial: true });
  sqlite.prepare('UPDATE instagib_stats SET total_games = 2, updated_at = ? WHERE player_id = ?').run(RELEASE - 1, leftTwice);
  sqlite.prepare(`INSERT INTO instagib_achievements (player_id, id, at, src) VALUES (?, 'match_1', 1, 'catchup')`).run(leftTwice);
  const letter = (at: number) => sqlite.prepare(`INSERT INTO instagib_meta (k, v) VALUES ('letter_v2_at', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).run(String(at));

  letter(RELEASE + 60_000);
  assert.equal(shelf.writeFirstWave(0), null, 'the release day is not set');
  assert.equal(shelf.writeFirstWave(RELEASE, RELEASE - 1), null, 'nor before it');
  assert.equal(shelf.writeFirstWave(RELEASE - 30 * 86_400_000), null, 'a slip of the pen');
  assert.equal(shelf.shelfOf(before).list.some((r) => r.id === hat), false);
  // 2.0 has been out for 40 days when the shelf comes: that changes nothing.
  assert.equal(shelf.writeFirstWave(RELEASE), 7);

  for (const id of [before, left, leftTwice, careerOnly, caughtUp, wave]) assert.deepEqual(row(id, hat), { id: hat, have: 1, fresh: true });
  for (const id of [late, none, waveLate]) {
    assert.equal(row(id, hat), undefined, 'not shown at all');
    assert.deepEqual(shelf.buyFromShelf(id, hat), { ok: false, error: 'unknown_def' });
  }
  // Whatever the clock, the constant or the log say later.
  log(none, RELEASE - 1, { kills: 1, partial: false });
  assert.equal(shelf.writeFirstWave(RELEASE), null);
  assert.equal(shelf.writeFirstWave(RELEASE + 86_400_000), null);
  assert.equal(row(none, hat), undefined);

  assert.equal(shelf.buyFromShelf(wave, hat).ok, true);
  assert.equal(coinsOf(before), 0);
  const r = shelf.buyFromShelf(before, hat);
  assert.ok(r.ok);
  assert.deepEqual([r.price, r.item.tradable, coinsOf(before)], [0, false, 0]);
  assert.deepEqual(shelf.buyFromShelf(before, hat), { ok: false, error: 'already_owned' });
  assert.equal(econ.salvageItems(before, [r.item.uid]).ok, false);

  // The guest keeps the right to it with the account they make of themselves.
  assert.equal(claimGuest(guest, { username: 'EarlyGuest', pwHash: '00', pwSalt: 'x', email: null } as never), 'ok');
  assert.equal(shelf.buyFromShelf(guest, hat).ok, true);
});

test('the cars: what each wants and costs, and the one that is bought is the one that parks', () => {
  assert.deepEqual(TOP_SHELF.filter((t) => t.id.startsWith('car.')).map((t) => [t.id, t.stat, t.goal, t.price]), [
    ['car.monster', 'rushHours', 10, 0], ['car.pickup', 'level', 10, 300], ['car.muscle', 'level', 40, 1500], ['car.sports', 'level', 60, 3000], ['car.super', 'levelOrMaster', 100, 8000],
  ]);
  assert.deepEqual(CARS.filter((c) => !ON_SHELF.has(c.id)).map((c) => c.id), [DEFAULT_CAR], 'everybody has the one that is not there');
  const p = player(300);
  setXp(p, totalXpForLevel(10) - 1);
  assert.deepEqual(shelf.buyFromShelf(p, 'car.pickup'), { ok: false, error: 'not_earned' });
  setXp(p, totalXpForLevel(10));
  const r = shelf.buyFromShelf(p, 'car.pickup');
  assert.ok(r.ok);
  assert.deepEqual([r.credits, r.item.tradable, econ.carOf(p)], [0, false, DEFAULT_CAR]);
  assert.ok(econ.equipSlot(p, 'car', r.item.uid).ok);
  assert.equal(econ.carOf(p), 'car.pickup');
});

test('the Supercar: level 100, or once Master in ranked', () => {
  const ranked = (id: string, peak: number, games = 5) => sqlite.prepare(`INSERT INTO instagib_ranked (player_id, user_name, rating, peak, games, created_at, updated_at) VALUES (?, 'x', 1000, ?, ?, 1, 1)`).run(id, peak, games);
  const [level, near, master, diamond, few] = [player(), player(), player(), player(), player()];
  setXp(level, totalXpForLevel(100));
  setXp(near, totalXpForLevel(99));
  setXp(diamond, totalXpForLevel(31));
  ranked(master, 1800);
  ranked(diamond, 1799);
  ranked(few, 1900, 4);
  assert.deepEqual([level, near, master, diamond, few].map((id) => row(id, 'car.super')?.have), [100, 99, 100, 31, 1]);
  assert.deepEqual([level, near, master].map((id) => { const r = shelf.buyFromShelf(id, 'car.super'); return r.ok || r.error; }), ['insufficient', 'not_earned', 'insufficient']);
});

test('ten Rush hours: each counts once, with a match played to its end, and the truck is free', () => {
  const p = player();
  const have = () => row(p, 'car.monster')?.have;
  play(p, 3, { rush: 'rush-2027-01-01' });
  assert.equal(have(), 1, 'three matches in one');
  play(p, 1);
  play(p, 1, { rush: 'rush-2027-01-02', finished: false });
  assert.equal(have(), 1, 'none, and one left early');
  for (let d = 2; d < 10; d++) play(p, 2, { rush: `rush-2027-01-0${d}` });
  assert.equal(have(), 9);
  assert.deepEqual(shelf.buyFromShelf(p, 'car.monster'), { ok: false, error: 'not_earned' });
  assert.ok(play(p, 1, { rush: 'rush-2027-01-10' }).shelf?.includes('car.monster'));
  sqlite.prepare('UPDATE instagib_stats SET credits = 0 WHERE player_id = ?').run(p);
  assert.ok(shelf.buyFromShelf(p, 'car.monster').ok);
  assert.equal(coinsOf(p), 0);
});

test('a start shortly before the release hands the hat out at the release', async () => {
  const p = player(), release = Date.now() + 150;
  log(p, release - 1000, { kills: 1, partial: false });
  sqlite.prepare(`DELETE FROM instagib_meta WHERE k = 'first_wave_at'`).run();
  sqlite.prepare(`UPDATE instagib_meta SET v = ? WHERE k = 'letter_v2_at'`).run(String(Date.now()));
  shelf.firstWave(release);
  assert.equal(row(p, hat), undefined);
  await new Promise((done) => setTimeout(done, 400));
  assert.ok(row(p, hat));
});

test('perfect matches from before anybody counted them come out of the log, once', () => {
  const p = player(), q = player();
  const ok = { kills: 12, deaths: 0, won: true, offline: false, partial: false };
  log(p, 1, ok);
  log(p, 2, { ...ok, kills: 6, botKills: 6 });
  log(q, 1, { ...ok, deaths: 1 });
  log(q, 2, { ...ok, kills: 9 });
  log(q, 3, { ...ok, won: false });
  log(q, 4, { ...ok, offline: true });
  log(q, 5, { ...ok, partial: true });
  log(q, 6, { ...ok, kills: 5, botKills: 6 });
  log(q, 7, { ...ok, botDeaths: 1 });
  log('nobody', 1, ok); // their account is gone
  sqlite.prepare(`INSERT INTO instagib_audit (ts, event, actor_id, detail) VALUES (8, 'match', ?, 'not json')`).run(q);
  sqlite.prepare(`DELETE FROM instagib_meta WHERE k = 'shelf_at'`).run();
  assert.equal(shelf.catchUpShelf(), 1);
  assert.equal(shelf.catchUpShelf(), 0);
  const { shelfStats } = shelfAch;
  assert.deepEqual([shelfStats(p).perfect, shelfStats(q).perfect], [2, 0]);
});
const shelfAch = await import('../server/achievements');

test('every goal can be reached, and prices are whole coins', () => {
  for (const t of TOP_SHELF) {
    assert.ok(Number.isInteger(t.price) && t.price >= 0 && t.goal > 0, t.id);
    assert.equal(shelfThing(t.id), t);
    if (t.id !== 'car.monster' && t.stat !== 'firstWave') assert.ok(t.price > 0, `${t.id} costs something`);
  }
});
