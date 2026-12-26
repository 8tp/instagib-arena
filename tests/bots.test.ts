import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { FIGHTERS, NEW_PLAYER_LEVEL, nudgeLevel, startLevel } from '../server/bots';
import { atBotLevel, BOT_DIFFICULTY } from '../src/game/constants';
import { FIRST_STEPS } from '../src/game/first-steps';
import { account, createRoom, pause, player, rawClient, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';

testEnv('bots');
let server: TestServer;
let quiet: TestServer; // for whoever counts everybody online
let ann = '';
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
before(async () => {
  ann = await account('ann', 'AnnBots');
  [server, quiet] = await Promise.all([startServer({ MAX_WS_PER_IP: '80' }), startServer({ MAX_WS_PER_IP: '80' })]);
});
after(async () => { await Promise.all([server.stop(), quiet.stop()]); });

const bots = (p: Player) => p.net.roster().filter((r) => r.bot);
const people = (p: Player) => p.net.roster().filter((r) => !r.bot);
const sides = (p: Player) => {
  const n = [0, 0];
  n[p.net.localTeam!] += 1;
  for (const r of p.net.roster()) n[r.team!] += 1;
  return n;
};
// Go after the nearest opponent, shooting whoever is in view, until `done`.
const hunt = async (who: Player, what: string, done: () => unknown, ms = 25_000) => {
  who.approach = 'nearest';
  await until(what, () => { who.shootAt(); return done(); }, ms);
  who.approach = null;
};
const publicRoom = (opts = {}) => createRoom(server, { isPublic: true, mapId: 'reactor', ...opts });

test('difficulty is one number, with today’s tiers as stops on it', () => {
  assert.equal(atBotLevel(BOT_DIFFICULTY, 0), BOT_DIFFICULTY.easy);
  assert.equal(atBotLevel(BOT_DIFFICULTY, 0.5), BOT_DIFFICULTY.medium);
  assert.equal(atBotLevel(BOT_DIFFICULTY, 1), BOT_DIFFICULTY.hard);
  assert.equal(atBotLevel(BOT_DIFFICULTY, -1), BOT_DIFFICULTY.rookie);
  let last = Infinity;
  for (let l = -1; l <= 1; l += 0.05) {
    const { reaction } = atBotLevel(BOT_DIFFICULTY, l);
    assert.ok(reaction < last, `reaction does not improve at ${l}`);
    last = reaction;
  }
});

test('bots settle where a player wins a little more than half, and follow the weakest', () => {
  assert.equal(startLevel({ totalGames: 0, totalKills: 0, totalDeaths: 0 }), NEW_PLAYER_LEVEL);
  assert.ok(startLevel({ totalGames: 50, totalKills: 900, totalDeaths: 500 }) > startLevel({ totalGames: 50, totalKills: 300, totalDeaths: 500 }));
  // Someone who beats bots up to 0.4 and loses above it.
  const p = { botLevel: NEW_PLAYER_LEVEL, botRun: 0 };
  for (let i = 0; i < 400; i++) nudgeLevel(p, p.botLevel < 0.4, p.botLevel);
  assert.ok(Math.abs(p.botLevel - 0.4) < 0.1, `settled at ${p.botLevel}`);
  // A strong player in a beginner's room: their number waits, it does not run away.
  const strong = { botLevel: 0, botRun: 0 };
  for (let i = 0; i < 400; i++) nudgeLevel(strong, true, -0.3);
  assert.ok(strong.botLevel < 0.1);
});

// Each in a room of its own, side by side.
describe('rooms with bots', { concurrency: true }, () => {
  test('a public room is a fight from the first second, and bots step aside for people', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(quiet, { isPublic: true, mapId: 'reactor' });
    const a = await player(quiet, roomId);
    const lobby = await rawClient(quiet);
    lobby.send({ type: 'list' });
    await until('the roster', () => bots(a).length === FIGHTERS.ffa - 1, 1_000);
    assert.ok(bots(a).every((b) => b.name.startsWith('BOT ')));
    assert.equal(new Set(bots(a).map((b) => b.name)).size, 4);
    const listed = (await lobby.wait('rooms')).rooms.find((r: { id: string }) => r.id === roomId);
    assert.deepEqual([listed.players, listed.bots, listed.joinable], [1, 4, true]);
    assert.equal((await lobby.wait('presence')).online, 2); // two sockets, no bots
    const live = await (await fetch(`${quiet.http}/api/live`)).json();
    assert.equal(live.online, 2);

    // Get-ready, then they come for you, and one of you gets a frag.
    assert.ok(!a.net.remotes.size || [...a.net.remotes.values()].every((r) => r.pos));
    await hunt(a, 'a frag on a bot', () => a.kills.some((k) => k.killerId === a.net.clientId && k.victimBot));
    const mine = a.net.localFrags;

    // Somebody joins a live game: no reset, one bot too many until one dies.
    const b = await player(quiet, roomId);
    await until('the roster', () => b.net.roster().length > 0, 1_000);
    assert.equal(bots(b).length, 4);
    assert.equal(people(b).length, 1);
    assert.ok(!a.events.some((e) => e.type === 'respawn' && e.data.reason === 'match'), 'the first player was moved');
    await hunt(a, 'one bot to make room', () => bots(a).length === 3);
    assert.ok(a.net.localFrags >= mine, 'scores start over');
    await pause(1_500);
    assert.equal(bots(a).length, 3);

    // They leave again: the seat stays free for ten seconds, then a bot has it.
    b.dispose();
    const left = Date.now();
    await until('the seat to be filled', () => bots(a).length === 4 && people(a).length === 0, 40_000);
    assert.ok(Date.now() - left > 9_000, 'filled at once');
    a.dispose();
    await pause(300);
    lobby.send({ type: 'list' });
    await pause(200);
    assert.ok(!lobby.last('rooms').rooms.some((r: { id: string }) => r.id === roomId), 'bots kept an empty room open');
  });

  test('team deathmatch: people are shared out first, bots even up the numbers', { timeout: 60_000 }, async () => {
    const roomId = await publicRoom({ mode: 'tdm' });
    const a = await player(server, roomId);
    await until('the roster', () => bots(a).length === 5, 1_000);
    assert.deepEqual(sides(a), [3, 3]);
    const b = await player(server, roomId);
    await until('both', () => people(a).length === 1, 1_000);
    assert.notEqual(a.net.localTeam, b.net.localTeam);
    await hunt(a, 'the numbers to settle', () => { b.shootAt(); return a.net.roster().length === 5; });
    const n = sides(a);
    assert.ok(Math.abs(n[0] - n[1]) <= 1, `sides ${n}`);
    const c = await player(server, roomId);
    const d = await player(server, roomId);
    await until('four people', () => people(a).length === 3, 1_000);
    const onSide = [a, b, c, d].map((p) => p.net.localTeam).filter((t) => t === 0).length;
    assert.equal(onSide, 2);
    await hunt(a, 'two bots left', () => { for (const p of [b, c, d]) p.shootAt(); return bots(a).length === 2; });
    assert.ok(Math.abs(sides(a)[0] - sides(a)[1]) <= 1);
    // A team keeps the frags of whoever leaves it.
    const total = (t: number) => (a.net.match!.teamBase[t] ?? 0) + a.net.roster().reduce((n, r) => n + (r.team === t ? r.frags : 0), a.net.localTeam === t ? a.net.localFrags : 0);
    for (const p of [b, c, d]) p.approach = 'nearest';
    const leaver = () => [b, c, d].find((p) => p.net.localFrags > 0);
    await hunt(a, 'a frag by somebody else', () => { for (const p of [b, c, d]) p.shootAt(); return leaver(); });
    const gone = leaver()!;
    await pause(200);
    const side = gone.net.localTeam!;
    const was = total(side);
    gone.dispose();
    await until('them to be gone', () => people(a).length === 2, 3_000);
    assert.ok(was > 0 && total(side) >= was, `${total(side)} after ${was}`);
    for (const p of [a, b, c, d]) p.dispose();
  });

  test('eight people fill a room, bots or not; private rooms only have bots if the host asks', { timeout: 60_000 }, async () => {
    const roomId = await publicRoom();
    const all: Player[] = [];
    for (let i = 0; i < 8; i++) {
      all.push(await player(server, roomId));
      assert.deepEqual(all[i].fails, []);
      assert.ok(all[i].net.roster().length <= 7, 'more than eight in the room');
    }
    const ninth = await player(server, roomId);
    assert.equal(ninth.fails.length, 1);
    await hunt(all[0], 'the last bot to go', () => { for (const p of all) p.shootAt(); return bots(all[0]).length === 0; });
    assert.equal(people(all[0]).length, 7);
    for (const p of [...all, ninth]) p.dispose();

    const quiet = await player(server, await createRoom(server));
    const asked = await player(server, await createRoom(server, { bots: true }));
    const declined = await player(server, await publicRoom({ bots: false }));
    const small = await player(server, await publicRoom({ capacity: 3 }));
    const duel = await player(server, await publicRoom({ mode: 'duel', mapId: 'spire' }));
    await pause(400);
    assert.deepEqual([quiet, asked, declined, small, duel].map((p) => bots(p).length), [0, 4, 0, 2, 0]);
    for (const p of [quiet, asked, declined, small, duel]) p.dispose();
  });

  test('frags on bots pay a little XP and never reach the record or the leaderboard', { timeout: 60_000 }, async () => {
    const p = await player(server, await publicRoom(), ann);
    await hunt(p, 'a frag', () => p.kills.some((k) => k.killerId === p.net.clientId), 40_000);
    const row = () => sqlite.prepare('SELECT * FROM instagib_stats WHERE player_id = ?').get('ann') as Record<string, number> | undefined;
    p.dispose();
    // The slot is held for a reconnect first; a deliberate leave settles at once.
    await until('the match to be recorded', () => (row()?.offline_xp ?? 0) > 0, 30_000);
    const s = db.getStats('ann');
    assert.deepEqual([s.totalKills, s.totalDeaths, s.totalGames, s.bestKillStreak], [0, 0, 0, 0]);
    assert.equal((sqlite.prepare('SELECT COUNT(*) n FROM instagib_period_stats WHERE player_id = ?').get('ann') as { n: number }).n, 0);
    // All of it from the practice allowance, but for the first frag of First Steps, paid once.
    assert.equal(row()!.total_xp - row()!.offline_xp, FIRST_STEPS.find((s) => s.id === 'frag')!.xp);
    assert.ok(row()!.offline_xp <= 20, `${row()!.offline_xp} XP`);
  });
});

test('bots go where a mode sends them, and think half as often when the loop is late', async () => {
  const { ServerBots, newRoomBots, BOT_SOCKET } = await import('../server/bots');
  const { BotBrain } = await import('../src/game/bot-brain');
  const { mapById } = await import('../src/game/arena-map-data');
  const map = mapById('reactor');
  const make = (id: string, brain: boolean) => ({
    id, name: id, team: null, socket: BOT_SOCKET, pos: { ...map.spawns[0] }, renderPos: { ...map.spawns[0], yaw: 0 }, yaw: 0, pitch: 0, frags: 0,
    invulnUntilMs: 0, respawnAt: 0, disconnectedAt: 0, posSamples: [], posGapEma: 0, botLevel: 0, botRun: 0,
    brain: brain ? new BotBrain(id, map.spawns[0], 0) : null,
  });
  const clients = new Map([['p', make('p', false)]]);
  const room = { mode: 'ffa' as const, teams: false, mapId: 'reactor', isPublic: true, isRanked: false, capacity: 2, members: new Set(['p']), state: 'active' as const, resumeAt: 0, bots: newRoomBots(null) };
  const far = (s: { x: number; z: number }) => Math.hypot(s.x - map.spawns[0].x, s.z - map.spawns[0].z);
  const hill = map.spawns.filter((s) => far(s) > 25).sort((x, y) => far(x) - far(y))[0];
  room.bots.goal = () => ({ pos: hill, radius: 4 });
  const bots = new ServerBots<any, typeof room>({
    clients: clients as any, rooms: new Map([['r', room]]),
    seat: (r, name) => { const c = make(name, true); clients.set(name, c); r.members.add(name); return c; },
    unseat() {}, announce() {}, shoot() {}, recover() {},
  });
  bots.open(room, 0);
  const bot = [...clients.values()][1];
  clients.get('p')!.disconnectedAt = 1; // nobody to fight
  let steps = 0;
  const step = bot.brain!.step.bind(bot.brain);
  bot.brain!.step = (...a) => { steps += 1; return step(...a); };
  let near = 0;
  for (let i = 1; i <= 64 * 25; i++) {
    bots.step(i * 15.625, 15.625, 0);
    if (Math.hypot(bot.pos.x - hill.x, bot.pos.z - hill.z) < 5) near += 1;
  }
  assert.ok(near > 64 * 4, `spent ${(near / 64).toFixed(1)} s of 25 on the hill`);
  assert.equal(steps, 64 * 25);
  steps = 0;
  for (let i = 1; i <= 640; i++) bots.step(25_000 + i * 15.625, 15.625, 30);
  assert.ok(steps <= 321, `${steps} steps in 640 late ticks`);
});
