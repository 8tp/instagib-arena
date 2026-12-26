// What the staff sees of controllers: how it goes with a mouse, with a controller and with
// its aim assist, and one line when somebody's stick doesn't fit match after match.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { DEFAULT_STICK } from '../src/game/stick-look';
import { account, createRoom, player, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';
import { browser, type Browser } from './helpers/mail';

testEnv('pad-staff');
const { AimTime, aimed } = await import('../server/aim-counts');
const { OddSticks } = await import('../server/stick-check');
const reports = await import('../server/reports');
const totals = await import('../server/day-totals');
const { flushWrites } = await import('../server/write-buffer');
const db = await import('../server/db');

let server: TestServer;
let staff: Browser;
before(async () => {
  server = await startServer();
  staff = browser(() => server);
  staff.cookie = await account('ada', 'AdaStaff');
  db.setAdmin('ada', true);
});
after(async () => { await server?.stop(); });
const today = (): Record<string, number> => { flushWrites(); return totals.daysBetween(totals.dayOf(Date.now()), totals.dayOf(Date.now()) + 1, true)[0].totals ?? {}; };
const aims = (): Record<string, number> => Object.fromEntries(Object.entries(today()).filter(([k]) => k.startsWith('aim.')));

test('a match belongs to what they mostly aimed with, or to nobody', () => {
  const t = new AimTime('keys', 0);
  t.now('pad', 5_000);
  assert.equal(t.mostly(12_000), null);
  assert.equal(t.mostly(60_000), 'pad');
  assert.equal(new AimTime('keys', 0).mostly(1_000), 'keys');
});

test('counted per group and level, and whoever didn’t fit only as one more', () => {
  aimed('help', 4, { ms: 60_000, shots: 40, hits: 10, kills: 9, deaths: 0 });
  aimed('help', 5, { ms: 30_000, shots: 20, hits: 5, kills: 5, deaths: 4 });
  aimed('keys', 31, { ms: 1_000, shots: 1, hits: 1, kills: 1, deaths: 1 });
  aimed('odd', 9, { ms: 60_000, shots: 40, hits: 40, kills: 40, deaths: 0 });
  assert.deepEqual(aims(), {
    'aim.help.0.n': 1, 'aim.help.0.ms': 60_000, 'aim.help.0.shots': 40, 'aim.help.0.hits': 10, 'aim.help.0.kills': 9,
    'aim.help.1.n': 1, 'aim.help.1.ms': 30_000, 'aim.help.1.shots': 20, 'aim.help.1.hits': 5, 'aim.help.1.kills': 5, 'aim.help.1.deaths': 4,
    'aim.keys.3.n': 1, 'aim.keys.3.ms': 1_000, 'aim.keys.3.shots': 1, 'aim.keys.3.hits': 1, 'aim.keys.3.kills': 1, 'aim.keys.3.deaths': 1,
    'aim.odd': 1,
  });
});

test('a real match: the mouse, a controller without help, one with it, and gyro', { timeout: 60_000 }, async () => {
  const was = aims();
  const roomId = await createRoom(server);
  const [mouse, plain, helped, gyro] = await Promise.all(['pam', 'pat', 'pip', 'peg'].map(async (n) => player(server, roomId, await account(n, `${n}Plays`))));
  // The one with gyro says nothing about a stick.
  for (const [p, settings] of [[helped, DEFAULT_STICK], [plain, { ...DEFAULT_STICK, assist: false }]] as const) {
    const send = p.net.sendPosition.bind(p.net);
    p.net.sendPosition = (x, y, z, yaw, pitch, tick, flags) => send(x, y, z, yaw, pitch, tick, flags, { x: 0, y: 0, took: 1 / 64, zoom: 0, level: false }, settings);
  }
  await until('all four', () => [mouse, plain, helped, gyro].every((p) => p.joins === 1));
  for (const p of [plain, helped, gyro]) p.net.setAim('pad');
  // Everybody hits somebody or is hit: then it is a match, however short.
  const hunts = async (a: Player, b: Player) => {
    a.approach = b.net.clientId;
    await until('a hit', () => { a.shootAt(b.net.clientId!); return a.kills.some((k) => k.victimId === b.net.clientId); }, 30_000);
    a.approach = null;
  };
  await hunts(helped, mouse);
  await hunts(helped, plain);
  await hunts(helped, gyro);
  await new Promise((r) => setTimeout(r, 1_500));
  for (const p of [helped, plain, gyro, mouse]) p.dispose();
  await until('all counted', () => {
    void staff.get('/admin/log'); // whatever the staff opens writes down what waits
    const now = aims();
    return ['keys', 'pad', 'help', 'gyro'].every((g) => (now[`aim.${g}.0.n`] ?? 0) === (was[`aim.${g}.0.n`] ?? 0) + 1);
  }, 15_000);
  const now = aims();
  assert.equal(now['aim.help.0.hits'] - was['aim.help.0.hits'], 3);
  assert.ok(now['aim.keys.0.deaths'] >= 1 && now['aim.pad.0.deaths'] >= 1 && now['aim.gyro.0.deaths'] >= 1);
});

test('the staff hears of a stick that doesn’t fit after three matches in a row, once', async () => {
  const runs = new OddSticks();
  assert.deepEqual([true, true, false, true, true, true, true, true].map((out) => runs.after('x', out)), [false, false, false, false, false, true, false, false]);
  await account('odd', 'OddStick');
  const seen = {
    playerId: 'odd', name: 'OddStick', bot: false, ip: '10.0.0.1', said: [],
    match: { mode: 'ffa', map: 'reactor', ranked: false, began: 1, secs: 300, frags: 20, best: 25, kills: 18, deaths: 4, headshots: 2, shots: 40, hits: 18, streak: 5, sight: { n: 18, ms: 210 }, ping: 30, left: '' as const, idle: 0 },
  };
  assert.equal(reports.oddStick(seen), true);
  assert.equal(reports.oddStick(seen), false, 'one is open');
  assert.equal(reports.oddStick({ ...seen, playerId: '' }), false, 'nobody we know');
  const { body } = await staff.get('/admin/queue');
  const mine = JSON.stringify(body).includes('OddStick');
  assert.ok(mine, 'it waits with the others');
  const [c] = reports.openReports().cases.filter((x) => x.player.id === 'odd');
  assert.deepEqual([c.reports[0].reason, c.reports[0].by.name, c.reports[0].facts.match?.odd, c.reports[0].facts.match?.sight?.ms], ['stick', 'the server', true, 210]);
  // "Nothing wrong": and it isn't said again next week.
  assert.equal(reports.closeReports({ id: 'ada', name: 'AdaStaff', ip: '' }, [c.reports[0].id], 'nothing'), 1);
  assert.equal(reports.oddStick(seen), false);
  assert.equal(reports.oddStick(seen, Date.now() + 40 * 86_400_000), true);
});
