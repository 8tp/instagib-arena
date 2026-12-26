// Drive the server's socket handlers with the clock and the final score under our control.
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { Worker } from 'node:worker_threads';
import { WebSocketServer } from 'ws';
import { account, testEnv } from './helpers/server';

testEnv('settlement');
const { attachInstagibWs } = await import('../server/instagib-game');
const { databasePath, sqlite } = await import('../server/sqlite');
let seq = 0;
class Socket extends EventEmitter {
  OPEN = 1;
  readyState = 1;
  messages: { type: string; roomId?: string; mode?: string }[] = [];
  send(data: string) { if (typeof data === 'string') this.messages.push(JSON.parse(data)); }
  tell(type: string, rest = {}) { this.emit('message', JSON.stringify({ type, ...rest }), false); }
  get rewards() { return this.messages.filter((m) => m.type === 'progression'); }
}
async function match(t: TestContext, mode = 'ffa') {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
  const wss = new WebSocketServer({ noServer: true });
  const game = attachInstagibWs(wss);
  async function connect() {
    const id = 'settle' + ++seq;
    const cookie = await account(id, id);
    const socket = new Socket();
    // Keep a handle on the new record for scoring without a test hook in the game.
    let record!: { frags: number; mKills: number; mKillWeight: number; strangeUids: string[]; mStartedAt: number; deaths: number };
    const set = Map.prototype.set;
    try {
      Map.prototype.set = function (key, value) {
        if (value?.socket === socket) record = value;
        return set.call(this, key, value);
      };
      wss.emit('connection', socket, { headers: { cookie: 'igsession=' + cookie }, socket: {} });
    } finally { Map.prototype.set = set; }
    const games = () => sqlite.prepare('SELECT total_games FROM instagib_stats WHERE player_id = ?').pluck().get(id) ?? 0;
    const logs = () => sqlite.prepare("SELECT detail FROM instagib_audit WHERE actor_id = ? AND event = 'match'").pluck().all(id).map((d) => JSON.parse(String(d)));
    return { id, socket, record, games, logs };
  }
  const a = await connect(), b = await connect();
  const join = (mode: string) => {
    a.socket.tell('create', { mode, mapId: 'causeway', isPublic: false, bots: false });
    const roomId = a.socket.messages.findLast((m) => m.type === 'created')?.roomId;
    assert.ok(roomId);
    for (const p of [a, b]) {
      p.socket.tell('join', { roomId });
      assert.equal(p.socket.messages.findLast((m) => m.type === 'joined')?.roomId, roomId);
    }
  };
  join(mode);
  a.record.frags = a.record.mKills = b.record.deaths = 100;
  return { a, b, join, game };
}

test('a deploy gives no team win to a late arrival', async (t) => {
  const { a, game } = await match(t, 'tdm');
  game.close();
  assert.equal(a.logs()[0].won, false);
});
for (const failure of ['ABORT', 'ROLLBACK']) test('retry after ' + failure + ' keeps the original score in the next match', async (t) => {
  const { a, b, join, game } = await match(t);
  sqlite.exec(`CREATE TEMP TRIGGER fail_score BEFORE INSERT ON instagib_stats WHEN NEW.player_id = '${b.id}' BEGIN SELECT RAISE(${failure}, 'score'); END`);
  try {
    t.mock.timers.tick(250);
    assert.equal(b.games(), 0);
    assert.equal(b.socket.rewards.length, 0);
    assert.equal(a.games(), failure === 'ABORT' ? 1 : 0);
    assert.equal(a.socket.rewards.length, a.games());
  } finally { sqlite.exec('DROP TRIGGER fail_score'); }
  join('duel');
  assert.equal(b.record.deaths, 0);
  t.mock.timers.tick(1100);
  assert.equal(b.games(), 1);
  game.close();
  for (const p of [a, b]) {
    assert.equal(p.games(), 1);
    assert.equal(p.logs().length, 1);
    assert.equal(p.logs()[0].people, 2);
    assert.deepEqual(p.socket.rewards.map((m) => m.mode), ['ffa']);
  }
  assert.equal(b.logs()[0].deaths, 100);
});

test('a room save failure at close still pays everyone once', async (t) => {
  const { a, b, game } = await match(t);
  sqlite.exec("CREATE TEMP TRIGGER fail_room BEFORE INSERT ON instagib_reopen BEGIN SELECT RAISE(ABORT, 'room'); END");
  try { game.close(); } finally { sqlite.exec('DROP TRIGGER fail_room'); }
  for (const p of [a, b]) {
    assert.equal(p.games(), 1);
    assert.equal(p.logs().length, 1);
    assert.equal(p.socket.rewards.length, 1);
  }
});

test('close retries a failed log before the first timer fires', async (t) => {
  const { a, b, game } = await match(t);
  sqlite.exec(`CREATE TEMP TRIGGER fail_log BEFORE INSERT ON instagib_audit WHEN NEW.actor_id = '${a.id}' AND NEW.event = 'match' BEGIN SELECT RAISE(ABORT, 'log'); END`);
  try {
    t.mock.timers.tick(250);
    assert.equal(a.games(), 0);
    assert.equal(b.games(), 1);
  } finally { sqlite.exec('DROP TRIGGER fail_log'); }
  game.close();
  t.mock.timers.tick(2000);
  assert.equal(a.games(), 1);
  assert.equal(a.logs().length, 1);
  assert.equal(a.socket.rewards.length, 1);
});

test('a Strange counter that fails costs nobody the rewards', async (t) => {
  const { a, game } = await match(t);
  sqlite.prepare(`INSERT INTO instagib_items (uid, owner_id, def, mint, quality, origin, created_at, updated_at) VALUES ('odd', ?, 'finish.void', 1, '["strange"]', 'case', 1, 1)`).run(a.id);
  a.record.strangeUids = ['odd'];
  a.record.mKillWeight = 5;
  sqlite.exec("CREATE TEMP TRIGGER fail_strange BEFORE UPDATE ON instagib_items WHEN NEW.uid = 'odd' BEGIN SELECT RAISE(ABORT, 'strange'); END");
  try { t.mock.timers.tick(250); } finally { sqlite.exec('DROP TRIGGER fail_strange'); }
  assert.equal(a.games(), 1);
  assert.equal(a.logs().length, 1);
  assert.equal(a.socket.rewards.length, 1);
  game.close();
  assert.equal(a.games(), 1);
});

// Somebody else has the database, for so long, from when `now` is called.
async function holder(ms: number) {
  const flag = new Int32Array(new SharedArrayBuffer(8));
  const w = new Worker(`
    const { workerData: { file, flag, ms } } = require('node:worker_threads');
    const db = new (require('better-sqlite3'))(file);
    Atomics.store(flag, 1, 1); Atomics.notify(flag, 1);
    Atomics.wait(flag, 0, 0);
    db.exec('BEGIN IMMEDIATE');
    Atomics.store(flag, 1, 2); Atomics.notify(flag, 1);
    Atomics.wait(flag, 0, 1, ms);
    db.exec('ROLLBACK'); db.close();`, { eval: true, workerData: { file: databasePath, flag, ms } });
  const gone = once(w, 'exit');
  Atomics.wait(flag, 1, 0);
  return {
    now: () => { Atomics.store(flag, 0, 1); Atomics.notify(flag, 0); Atomics.wait(flag, 1, 1); },
    end: async () => { Atomics.store(flag, 0, 2); Atomics.notify(flag, 0); await gone; },
  };
}
type Hall = { host: { corner: { seat: unknown } }; table: { lostAt: number }; order(conn: string, who: string, game: string, msg: object): void };
const bets = (game: { casino: unknown }, id: string) => {
  const hall = game.casino as Hall;
  hall.table.lostAt = performance.now(); // on this thread, as after the other one has died
  sqlite.prepare('UPDATE instagib_stats SET credits = 1000, total_xp = 100000, total_games = 20, econ_v3 = 1 WHERE player_id = ?').run(id);
  sqlite.prepare('UPDATE instagib_users SET created_at = ? WHERE id = ?').run(Date.now() - 9 * 86_400_000, id);
  hall.order('nobody', id, 'drop', { type: 'casino-bet', n: 1, game: 'drop', bet: 100, risk: 'low', rows: 8 });
};
const rounds = (id: string) => sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_rounds WHERE player_id = ?').pluck().get(id);

test('a deploy while the database is held: the matches are paid first, and the games hall waits a second and a half at most', async (t) => {
  const { a, b, game } = await match(t);
  const c = await account('hallguest', 'HallGuest').then(() => 'hallguest');
  bets(game, c);
  const db = await holder(60_000);
  const hall = game.casino;
  const stop = hall.stop.bind(hall);
  let paid: unknown[] = [];
  hall.stop = () => { paid = [a.games(), b.games()]; db.now(); stop(); };
  const from = performance.now();
  game.close();
  const took = performance.now() - from;
  await db.end();
  assert.deepEqual(paid, [1, 1], 'before the hall');
  assert.deepEqual([a, b].map((p) => p.socket.rewards.length), [1, 1]);
  assert.ok(took < 3_000, `${took} ms`);
  assert.deepEqual([rounds(c), sqlite.prepare('SELECT credits FROM instagib_stats WHERE player_id = ?').pluck().get(c)], [0, 1000], 'and what was bet is still theirs');
});

test('held for two seconds from before it was asked to stop: everything is saved as soon as it is free', async (t) => {
  const { a, b, game } = await match(t);
  bets(game, 'hallguest');
  const db = await holder(2_000);
  db.now();
  const from = performance.now();
  game.close();
  const took = performance.now() - from;
  await db.end();
  assert.deepEqual([a.games(), b.games(), rounds('hallguest')], [1, 1, 1]);
  assert.ok(took > 1_500 && took < 4_500, `${took} ms`);
});
