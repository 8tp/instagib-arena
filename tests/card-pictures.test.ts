// The replays show a card, its effect and its border as pictures made by hand
// (scripts/card-pictures.mjs): each part a player can own has one.
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import test from 'node:test';
import { CARD_BORDERS, CARD_FX } from '../src/game/card-parts';
import { CARD_STYLES } from '../src/game/cosmetics';
import { drawBorder } from '../src/ui/card/borders';
import { layerHtml } from '../src/ui/card/draw';

const at = (f: string) => new URL(`../src/assets/cards/${f}.webp`, import.meta.url);
const name = (id: string) => id.slice(id.indexOf('.') + 1);

test('every card, effect and border has its pictures', () => {
  const files = [
    ...CARD_STYLES.filter((c) => c.id !== 'card.slate').map((c) => name(c.id)), // (slate: the player's color)
    ...CARD_FX.slice(1).map((c) => `fx/${name(c.id)}`),
    ...CARD_BORDERS.slice(1).flatMap((c) => [`border/${name(c.id)}`, `window/${name(c.id)}`]),
  ];
  assert.deepEqual(files.filter((f) => !existsSync(at(f))), []);
  for (const f of files) assert.ok(statSync(at(f)).size < 90_000, f);
});

// (Pictures are blob addresses in the page; here only their places and sizes count.)
test('a border drawn round a window leaves the one round a card as it was', () => {
  const places = (id: string, w?: number, h?: number) => (drawBorder(id, w, h)?.under ?? []).map((l) => layerHtml({ ...l, svg: undefined, kids: l.kids?.map((k) => ({ ...k, svg: undefined })) }, w, h)).join('');
  for (const { id } of CARD_BORDERS.slice(1)) {
    const before = [places(id), JSON.stringify(drawBorder(id))];
    assert.notEqual(JSON.stringify(drawBorder(id, 480, 203)), before[1], id);
    assert.deepEqual([places(id), JSON.stringify(drawBorder(id))], before, id);
  }
  // A running pattern moves one repeat, whatever the length: 14 of 340 + 2 x 14.
  assert.match(places('border.film'), /--px:3\.8043%/);
  assert.match(places('border.film', 480, 203), /--px:2\.7559%/);
});
