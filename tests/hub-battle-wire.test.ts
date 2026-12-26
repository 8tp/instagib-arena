// The case battle through the real game server: asked for, agreed to, shown to the lot, and
// over in the database although the one who lost pulls the plug.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocketServer } from 'ws';
import type { BattleDrop } from '../src/game/hub/battle';
import type { BattleAgreed } from '../src/game/hub/battle-check';
import type { HubBattleShow, HubBattleTerms } from '../src/game/hub/protocol';
import { pause, testEnv, until, type TestServer } from './helpers/server';

testEnv('hub-battle-wire');
const { attachInstagibWs } = await import('../server/instagib-game');
const { mapById } = await import('../src/game/arena-map-data');
const { HUB_BATTLE, HUB_MAP } = await import('../src/game/hub/protocol');
const book = await import('../server/casino-book');
const { BATTLE_N, drawBattle } = await import('../src/game/hub/battle');
const { checkBattle } = await import('../src/game/hub/battle-check');
const { drawAgain } = await import('../src/game/casino/check');
const { CASES } = await import('../src/game/items/types');
const { coinsOf, enter, meet, next, trader } = await import('./helpers/hub');
const { aWins, fairDouble, MINE_A, MINE_B, things } = await import('./helpers/battle');

// A lot with one machine in it: without a corner there are no battles.
const SEAT = { x: 20, y: 0, z: 10, yaw: 1, game: 'reels' };
const map = mapById(HUB_MAP);
map.hub = { stalls: [], secrets: [], residents: [], board: { x: 0, y: 0, z: 9, yaw: 0 }, seats: [SEAT], statues: { weekly: SEAT, ranked: SEAT, kills: SEAT }, course: null } as unknown as NonNullable<typeof map.hub>;

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
let isOpen = false;
const http = createServer();
before(async () => {
  game = attachInstagibWs(new WebSocketServer({ server: http }));
  game.corner.run({ open: () => isOpen, pots: () => ({}) });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

test('asked for, agreed to, shown to everybody, and the plug pulled in the middle', { timeout: 30_000 }, async () => {
  const [ida, idb] = [await trader(), await trader()];
  const [a, b, watcher] = [await enter(server, ida), await enter(server, idb), await enter(server)];
  await meet(a, b);
  a.send({ type: 'hub-ask', to: b.id, kind: 'battle' });
  const no = await next(a, 'hub-ask-no');
  assert.deepEqual([no.why, no.kind], ['closed', 'battle'], 'without the machines there are none');

  const fair = fairDouble();
  fair.want('hat', 1, aWins);
  isOpen = true;
  game.battles.run(fair);
  a.send({ type: 'hub-ask', to: b.id, kind: 'battle' });
  const ask = await next(b, 'hub-ask');
  assert.deepEqual([ask.kind, ask.from.id, (await next(a, 'hub-asked')).kind], ['battle', a.id, 'battle']);
  b.send({ type: 'hub-answer', id: ask.id, yes: true });
  assert.equal((await next<HubBattleTerms>(a, 'hub-battle')).rounds, 3);
  await next(watcher, 'hub-meta', (m) => m.players[0].id === a.id && m.players[0].busy);
  watcher.send({ type: 'hub-ask', to: a.id });
  assert.equal(a.last('hub-trade'), undefined);
  a.send({ type: 'hub-sit', seat: 0 });
  assert.equal((await next(a, 'hub-sit-no')).why, 'busy');

  const { id } = a.last('hub-battle') as HubBattleTerms;
  b.send({ type: 'hub-battle-terms', id, caseId: 'hat', rounds: 1 });
  const { no: nr, cost } = await next<HubBattleTerms>(a, 'hub-battle', (m) => m.rounds === 1);
  assert.equal(cost, 100);
  await pause(HUB_BATTLE.waitMs + 100);
  a.send({ type: 'hub-battle-agree', id, no: nr, mine: MINE_A });
  await next(b, 'hub-battle', (m) => m.they);
  b.send({ type: 'hub-battle-agree', id, no: nr, mine: MINE_B });
  const show = await next<HubBattleShow>(a, 'hub-battle-show');
  assert.deepEqual([show.won, (await next<HubBattleShow>(b, 'hub-battle-show')).won, coinsOf(ida), coinsOf(idb)], ['you', 'they', 900, 900]);
  assert.deepEqual((await next(watcher, 'hub-battles')).battles[0].drops, []);

  // They lost, and pull the plug. Somebody new comes and sees what is going on.
  b.ws.terminate();
  await next(a, 'peer-left', (m) => m.clientId === b.id);
  const late = await enter(server);
  assert.equal((await next(late, 'hub-battles')).battles[0].id, show.battle);
  assert.deepEqual([things(ida), a.last('hub-battle-done')], [[], undefined]);
  // The winner goes too, and everybody else: the lot is empty, and it still ends when it should.
  for (const c of [watcher, late]) c.ws.close();
  a.send({ type: 'leave' });
  await until('the end', () => things(ida).length === 2, HUB_BATTLE.firstMs + HUB_BATTLE.lastMs + 2_000);
  assert.ok(Math.abs(Date.now() - show.endAt) < 1_000, 'to the second');
  assert.equal((await next(a, 'hub-battle-done')).got.length, 2);
  // Their first one won, which pays 10.
  assert.deepEqual([things(idb), coinsOf(ida), coinsOf(idb)], [[], 910, 900]);
  a.ws.close();
});

test('with the machines\' own numbers and limit, and worked out again as a browser does', { timeout: 20_000 }, async () => {
  const [ida, idb] = [await trader(), await trader()];
  const [a, b] = [await enter(server, ida), await enter(server, idb)];
  await meet(a, b);
  game.battles.run(book);
  b.send({ type: 'hub-ask', to: a.id, kind: 'battle' });
  a.send({ type: 'hub-answer', id: (await next(a, 'hub-ask')).id, yes: true });
  const terms = await next<HubBattleTerms>(a, 'hub-battle');
  assert.match(terms.hash, /^[0-9a-f]{64}$/);
  const left = book.coinsLeft(ida, Date.now());
  await pause(HUB_BATTLE.waitMs + 100);
  for (const [c, mine] of [[a, MINE_A], [b, MINE_B]] as const) c.send({ type: 'hub-battle-agree', id: terms.id, no: terms.no, mine });
  const [sa, sb] = [await next<HubBattleShow>(a, 'hub-battle-show'), await next<HubBattleShow>(b, 'hub-battle-show')];
  // What each browser kept when it said Agree. b asked, so b's number stands first in the draw.
  const other = b.last('hub-battle') as HubBattleTerms;
  assert.deepEqual([terms.first, other.first], [false, true]);
  const kept = (t: HubBattleTerms, mine: string): BattleAgreed => ({ caseId: t.caseId, rounds: t.rounds, first: t.first, hash: t.hash, mine });
  const agreed = kept(terms, MINE_A);
  const yes = { terms: true, hash: true, yours: true, rounds: true };
  assert.deepEqual([await checkBattle(sa, agreed), await checkBattle(sb, kept(other, MINE_B))], [yes, yes]);
  assert.deepEqual([left - book.coinsLeft(ida, Date.now()), book.coinsLeft(ida, Date.now()) - book.coinsLeft(idb, Date.now())], [300, 0]);
  // And it notices: another secret than the promised one, a number left out, a drop or a winner that does not follow.
  const bad = (change: (s: HubBattleShow) => void): HubBattleShow => { const s = structuredClone(sa); change(s); return s; };
  assert.deepEqual(await checkBattle(sa, { ...agreed, hash: 'f'.repeat(64) }), { ...yes, hash: false });
  assert.deepEqual(await checkBattle(sa, { ...agreed, mine: 'c'.repeat(16) }), { ...yes, yours: false });
  for (const s of [
    bad((x) => { x.rounds[0].you.item.def = 'hat.another'; }), bad((x) => { x.rounds[2].they.item.quality = ['strange', 'festive']; }),
    bad((x) => { x.won = x.won === 'you' ? 'they' : 'you'; }), bad((x) => { x.fair.secret = 'f'.repeat(64); }),
  ]) assert.equal((await checkBattle(s, agreed)).rounds, false);
  // Results that follow from the numbers and still are not what was agreed to: the server drew again
  // until it liked one, played another case or fewer rounds, or changed the two sides over.
  const { secret, yours } = sa.fair;
  const forged = async (caseId: HubBattleTerms['caseId'], rounds: number, n: number, swap = false): Promise<HubBattleShow> => {
    const [me, them] = swap ? (['a', 'b'] as const) : (['b', 'a'] as const);
    const d = await drawAgain(secret, yours, n, (draw) => drawBattle(caseId, rounds, draw));
    const drop = (x: BattleDrop): HubBattleShow['rounds'][0]['you'] => ({ tier: x.tier, value: x.value, item: { ...sa.rounds[0].you.item, def: x.def.id, quality: x.quality, attrs: x.attrs } });
    return {
      ...sa, caseId, rounds: d.rounds.map((r) => ({ you: drop(r[me]), they: drop(r[them]) })), sum: { you: d.sum[me], they: d.sum[them] },
      won: d.won === 'both' ? 'both' : d.won === me ? 'you' : 'they', fair: { ...sa.fair, n },
    };
  };
  const { caseId, rounds } = terms;
  const another = CASES.find((c) => c.id !== caseId)!.id;
  assert.deepEqual(await checkBattle(await forged(caseId, rounds, BATTLE_N), agreed), yes, 'forged like the real one: nothing to say against it');
  assert.equal((await checkBattle(await forged(caseId, rounds, 2), agreed)).terms, false, 'another draw');
  assert.equal((await checkBattle(await forged(another, rounds, BATTLE_N), agreed)).terms, false, 'another case');
  assert.equal((await checkBattle(await forged(caseId, 1, BATTLE_N), agreed)).terms, false, 'fewer rounds');
  const over = await forged(caseId, rounds, BATTLE_N, true);
  assert.equal((await checkBattle(over, agreed)).rounds, false, 'the sides changed over');
  over.fair.yours = yours.split('-').reverse().join('-');
  assert.equal((await checkBattle(over, agreed)).yours, false, 'and the numbers with them');
  for (const c of [a, b]) c.ws.close();
});

test('the machines are switched off: the terms page closes, and nobody can ask', { timeout: 20_000 }, async () => {
  const [a, b] = [await enter(server, await trader()), await enter(server, await trader())];
  await meet(a, b);
  // Both ask at once: a yes, but only to the same question.
  a.send({ type: 'hub-ask', to: b.id });
  await next(b, 'hub-ask');
  b.send({ type: 'hub-ask', to: a.id, kind: 'battle' });
  await next(a, 'hub-ask', (m) => m.kind === 'battle');
  assert.deepEqual([a.last('hub-trade'), a.last('hub-battle')], [undefined, undefined]);
  a.send({ type: 'hub-answer', id: a.last('hub-ask').id, yes: true });
  await next(b, 'hub-battle');
  await next(b, 'hub-ask-end', (m) => m.why === 'gone'); // the trade that was asked for
  isOpen = false;
  const end = await next(a, 'hub-battle-end');
  assert.deepEqual([end.why, end.by], ['off', 'server']);
  for (const c of [a, b]) c.ws.close();
});
