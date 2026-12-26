// Parting Shots: the killer wears one, whoever they kill sees it.
//   node --import tsx --test tests/parting.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casePoolFor, ITEM_DEFS, PLAIN_PARTING } from '../src/game/items/catalog';
import { CASES } from '../src/game/items/types';
import { PARTING_KINDS, partingBlow, partingOf } from '../src/game/parting';

const DEFS = ITEM_DEFS.filter((d) => d.slot === 'parting');

test('every one of them has a look, and anything else is the red border', () => {
  assert.deepEqual(DEFS.map((d) => d.id).sort(), PARTING_KINDS.map((k) => `parting.${k}`).sort());
  for (const k of PARTING_KINDS) assert.equal(partingOf({ parting: { d: `parting.${k}` } }), k);
  for (const looks of [undefined, {}, { parting: { d: 'parting.nope' } }, { parting: { d: 'toString' } }, { intro: { d: 'intro.tea' } }]) assert.equal(partingOf(looks), 'red');
  assert.deepEqual(DEFS.filter((d) => d.default).map((d) => d.id), [PLAIN_PARTING]);
});

test('eight come from the Moves and the Vault case; the red border and Curtains from none', () => {
  const tiers = Object.fromEntries(casePoolFor(['parting']).map((d) => [d.id.slice(8), d.tier]));
  assert.deepEqual(tiers, { shattered: 'common', splat: 'common', frostbite: 'uncommon', signal: 'uncommon', denied: 'rare', bite: 'rare', ducks: 'epic', swallowed: 'relic' });
  for (const c of CASES) {
    const n = casePoolFor(c.slots).filter((d) => d.slot === 'parting').length;
    assert.equal(n, c.id === 'taunt' || c.id === 'vault' ? 8 : 0, c.id);
  }
});

test('the hit in the camera only comes with three of them, and is over when they are', () => {
  for (const k of PARTING_KINDS) {
    const at = (sec: number) => Math.abs(partingBlow(k, sec));
    const all = Array.from({ length: 200 }, (_, i) => at(i / 100));
    assert.equal(Math.max(...all) > 0, ['denied', 'bite', 'splat'].includes(k), k);
    assert.ok(Math.max(...all) <= 1 && at(0) === 0 && all.slice(95).every((n) => n < 0.001), k);
  }
});

test('one is owned, worn, seen by the room, taken off and sold like everything else', { timeout: 30_000 }, async () => {
  const { account, createRoom, rawClient, startServer, testEnv, until } = await import('./helpers/server');
  testEnv('parting');
  const econ = await import('../server/economy');
  const market = await import('../server/market');
  const trades = await import('../server/trades');
  const shelf = await import('../server/top-shelf');
  const { sqlite } = await import('../server/sqlite');
  const cookie = await account('star', 'Star');
  await account('fan', 'Fan');
  // An account from before there was such a slot: nothing saved for it, the red border on.
  const old = econ.getInventory('star');
  assert.ok(!('parting' in old.equipped) && !old.looks.parting);
  assert.ok(old.entitlements.includes(PLAIN_PARTING));

  const mine = econ.mintItem({ owner: 'star', def: 'parting.shattered', origin: 'case' });
  assert.ok(!econ.equipSlot('fan', 'parting', mine.uid).ok, 'not on somebody else');
  assert.ok(!econ.equipSlot('star', 'intro', mine.uid).ok, 'not in another slot');
  assert.ok(econ.equipSlot('star', 'parting', mine.uid).ok);
  const server = await startServer();
  const c = await rawClient(server, cookie);
  const me = () => c.last('meta')?.players.find((p: { id: string }) => p.id === c.id);
  c.send({ type: 'loadout', uids: [mine.uid] });
  c.send({ type: 'join', roomId: await createRoom(server) });
  assert.equal((await until('the player in the roster', me)).looks.parting.d, 'parting.shattered');
  // Nobody can say they wear what they don't own.
  econ.equipSlot('star', 'parting', `def:${PLAIN_PARTING}`);
  c.send({ type: 'loadout', uids: ['def:parting.shattered'] });
  await until('it is off', () => !me().looks?.parting);

  assert.ok(econ.equipSlot('star', 'parting', mine.uid).ok);
  sqlite.exec('UPDATE instagib_stats SET total_xp = 100000, total_games = 50'); // (the market has nobody before that)
  econ.addCredits('star', 1000);
  econ.addCredits('fan', 5000);
  const on = market.listItem('star', mine.uid, 200);
  assert.ok(on.ok, 'for sale');
  assert.equal(econ.getInventory('star').looks.parting, undefined, 'and no longer worn');
  assert.ok(market.browse({ slot: 'parting' }).listings.some((l) => l.id === on.listing.id));
  assert.ok(market.buyListing('fan', on.listing.id).ok);
  assert.ok(econ.equipSlot('fan', 'parting', mine.uid).ok);

  // Given back for another one: both change hands, and nobody wears what is gone.
  sqlite.exec('UPDATE instagib_users SET created_at = created_at - 90 * 86400000');
  const ducks = econ.mintItem({ owner: 'star', def: 'parting.ducks', origin: 'case' });
  assert.ok(econ.equipSlot('star', 'parting', ducks.uid).ok);
  const offer = trades.createOffer('star', { to: 'Fan', giveItems: [ducks.uid], giveCredits: 0, getItems: [mine.uid], getCredits: 0 });
  assert.ok(offer.ok, JSON.stringify(offer));
  const deal = trades.acceptTrade('fan', offer.trade.id);
  assert.ok(deal.ok, JSON.stringify(deal));
  assert.deepEqual([ducks, mine].map((i) => econ.getItemRow(i.uid)?.owner_id), ['fan', 'star']);
  for (const id of ['star', 'fan']) assert.equal(econ.getInventory(id).looks.parting, undefined, `${id} is back to the red border`);
  await until('the room sees that too', () => !me().looks?.parting);

  // Curtains: ended 25 streaks, then paid for, then theirs for good.
  econ.addCredits('star', 9000);
  assert.deepEqual(shelf.buyFromShelf('star', 'parting.curtains'), { ok: false, error: 'not_earned' });
});
