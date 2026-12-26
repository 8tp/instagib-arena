import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-market-'));
process.env.DATA_DIR = dataDir;
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const market = await import('../server/market');
after(() => { sqlite.close(); rmSync(dataDir, { recursive: true, force: true }); });

for (const id of ['seller', 'buyer']) {
  db.createUser({ id, username: `${id}Test`, usernameLower: `${id}test`, pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - 48 * 3600_000 });
  sqlite.prepare('UPDATE instagib_stats SET total_xp = 100_000, total_games = 20, credits = 10_000 WHERE player_id = ?').run(id);
}
const sell = (def: string, price: number, more: Partial<Parameters<typeof economy.mintItem>[0]> = {}) => {
  const i = economy.mintItem({ owner: 'seller', def, origin: 'case', ...more });
  const r = market.listItem('seller', i.uid, price);
  assert.ok(r.ok, JSON.stringify(r));
  return r.listing;
};

test('the Market finds an item by its name and by the effect on it', () => {
  const plain = sell('hat.tophat', 400);
  const stormy = sell('hat.tophat', 900, { quality: ['unusual'], attrs: { effect: 'fx.storm' } });
  const other = sell('hat.beanie', 300, { quality: ['unusual'], attrs: { effect: 'fx.hearts' } });
  const ids = (q: string) => market.browse({ q }).listings.map((l) => l.id).sort((a, b) => a - b);
  assert.deepEqual(ids('storm cloud'), [stormy.id]);
  assert.deepEqual(ids('LOVE'), [other.id]);
  assert.deepEqual(ids('top hat'), [plain.id, stormy.id]);
  assert.deepEqual(ids('nothing like this'), []);
});

test('what was paid says which quality it was for', () => {
  const [l] = market.browse({ q: 'storm cloud' }).listings;
  assert.ok(market.buyListing('buyer', l.id).ok);
  assert.deepEqual(market.priceHistory('hat.tophat').sales.map((s) => [s.price, s.quality]), [[900, ['unusual']]]);
});
