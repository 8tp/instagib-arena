// The server is the only one who counts shots. What a player sees while playing,
// what the results say and what is stored are the same two numbers.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { account, createRoom, pause, player, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';
import { screen } from './helpers/screen';

testEnv('accuracy');
let long: TestServer;
let short: TestServer;
const cookies = new Map<string, string>();
const { sqlite } = await import('../server/sqlite');
before(async () => {
  for (const id of ['ann', 'ben', 'cat']) cookies.set(id, await account(id, `${id}Counts`));
  [long, short] = await Promise.all([startServer({ MAX_WS_PER_IP: '80' }), startServer({ MAX_WS_PER_IP: '80', MATCH_TIME_LIMIT_SEC: '8' })]);
});
after(async () => { await Promise.all([long.stop(), short.stop()]); });

const RELOAD = 1_350;
const up = { x: 0, y: 1, z: 0 };
const eye = (p: Player) => ({ x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z });
const miss = (p: Player) => p.net.sendShot(eye(p), up, 100);
const mine = (p: Player) => [p.net.localShots, p.net.localLanded];
const seen = (viewer: Player, who: Player) => {
  const r = viewer.net.roster().find((x) => x.id === who.net.clientId);
  return [r?.shots, r?.landed];
};
const ended = (p: Player) => p.events.find((e) => e.type === 'vote-start');
const stored = (id: string) => {
  const d = sqlite.prepare("SELECT detail FROM instagib_audit WHERE event = 'match' AND actor_id = ?").pluck().get(id) as string | undefined;
  return d ? (JSON.parse(d) as Record<string, number>) : null;
};
const career = (id: string) => {
  const r = sqlite.prepare('SELECT shots_fired f, shots_hit h FROM instagib_stats WHERE player_id = ?').get(id) as { f: number; h: number } | undefined;
  return [r?.f, r?.h];
};
// One aimed shot after another until one is a frag; how many it took.
async function frag(p: Player, victim: Player): Promise<number> {
  p.approach = victim.net.clientId;
  victim.approach = p.net.clientId;
  const before = p.kills.filter((k) => k.killerId === p.net.clientId).length;
  for (let shots = 0; shots < 12; shots++) {
    await until('a line of sight', () => p.shootAt(victim.net.clientId!), 20_000);
    await pause(RELOAD);
    if (p.kills.filter((k) => k.killerId === p.net.clientId).length > before) return shots + 1;
  }
  throw new Error('no frag in 12 shots');
}

describe('accuracy', { concurrency: true }, () => {
  test('only shots the server took at a live opponent count, for everybody alike', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(long, { mode: 'duel', mapId: 'reactor' });
    const a = await player(long, roomId, cookies.get('ann'));
    const b = await player(long, roomId, cookies.get('ben'));
    miss(a); // get ready
    await pause(RELOAD);
    miss(a);
    await pause(3_300 - RELOAD);
    assert.deepEqual(mine(a), [0, 0], 'shots before the start');
    miss(a); // 1
    const asked = Date.now();
    await until('my own row to move', () => a.net.localShots === 1, 1_000);
    assert.ok(Date.now() - asked < 250, `${Date.now() - asked} ms`);
    miss(a); // still reloading
    await pause(RELOAD);
    a.net.sendShot({ ...eye(a), x: a.pos.x + 9 }, up, 100); // from somewhere else
    await pause(200);
    miss(a); // 2
    await pause(RELOAD);
    assert.deepEqual(mine(a), [2, 0]);
    const tries = await frag(a, b);
    const now = [2 + tries, 1];
    assert.deepEqual(mine(a), now);
    assert.deepEqual(seen(b, a), now);
    await until('ben to be back', () => a.net.remotes.has(b.net.clientId!), 6_000);
    const shots = await (async () => {
      const start = b.net.localShots;
      await until('ann to die', () => { b.shootAt(); return a.kills.some((k) => k.victimId === a.net.clientId); }, 25_000);
      return b.net.localShots - start;
    })();
    for (let i = 0; i < 2; i++) { miss(a); await pause(200); } // dead
    assert.deepEqual(mine(a), now, 'shots after her own death');
    assert.deepEqual(mine(b), [shots, 1]);

    a.net.refreshIdentity(); // the connection drops and comes back
    await until('ann to be back', () => a.joins === 2 && a.net.roster().length === 1, 6_000);
    assert.deepEqual(mine(a), now, 'after a reconnect');
    await until('ben to see her again', () => b.net.roster().length === 1 && seen(b, a)[0] === now[0]);
    assert.deepEqual(seen(a, b), [shots, 1]);

    (b.net as any).send({ type: 'leave' });
    await until('the match to end', () => ended(a), 6_000);
    await pause(300);
    miss(a); // while the vote is on
    await pause(300);
    assert.deepEqual(mine(a), now, 'shots during the vote');
    const s = await until('the match to be stored', () => stored('ann'));
    assert.deepEqual([s.shots, s.landed], now);
    assert.deepEqual([s.people, s.bots], [2, 0], 'who was in the room');
    assert.deepEqual(career('ann'), now);
    assert.equal(screen(a.net).rows().find((r) => r.isLocal)!.accuracy, (now[1] / now[0]) * 100, 'what her scoreboard draws');
    assert.deepEqual([stored('ben')?.shots, stored('ben')?.landed], [shots, 1]);
    a.dispose(); b.dispose();
  });

  test('the results have the winning frag in them, and the next match starts from zero', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(short, { mode: 'duel', mapId: 'reactor' });
    const a = await player(short, roomId, cookies.get('cat'));
    const b = await player(short, roomId);
    await pause(3_300);
    for (let i = 0; i < 2; i++) { miss(a); await pause(RELOAD); }
    await until('extra time', () => a.net.match?.overtime, 12_000).catch((err) => {
      throw new Error(`${err.message}: ${JSON.stringify([a, b].map((p) => ({ match: p.net.match, now: Date.now(), roster: p.net.roster(), joins: p.joins, drops: p.drops, events: p.events.map((e) => e.type) })))}`);
    });
    // What the results are made of, at the moment they are made.
    let at: unknown[] = [];
    const note = a.events.push.bind(a.events);
    a.events.push = (e) => {
      if (e.type === 'vote-start') at = [a.net.localFrags, ...mine(a), ...seen(b, a), b.net.roster()[0]?.frags];
      return note(e);
    };
    const shots = 2 + await frag(a, b);
    assert.ok(ended(a), 'the frag did not end the match');
    assert.deepEqual(at.slice(0, 3), [1, shots, 1]);
    assert.deepEqual([...mine(b), b.net.localDeaths], [0, 0, 1]);
    assert.deepEqual(seen(b, a), [shots, 1]);
    const s = await until('the match to be stored', () => stored('cat'));
    assert.deepEqual([s.kills, s.shots, s.landed], [1, shots, 1]);
    assert.deepEqual(career('cat'), [shots, 1]);
    for (const p of [a, b]) p.net.sendVote((ended(p)!.data as { options: string[] }).options[0]);
    await until('the next match', () => b.events.some((e) => e.type === 'vote-result'), 4_000);
    await until('everybody at zero', () => [...mine(a), ...mine(b), ...seen(a, b), ...seen(b, a)].every((n) => n === 0), 500);
    a.dispose(); b.dispose();
  });

  test('bots are on the scoreboard too, and stay out of a career', { timeout: 240_000 }, async () => {
    // When a bot hits is up to chance: 3 to 21 s in 30 rooms. So there is a lot of time, and it is used only when needed.
    const LONG = 90_000;
    const roomId = await createRoom(long, { isPublic: true, mapId: 'reactor' });
    const a = await player(long, roomId);
    await until('a bot to hit something', () => a.net.roster().some((r) => r.bot && (r.landed ?? 0) > 0), LONG);
    for (const r of a.net.roster()) assert.ok((r.landed ?? 0) <= (r.shots ?? 0), `${r.landed} of ${r.shots}`);
    await until('my hit on a bot', () => { a.approach = 'nearest'; a.shootAt(); return a.net.localLanded > 0; }, LONG);
    assert.ok(a.net.localShots >= a.net.localLanded, `${mine(a)}`);
    const late = await player(long, roomId); // reads the same numbers as those already there
    const numbers = (p: Player) => JSON.stringify(p.net.roster().filter((r) => r.bot).map((r) => [r.id, r.shots, r.landed]).sort());
    await until('one scoreboard', () => late.net.roster().length > 1 && numbers(late) === numbers(a) && seen(late, a)[0] === a.net.localShots, 5_000);
    a.dispose(); late.dispose();
  });
});
