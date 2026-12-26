// The case battle in the Plaza: the rules, by its own clock and without a server, and every
// way that we could think of to get something out of it with two accounts. What a result
// could leak through: hub-battle-leaks.test.ts. Over the wire: hub-battle-wire.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemRow } from '../server/economy';
import { testEnv } from './helpers/server';

testEnv('hub-battle');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const market = await import('../server/market');
const trades = await import('../server/trades');
const rows = await import('../server/battle-rows');
const battles = await import('../server/battles');
const { Tally } = await import('../server/day-totals');
const { flushWrites } = await import('../server/write-buffer');
const { HubAsks } = await import('../server/hub-asks');
const { HUB_BATTLE } = await import('../src/game/hub/protocol');
const { BEAT } = await import('../src/game/hub/battle-beats');
const { BATTLE_N, battleNumbers, drawBattle } = await import('../src/game/hub/battle');
const { poolFor } = await import('../src/game/items/roll');
const { CASES, TIER_META, TIERS, TRADE } = await import('../src/game/items/types');
const { aWins, battle, bWins, coins, fairDouble, LIMIT, MINE_A, MINE_B, nobodyWins, player, table, things } = await import('./helpers/battle');

const one = (sql: string, ...a: unknown[]) => sqlite.prepare(sql).pluck().get(...a);
const count = (id: string): number => one('SELECT COUNT(*) FROM instagib_battles WHERE from_id = ? OR to_id = ?', id, id) as number;
const uidsOf = (s: { rounds: { you: { item: { uid: string } }; they: { item: { uid: string } } }[] }): string[] => s.rounds.flatMap((r) => [r.you.item.uid, r.they.item.uid]);
const HOUR = 3_600_000;

test('from the terms to the Locker: both pay, the winner gets everything, once the show is over', () => {
  const fair = fairDouble();
  fair.want('weapon', 3, bWins);
  const x = table(player({ credits: 700 }), player({ credits: 900 }), fair);
  const s = x.state(x.a);
  assert.deepEqual([s.caseId, s.rounds, s.cost, s.by, s.no, s.you, s.they, s.purse, s.left, s.stopped, s.with.id], ['hat', 3, 300, null, 1, false, false, 700, 10, undefined, x.b], 'three rounds to begin with');
  x.terms(x.b, 'weapon', 3);
  assert.deepEqual([x.state(x.a).by, x.state(x.b).by, x.state(x.a).no], ['they', 'you', 2]);
  const show = x.fight('weapon', 3);
  const theirs = x.show(x.b)!;
  assert.deepEqual([show.won, theirs.won, show.coins, theirs.coins], ['they', 'you', 400, 600]);
  assert.deepEqual(show.rounds.map((r) => [r.you, r.they]), theirs.rounds.map((r) => [r.they, r.you]), 'the same battle from both sides');
  assert.deepEqual([show.sum.you, show.sum.they], [show.rounds.reduce((n, r) => n + r.you.value, 0), show.rounds.reduce((n, r) => n + r.they.value, 0)]);
  assert.equal(show.endAt - show.startAt, HUB_BATTLE.firstMs + 2 * HUB_BATTLE.roundMs + HUB_BATTLE.lastMs);
  assert.equal(show.fair.hash, s.hash, 'the number was fixed on the terms page');

  x.wait(show.endAt - x.clock.now - 100);
  assert.deepEqual([things(x.a), things(x.b), x.done(x.b), x.t.has(x.a), x.t.has(x.b)], [[], [], undefined, true, true]);
  x.wait(200);
  assert.deepEqual(things(x.b).sort(), uidsOf(show).sort());
  assert.deepEqual([things(x.a), x.done(x.a)?.got, x.done(x.b)?.got.length, x.t.has(x.a), x.t.has(x.b)], [[], [], 6, false, false]);
  assert.deepEqual([coins(x.a), coins(x.b)], [400, 600], 'nothing else is paid');
  // Theirs, like any other: it can be traded and sold, and says where it comes from.
  const uid = things(x.b)[0];
  assert.equal((economy.getItemRow(uid) as ItemRow).tradable, 1);
  assert.deepEqual(economy.itemHistory(uid)?.events.map((e) => [e.kind, (e.meta as { battle: number }).battle]), [['mint', show.battle]]);
});

test('equal: everybody keeps their own', () => {
  const fair = fairDouble();
  fair.want('hat', 1, nobodyWins);
  const x = table(undefined, undefined, fair);
  const show = x.fight();
  assert.deepEqual([show.won, x.show(x.b)!.won, show.sum.you], ['both', 'both', show.sum.they]);
  x.toEnd();
  assert.deepEqual([things(x.a), things(x.b)], [[show.rounds[0].you.item.uid], [show.rounds[0].they.item.uid]]);
});

test('three rounds when both can pay them, otherwise one', () => {
  const start = (a: object, b: object = {}, fair = fairDouble()) => { const x = table(player(a), player(b), fair); return [x.state(x.a).rounds, x.state(x.a).stopped?.why]; };
  assert.deepEqual(start({ credits: 300 }), [3, undefined]);
  assert.deepEqual(start({ credits: 299 }), [1, undefined]);
  assert.deepEqual(start({}, { credits: 299 }), [1, undefined]);
  assert.deepEqual(start({ credits: 99 }), [1, 'insufficient']);
  const [a, fair] = [player(), fairDouble()];
  fair.countLoss(a, LIMIT - 200);
  const x = table(a, player(), fair);
  assert.deepEqual([x.state(a).rounds, x.state(a).stopped], [1, undefined], 'the day\'s limit counts too');
});

test('every change of the terms gives a new number, takes both agreements away and makes both wait', () => {
  const x = table();
  x.agree(x.a);
  assert.equal(x.no(x.a)?.why, 'early');
  x.clock.now += HUB_BATTLE.waitMs;
  x.agree(x.a);
  assert.deepEqual([x.state(x.a).you, x.state(x.b).they, count(x.a)], [true, true, 0]);
  // The trick: more rounds, or the Vault, at the moment the other one agrees.
  x.terms(x.a, 'vault', 5);
  assert.deepEqual([x.state(x.a).you, x.state(x.b).they, x.state(x.b).cost, x.state(x.b).agreeFrom], [false, false, 2_000, x.clock.now + HUB_BATTLE.waitMs]);
  x.agree(x.b, { no: 1 });
  assert.equal(x.no(x.b)?.why, 'old');
  x.agree(x.b);
  assert.equal(x.no(x.b)?.why, 'early');
  x.clock.now += HUB_BATTLE.waitMs;
  x.agree(x.a);
  x.say(x.a, 'hub-battle-back');
  x.agree(x.b);
  assert.deepEqual([x.state(x.b).you, x.state(x.b).they, count(x.a)], [true, false, 0], 'an agreement taken back does not count');
  const before = x.state(x.b).no;
  x.terms(x.a, 'vault', 5);
  assert.deepEqual([x.state(x.b).no, x.state(x.b).you], [before, true], 'the same terms again change nothing');
});

test('nonsense is refused, and nothing of the other one\'s number is told', () => {
  const x = table();
  for (const [caseId, rounds] of [['gold', 1], ['hat', 2], ['hat', '3'], ['hat', -1], [null, 3], ['hat', 1e9]]) {
    x.clock.now += 1_000;
    x.say(x.a, 'hub-battle-terms', { caseId, rounds });
    assert.equal(x.no(x.a)?.why, 'bad_request', `${caseId} ${rounds}`);
  }
  x.clock.now += HUB_BATTLE.waitMs;
  for (const mine of ['', 'abc', 'A'.repeat(16), 'g'.repeat(16), 'a'.repeat(65), 7, null, ['a'.repeat(16)]]) {
    x.clock.now += 1_000;
    x.agree(x.a, { mine });
    assert.equal(x.no(x.a)?.why, 'bad_request');
  }
  assert.equal(x.state(x.a).no, 1);
  const secretAt = JSON.stringify(x.got);
  assert.ok(!secretAt.includes('"secret"'), 'the secret stays on the server until it is over');
  x.agree(x.a);
  assert.ok(!JSON.stringify(x.got[x.b]).includes(MINE_A), 'or the second could choose theirs to go with the first one\'s');
  x.t.take(x.a, { type: 'hub-battle-close', id: x.state(x.a).id + 1 }, x.clock.now);
  assert.equal(x.end(x.a), undefined, 'about another page');
});

test('away, asleep, blocked, closed: the page goes, and nothing has happened', () => {
  let [open, blocked] = [true, false];
  const make = () => table(undefined, undefined, undefined, { open: () => open, blocked: () => blocked });
  const ends = (x: ReturnType<typeof make>) => [x.end(x.a)?.why, x.end(x.a)?.by, x.end(x.b)?.by, x.t.has(x.a), x.t.has(x.b), count(x.a), coins(x.a)];
  const close = make();
  close.say(close.b, 'hub-battle-close');
  assert.deepEqual(ends(close), ['closed', 'they', 'you', false, false, 0, 5_000]);
  const left = make();
  left.t.end(left.a, 'left');
  assert.deepEqual(ends(left), ['left', 'you', 'they', false, false, 0, 5_000]);
  const asleep = make();
  asleep.t.awake(asleep.b, asleep.clock.now + 60_000);
  asleep.t.look(asleep.clock.now + HUB_BATTLE.asleepMs + 1);
  assert.deepEqual(ends(asleep).slice(0, 3), ['asleep', 'you', 'they']);
  const block = make();
  block.t.blocked(block.b, block.a);
  assert.deepEqual(ends(block).slice(0, 3), ['blocked', 'server', 'server']);
  const block2 = make();
  block2.clock.now += HUB_BATTLE.waitMs;
  blocked = true;
  block2.agree(block2.a);
  assert.equal(block2.end(block2.b)?.why, 'blocked');
  blocked = false;
  const off = make();
  open = false;
  off.t.look(off.clock.now);
  assert.deepEqual(ends(off).slice(0, 3), ['off', 'server', 'server']);
  assert.equal(off.t.begin(off.who(off.a), off.who(off.b), off.clock.now), false, 'and none begins while the corner is closed');
  const late = (() => { open = true; const x = make(); x.clock.now += HUB_BATTLE.waitMs; x.agree(x.a); open = false; x.agree(x.b); return x; })();
  assert.deepEqual([late.end(late.b)?.why, count(late.a)], ['off', 0]);
});

test('coins spent meanwhile in another window: the page says so, and nobody pays', () => {
  const x = table(player({ credits: 300 }));
  x.clock.now += HUB_BATTLE.waitMs;
  x.agree(x.a);
  economy.addCredits(x.a, -1);
  x.t.look(x.clock.now);
  assert.deepEqual([x.state(x.b).stopped, x.state(x.a).purse], [{ why: 'insufficient', whose: 'they', need: 300 }, 299]);
  x.agree(x.b);
  assert.deepEqual([x.no(x.b)?.why, x.no(x.b)?.whose, x.show(x.b), count(x.a), coins(x.b)], ['insufficient', 'they', undefined, 0, 5_000]);
  // Gone between the first look and the step in the database: the step looks for itself.
  const stopped = battles.battleNow({ id: x.a, mine: MINE_A }, { id: x.b, mine: MINE_B }, { caseId: 'hat', rounds: 3 }, 's', x.fair, x.clock.now);
  assert.deepEqual(stopped, { ok: false, why: 'insufficient', whose: x.a, need: 300 });
});

test('a step that fails takes everything back: no coins, no things, no battle, no loss counted', () => {
  const [a, b] = [player(), player()];
  const before = [one('SELECT COUNT(*) FROM instagib_items'), one('SELECT COUNT(*) FROM instagib_audit')];
  for (const broken of [
    { ...fairDouble(), countLoss: (id: string) => { if (id === b) throw new Error('no'); } },
    { ...fairDouble(), drawOf: () => { let n = 0; return () => { if ((n += 1) > 12) throw new Error('no'); return 0; }; } },
  ]) {
    const x = table(a, b, broken);
    x.clock.now += HUB_BATTLE.waitMs;
    x.agree(a);
    const error = console.error;
    console.error = () => {};
    try { x.agree(b); } finally { console.error = error; }
    assert.deepEqual([x.no(a)?.why, x.no(b)?.why, x.show(a), x.state(a).you, x.state(a).no], ['failed', 'failed', undefined, false, 2]);
  }
  assert.deepEqual([coins(a), coins(b), count(a), one('SELECT COUNT(*) FROM instagib_items'), one('SELECT COUNT(*) FROM instagib_audit')], [5_000, 5_000, 0, ...before]);
});

test('whoever leaves in the middle changes nothing, the loser as little as the winner', () => {
  for (const [wins, goes] of [[aWins, 'b'], [aWins, 'a']] as const) {
    const fair = fairDouble();
    fair.want('hat', 1, wins);
    const x = table(undefined, undefined, fair);
    const show = x.fight();
    x.t.end(x[goes], 'left');
    x.t.blocked(x.a, x.b);
    x.t.endAll('restart');
    assert.equal(x.end(x.b), undefined);
    x.toEnd();
    assert.deepEqual([things(x.a).length, things(x.b).length, coins(x.b)], [2, 0, 4_900]);
    assert.equal(uidsOf(show).every((u) => things(x.a).includes(u)), true);
  }
});

test('a restart in the middle: the next start hands over what is due, and the rest when it is', async () => {
  const x = table();
  const show = x.fight();
  const other = table();
  const later = other.fight();
  const all = () => [...things(x.a), ...things(x.b)].length;
  // This server is gone: nobody ticks. The first show was over long ago, the second ends in a moment.
  sqlite.prepare('UPDATE instagib_battles SET end_at = ? WHERE id = ?').run(Date.now() - 1, show.battle);
  sqlite.prepare('UPDATE instagib_battles SET end_at = ? WHERE id = ?').run(Date.now() + 200, later.battle);
  assert.equal(all(), 0);
  battles.startBattles();
  assert.deepEqual([all(), things(other.a).length + things(other.b).length], [2, 0]);
  const wait = new Promise((r) => setTimeout(r, 300)); // it does not hold the process, so this does
  await wait;
  assert.equal(things(other.a).length + things(other.b).length, 2);
  // Once: a show that goes on all the same has nothing more to give.
  assert.equal(battles.reveal(show.battle, Date.now()), null);
  assert.equal(one("SELECT COUNT(*) FROM instagib_audit WHERE event = 'battle' AND json_extract(detail, '$.battle') = ?", show.battle), 1);
});

test('skip: only the winner ends it, for everybody; when it is equal, both have to', () => {
  const fair = fairDouble();
  fair.want('hat', 5, aWins);
  const x = table(undefined, undefined, fair);
  const show = x.fight('hat', 5);
  x.wait(HUB_BATTLE.firstMs + 100);
  x.say(x.b, 'hub-battle-skip', { id: show.id });
  assert.deepEqual([x.done(x.b), things(x.a)], [undefined, []], 'not the loser');
  assert.equal(x.seen().at(-1)!.battles[0].drops.length, 1);
  x.say(x.a, 'hub-battle-skip', { id: show.id });
  assert.deepEqual([things(x.a).length, x.done(x.a)?.got.length, x.done(x.b)?.got, x.t.has(x.b)], [10, 10, [], false]);
  const last = x.seen().at(-1)!.battles[0];
  assert.deepEqual([last.drops.length, last.won], [5, 'a'], 'whoever watches sees how it ended');
  x.wait(HUB_BATTLE.lastMs + 100);
  assert.deepEqual([x.seen().at(-1)!.gone, x.t.showing], [[show.battle], false]);

  const equal = fairDouble();
  equal.want('hat', 1, nobodyWins);
  const y = table(undefined, undefined, equal);
  const s = y.fight();
  y.say(y.a, 'hub-battle-skip', { id: s.id });
  y.say(y.a, 'hub-battle-skip', { id: s.id });
  assert.equal(y.done(y.a), undefined);
  y.say(y.b, 'hub-battle-skip', { id: s.id });
  assert.deepEqual([things(y.a).length, things(y.b).length], [1, 1]);
});

test('whoever watches hears of a round when its reels begin, of the winner when the last one is known, and never a uid', () => {
  const x = table();
  const show = x.fight('hat', 3);
  const at = () => { const b = x.seen().at(-1)!.battles[0]; return b && [b.drops.length, b.won]; };
  assert.deepEqual(at(), [0, undefined]);
  const now = x.seen()[0].battles[0];
  assert.deepEqual([now.a.id, now.b.id, now.at, now.rounds, now.caseId], [x.a, x.b, { x: 1, y: 0, z: 0 }, 3, 'hat']);
  assert.deepEqual([-Math.sin(now.yaw), -Math.cos(now.yaw)].map((n) => Math.round(n * 100) / 100 + 0), [1, 0], 'from a to b');
  x.wait(HUB_BATTLE.firstMs - BEAT.spins - 100);
  assert.deepEqual([at(), x.t.seen('plaza-1')?.battles[0].drops.length, x.t.seen('plaza-2')], [[0, undefined], 0, null]);
  x.wait(200);
  assert.deepEqual(at(), [1, undefined]);
  x.wait(HUB_BATTLE.roundMs);
  assert.deepEqual([at(), x.t.seen('plaza-1')?.battles[0].drops.length], [[2, undefined], 2]);
  x.wait(HUB_BATTLE.roundMs);
  assert.deepEqual(at(), [3, undefined], 'who won is not said before the last reels stand');
  x.wait(BEAT.spins);
  assert.deepEqual(at(), [3, show.won === 'both' ? 'both' : show.won === 'you' ? 'a' : 'b']);
  const said = JSON.stringify(x.seen());
  for (const uid of uidsOf(show)) assert.ok(!said.includes(uid));
  x.wait(HUB_BATTLE.lastMs);
  assert.deepEqual(x.seen().at(-1), { type: 'hub-battles', battles: [], gone: [show.battle] });
  assert.equal(x.seen().length, 6, 'and nothing in between');
});

test('what a thing counts is what the Salvage button pays for it, whatever its quality', () => {
  const id = player({ credits: 0 });
  for (const c of CASES) {
    for (const def of poolFor(c)) {
      for (const lucky of [0, 0.999]) {
        const { quality, attrs } = economy.rollQualities(def, def.tier, (n) => Math.floor(lucky * n));
        const { uid } = economy.mintItem({ owner: id, def: def.id, quality, attrs, origin: 'case' });
        const paid = economy.salvageItems(id, [uid]);
        assert.ok(paid.ok && paid.gained === TIER_META[def.tier].salvage, `${def.id}: ${JSON.stringify(paid)}`);
      }
    }
  }
  const x = battle(player(), player(), undefined, 'vault', 5);
  for (const { you, they } of x.show(x.a)!.rounds) for (const d of [you, they]) assert.equal(TIER_META[d.tier].salvage, d.value);
  const winner = things(x.a).length ? x.a : x.b;
  const paid = economy.salvageItems(winner, things(winner));
  const { sum } = x.show(winner)!;
  assert.equal(paid.ok && paid.gained, x.show(winner)!.won === 'both' ? sum.you : sum.you + sum.they);
});

test('anybody can work it out again with what the show says', () => {
  const x = table();
  const show = x.fight('accessory', 5);
  assert.deepEqual([show.fair.yours, show.fair.n], [battleNumbers(MINE_A, MINE_B), BATTLE_N]);
  const again = drawBattle('accessory', 5, x.fair.drawOf(show.fair.secret, show.fair.yours, show.fair.n));
  assert.deepEqual(again.rounds.map((r) => [r.a, r.b].map((d) => [d.def.id, d.tier, d.quality, d.attrs])), show.rounds.map((r) => [r.you, r.they].map((d) => [d.item.def, d.tier, d.item.quality, d.item.attrs])));
});

test('it does not count as opening a case: no promise helps, none moves, nothing for achievements', () => {
  const luck = 'SELECT case_opens, case_dry, case_dry_leg, case_dry_relic, free_rolls, last_daily_case, total_xp FROM instagib_stats WHERE player_id = ?';
  const fair = fairDouble();
  const fresh = table(player(), player(), fair).fight('hat', 5);
  // The same numbers again, for two who are owed a Relic and hold every hat there is.
  const [a, b] = [player(), player()];
  sqlite.prepare("UPDATE instagib_stats SET case_opens = 3, case_dry = 500, case_dry_leg = 500, case_dry_relic = 500, free_rolls = 5, last_daily_case = '' WHERE player_id IN (?, ?)").run(a, b);
  for (const d of poolFor(CASES[0])) economy.mintItem({ owner: a, def: d.id, origin: 'case' });
  const before = [a, b].map((id) => sqlite.prepare(luck).get(id));
  const due = table(a, b, { ...fair, newSecret: () => ({ secret: fresh.fair.secret, hash: '' }) });
  const show = due.fight('hat', 5);
  assert.deepEqual(show.rounds.map((r) => [r.you.item.def, r.they.item.def]), fresh.rounds.map((r) => [r.you.item.def, r.they.item.def]));
  due.toEnd();
  assert.deepEqual([a, b].map((id) => sqlite.prepare(luck).get(id)), before);
  assert.equal(one("SELECT COUNT(*) FROM instagib_audit WHERE event = 'case.open' AND actor_id IN (?, ?)", a, b), 0);
});

test('for both the same, and worth what opening the cases oneself is worth, equal ones included', () => {
  // A small version of scripts/battle-sim.mts, with fixed numbers: 20,000 battles of three rounds.
  const n = 20_000;
  const draw = fairDouble().drawOf('sum', 'up', 1);
  const odds = economy.effectiveOdds(CASES[0]);
  const exact = 3 * TIERS.reduce((sum, t) => sum + odds[t] * TIER_META[t].salvage, 0);
  let [a, b, square, won, lost] = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = drawBattle('hat', 3, draw);
    const all = d.sum.a + d.sum.b;
    const got = d.won === 'a' ? all : d.won === 'b' ? 0 : d.sum.a;
    a += got;
    b += all - got;
    square += got * got;
    if (d.won === 'a') won += 1;
    if (d.won === 'b') lost += 1;
  }
  const off = Math.sqrt((square / n - (a / n) ** 2) / n);
  assert.ok(Math.abs(a / n - exact) < 4 * off && Math.abs(b / n - exact) < 4 * off, `${a / n} and ${b / n}, exactly ${exact}, ±${off}`);
  assert.ok(Math.abs(won - lost) < 4 * Math.sqrt(n), `${won} to ${lost}`);
  assert.ok(exact < 300, 'and never what it costs');
});

test('the staff see it: one line in the log, the coins gone, and no case counted as opened', async () => {
  const from = Date.now() - 1;
  const at = (d: Record<string, number>) => [d.battles ?? 0, d['out.battles'] ?? 0, d.cases ?? 0, d.trades ?? 0];
  flushWrites();
  const before = await new Tally(from).readTo(from + 24 * HOUR);
  const x = battle(player(), player(), undefined, 'vault', 3);
  flushWrites();
  const day = await new Tally(from).readTo(from + 24 * HOUR);
  assert.deepEqual(at(day).map((n, i) => n - at(before)[i]), [1, 2_400, 0, 0]);
  const line = sqlite.prepare("SELECT actor_id, target_id, detail FROM instagib_audit WHERE event = 'battle' ORDER BY id DESC LIMIT 1").get() as { actor_id: string; target_id: string; detail: string };
  const { sum, battle: id } = x.show(x.a)!;
  assert.deepEqual([line.actor_id, line.target_id, JSON.parse(line.detail)], [x.a, x.b, { battle: id, case: 'vault', rounds: 3, cost: 1_200, sums: [sum.you, sum.they] }]);
});

test('a yes after the machines were switched off, or to another question, opens nothing', () => {
  let open = true;
  const said: string[] = [];
  const asks = new HubAsks({
    who: (conn) => ({ conn, id: conn, name: conn, card: null }), near: () => true, nearCar: () => true, ownerAt: () => null, together: () => true, busy: () => false, gate: () => ({ ok: true }), tradesLeft: () => 1,
    battles: () => open, battlesLeft: (id) => (id === 'none left' ? 0 : 1), requests: () => 'everyone', friends: () => false, blocked: () => false,
    send: (conn, m) => { said.push([conn, m.type, 'why' in m ? m.why : '', 'kind' in m ? m.kind : ''].join(' ').trim()); }, open: (a, b, kind) => { said.push(`${a} and ${b}: ${kind}`); },
  });
  const now = Date.now();
  asks.ask('ann', 'bob', now, 'battle');
  open = false;
  asks.answer('bob', 1, true, now);
  asks.ask('bob', 'cat', now, 'battle');
  open = true;
  asks.ask('none left', 'cat', now, 'battle');
  assert.deepEqual(said.splice(0), ['bob hub-ask  battle', 'ann hub-asked  battle', 'ann hub-ask-end gone', 'bob hub-ask-end gone', 'bob hub-ask-no closed battle', 'none left hub-ask-no daily_battles battle']);
  asks.ask('dan', 'eve', now);
  asks.ask('eve', 'dan', now, 'battle');
  assert.ok(!said.some((s) => s.includes(':')), 'a trade asked for is no yes to a battle');
  asks.ask('fay', 'gil', now, 'battle');
  asks.ask('gil', 'fay', now, 'battle');
  assert.equal(said.at(-1), 'fay and gil: battle');
});

// ── Two accounts of one person ──────────────────────────────────────────────
test('trick: ten a day, whoever asks, and each is one of the twenty trades', () => {
  const [a, b, c] = [player({ credits: 9_000 }), player({ credits: 9_000 }), player()];
  for (let i = 0; i < HUB_BATTLE.aDay; i++) battle(...(i % 2 ? [a, b] as const : [b, a] as const));
  const x = table(a, c);
  assert.deepEqual([x.state(a).stopped, x.state(c).stopped?.whose, x.state(c).left], [{ why: 'daily_battles', whose: 'you', need: 10 }, 'they', 0]);
  x.clock.now += HUB_BATTLE.waitMs;
  x.agree(c);
  assert.equal(x.no(c)?.why, 'daily_battles');
  assert.equal(trades.tradesLeft(a), TRADE.maxTradesPerDay - 10);
  // The other way round: twenty trades leave no battle.
  const d = player();
  for (let i = 0; i < TRADE.maxTradesPerDay; i++) sqlite.prepare("INSERT INTO instagib_trades (from_id, to_id, state, created_at, resolved_at) VALUES (?, 'x', 'accepted', ?, ?)").run(d, Date.now(), Date.now());
  const y = table(d, c);
  assert.deepEqual([y.state(d).stopped?.why, y.state(d).left], ['daily_trades', 0]);
  // A day later they are back.
  sqlite.prepare('UPDATE instagib_battles SET at = at - ? WHERE from_id = ? OR to_id = ?').run(25 * HOUR, a, a);
  assert.equal(table(a, c).state(a).stopped, undefined);
});

test('trick: moving more coins\' worth in a day than trades may', () => {
  const [a, b] = [player({ credits: 20_000 }), player({ credits: 20_000 })];
  const free = { ...fairDouble(), coinsLeft: () => 1e9 }; // even if the corner had no limit
  battle(a, b, free, 'vault', 5);
  battle(a, b, free, 'vault', 5);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [1_000, 1_000]);
  const x = table(a, b, free);
  x.terms(a, 'vault', 3);
  assert.deepEqual(x.state(a).stopped, { why: 'daily_credits', whose: 'you', need: TRADE.maxCreditsPerDay });
  assert.deepEqual(trades.tradeNow({ id: a, items: [], credits: 1_001 }, { id: b, items: [], credits: 0 }), { ok: false, error: 'daily_credits', need: 5_000, whose: a });
});

test('trick: the day\'s limit of the machines holds for both, win or lose', () => {
  const [a, b, fair] = [player(), player(), fairDouble()];
  fair.want('vault', 3, aWins);
  battle(a, b, fair, 'vault', 3);
  assert.deepEqual([fair.lost.get(a), fair.lost.get(b)], [1_200, 1_200]);
  const x = table(a, player(), fair);
  x.terms(a, 'vault', 3);
  assert.deepEqual(x.state(a).stopped, { why: 'daily_coins', whose: 'you' });
  x.terms(a, 'vault', 1);
  assert.equal(x.state(a).stopped, undefined);
});

test('trick: a new account, a guest or oneself on the other side', () => {
  const a = player();
  for (const [more, why] of [[{ xp: 0 }, 'gate_level'], [{ games: 9 }, 'gate_matches'], [{ age: HOUR }, 'gate_age']] as const) {
    const x = table(a, player(more));
    assert.deepEqual([x.state(a).stopped?.why, x.state(a).stopped?.whose], [why, 'they']);
  }
  const x = table();
  const { t, who, clock } = x;
  x.say(x.a, 'hub-battle-close');
  assert.equal(t.begin(who(a), { ...who(a), conn: 'second window' }, clock.now), false);
  assert.equal(t.begin(who(a), { ...who(''), conn: 'guest' }, clock.now), false);
  assert.deepEqual(battles.battleNow({ id: a, mine: MINE_A }, { id: a, mine: MINE_B }, { caseId: 'hat', rounds: 1 }, 's', x.fair, clock.now), { ok: false, why: 'failed', whose: '' });
  assert.equal((battles.battleNow({ id: a, mine: MINE_A }, { id: 'nobody', mine: MINE_B }, { caseId: 'hat', rounds: 1 }, 's', x.fair, clock.now) as { why: string }).why, 'gate_guest');
});

test('trick: a free case as the stake', () => {
  const a = player({ credits: 99 });
  sqlite.prepare("UPDATE instagib_stats SET free_rolls = 50, last_daily_case = '' WHERE player_id = ?").run(a);
  const x = table(a);
  assert.deepEqual([x.state(a).rounds, x.state(a).stopped], [1, { why: 'insufficient', whose: 'you', need: 100 }]);
});

test('trick: the winner uses the things before the show is over', () => {
  const fair = fairDouble();
  fair.want('hat', 1, aWins);
  const x = table(undefined, undefined, fair);
  const [uid] = uidsOf(x.fight());
  assert.equal(economy.getItemRow(uid)?.owner_id, x.a);
  assert.equal((economy.salvageItems(x.a, [uid]) as { error: string }).error, 'not_owned');
  assert.equal(market.listItem(x.a, uid, 500).ok, false);
  assert.equal(trades.tradeNow({ id: x.a, items: [uid], credits: 0 }, { id: x.b, items: [], credits: 0 }).ok, false);
  assert.deepEqual(economy.resolveTokens(x.a, [uid]).looks, economy.resolveTokens(x.a, []).looks, 'not to be worn either');
  assert.equal(economy.itemHistory(uid), null);
  x.toEnd();
  assert.ok((economy.salvageItems(x.a, [uid]) as { ok: boolean }).ok);
});

test('trick: messages by the hundred, and two pages at once', () => {
  const x = table();
  for (let i = 0; i < 200; i++) x.terms(x.a, 'hat', i % 2 ? 1 : 5);
  assert.deepEqual([x.state(x.b).no, x.got[x.a].filter((m) => m.type === 'hub-battle-no').length], [11, 1]);
  assert.equal(x.no(x.a)?.why, 'too_fast');
  assert.equal(x.t.begin(x.who(x.a), x.who(player()), x.clock.now), false);
  x.say(x.a, 'hub-battle-close');
  assert.ok(x.end(x.b), 'away always works');
});

test('trick: deleting the account that lost brings nothing back, and the other one keeps it all', () => {
  const fair = fairDouble();
  fair.want('hat', 3, aWins);
  const x = table(undefined, undefined, fair);
  const show = x.fight('hat', 3);
  rows.forgetBattles(x.b);
  x.toEnd();
  assert.deepEqual([things(x.a).length, rows.battleCounts(x.a).beaten, count(x.b)], [6, 1, 0]);
  assert.deepEqual(sqlite.prepare("SELECT actor_id, target_id FROM instagib_audit WHERE event = 'battle' AND json_extract(detail, '$.battle') = ?").get(show.battle), { actor_id: x.a, target_id: 'deleted' });
  rows.forgetBattles(x.a);
  assert.equal(one('SELECT COUNT(*) FROM instagib_battles WHERE id = ?', show.battle), 0, 'of two who are gone, nothing');
});

test('trick: achievements with the same second account again and again', () => {
  const [a, b, c, d] = [player({ credits: 9_000 }), player({ credits: 9_000 }), player({ credits: 9_000 }), player({ credits: 9_000 })];
  const fight = (x: string, y: string, ok: Parameters<ReturnType<typeof fairDouble>['want']>[2]) => { const fair = fairDouble(); fair.want('hat', 1, ok); return battle(x, y, fair); };
  const by = (n: (d: number) => boolean) => (r: { sum: { a: number; b: number } }) => n(r.sum.a - r.sum.b);
  for (let i = 0; i < 4; i++) fight(a, b, by((n) => n > 20));
  assert.deepEqual(rows.battleCounts(a), { beaten: 1, row: 1, close: 0 });
  fight(a, c, by((n) => n > 0 && n <= 20));
  fight(a, d, nobodyWins);
  assert.deepEqual(rows.battleCounts(a), { beaten: 2, row: 2, close: 1 }, 'an equal one does not end the row');
  fight(b, a, aWins);
  fight(a, d, by((n) => n > 20));
  assert.deepEqual(rows.battleCounts(a), { beaten: 3, row: 2, close: 1 }, 'a lost one does');
  assert.deepEqual([rows.battleCounts(b).beaten, rows.battleCounts(''), rows.battleCounts('nobody').row], [1, { beaten: 0, row: 0, close: 0 }, 0]);
  const x = table(d, c);
  x.fight('hat', 5);
  assert.equal(rows.battleCounts(c).beaten + rows.battleCounts(d).beaten, 0, 'not while it is being shown');
});
