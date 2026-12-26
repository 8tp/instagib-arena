// The intros of the play of the game: each one is short enough, says its name in time, and its
// robot's clip can be played.
//   node --import tsx --test tests/intros.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileClip } from '../src/game/character/clip';
import { INTROS } from '../src/game/intros';

const LONGEST = 2.6; // s; nobody waits longer than that for the play
const READ = 0.8; // s the name stands there at least

for (const [id, load] of Object.entries(INTROS))
  test(id, async () => {
    const d = await load();
    assert.equal(d.id, id);
    assert.ok(d.sec <= LONGEST, `${d.sec} s`);
    assert.ok(d.name <= d.sec - READ, `its name comes at ${d.name} s`);
    for (const keys of [d.camera, d.body.keys]) {
      const early = keys.filter((k) => k.t >= 0 && k.t < d.sec);
      assert.equal(early[0]?.t, 0, 'something for the first picture');
      assert.ok(keys.some((k) => k.t >= d.sec), 'it moves until the cut');
    }
    assert.ok(compileClip({ duration: d.sec + 4, loop: false, gun: d.gun !== false, ...d.body }));
  });

test('an intro is owned, worn, seen by the room and sold like everything else', { timeout: 30_000 }, async () => {
  const { account, createRoom, rawClient, startServer, testEnv, until } = await import('./helpers/server');
  testEnv('intros');
  const econ = await import('../server/economy');
  const market = await import('../server/market');
  const { sqlite } = await import('../server/sqlite');
  const cookie = await account('star', 'Star');
  await account('fan', 'Fan');
  const mine = econ.mintItem({ owner: 'star', def: 'intro.touchdown', origin: 'case' });
  assert.ok(econ.equipSlot('star', 'intro', mine.uid).ok);
  assert.ok(!econ.equipSlot('fan', 'intro', mine.uid).ok, 'not on somebody else');
  const server = await startServer();
  const c = await rawClient(server, cookie);
  c.send({ type: 'loadout', uids: [mine.uid] });
  c.send({ type: 'join', roomId: await createRoom(server) });
  const seen = await until('the player in the roster', () => c.last('meta')?.players.find((p: { id: string }) => p.id === c.id));
  assert.equal(seen.looks.intro.d, 'intro.touchdown');
  // Nobody can say they wear what they don't own.
  c.send({ type: 'loadout', uids: ['def:intro.statue'] });
  await until('it is off', () => !c.last('meta').players.find((p: { id: string }) => p.id === c.id).looks?.intro);

  sqlite.exec('UPDATE instagib_stats SET total_xp = 100000, total_games = 50'); // (the market has nobody before that)
  econ.addCredits('star', 1000);
  econ.addCredits('fan', 5000);
  const on = market.listItem('star', mine.uid, 2000);
  assert.ok(on.ok, 'for sale');
  assert.equal(econ.getInventory('star').looks.intro, undefined, 'and no longer worn');
  assert.ok(market.browse({ slot: 'intro' }).listings.some((l) => l.id === on.listing.id));
  assert.ok(market.buyListing('fan', on.listing.id).ok);
  assert.ok(econ.equipSlot('fan', 'intro', mine.uid).ok);
});
