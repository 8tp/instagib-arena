// Achievements of the Drive-in and its games hall: what counts, that the hall pays nothing
// but titles, when it is said, and that nothing of the hall is shown where it is closed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, startServer, testEnv, until } from './helpers/server';

testEnv('hub-feats');
process.env.WAVEDASH_GAME_CLOUD_IDS = 'ourgame';
const THERE = 'https://ourgame-aabbccdd-3e758e27.builds.wavedashcdn.com';
const { sqlite } = await import('../server/sqlite');
const { econState, entitlementsFor, equipSlot, mintItem } = await import('../server/economy');
const { achievementsOf, checkAccount, earnedOf } = await import('../server/achievements');
const { tradeNow } = await import('../server/trades');
const { saveRun, soldFromCar } = await import('../server/hub-marks');
const book = await import('../server/casino-book');
const house = await import('../server/casino');
const { ACHIEVEMENTS, needsHall, TOUR } = await import('../src/game/achievements');
const { GAMES, playRound } = await import('../src/game/casino/rules');
const { cardOptions } = await import('../src/profile/card-options');
const { guest, paper } = await import('./helpers/casino');
type Choice = import('../src/game/casino/rules').Choice;
type GameId = import('../src/game/casino/rules').GameId;

const purse = (id: string) => { const { credits, freeRolls } = econState(id); return [credits, freeRolls]; };
const rich = async (coins = 100_000): Promise<string> => { const id = await guest(); sqlite.prepare('UPDATE instagib_stats SET credits = ? WHERE player_id = ?').run(coins, id); return id; };
const deal = (id: string, m: Record<string, unknown>) => sqlite.transaction(() => house.placeBet(id, { n: book.accountOf(id).n, ...m }, Date.now()))();
// A secret with which the next round comes out as wanted.
function wish(id: string, game: GameId, bet: number, choice: Choice, ok: (p: ReturnType<typeof playRound>) => boolean, moves: string[] = []): void {
  const a = book.accountOf(id);
  for (let i = 0; i < 400_000; i++) {
    try {
      if (!ok(playRound(book.drawOf(`wish-${i}`, a.yours, a.n), game, bet, choice, moves))) continue;
    } catch { continue; }
    sqlite.prepare('UPDATE instagib_casino_accounts SET secret = ? WHERE player_id = ?').run(`wish-${i}`, id);
    return;
  }
  throw new Error('no such secret');
}
// One round to its end: what it earned.
function round(id: string, game: GameId, bet = 5, choice: Choice = {}, moves: string[] = []): string[] {
  let r = deal(id, { game, bet, ...choice });
  for (const move of moves) {
    const { msg } = r;
    assert.equal(msg.type, 'casino-round');
    if (msg.type !== 'casino-round') break;
    r = sqlite.transaction(() => house.makeMove(id, { n: msg.n, step: msg.step, move }, game, Date.now()))();
  }
  assert.ok(r.over, JSON.stringify(r.msg));
  return r.over.feats;
}
const DROP: Choice = { risk: 'low', rows: 8 };

test('the hall: each once, a title, and not a coin or a case', async () => {
  const id = await rich();
  checkAccount(id); // (what their level is worth)
  const [coins, rolls] = purse(id);
  assert.deepEqual(round(id, 'drop', 5, DROP), ['hall_bet']);
  assert.deepEqual(round(id, 'drop', 5, DROP), []);
  wish(id, 'blackjack', 5, {}, (p) => p.done && p.won > 5 * 200);
  assert.deepEqual(round(id, 'blackjack'), ['hall_natural']);
  wish(id, 'poker', 5, {}, (p) => p.view.hand === 'four', ['draw:01234']);
  assert.deepEqual(round(id, 'poker', 5, {}, ['draw:01234']), ['hall_four']);
  wish(id, 'mines', 5, { mines: 24 }, (p) => p.done && p.won > 0, ['open:3']);
  assert.deepEqual(round(id, 'mines', 5, { mines: 24 }, ['open:3']), ['hall_steady']);
  wish(id, 'popcorn', 5, {}, (p) => p.jackpot);
  assert.deepEqual(round(id, 'popcorn'), ['hall_jackpot']);
  wish(id, 'double', 5, {}, (p) => p.done && !p.jackpot);
  assert.deepEqual(round(id, 'double'), []);
  wish(id, 'overcharge', 5, {}, (p) => p.done && !p.jackpot);
  assert.deepEqual(round(id, 'overcharge'), ['hall_tour'], 'with it all of them');
  assert.deepEqual([...TOUR].sort(), [...GAMES].sort());

  const rounds = sqlite.prepare('SELECT SUM(staked) AS bet, SUM(won) AS won, SUM(jackpot) AS jackpot FROM instagib_casino_rounds WHERE player_id = ?').get(id) as { bet: number; won: number; jackpot: number };
  assert.deepEqual([purse(id)[0] * 100 + book.accountOf(id).change, purse(id)[1]], [(coins - rounds.bet + rounds.jackpot) * 100 + rounds.won, rolls]);
  const before = purse(id);
  assert.deepEqual(checkAccount(id), [], 'nothing is left to pay');
  assert.deepEqual(purse(id), before);
  assert.ok(entitlementsFor(id).has('title.jackpot'));
  assert.ok(equipSlot(id, 'title', 'def:title.jackpot').ok);
  assert.ok(!equipSlot(id, 'title', 'def:title.houseguest').ok);
});

test('House Guest: 10,000 in all, the round that is still open not with it', async () => {
  const id = await rich();
  // (None of them loses: forty unlucky ones would end at the limit of a day.)
  const drop = () => { wish(id, 'drop', 250, DROP, (p) => p.won >= 250 * 100); return round(id, 'drop', 250, DROP); };
  for (let i = 0; i < 39; i++) drop();
  assert.equal(achievementsOf(id, []).list.find((a) => a.id === 'hall_10k')?.have, 9_750);
  const open = deal(id, { game: 'mines', bet: 250, mines: 1 });
  assert.equal(open.over, undefined);
  assert.ok(!earnedOf(id).has('hall_10k'));
  assert.deepEqual(drop(), ['hall_10k']);
});

test('a round that fails counts nothing', async () => {
  const id = await rich();
  sqlite.exec(`CREATE TRIGGER broken BEFORE INSERT ON instagib_achievements BEGIN SELECT RAISE(ABORT, 'no'); END`);
  try { assert.throws(() => round(id, 'drop', 5, DROP)); } finally { sqlite.exec('DROP TRIGGER broken'); }
  assert.deepEqual([purse(id)[0], earnedOf(id).size], [100_000, 0]);
  assert.deepEqual(round(id, 'drop', 5, DROP), ['hall_bet']);
});

test('Quit While Ahead: ten rounds, double, and nothing open or on its way; said once the reels stand', async (t) => {
  const said: [string, string[]][] = [];
  const p = paper(t, { feats: (conn, ids) => { said.push([conn, ids]); } });
  let sec = 0;
  // (A second goes by between two of them: the pace is another test.)
  const say = (id: string, m: Record<string, unknown> & { type: string }) => p.floor.take({ id, playerId: id, guest: false }, m, Date.now() + (sec += 1) * 1000);
  // `n` rounds of Mines with 24, where one place in 25 pays 24 times the bet; the first `wins` are won.
  const sit = async (n: number, wins: number): Promise<string> => {
    const id = await rich();
    p.sit(id, id, 'mines');
    const answers = () => p.sent.filter((x) => x.conn === id).length;
    for (let i = 1; i <= n; i++) {
      const got = answers();
      wish(id, 'mines', 5, { mines: 24 }, (r) => r.done && r.won > 0 === i <= wins, ['open:3']);
      say(id, { type: 'casino-bet', n: i, game: 'mines', bet: 5, mines: 24 });
      await until('dealt', () => answers() > got);
      say(id, { type: 'casino-move', n: i, step: 0, move: 'open:3' });
      await until('over', () => answers() > got + 1);
    }
    return id;
  };
  const ahead = (id: string) => earnedOf(id).has('hall_ahead');
  for (const [n, wins] of [[9, 1], [10, 0]]) {
    const id = await sit(n, wins);
    p.up(id, id);
    assert.ok(!ahead(id), `${n} rounds, ${wins} won`);
  }
  const open = await sit(10, 1);
  const before = p.sent.length;
  say(open, { type: 'casino-bet', n: 11, game: 'mines', bet: 100, mines: 24 });
  await until('dealt', () => p.sent.length > before);
  p.up(open, open);
  assert.ok(!ahead(open), 'a round is open');
  const early = await sit(10, 1);
  say(early, { type: 'casino-bet', n: 11, game: 'mines', bet: 5, mines: 24 });
  p.up(early, early);
  assert.ok(!ahead(early), 'a bet was on its way');

  const id = await sit(10, 1);
  const paid = purse(id);
  p.up(id, id);
  assert.ok(ahead(id));
  assert.deepEqual(purse(id), paid);
  p.up(id, id);
  assert.deepEqual(said.filter(([c, ids]) => c === id && ids.includes('hall_ahead')).length, 1);
  await until('Small Change, once the round has been seen', () => said.some(([c, ids]) => c === id && ids.includes('hall_bet')), 10_000);
});

test('the Drive-in: different people, the car, the course; paid as their tier says', async () => {
  const [a, ...others] = await Promise.all(Array.from({ length: 26 }, () => rich(0)));
  const things = others.map(() => mintItem({ owner: a, def: 'hat.tophat', origin: 'case' }).uid);
  const give = (i: number) => assert.ok(tradeNow({ id: a, items: [things[i]], credits: 0 }, { id: others[i], items: [], credits: 0 }).ok);
  const got = () => checkAccount(a).filter((x) => x.id.startsWith('lot_'));
  give(0);
  assert.deepEqual(got(), [{ id: 'lot_trade', credits: 10 }]);
  assert.deepEqual(got(), []);
  for (const i of [1, 2, 3]) give(i);
  assert.deepEqual(got(), []);
  give(4);
  assert.deepEqual(got(), [{ id: 'lot_trade5', credits: 25 }]);
  sqlite.prepare("UPDATE instagib_trades SET resolved_at = 0 WHERE from_id = ? OR to_id = ?").run(a, a); // (twenty a day)
  for (let i = 5; i < 25; i++) { if (i === 15) sqlite.prepare("UPDATE instagib_trades SET resolved_at = 0 WHERE from_id = ? OR to_id = ?").run(a, a); give(i); }
  assert.deepEqual(got(), [{ id: 'lot_trade25', credits: 50, cases: 1 }]);
  soldFromCar(a, 1);
  soldFromCar(a, 2);
  saveRun(a, 9_000, 1, Date.now());
  assert.deepEqual(got().map((x) => x.id), ['lot_sale', 'lot_run']);
  saveRun(a, 5_000, 3, Date.now());
  assert.deepEqual(got(), [{ id: 'lot_gold', credits: 50, cases: 1 }]);
  assert.ok(entitlementsFor(a).has('title.allhours'));
});

test('closed: neither the category nor its titles, for whom it is closed', { timeout: 60_000 }, async () => {
  const id = await rich();
  round(id, 'drop', 5, DROP);
  const cookie = await account('shut', 'Shutters');
  const of = async (server: { http: string }, path: string, origin?: string) =>
    (await fetch(`${server.http}/api/${path}`, { headers: { Cookie: `igsession=${cookie}`, ...(origin && { Origin: origin }) } })).json() as Promise<any>;
  const hall = ACHIEVEMENTS.filter(needsHall).map((a) => a.id);
  assert.equal(hall.length, 9);
  await Promise.all(([['all', true, true], ['site', true, false], ['off', false, false]] as const).map(async ([word, here, there]) => {
    const server = await startServer({ CASINO: word });
    try {
      for (const [origin, open] of [[undefined, here], [THERE, there]] as const) {
        const list = (await of(server, 'achievements', origin)).list.map((a: any) => a.id) as string[];
        assert.deepEqual(hall.filter((x) => list.includes(x)), open ? hall : [], `${word} ${origin}`);
        assert.ok(list.includes('lot_trade'));
        const inv = await of(server, 'inventory', origin);
        const titles = cardOptions('title', inv).map((o) => o.id);
        assert.deepEqual([inv.hallShut, titles.includes('title.jackpot'), titles.includes('title.handshake')], [open ? undefined : true, open, true]);
      }
    } finally {
      await server.stop();
    }
  }));
  // What they have already stays theirs.
  assert.equal(cardOptions('title', { entitlements: ['title.jackpot'], items: [], hallShut: true }).find((o) => o.id === 'title.jackpot')?.owned, true);
});
