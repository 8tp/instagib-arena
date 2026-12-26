import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { account, createRoom, ORIGIN, pause, player, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('writes');
const { sqlite, databasePath } = await import('../server/sqlite');
let server: TestServer;
before(async () => {
  await account('ann', 'AnnWrites');
  server = await startServer({ MAX_WS_PER_IP: '50' });
});
after(async () => { await server.stop(); });

const wal = () => statSync(`${databasePath}-wal`);
const funnelRows = () => sqlite.prepare("SELECT COUNT(*) FROM instagib_audit WHERE event = 'funnel'").pluck().get() as number;
const step = () => fetch(`${server.http}/api/telemetry`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ step: 'menu' }) });

test('nothing touches the disk for telemetry while a match is live; it lands when the match ends', { timeout: 30_000 }, async () => {
  const roomId = await createRoom(server, { mode: 'duel', mapId: 'derrick' });
  const a = await player(server, roomId);
  const b = await player(server, roomId);
  await pause(2_500); // let the idle flush from before the match finish
  const quiet = wal();
  let accepted = 0;
  for (let i = 0; i < 5; i++) if ((await step()).status === 204) accepted += 1;
  assert.ok(accepted > 0);
  await pause(4_500); // two of the buffer's own checks
  assert.equal(wal().mtimeMs, quiet.mtimeMs, 'the log was written during a live match');
  assert.equal(funnelRows(), 0);
  b.dispose(); // forfeit: the match is over
  await until('the queued rows', () => funnelRows() === accepted, 6_000);
  a.dispose();
});

test('the log is folded away once nobody is playing', { timeout: 20_000 }, async () => {
  await until('an empty log', () => wal().size === 0, 14_000);
});

test('emptying the log never waits for somebody else reading the file', async () => {
  const { checkpoint } = await import('../server/write-buffer');
  const { sqlite, databasePath } = await import('../server/sqlite');
  const { default: Database } = await import('better-sqlite3');
  const reader = new Database(databasePath, { readonly: true });
  reader.exec('BEGIN');
  reader.prepare('SELECT COUNT(*) FROM instagib_users').get();
  sqlite.prepare("INSERT INTO instagib_audit (ts, event) VALUES (1, 'test')").run();
  const t0 = performance.now();
  checkpoint();
  assert.ok(performance.now() - t0 < 500, `waited ${Math.round(performance.now() - t0)} ms`);
  assert.equal(sqlite.pragma('busy_timeout', { simple: true }), 5000);
  reader.exec('COMMIT');
  reader.close();
});
