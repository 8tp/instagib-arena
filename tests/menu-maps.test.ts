import assert from 'node:assert/strict';
import test from 'node:test';
import { MAPS } from '../src/game/map';
import { mapName } from '../src/screens/live/map-names';

test('the menu calls every map by its own name', () => {
  for (const m of MAPS) assert.equal(mapName(m.id), m.map.name);
});
