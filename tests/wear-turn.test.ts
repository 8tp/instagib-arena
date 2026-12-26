// Building a hat, a mask and a back item in one frame is a freeze on a slow Chromebook, so
// in a match they follow one by one. In a file of its own: nothing may be built yet.
//   node --import tsx --test tests/wear-turn.test.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { before, test } from 'node:test';
import { prepareBody } from '../src/game/character/body';
import { Character } from '../src/game/character/character';
import { wearableIds, wearableTris, WornGear } from '../src/game/wearables';

const SLOTS = ['hat', 'face', 'back'] as const;

before(() => prepareBody('body.dart'));

test('a newcomer is dressed one thing a frame, and ends up like everybody else', async () => {
  const look = { hat: 'hat.jester', face: 'face.skull', back: 'back.jetpack' } as const;
  const parts = (gear: WornGear) => {
    const { headTop, face, back } = gear.character.sockets;
    return [headTop, face, back].map((s) => {
      const out: string[] = [];
      s.traverse((o) => { const g = (o as { geometry?: { uuid: string } }).geometry; if (g) out.push(g.uuid); });
      return out.sort().join();
    });
  };
  const ch = new Character({ colorHex: '#27b8ff', body: 'body.dart' });
  const gear = new WornGear(ch);
  const bare = parts(gear);
  const dressedNow = () => parts(gear).filter((p, i) => p !== bare[i]).length;
  for (const s of SLOTS) gear.setLook(s, { d: look[s] }, true);
  assert.equal(dressedNow(), 0, 'nothing is built in the frame they come in');
  assert.deepEqual(SLOTS.map((s) => gear.getLook(s)?.d), [look.hat, look.face, look.back]);
  let had = 0;
  for (let i = 0; i < 40 && had < 3; i++) {
    await new Promise((r) => setTimeout(r, 12));
    gear.update(1 / 60, { camDist: 1 });
    const n = dressedNow();
    assert.ok(n - had <= 1, `${n - had} things in one frame`);
    had = n;
  }
  assert.equal(had, 3);
  // The same shapes somebody dressed all at once wears: nothing was built for the wrong hat.
  const other = new Character({ colorHex: '#27b8ff', body: 'body.dart' });
  const atOnce = new WornGear(other);
  for (const s of SLOTS) atOnce.setLook(s, { d: look[s] });
  assert.deepEqual(parts(gear), parts(atOnce));
  // Another newcomer in the same things finds them there.
  const third = new WornGear(new Character({ colorHex: '#27b8ff', body: 'body.dart' }));
  third.setLook('hat', { d: look.hat }, true);
  assert.equal(parts(third)[0], parts(atOnce)[0]);
  for (const g of [gear, atOnce, third]) {
    g.dispose();
    g.character.dispose();
  }
});

// The finer version a killcam shows is built during the match, a piece per frame. Meanwhile
// others are dressed too, and none of that may show in it.
test('a hat built piece by piece is the one built at once', async () => {
  const again = '../src/game/wearables/index.ts?again'; // a second copy, with nothing built
  const two = (await import(again)) as typeof import('../src/game/wearables');
  assert.notEqual(two.WornGear, WornGear);
  const shapes = (gear: InstanceType<typeof WornGear>) => {
    const out: string[] = [];
    const { headTop, face, back } = gear.character.sockets;
    for (const s of [headTop, face, back]) s.traverse((o) => {
      const g = (o as { geometry?: { attributes: Record<string, { array: ArrayLike<number> }> } }).geometry;
      if (g) out.push(createHash('sha1').update(Object.entries(g.attributes).map(([k, a]) => k + Array.from(a.array).join()).join()).digest('hex'));
    });
    return out;
  };
  const looks = { hat: { d: 'hat.wizard' }, face: { d: 'face.skull' }, back: { d: 'back.jetpack' } };
  const wear = (kind: typeof WornGear, close: boolean) => {
    const gear = new kind(new Character({ colorHex: '#27b8ff', body: 'body.dart' }), { close });
    for (const s of SLOTS) gear.setLook(s, looks[s]);
    return gear;
  };
  const parked = wear(WornGear, false);
  const others = wearableIds('hat').filter((id) => id !== 'hat.wizard');
  let pieces = 0;
  while (parked.warmClose(0)) if (++pieces % 5 === 0 && others.length) wearableTris(others.pop()!, 1, 'body.dart');
  assert.ok(pieces > 40, `${pieces} pieces`);
  const slow = wear(WornGear, true);
  const quick = wear(two.WornGear, true);
  assert.deepEqual(shapes(slow), shapes(quick));
  assert.equal(parked.warmClose(0), false, 'nothing is left to build');
  for (const g of [parked, slow, quick]) {
    g.dispose();
    g.character.dispose();
  }
});
