// The games corner over real sockets, with real seats (docs/casino.md, "Messages"): who may
// play, two windows, a hundred messages at once, getting up and coming back, the switch,
// what the others see, and REST. The rules of the money: casino.test.ts.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { TestServer } from './helpers/server';
import { pause, testEnv, until } from './helpers/server';

testEnv('casino-wire');
const { attachInstagibWs } = await import('../server/instagib-game');
const { casinoRouter } = await import('../server/casino-routes');
const { economyRouter } = await import('../server/economy-routes');
const { CasinoFloor } = await import('../server/casino-floor');
const book = await import('../server/casino-book');
const { sqlite } = await import('../server/sqlite');
const { arenaNet } = await import('../src/game/arena-data');
const { mapById } = await import('../src/game/arena-map-data');
const { CASINO } = await import('../src/game/economy-numbers');
const { HUB_MAP } = await import('../src/game/hub/protocol');
const { B } = await import('../src/game/maps/kit');
const { addPromise, checkRound } = await import('../src/game/casino/check');
const { CASINO_PACE } = await import('../src/game/casino/protocol');
const { GAMES, playRound } = await import('../src/game/casino/rules');
const { showsFor } = await import('../src/game/casino/show');
const { coinsOf, cookies, enter, next, post, thing, trader } = await import('./helpers/hub');
type Visitor = Awaited<ReturnType<typeof enter>>;
type Round = import('../src/game/casino/protocol').CasinoRound;

// All machines within reach of where one comes in: two of each, as in the Plaza.
const seats = [...GAMES, ...GAMES].map((game, i) => ({ game, x: (i % 7) * 0.8 - 2.4, y: 0, z: i < 7 ? 1.2 : -1.2, yaw: 0 }));
const map = mapById(HUB_MAP);
map.boxes = [B(-20, -1, -20, 20, 0, 20)];
const { spawns } = arenaNet(HUB_MAP);
spawns.splice(0, spawns.length, { x: 0, y: 0.05, z: 0 });
map.hub = {
  stalls: [], secrets: [], residents: [], board: { x: 0, y: 0, z: 9, yaw: 0 }, seats, statues: { weekly: seats[0], ranked: seats[0], kills: seats[0] },
  course: { start: { min: { x: 90, y: 0, z: 90 }, max: { x: 91, y: 1, z: 91 } }, gates: [], finish: { min: { x: 95, y: 0, z: 90 }, max: { x: 96, y: 1, z: 91 } }, medals: [3, 2, 1] },
};

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
const http = createServer(express().use(cookieParser(), express.json()).use('/api/casino', casinoRouter).use('/api', economyRouter));
before(async () => {
  game = attachInstagibWs(new WebSocketServer({ server: http }));
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

const seatOf = (g: (typeof GAMES)[number], second = false) => GAMES.indexOf(g) + (second ? GAMES.length : 0);
async function sit(c: Visitor, seat: number): Promise<void> {
  c.messages.length = 0;
  c.send({ type: 'hub-sit', seat });
  await next(c, 'hub-corner', (m) => m.seats?.some((s: any) => s.seat === seat && s.who === c.id));
}
async function hello(c: Visitor): Promise<any> {
  c.messages.length = 0;
  c.send({ type: 'casino' });
  return next(c, 'casino');
}
async function ask(c: Visitor, msg: object): Promise<any> {
  c.messages.length = 0;
  c.send(msg);
  return until('an answer', () => c.messages.find((m) => m.type === 'casino-round' || m.type === 'casino-no'));
}
const get = async (who: string, path: string) => fetch(`${server.http}/api/casino/${path}`, { headers: { Cookie: `igsession=${cookies[who]}` } });
const bye = (...all: Visitor[]) => { for (const c of all) c.ws.close(); };

test('nobody plays without a seat at that machine', async () => {
  const id = await trader();
  const c = await enter(server, id);
  assert.equal((await ask(c, { type: 'casino-bet', n: 1, game: 'popcorn', bet: 5 })).why, 'seat');
  await sit(c, seatOf('popcorn'));
  assert.equal((await ask(c, { type: 'casino-bet', n: 1, game: 'overcharge', bet: 5 })).why, 'seat', 'another machine');
  const r = await ask(c, { type: 'casino-bet', n: 1, game: 'popcorn', bet: 5 });
  assert.deepEqual([r.type, r.done, r.coins], ['casino-round', true, coinsOf(id)]);
  c.send({ type: 'hub-stand' });
  await next(c, 'hub-corner', (m) => m.seats?.some((s: any) => s.who === null));
  assert.equal((await ask(c, { type: 'casino-bet', n: 2, game: 'popcorn', bet: 5 })).why, 'seat', 'after getting up');
  bye(c);
});

test('guests and new accounts watch', async () => {
  const fresh = await trader({ xp: 0 });
  const [g, f] = [await enter(server), await enter(server, fresh)];
  for (const c of [g, f]) {
    c.send({ type: 'hub-sit', seat: 0 });
    assert.equal((await next(c, 'hub-sit-no')).why, 'gate');
    assert.equal((await ask(c, { type: 'casino-bet', n: 1, game: 'popcorn', bet: 5 })).why, 'seat');
  }
  assert.equal((await fetch(`${server.http}/api/casino/fair`)).status, 401);
  bye(g, f);
});

test('two hundred messages at once: as many bets as allowed, and every one has its answer', async () => {
  const id = await trader();
  const c = await enter(server, id);
  await sit(c, seatOf('drop'));
  const { next: n } = await hello(c);
  const was = coinsOf(id);
  c.messages.length = 0;
  for (let i = 0; i < 200; i++) c.send({ type: 'casino-bet', n: n + i, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  await pause(400);
  const rounds: Round[] = c.messages.filter((m) => m.type === 'casino-round');
  assert.ok(rounds.length >= CASINO_PACE.betsAtOnce && rounds.length <= CASINO_PACE.betsAtOnce + 2, String(rounds.length));
  assert.deepEqual(rounds.map((r) => r.n), rounds.map((_, i) => n + i), 'several balls at once, in order');
  assert.equal(c.messages.filter((m) => m.why === 'fast').length, 200 - rounds.length);
  assert.equal(coinsOf(id) * 100 + rounds.at(-1)!.change, (was - 5 * rounds.length) * 100 + rounds.reduce((sum, r) => sum + r.won, 0));
  // The rest of the game still listens to them.
  c.messages.length = 0;
  c.send({ type: 'ping', ts: 1 });
  await next(c, 'pong');
  // The same one two hundred times.
  await pause(1_000);
  c.messages.length = 0;
  const m = { type: 'casino-bet', n: rounds.at(-1)!.next, game: 'drop', bet: 5, risk: 'low', rows: 8 };
  for (let i = 0; i < 200; i++) c.send(m);
  await pause(300);
  assert.equal(c.messages.filter((x) => x.type === 'casino-round').length, 1);
  assert.equal(book.accountOf(id).n, m.n + 1);
  bye(c);
});

test('the same account in two windows: one body, one purse, and no bet twice', async () => {
  const id = await trader();
  const a = await enter(server, id);
  await sit(a, seatOf('mines'));
  const r = await ask(a, { type: 'casino-bet', n: 1, game: 'mines', bet: 50, mines: 3 });
  const b = await enter(server, id);
  assert.equal((await ask(a, { type: 'casino-move', n: r.n, step: 0, move: 'open:0' })).why, 'seat', 'the newer window has the body');
  assert.equal((await ask(b, { type: 'casino-move', n: r.n, step: 0, move: 'open:0' })).why, 'seat', 'and has to sit down');
  await sit(b, seatOf('mines', true));
  const state = await hello(b);
  assert.deepEqual([state.round.n, state.round.done, state.next], [r.n, false, r.n + 1], 'the open round is there, at the other cabinet too');
  assert.equal((await ask(b, { type: 'casino-bet', n: 1, game: 'mines', bet: 50, mines: 3 })).why, 'old');
  // Both send at the same moment.
  a.messages.length = b.messages.length = 0;
  for (const c of [a, b]) c.send({ type: 'casino-move', n: r.n, step: 0, move: 'open:0' });
  await pause(200);
  assert.equal([...a.messages, ...b.messages].filter((m) => m.type === 'casino-round').length, 1);
  assert.equal(coinsOf(id), 950);
  bye(a, b);
});

test('coins in an open round are gone, for the market too; they cannot be spent twice', async () => {
  const id = await trader();
  sqlite.prepare('UPDATE instagib_stats SET credits = 100 WHERE player_id = ?').run(id);
  const seller = await trader();
  const uid = thing(seller);
  const listed = (await (await post(server, seller, 'market/list', { uid, price: 60 })).json()) as { ok: boolean; listing?: { id: number } };
  assert.ok(listed.ok, JSON.stringify(listed));
  const c = await enter(server, id);
  await sit(c, seatOf('mines'));
  // Bet and purchase in the same moment: one of them comes too late.
  const [r, bought] = await Promise.all([
    ask(c, { type: 'casino-bet', n: 1, game: 'mines', bet: 50, mines: 3 }),
    post(server, id, 'market/buy', { id: listed.listing!.id }).then((x) => x.json() as Promise<{ ok: boolean; error?: string }>),
  ]);
  assert.notEqual(r.type === 'casino-round', bought.ok, JSON.stringify([r, bought]));
  assert.equal(coinsOf(id), bought.ok ? 40 : 50);
  bye(c);
});

test('a lost connection keeps the round; the sweep ends it after ten minutes', async () => {
  const id = await trader();
  const a = await enter(server, id);
  await sit(a, seatOf('mines'));
  let r: Round = await ask(a, { type: 'casino-bet', n: 1, game: 'mines', bet: 10, mines: 1 });
  const { laid } = playRound(book.drawOf(book.accountOf(id).secret, book.accountOf(id).yours, 1), 'mines', 10, { mines: 1 }, ['back']).view;
  r = await ask(a, { type: 'casino-move', n: 1, step: 0, move: `open:${laid![0] === 3 ? 4 : 3}` });
  a.ws.terminate();
  await until('the seat free', () => game.corner.seat(id) === null);
  const b = await enter(server, id);
  await sit(b, seatOf('mines'));
  assert.deepEqual((await hello(b)).round.view, r.view);
  b.messages.length = 0;
  game.casino.sweep(Date.now() + CASINO.waitMs - 2_000);
  assert.ok(book.openAt(id, 'mines'), 'not before');
  await until('its turn', () => { game.casino.sweep(Date.now() + CASINO.waitMs + 1_000); return !book.openAt(id, 'mines'); }); // a few each time
  const end: Round = await next(b, 'casino-round');
  assert.deepEqual([end.done, end.by, end.won], [true, 'time', r.view.now! * 10]);
  bye(b);
});

test('the others see the light and a win, never a loss, and a jackpot only when it has been shown', async () => {
  const id = await trader();
  const [c, o] = [await enter(server, id), await enter(server, await trader())];
  await sit(c, seatOf('popcorn'));
  const a = book.accountOf(id);
  const wish = (ok: (p: ReturnType<typeof playRound>) => boolean, n: number) => {
    for (let i = 0; ; i++) if (ok(playRound(book.drawOf(`w${i}`, a.yours, n), 'popcorn', 50, {}, []))) return sqlite.prepare('UPDATE instagib_casino_accounts SET secret = ? WHERE player_id = ?').run(`w${i}`, id);
  };
  o.messages.length = 0;
  wish((p) => p.won === 0 && !p.jackpot, 1);
  await ask(c, { type: 'casino-bet', n: 1, game: 'popcorn', bet: 50 });
  await next(o, 'hub-corner', (m) => m.seats?.some((s: any) => s.on));
  await pause(2_000);
  assert.equal(o.messages.filter((m) => m.type === 'hub-corner' && m.wins).length, 0);
  assert.ok(!JSON.stringify(o.messages).includes('casino'), 'rounds go to the one who plays');
  wish((p) => p.jackpot, 2);
  const before = game.casino.open && book.potsNow().popcorn;
  o.messages.length = 0;
  const r = await ask(c, { type: 'casino-bet', n: 2, game: 'popcorn', bet: 50 });
  assert.equal(r.view.jackpot, (before as number) + 1);
  assert.equal(o.messages.filter((m) => m.type === 'hub-corner' && m.wins).length, 0, 'not before the reels stop');
  const win = await next(o, 'hub-corner', (m) => m.wins?.some((w: any) => w.what === 'jackpot'), showsFor(r) + 4_000);
  assert.equal(win.wins[0].coins, Math.floor(r.won / 100));
  await next(o, 'hub-corner', (m) => m.pots?.popcorn === CASINO.pots.popcorn.base);
  bye(c, o);
});

test('REST: past rounds, a new secret, and any browser can check them', async () => {
  const id = await trader();
  const c = await enter(server, id);
  await sit(c, seatOf('drop'));
  const fair = (await (await get(id, 'fair')).json()) as { hash: string; then: string; next: number; yours: string };
  const kept = addPromise([], fair);
  for (let n = 1; n <= 3; n++) await ask(c, { type: 'casino-bet', n, game: 'drop', bet: 5, risk: 'high', rows: 16 });
  const { rounds } = (await (await get(id, 'rounds')).json()) as { rounds: { n: number }[] };
  assert.deepEqual(rounds.map((r) => r.n), [3, 2, 1]);
  assert.deepEqual(((await (await get(id, 'rounds?before=3')).json()) as typeof rounds & { rounds: { n: number }[] }).rounds.map((r) => r.n), [2, 1]);
  assert.equal(((await (await get(id, 'rounds/2')).json()) as { secret: string | null }).secret, null);
  for (const bad of ['rounds/9', 'rounds/x', 'rounds/1e999', 'rounds/-1', 'rounds/1.5']) assert.equal((await get(id, bad)).status, 404, bad);
  assert.equal((await get(id, 'rounds?before=x')).status, 400);
  assert.equal((await post(server, id, 'casino/fair', { yours: 'no spaces please' })).status, 400);
  const changed = (await (await post(server, id, 'casino/fair', { yours: 'mine' })).json()) as { was: { secret: string }; now: { hash: string } };
  assert.equal(changed.now.hash, fair.then);
  const past = await (await get(id, 'rounds/2')).json();
  assert.equal(past.hash, fair.hash);
  assert.deepEqual(await checkRound(past, kept).then((x) => [x!.promised, x!.round]), [true, true]);
  const other = await trader();
  assert.equal((await get(other, 'rounds/2')).status, 404, 'somebody else\'s');
  await sit(c, seatOf('mines'));
  await ask(c, { type: 'casino-bet', n: 4, game: 'mines', bet: 5, mines: 3 });
  assert.equal((await post(server, id, 'casino/fair', {})).status, 409, 'not with an open round');
  bye(c);
});

test('The Late Show: the line drops before the pick, the pick waits, and the show can be checked', async () => {
  const id = await trader();
  const a = await enter(server, id);
  await sit(a, seatOf('double'));
  const { yours } = book.accountOf(id);
  // A show for round 1, one for round 2.
  let i = 0;
  while (![1, 2].every((n) => playRound(book.drawOf(`show-${i}`, yours, n), 'double', 25, {}, []).view.show)) i += 1;
  sqlite.prepare('UPDATE instagib_casino_accounts SET secret = ? WHERE player_id = ?').run(`show-${i}`, id);
  const kept = addPromise([], (await (await get(id, 'fair')).json()) as { hash: string; next: number; yours: string });
  const r: Round = await ask(a, { type: 'casino-bet', n: 1, game: 'double', bet: 25 });
  assert.deepEqual([r.done, r.can, r.view.spins!.length], [false, ['film'], 1]);
  assert.equal((await get(id, 'rounds/1')).status, 404, 'not in the book yet');
  a.ws.terminate();
  await until('the seat free', () => game.corner.seat(id) === null);
  const b = await enter(server, id);
  assert.equal((await ask(b, { type: 'casino-move', n: 1, step: 0, move: 'film:monster' })).why, 'seat', 'not from where one stands');
  await sit(b, seatOf('double', true));
  assert.deepEqual((await hello(b)).round.view, r.view);
  const shown: Round = await ask(b, { type: 'casino-move', n: 1, step: 0, move: 'film:monster' });
  assert.ok(shown.done && shown.view.spins!.length > r.view.show!.rolls && shown.view.show!.film === 'monster');
  // And one the corner closes on.
  await ask(b, { type: 'casino-bet', n: 2, game: 'double', bet: 25 });
  b.messages.length = 0;
  game.casino.setOpen(false);
  const closed: Round = await next(b, 'casino-round');
  assert.deepEqual([closed.done, closed.by, closed.view.show!.film], [true, 'closed', 'western']);
  game.casino.setOpen(true);
  assert.equal(coinsOf(id), 950 + Math.floor((shown.won + closed.won) / 100));
  await post(server, id, 'casino/fair', {});
  for (const n of [1, 2]) assert.deepEqual(await checkRound(await (await get(id, `rounds/${n}`)).json(), kept).then((x) => [x!.promised, x!.round]), [true, true]);
  bye(b);
});

test('the switch closes it at once: open rounds are ended and paid, nobody plays; and opens it again', async () => {
  const id = await trader();
  const c = await enter(server, id);
  await sit(c, seatOf('poker'));
  await ask(c, { type: 'casino-bet', n: 1, game: 'poker', bet: 5 });
  c.messages.length = 0;
  game.casino.setOpen(false);
  assert.equal((await next<Round>(c, 'casino-round')).by, 'closed');
  assert.equal((await next(c, 'casino')).open, false);
  assert.equal((await ask(c, { type: 'casino-bet', n: 2, game: 'poker', bet: 5 })).why, 'closed');
  await next(c, 'hub-corner', (m) => m.open === false);
  assert.equal(book.switchedOff(), true, 'also after a restart');
  assert.equal(new CasinoFloor({ corner: { run() {}, seat: () => null, sits: () => false, tell() {} }, send() {} }).open, false);
  game.casino.setOpen(true);
  await next(c, 'hub-corner', (m) => m.open === true);
  await sit(c, seatOf('poker'));
  assert.equal((await ask(c, { type: 'casino-bet', n: 2, game: 'poker', bet: 5 })).type, 'casino-round');
  bye(c);
});

test('a restart: rounds stay open; with CASINO=off they are ended and paid when it starts', async () => {
  const id = await trader();
  const c = await enter(server, id);
  await sit(c, seatOf('mines'));
  await ask(c, { type: 'casino-bet', n: 1, game: 'mines', bet: 100, mines: 3 });
  bye(c);
  const quiet = { corner: { run() {}, seat: () => null, sits: () => false, tell() {} }, send() {} };
  new CasinoFloor(quiet).stop();
  assert.equal(coinsOf(id), 900);
  assert.ok(book.openAt(id, 'mines'), 'waits for them');
  const off = new CasinoFloor(quiet, true);
  assert.equal(off.open, false);
  await until('every open round paid', () => !book.openAt(id, 'mines'));
  assert.equal(coinsOf(id), 1_000);
});
