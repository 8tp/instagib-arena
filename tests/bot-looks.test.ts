import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { bodyOf, DEFAULT_BODY } from '../src/game/bodies';
import { BOTS, looksOfBot, nextBot } from '../src/game/bot-looks';
import { FREE_COLORS } from '../src/game/free-colors';
import { itemDef } from '../src/game/items/catalog';
import type { Loadout } from '../src/game/items/types';
import { createRoom, player, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('bot-looks');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

const FREE = [DEFAULT_BODY, 'body.chunk', 'body.dart'];
const count = <T>(all: readonly T[], one: T) => all.filter((x) => x === one).length;

test('bots are the three free robots in an even mix, no two in one color, half with a plain hat or face item', () => {
  const bodies = BOTS.map((b) => bodyOf(b.looks));
  assert.deepEqual([...new Set(bodies)].sort(), [...FREE].sort());
  const each = FREE.map((id) => count(bodies, id));
  assert.ok(Math.max(...each) - Math.min(...each) <= 1, `not even: ${each}`);
  assert.equal(new Set(BOTS.map((b) => b.name)).size, BOTS.length, 'a name twice');
  assert.equal(new Set(BOTS.map((b) => b.looks.dye?.d)).size, BOTS.length, 'two bots in one color');
  let worn = 0;
  let shots = 0;
  for (const { name, looks } of BOTS) {
    const { body, dye, hat, face, parting, ...rest } = looks;
    assert.deepEqual(rest, {}, `${name} wears more than a robot, a color, a hat, a face item and a Parting Shot`);
    assert.ok(FREE_COLORS.some((c) => c.id === dye?.d), `${name}: ${dye?.d} is no free color`);
    assert.deepEqual(Object.keys(body ?? {}), ['d']);
    const things = [hat, face].filter((l) => l !== undefined);
    if (things.length) worn += 1;
    if (parting) shots += 1;
    for (const l of parting ? [...things, parting] : things) {
      assert.deepEqual(Object.keys(l), ['d'], `${name}: an effect, lights or a tint`);
      const tier = itemDef(l.d)?.tier;
      assert.ok(tier === 'common' || tier === 'uncommon', `${name} wears ${l.d}, which is ${tier}`);
    }
  }
  assert.equal(worn, BOTS.length / 2);
  assert.ok(shots > 0 && shots <= BOTS.length / 2, `${shots} with a Parting Shot`);
});

test('any three bots together are three robots', () => {
  for (let round = 0; round < 50; round++) {
    const names = new Set<string>();
    const seen: string[] = [];
    for (let name = nextBot(names); name; name = nextBot(names)) {
      names.add(round % 2 ? `BOT ${name}` : name); // online and solo names alike
      seen.push(bodyOf(looksOfBot(name)));
    }
    assert.equal(names.size, BOTS.length);
    assert.equal(new Set(seen.slice(0, 3)).size, 3, seen.join(' '));
  }
  assert.deepEqual(looksOfBot('BOT 9'), {}); // more bots than names: a bare Classic
});

test('a bot in a public room looks the way it does solo', async () => {
  const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
  const p = await player(server, roomId);
  const bots = () => p.net.roster().filter((r) => r.bot);
  await until('four bots', () => bots().length === 4);
  const looks: Loadout[] = [];
  for (const b of bots()) {
    const seen = b.looks ?? {};
    assert.deepEqual(seen, looksOfBot(b.name.slice('BOT '.length)), b.name);
    looks.push(seen);
  }
  assert.equal(new Set(looks.map(bodyOf)).size, 3);
});
