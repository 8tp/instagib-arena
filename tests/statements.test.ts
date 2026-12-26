// Prepared statements are shared by their text, so nobody may change the one they
// were handed: the friends list once made every seller "Player" that way.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('statements');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const economy = await import('../server/economy');
const market = await import('../server/market');
const trades = await import('../server/trades');
const rewards = await import('../server/rewards');
const friends = await import('../server/friends');
const { nameOf } = await import('../server/gone');
const { ITEM_DEFS } = await import('../src/game/items/catalog');
after(() => sqlite.close());

const NAMES = { ann: 'AnnReg', bob: 'BobReg' };
for (const [id, username] of Object.entries(NAMES)) {
  db.createUser({ id, username, usernameLower: username.toLowerCase(), pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - 40 * 86_400_000 });
  economy.ensureOnboarded(id);
  sqlite.prepare('UPDATE instagib_stats SET total_xp = 100000, total_games = 20, credits = 10000 WHERE player_id = ?').run(id);
}

test('after the friends list, everybody else still reads names', () => {
  // Everything in it that looks something up.
  assert.equal(friends.friendAction('ann', 'add', 'BobReg').ok, true);
  assert.equal(friends.friendAction('bob', 'accept', 'AnnReg').ok, true);
  assert.deepEqual(friends.friendsList('ann').friends.map((f) => f.name), ['BobReg']);
  assert.equal(nameOf('ann'), 'AnnReg');
  assert.equal(friends.requestsTo('ann'), 0);
  assert.deepEqual(friends.friendIdsOf('ann'), ['bob']);

  const def = ITEM_DEFS.find((d) => d.tradable && !d.default && d.tier === 'common')!;
  const item = economy.mintItem({ owner: 'ann', def: def.id, origin: 'admin' });
  const listed = market.listItem('ann', item.uid, Math.max(market.priceFloor('common'), 100));
  assert.ok(listed.ok);
  assert.equal(listed.listing.seller, 'AnnReg');
  assert.deepEqual(market.browse({}).listings.map((l) => l.seller), ['AnnReg']);
  assert.equal(market.buyListing('bob', listed.listing.id).ok, true);
  assert.deepEqual(market.myListings('ann').recentSales.map((s) => s.buyer), ['BobReg']);

  const offer = trades.createOffer('bob', { to: 'AnnReg', giveItems: [item.uid], getItems: [], giveCredits: 0, getCredits: 0 });
  assert.ok(offer.ok);
  assert.deepEqual([offer.trade.from, offer.trade.to], ['BobReg', 'AnnReg']);
  assert.deepEqual(trades.listTrades('ann').incoming.map((t) => t.from), ['BobReg']);

  assert.equal(rewards.adminCreateCode('ann', { code: 'NAMES-CODE', maxUses: 5, reward: { credits: 1 } }).ok, true);
  assert.equal(rewards.adminListCodes()[0].createdBy, 'AnnReg');
  assert.equal(rewards.redeemCode('bob', 'NAMES-CODE', 'network').ok, true);
  assert.deepEqual(rewards.adminCodeRedemptions('NAMES-CODE').map((r) => r.player), ['BobReg']);

  const past = economy.itemHistory(item.uid)!;
  assert.equal(past.owner, 'BobReg');
  const said = past.events.flatMap((e) => [e.from, e.to]).filter(Boolean);
  assert.ok(said.includes('AnnReg') && said.includes('BobReg'));
  assert.ok(!said.some((n) => n in NAMES), 'an account id was shown');

  assert.equal(nameOf('bob'), 'BobReg'); // and back
});

test('a shared statement can only be run', () => {
  const { q, pluck } = economy;
  const text = 'SELECT username, id FROM instagib_users WHERE id = ?';
  for (const s of [q(text), pluck(text)]) {
    assert.deepEqual(Object.keys(s).sort(), ['all', 'get', 'run']);
    assert.ok(Object.isFrozen(s));
    for (const change of ['pluck', 'raw', 'expand', 'safeIntegers', 'bind']) assert.equal((s as any)[change], undefined, change);
  }
  // The same text both ways, in turns.
  for (let i = 0; i < 2; i++) {
    assert.equal(pluck(text).get('ann'), 'AnnReg');
    assert.deepEqual(q(text).get('ann'), { username: 'AnnReg', id: 'ann' });
    assert.deepEqual(pluck(text).all('bob'), ['BobReg']);
    assert.deepEqual(q(text).all('bob'), [{ username: 'BobReg', id: 'bob' }]);
  }
  assert.equal(q(text), q(text)); // one per text
});
