// One shot counts once: on the screen, solo and online, and in what a match
// reports. (On the server, and stored: accuracy.test.ts.)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NetClient, type NetEvents } from '../src/game/net';
import { screen } from './helpers/screen';

const RELOAD = 5;

test('solo: a click that fires is one shot, a frag is one hit, two in a line are still one', () => {
  const s = screen();
  const me = () => s.rows().find((r) => r.isLocal)!;
  assert.equal(me().accuracy, null);
  s.click(true); // 1: the sky
  s.click(true); // reloading: not a shot
  assert.deepEqual([s.stats().shotsFired, s.stats().shotsHit], [1, 0]);
  s.wait(RELOAD);
  const near = s.bot('near', -10);
  s.click(); // 2
  assert.equal(near.state.alive, false);
  assert.deepEqual([s.stats().shotsFired, s.stats().shotsHit, me().frags], [2, 1, 1]);
  s.wait(RELOAD);
  s.bot('front', -8);
  s.bot('behind', -14);
  s.click(); // 3
  assert.deepEqual([s.stats().shotsFired, s.stats().shotsHit, me().frags], [3, 2, 3]);
  s.wait(RELOAD);
  s.click(true); // 4
  assert.equal(me().accuracy, 50);
});

test('online: the screen shows the server’s count and never adds its own', () => {
  const net = new NetClient({ url: '', name: '', roomId: '', events: {} as NetEvents });
  const hear = (m: object) => (net as unknown as { handle(m: object): void }).handle(m);
  const at = (id: string, shots: number, landed: number) => ({ id, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, frags: landed, deaths: 0, invulnMs: 0, ping: 0, shots, landed });
  net.clientId = 'me';
  hear({ type: 'meta', players: [{ id: 'me', name: 'Me' }, { id: 'a', name: 'Ann' }] });
  let sent = 0;
  net.sendShot = () => { sent++; };
  const s = screen(net);
  const row = (id: string) => s.rows().find((r) => r.id === id)!;
  for (let i = 0; i < 4; i++) { s.click(true); s.click(true); s.wait(RELOAD); }
  assert.equal(sent, 4, 'one message a shot');
  assert.equal(row('you').accuracy, null, 'counted before the server did');
  hear({ type: 'tally', shots: 4, landed: 1 });
  s.game.handleNetKill({ killerId: 'me', killerName: 'Me', victimId: 'a', victimName: 'Ann', headshot: false, firstBlood: false, victimPos: { x: 0, y: 0, z: 0 }, respawnPos: { x: 0, y: 0, z: 0 }, t: 0 });
  assert.equal(row('you').accuracy, 25);
  assert.deepEqual([s.stats().shotsFired, s.stats().shotsHit], [4, 1]);
  hear({ type: 'beam', id: 'a', ox: 0, oy: 0, oz: 0, ex: 1, ey: 0, ez: 0, shots: 3, landed: 2 });
  assert.equal(Math.round(row('a').accuracy!), 67);
  hear({ type: 'vote-start', options: ['reactor'], endsAt: 0, durationMs: 0, winnerId: 'a', standings: [at('me', 5, 1), at('a', 4, 3)] });
  assert.deepEqual([row('you').accuracy, row('a').accuracy], [20, 75], 'the final board is the server’s');
});
