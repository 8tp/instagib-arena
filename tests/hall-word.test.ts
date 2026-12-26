// CASINO=site: the menu on a portal's page hears that the games hall is closed there, so its
// "What's new" leaves it out. On our own page nothing is said, and it is open.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer, testEnv, type TestServer } from './helpers/server';

testEnv('hall-word');
let server: TestServer;
before(async () => { server = await startServer({ CASINO: 'site', WAVEDASH_GAME_CLOUD_IDS: 'ourgame' }); });
after(async () => { await server.stop(); });

test('the hall is closed for a page on Wavedash alone', async () => {
  const hall = async (origin?: string) => ((await (await fetch(`${server.http}/api/live`, { headers: origin ? { origin } : {} })).json()) as { hall?: boolean }).hall;
  assert.equal(await hall(), undefined);
  assert.equal(await hall('https://ourgame-aabbccdd-3e758e27.builds.wavedashcdn.com'), false);
});
