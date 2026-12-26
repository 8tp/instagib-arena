// Production runs the server built into one file, with the command in the Dockerfile.
// Every other test runs the sources, so these play on the built one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { MessageChannel, Worker } from 'node:worker_threads';
import { weekOf, weeklyOf } from '../src/game/training/weekly';
import { account, createRoom, player, startServer, testEnv, until, type TestServer } from './helpers/server';
import { restless, taped } from './helpers/taped-player';

testEnv('server-build');
const { ticketFor } = await import('../server/weekly');
const OUT = 'node_modules/.server-build-test'; // in here, or it would not find its packages
const command = JSON.parse(/^CMD (\[.*\])$/m.exec(readFileSync('Dockerfile', 'utf8'))![1]) as string[];
const start = () => startServer({}, command.slice(1).map((a) => a.replace('dist-server', OUT)));

before(() => {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.server.config.ts', '--outDir', OUT, '--logLevel', 'warn'], { stdio: 'pipe' });
});
after(() => rmSync(OUT, { recursive: true, force: true }));

// A run of the weekly challenge, in the last week with robots to hit.
let week = weekOf(Date.now());
while (weeklyOf(week).id !== 'flick') week--;
ticketFor(week, 0); // the first one writes its key: not while a server settles a match
const { run, tape } = taped('flick', weeklyOf(week).seed, weeklyOf(week).level, restless(2));
const send = async (server: TestServer, cookie: string) => {
  const ticket = ticketFor(week, Date.now() - Math.round((run.t + 0.9) * 1000));
  const res = await fetch(`${server.http}/api/weekly/run?ticket=${ticket}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: `igsession=${cookie}` }, body: Buffer.from(tape) });
  return { status: res.status, ...((await res.json()) as { error?: string; me?: { score: number } }) };
};

test('the built server starts as in the Dockerfile, plays a match, checks a weekly run and stops cleanly', { timeout: 90_000 }, async () => {
  assert.equal(command[0], 'node');
  assert.match(readFileSync(`${OUT}/index.js`, 'utf8'), /process\.env\.NODE_ENV/); // asked when it runs, not when it was built
  const cookie = await account('nova', 'NovaBuilt');
  const server = await start();
  try {
    const me = await fetch(`${server.http}/api/auth/me`, { headers: { Cookie: `igsession=${cookie}` } }).then((r) => r.json()) as { user: { username: string } };
    assert.equal(me.user.username, 'NovaBuilt');
    const p = await player(server, await createRoom(server, { bots: true }), cookie);
    p.approach = 'nearest';
    await until('a bot hit', () => { p.shootAt(); return p.kills.some((k) => k.killerId === p.net.clientId); }, 40_000);
    p.dispose();
    const sent = await send(server, cookie);
    assert.deepEqual([sent.status, sent.me?.score], [200, run.score], JSON.stringify(sent));
    assert.doesNotMatch(server.logs(), /\n\s+at |Error|\[weekly\]/);
  } finally {
    assert.equal(await server.stop(), 0, server.logs());
  }
});

test('without its replay thread the server plays on, and a run is to be sent again', { timeout: 90_000 }, async () => {
  const cookies = await Promise.all(['w-ida', 'w-jon', 'w-kai'].map((id) => account(id, id)));
  const server = await start();
  try {
    const p = await player(server, await createRoom(server, { bots: true }));
    p.approach = 'nearest';
    renameSync(`${OUT}/run-worker.js`, `${OUT}/away.js`);
    const sent = await Promise.all(cookies.map((c) => send(server, c)));
    assert.deepEqual(sent, cookies.map(() => ({ status: 503, error: 'busy' })));
    assert.match(server.logs(), /\[weekly\] the replay thread did not start/);
    const before = p.kills.length;
    await until('a bot hit', () => { p.shootAt(); return p.kills.slice(before).some((k) => k.killerId === p.net.clientId); }, 40_000);
    renameSync(`${OUT}/away.js`, `${OUT}/run-worker.js`);
    assert.equal((await send(server, cookies[0])).me?.score, run.score);
    p.dispose();
  } finally {
    assert.equal(await server.stop(), 0, server.logs());
  }
});

test('the table of the games corner starts as built, beside the server', { timeout: 30_000 }, async () => {
  await account('nova-bets', 'NovaBets');
  const { port1, port2 } = new MessageChannel();
  const flag = () => new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(resolve(OUT, 'casino-worker.js'), { workerData: { port: port2, open: true, disk: flag(), gone: flag() }, transferList: [port2], execArgv: [] });
  const said = new Promise<{ dealt: { id: number; answer: { msg: { type: string; next: number } } }[] }>((done, failed) => { port1.once('message', done); worker.once('error', failed); });
  port1.postMessage(['deal', { id: 7, who: 'nova-bets', game: 'drop', msg: { type: 'casino' } }]);
  const [{ id, answer }] = (await said).dealt;
  assert.deepEqual([id, answer.msg.type, answer.msg.next], [7, 'casino', 1]);
  const gone = new Promise((done) => worker.once('exit', done));
  port1.postMessage(['stop']);
  assert.equal(await gone, 0, 'it lets go by itself');
});
