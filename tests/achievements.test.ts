// Achievements: what counts, what is paid, and that nothing is paid twice.
//   node --import tsx --test tests/achievements.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-achievements-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';

const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const ach = await import('../server/achievements');
const deeds = await import('../server/deeds');
const { newWatch } = await import('../server/movement-watch');
const list = await import('../src/game/achievements');
const { ITEM_DEFS, itemDef } = await import('../src/game/items/catalog');
const { ENTITLED_SLOTS } = await import('../src/game/items/types');
const { cosmeticById, sourceLabel } = await import('../src/game/cosmetics');
const { EARNED_RANKS } = await import('../src/game/earned-looks');

after(() => {
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
});

let seq = 0;
function account(): string {
  const id = `a${++seq}`;
  db.createUser({ id, username: `Player${seq}`, usernameLower: `player${seq}`, pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() });
  return id;
}
type Delta = Parameters<typeof db.recordMatch>[0];
type Deeds = NonNullable<Delta['deeds']>;
const tally = (over: Partial<Deeds> = {}): Deeds => ({ m: {}, mapId: 'causeway', mode: 'ffa', behind: 0, byOne: false, people: 5, rivals: ['x1', 'x2', 'x3', 'guest'], ...over });
const match = (playerId: string, over: Partial<Delta> = {}): Delta => ({
  playerId, userName: 'x', kills: 0, deaths: 0, wins: 0, bestStreak: 0, headshots: 0, shotsFired: 0, shotsHit: 0, accuracy: 0,
  offline: false, finished: true, place: 5, players: 5, now: Date.now(), deeds: tally(), ...over,
});
const ids = (r: { achievements?: { id: string }[] }) => (r.achievements ?? []).map((a) => a.id).sort();
const has = (p: string) => new Set(ach.earnedOf(p).keys());

test('the list is sound', () => {
  assert.equal(new Set(list.ACHIEVEMENTS.map((a) => a.id)).size, list.ACHIEVEMENTS.length);
  assert.ok(list.ACHIEVEMENTS.length >= 60);
  assert.ok(list.ACHIEVEMENTS.filter((a) => a.hidden).length >= 12);
  for (const a of list.ACHIEVEMENTS) {
    assert.ok(a.how.length <= 44, `${a.id}: keep it to a few words`);
    for (const g of a.gives ?? []) {
      const d = itemDef(g);
      if (d) assert.equal(d.inCases, false, `${g} is a reward and a random drop`);
      else assert.match(g, /^(hat\.bottlecap|hat\.crown\.(paper|foil|brass|glass)|back\.aapack|rail\.(nightbus|sherbet|kingfisher))$/, `${g} is not a known item`);
    }
  }
  // Every card part says how to get it.
  for (const d of list.ACHIEVEMENTS.flatMap((a) => a.gives ?? [])) {
    const c = cosmeticById(d);
    if (c) assert.ok(sourceLabel(c.source).length > 0, d);
  }
});

test('a match earns, pays and unlocks once', () => {
  const p = account();
  const d = match(p, { kills: 12, headshots: 1, bestStreak: 6, deeds: tally({ m: { frags: 12, heads: 1, streak: 6, boosts: 3, doubles: 1 } }) });
  const r = db.recordMatch(d);
  assert.deepEqual(ids(r), ['boost_1', 'double_1', 'first_frag', 'first_head', 'frags_10', 'match_1', 'streak_3', 'streak_5']);
  assert.equal(r.achievements!.reduce((n, a) => n + a.credits, 0), 80);
  assert.ok(r.newUnlocks.includes('cardfx.embers'));
  assert.ok(econ.entitlementsFor(p).has('emblem.rocket'));
  assert.equal(econ.equipSlot(p, 'cardFx', 'def:cardfx.embers').ok, true);
  assert.equal(econ.equipSlot(p, 'cardBorder', 'def:border.chain').ok, false);
  const again = db.recordMatch({ ...d, kills: 11 }); // (the same score twice is an achievement of its own)
  assert.deepEqual(ids(again), []);
  // Asking again by every other road pays nothing either.
  const before = econ.econState(p).credits;
  assert.deepEqual(ach.checkAccount(p), []);
  assert.equal(ach.catchUpAchievements().awarded, 0);
  assert.equal(econ.econState(p).credits, before);
});

test('progress adds up over matches, and bests are kept', () => {
  const p = account();
  for (let i = 0; i < 4; i++) db.recordMatch(match(p, { deeds: tally({ m: { frags: 24, speed: i === 1 ? 17 : 12, metres: 11_000 } }) }));
  assert.ok(!has(p).has('frags_100') && has(p).has('speed_15') && has(p).has('marathon'));
  const page = ach.achievementsOf(p, []);
  assert.equal(page.list.find((a) => a.id === 'frags_100')!.have, 96);
  assert.equal(page.list.find((a) => a.id === 'speed_20')!.have, 17);
  db.recordMatch(match(p, { deeds: tally({ m: { frags: 4 } }) }));
  assert.ok(has(p).has('frags_100'));
});

test('a match against bots earns only the starter ones', () => {
  const p = account();
  const r = db.recordMatch(match(p, { offline: true, deeds: undefined, kills: 999, headshots: 999, bestStreak: 99, boosts: 9, wins: 1, shotsFired: 999, shotsHit: 999, accuracy: 100 }));
  assert.deepEqual(ids(r), ['boost_1', 'first_frag', 'first_head', 'match_1', 'streak_3']);
  assert.ok(r.achievements!.every((a) => list.achievementById(a.id)!.solo));
});

test('the same pair cannot mint wins', () => {
  const p = account();
  const now = Date.UTC(2026, 11, 20, 12);
  const duel = (rival: string, at = now) => db.recordMatch(match(p, { wins: 1, place: 1, players: 2, now: at, deeds: tally({ mode: 'duel', people: 2, rivals: [rival] }) }));
  for (let i = 0; i < 9; i++) duel('friend');
  assert.ok(!has(p).has('win_10'));
  assert.equal(ach.achievementsOf(p, []).list.find((a) => a.id === 'win_10')!.have, 3);
  for (let d = 1; d <= 3; d++) for (let i = 0; i < 3; i++) duel('friend', now + d * 86_400_000);
  assert.ok(has(p).has('win_10'));
});

test('farming one player runs dry', () => {
  const me = { id: 'm', deeds: deeds.newDeeds(), watch: newWatch(), mStreak: 1, admin: false, respawnAt: 0, lastRecoverMs: 0, lastTauntMs: 0, looks: {} };
  const you = { ...me, id: 'y', deeds: deeds.newDeeds() };
  for (let i = 0; i < 40; i++) deeds.deedFrag(me, you, { now: i * 10_000, metres: 10, head: false, weight: i < 5 ? 1 : 0.05, ended: 0 });
  assert.ok((me.deeds.m.frags ?? 0) < 8);
});

test('moments are spotted as they happen, once', () => {
  const base = () => ({ deeds: deeds.newDeeds(), watch: newWatch(), mStreak: 0, admin: false, respawnAt: 0, lastRecoverMs: 0, lastTauntMs: 0, looks: {} });
  const me = { ...base(), id: 'm' };
  const you = { ...base(), id: 'y', admin: true };
  deeds.deedsReset(me.deeds, { view: { frags: 9 }, earned: ['first_frag'] });
  for (let i = 0; i < 8; i++) deeds.deedMiss(me);
  const shot = (now: number, over = {}) => {
    me.mStreak += 1;
    return deeds.deedFrag(me, you, { now, metres: 60, head: true, weight: 1, ended: 5, ...over });
  };
  assert.deepEqual(shot(100_000).sort(), ['ender_1', 'far_1', 'first_head', 'frags_10', 'odd_drought', 'odd_staff']);
  assert.deepEqual(shot(102_000), ['double_1']);
  assert.deepEqual(shot(104_000).sort(), ['streak_3', 'triple_1']);
  // Five unanswered deaths, then the answer.
  for (let i = 0; i < 5; i++) deeds.deedFrag(you, me, { now: 200_000 + i * 9000, metres: 9, head: false, weight: 1, ended: 0 });
  assert.ok(shot(300_000).includes('odd_nemesis'));
  // A guest is counted, never told.
  const guest = { ...base(), id: 'g' };
  assert.deepEqual(deeds.deedFrag(guest, you, { now: 1, metres: 60, head: true, weight: 1, ended: 5 }), []);
  assert.equal(guest.deeds.m.frags, 1);
});

test('hidden ones stay hidden, and only earned ones can be pinned', () => {
  const p = account();
  const page = ach.achievementsOf(p, []);
  assert.equal(page.hiddenLeft, list.ACHIEVEMENTS.filter((a) => a.hidden).length);
  assert.ok(!page.list.some((a) => list.achievementById(a.id)!.hidden));
  assert.deepEqual(ach.earnNow(p, 'gg').map((a) => a.id), ['odd_gg']);
  assert.deepEqual(ach.earnNow(p, 'gg'), []);
  assert.deepEqual(ach.cleanPins(p, ['odd_gg', 'odd_gg', 'streak_20', 5, 'nope']), ['odd_gg']);
  assert.equal(ach.achievementsOf(p, []).hiddenLeft, page.hiddenLeft - 1);
  assert.equal(page.list[0].share, undefined); // too few players to say
});

test('Afterburner and Coil Marks: worn like a title, at the best rank reached', () => {
  const p = account();
  const mark = { d: 'mark.coil' };
  assert.deepEqual(econ.equipSlot(p, 'mark', 'def:mark.coil'), { ok: false, error: 'not_owned' });
  assert.deepEqual(econ.equipSlot(p, 'trail', 'def:trail.afterburner'), { ok: false, error: 'not_owned' });
  assert.deepEqual(econ.getInventory(p).ranks, {});
  const frag = (frags: number, m = {}) => db.recordMatch(match(p, { kills: 5, deeds: tally({ m: { frags, ...m } }) }));

  frag(12, { speed: 16 });
  assert.ok(econ.equipSlot(p, 'mark', 'def:mark.coil').ok && econ.equipSlot(p, 'trail', 'def:trail.afterburner').ok);
  assert.deepEqual(econ.equipSlot(p, 'hat', 'def:mark.coil'), { ok: false, error: 'slot_mismatch' });
  const worn = () => [econ.looksFor(p).mark, econ.looksFor(p).trail];
  assert.deepEqual(worn(), [{ ...mark, r: 1 }, { d: 'trail.afterburner', r: 1 }]);
  // The rank follows by itself, and never drops.
  frag(500, { speed: 31 });
  assert.deepEqual(worn(), [{ ...mark, r: 3 }, { d: 'trail.afterburner', r: 3 }]);
  frag(1, { speed: 11 });
  frag(2000, { metres: 1_000_000 });
  assert.deepEqual(worn(), [{ ...mark, r: 4 }, { d: 'trail.afterburner', r: 4 }]);
  assert.deepEqual(econ.getInventory(p).ranks, { 'mark.coil': 4, 'trail.afterburner': 4 });
  // What a client asks for when it joins gets the server's rank, not its own.
  assert.deepEqual(econ.resolveTokens(p, ['def:mark.coil', 'def:trail.afterburner']).looks, econ.looksFor(p));
  assert.deepEqual(econ.guestLoadout(['def:mark.coil', 'def:trail.afterburner']).looks, {});
  // Never an item: nothing minted, nothing to trade, sell or drop.
  assert.ok(!econ.inventoryOf(p).some((i) => /^(mark|trail)\./.test(i.def)));
  for (const id of ['mark.coil', 'trail.afterburner']) assert.ok(!itemDef(id)!.tradable && !itemDef(id)!.inCases && econ.buyPriceOf(itemDef(id)!) === null, id);
  // Off again.
  assert.ok(econ.equipSlot(p, 'mark', null).ok && econ.equipSlot(p, 'trail', 'def:trail.none').ok);
  assert.deepEqual(worn(), [undefined, undefined]);
});

test('every rank of a look that grows has one achievement', () => {
  for (const [id, ranks] of Object.entries(EARNED_RANKS)) {
    for (let r = 1; r <= ranks.length; r++) assert.equal(list.ACHIEVEMENTS.filter((a) => a.rank === r && a.gives?.includes(id)).length, 1, `${id} ${r}`);
  }
});

test('a guest sees what they would have earned, and nothing is written', () => {
  const n = () => (sqlite.prepare('SELECT COUNT(*) AS n FROM instagib_achievements').get() as { n: number }).n;
  const before = n();
  const r = db.recordMatch(match('', { kills: 2, deeds: tally({ m: { frags: 2 } }) }));
  assert.equal(r.saved, false);
  assert.deepEqual(ids(r), ['first_frag', 'match_1']);
  assert.equal(n(), before);
  assert.ok([...ENTITLED_SLOTS].every((s) => s !== 'hat'));
});

test('the editor: every part is listed, yours first, the rest with how to get it', async () => {
  const { CARD_SLOTS, cardOptions } = await import('../src/profile/card-options');
  const own = { entitlements: ['border.rivet'], items: [{ uid: 'u1', def: 'name.crimson', state: 'owned' }] as never[] };
  for (const { slot } of CARD_SLOTS) {
    const all = cardOptions(slot, own);
    assert.ok(all.length > 3 && all[0].owned, slot);
    assert.equal(all.findIndex((o) => !o.owned) + all.filter((o) => !o.owned).length, all.length, `${slot}: yours come first`);
    for (const o of all) {
      assert.equal(!!o.token, o.owned, o.id);
      assert.ok(o.owned ? !o.how : o.how.length > 0 && o.how.length <= 44, `${o.id}: ${o.how}`);
    }
  }
  assert.equal(cardOptions('cardBorder', own).find((o) => o.id === 'border.rivet')?.token, 'def:border.rivet');
  // A hidden achievement's reward does not give it away.
  const hidden = list.ACHIEVEMENTS.find((a) => a.hidden && a.gives?.some((g) => g.startsWith('title.')));
  if (hidden) assert.equal(cardOptions('title', own).find((o) => o.id === hidden.gives!.find((g) => g.startsWith('title.')))?.how, 'Hidden');
});

test('a card says only what the server knows', async () => {
  const cards = await import('../server/cards');
  const p = account();
  db.recordMatch(match(p, { kills: 12, wins: 1, bestStreak: 6, deeds: tally({ m: { frags: 12, streak: 6, far: 2 } }) }));
  const who = { name: 'Player', level: 3, title: '', admin: false, verified: false };
  // An old client's claim: the labels are a choice, the values are not.
  const claimed = [{ label: 'KILLS', value: '99999' }, { label: 'WINS', value: '9' }, { label: 'MADE UP', value: '1' }];
  assert.deepEqual(cards.cardFor(p, who, {}, claimed).stats, [{ label: 'KILLS', value: '12' }, { label: 'WINS', value: '1' }]);
  assert.equal(cards.cardSaved(p), false);
  const prefs = cards.setCardPrefs(p, { stats: ['far', 'feats', 'far', 'nope', 'kd', 'kills'], pins: ['frags_10', 'streak_20', 'frags_10', 'first_frag'] });
  assert.deepEqual(prefs, { stats: ['far', 'feats', 'kd'], pins: ['frags_10', 'first_frag'] });
  assert.equal(cards.cardSaved(p), true);
  assert.deepEqual(cards.cardFor(p, who, {}, claimed).stats.map((s) => s.label), ['LONG SHOTS', 'ACHIEVEMENTS', 'K/D']);
  // Parts: worn only when owned, and gone from the card when they are not.
  assert.equal(econ.equipSlot(p, 'cardBorder', 'def:border.chain').ok, false);
  assert.equal(econ.equipSlot(p, 'emblem', 'def:emblem.reticle').ok, true);
  sqlite.prepare(`UPDATE instagib_stats SET equipped_items = json_set(equipped_items, '$.cardBorder', 'def:border.chain') WHERE player_id = ?`).run(p);
  const c = cards.publicCard(p, who);
  assert.equal(c.emblem, 'emblem.reticle');
  assert.equal(c.border, undefined);
  assert.deepEqual(c.pins, ['frags_10', 'first_frag']);
  // Card parts can't be listed, traded or salvaged: there is no item.
  assert.equal(econ.inventoryOf(p).filter((i) => ENTITLED_SLOTS.has(itemDef(i.def)!.slot)).length, 0);
});

test('each Unobtainable is one achievement: never in a case, never sold, bound, and kept', () => {
  const all = ITEM_DEFS.filter((d) => d.tier === 'unobtainable' && d.tradable);
  assert.deepEqual(all.map((d) => d.id).sort(), ['dye.horizon', 'gun.celestial', 'gun.oblivion', 'hat.void']);
  for (const d of all) {
    const by = list.ACHIEVEMENTS.filter((a) => a.gives?.includes(d.id));
    assert.ok(by.length === 1 && !by[0].hidden && by[0].tier === 4, d.id);
    assert.equal(d.inCases, false);
    assert.equal(econ.buyPriceOf(d), null);
  }
  const p = account();
  // Someone who already owns a copy (a gift, an old drop) keeps it and still earns the bound one.
  const old = econ.mintItem({ owner: p, def: 'gun.oblivion', origin: 'case' });
  const r = db.recordMatch(match(p, { kills: 25, bestStreak: 25, deeds: tally({ m: { frags: 25, streak: 25 } }) }));
  assert.ok(ids(r).includes('streak_25'));
  const mine = econ.inventoryOf(p).filter((i) => i.def === 'gun.oblivion');
  assert.deepEqual(mine.map((i) => i.tradable).sort(), [false, true]);
  const earned = mine.find((i) => i.uid !== old.uid)!;
  assert.deepEqual(econ.salvageItems(p, [earned.uid]), { ok: false, error: 'not_salvageable', uid: earned.uid });
  // Black achievements bank three cases each.
  assert.deepEqual(r.extraCases!.filter((c) => c.n === 3).map((c) => c.label).sort(), ['Not a Scratch', 'Nothing Escapes']);
});

test('catch-up already counted the last day played', () => {
  const p = account(), now = Date.now();
  db.recordMatch(match(p, { now }));
  sqlite.exec("DELETE FROM instagib_meta WHERE k = 'achievements_at'");
  ach.catchUpAchievements(now);
  const days = () => sqlite.prepare("SELECT json_extract(data, '$.s.days') FROM instagib_ach_stats WHERE player_id = ?").pluck().get(p);
  db.recordMatch(match(p, { now }));
  assert.equal(days(), 1);
  db.recordMatch(match(p, { now: now + 86_400_000 }));
  assert.equal(days(), 2);
});
