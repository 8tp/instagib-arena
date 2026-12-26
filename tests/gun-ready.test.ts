// A special gun is built beside the match, a little per frame. Its owner holds the
// standard gun until then, and it never changes in the middle of a shot.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AttachedRailgun } from '../src/game/character/gun';
import { railgunFinishById } from '../src/game/cosmetics';
import { CUSTOM_GUN_BUILDS } from '../src/game/gun/custom';
import { bodyWork } from '../src/game/gun/custom/kit';
import { SHOT_BUSY, buildGunNow, gunBuilt, prepareGun } from '../src/game/gun/custom/prepare';

// A frame clock that counts.
let frames = 0;
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (cb: (t: number) => void) => {
  frames++;
  setTimeout(() => cb(0), 0);
  return frames;
};
const finish = (id: string) => railgunFinishById(id).data;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('every special gun is built in many small steps', () => {
  for (const key of Object.keys(CUSTOM_GUN_BUILDS)) {
    const work = bodyWork(key, 'low')!;
    let steps = 1;
    while (!work.next().done) steps++;
    assert.ok(steps >= 12, `${key}: ${steps} steps`);
    assert.ok(gunBuilt(key, 'low'));
    assert.equal(bodyWork(key, 'low'), null);
  }
});

test('in a match you see the standard gun until the special one is there', async (t) => {
  // Every look at the clock is a millisecond later, however fast this machine is.
  let clock = performance.now();
  t.mock.method(performance, 'now', () => (clock += 1));
  frames = 0;
  const gun = new AttachedRailgun(finish('gun.dragon'), 'far');
  assert.equal(gun.modelKey, null);
  await prepareGun('dragon', 'far');
  assert.equal(gun.modelKey, 'dragon');
  assert.ok(frames >= 6, `built in only ${frames} frames`);
  // Built once: the next one has it at once.
  assert.equal(new AttachedRailgun(finish('gun.dragon'), 'far').modelKey, 'dragon');
});

test('a changed mind and a player who left get nothing late', async () => {
  const [a, b, c] = [1, 2, 3].map(() => new AttachedRailgun(finish('gun.reaper'), 'far'));
  a.setFinish(finish('gun.stock'));
  b.setFinish(finish('gun.dragon'));
  c.dispose();
  await prepareGun('reaper', 'far');
  assert.deepEqual([a, b, c].map((g) => g.modelKey), [null, 'dragon', null]);
});

test('never in the middle of a shot', async () => {
  const gun = new AttachedRailgun(finish('gun.tesla'), 'far');
  gun.notifyFire();
  await prepareGun('tesla', 'far');
  assert.equal(gun.modelKey, null);
  await wait(SHOT_BUSY * 1000 + 60);
  assert.equal(gun.modelKey, 'tesla');
});

test('needed now: finished on the spot, not started again', async () => {
  const p = prepareGun('seraph', 'high');
  await wait(1);
  buildGunNow('seraph', 'high');
  assert.ok(gunBuilt('seraph', 'high'));
  await p;
  // Outside a match nobody waits.
  assert.equal(new AttachedRailgun(finish('gun.seraph')).modelKey, 'seraph');
});
