// Everything a player can wear fits every robot as well as it fits Classic: it
// neither floats off nor sinks in, and capes hide the back behind them.
//   node --import tsx --test tests/robot-wear.test.ts
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { prepareBody } from '../src/game/character/body';
import { BODY_IDS } from '../src/game/character/robots/registry';
import { ITEM_DEFS } from '../src/game/items/catalog';
import { hasWearable, type GearSlot } from '../src/game/wearables';
import { capePoke, seat } from './robot-wear';

const itemsOf = (slot: GearSlot) => ITEM_DEFS.filter((d) => d.slot === slot && hasWearable(d.id)).map((d) => d.id);

before(async () => {
  for (const id of BODY_IDS) assert.ok(await prepareBody(id));
});

for (const slot of ['hat', 'face', 'back'] as const) {
  test(`every ${slot} item sits on every robot`, () => {
    const bad: string[] = [];
    for (const id of itemsOf(slot)) {
      const classic = seat('body.classic', slot, id);
      for (const body of BODY_IDS.slice(1)) {
        const s = seat(body, slot, id);
        const floats = (s.gap - classic.gap) * 1000;
        const pokes = (s.poke - classic.poke) * 1e4;
        const sunk = (classic.shown - s.shown) * 100;
        if (floats > 15) bad.push(`${id} floats ${floats.toFixed(0)} mm off ${body}`);
        if (pokes > 15) bad.push(`${body} pokes ${pokes.toFixed(0)} cm² through ${id}`);
        if (sunk > 12) bad.push(`${id} is ${sunk.toFixed(0)}% deeper in ${body}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

test('no back shows through a cape', () => {
  const bad: string[] = [];
  for (const id of itemsOf('back').filter((i) => i.includes('cape') || i === 'back.sovereign')) {
    for (const scen of ['idle', 'run', 'strafeR', 'jump']) {
      const classic = capePoke('body.classic', id, scen);
      for (const body of BODY_IDS.slice(1)) {
        const n = capePoke(body, id, scen);
        if (n > classic + 6) bad.push(`${body} ${scen}: ${n.toFixed(0)} cm² through ${id}, Classic ${classic.toFixed(0)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
