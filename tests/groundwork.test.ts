// The first time a page shows a map, its pictures, faces and light have to be made.
// A page that is already on screen (the case page) has that done in pieces. If the work
// moves back into buildMapMesh, "Open case" stops for a third of a second on a slow
// computer, and only for who has not just played on that map.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMapMesh, groundwork, mapById } from '../src/game/map';
import { getThemeTextures, themeWork } from '../src/game/textures';
import { extractFaces, faceWork } from '../src/game/world/lightmap';
import { themeForMapId } from '../src/game/world/themes';
import { inTurns } from '../src/game/warm';

// Processor time of this process: a busy computer changes it little.
const spent = (work: () => void): number => {
  const from = process.cpuUsage();
  work();
  const used = process.cpuUsage(from);
  return (used.user + used.system) / 1000;
};

test('the case street is prepared in small pieces, and building it has little left to do', () => {
  const street = mapById('nuketown');
  const work = groundwork(street);
  const pieces: number[] = [];
  for (let done = false; !done;) pieces.push(spent(() => { done = !!work.next().done; }));
  pieces.pop(); // the light: a page has it as a file, only here it is worked out
  const all = pieces.reduce((a, b) => a + b, 0);
  const longest = Math.max(...pieces);
  assert.ok(longest < all / 4, `one piece takes ${longest.toFixed(0)} of ${all.toFixed(0)} ms`);
  const rest = spent(() => void buildMapMesh(street));
  assert.ok(rest < all / 2, `building it still takes ${rest.toFixed(0)} ms, all pieces together ${all.toFixed(0)}`);
});

test('building a map finishes what was begun', () => {
  const map = mapById('containeryard');
  const work = groundwork(map);
  for (let i = 0; i < 5; i++) assert.equal(work.next().done, false);
  assert.equal(groundwork(map), work, 'one work per map');
  assert.ok(buildMapMesh(map).children.length);
  assert.equal(work.next().done, true);
  assert.equal(groundwork(map).next().done, true, 'nothing left for the next one');
});

test('pictures and faces made in pieces are the same', () => {
  const { textures } = themeForMapId('nuketown');
  const work = themeWork('in pieces', textures);
  while (!work.next().done);
  const a = getThemeTextures('in pieces', textures);
  const b = Object.fromEntries(Object.entries(textures).map(([kind, make]) => [kind, make()])) as typeof a;
  for (const kind of Object.keys(b) as (keyof typeof b)[]) {
    for (const part of ['map', 'normalMap', 'orm'] as const) {
      assert.ok(Buffer.from(a[kind][part].image.data as Uint8Array).equals(Buffer.from(b[kind][part].image.data as Uint8Array)), `${kind} ${part}`);
    }
  }
  const { boxes, bounds } = mapById('nuketown');
  const drawn = boxes.map(() => true);
  const faces = faceWork(boxes, bounds, drawn, true);
  let step = faces.next();
  while (!step.done) step = faces.next();
  assert.deepEqual(step.value, extractFaces(boxes, bounds, drawn, true));
});

test('work nobody wants any more stands still and can be gone on with', async () => {
  let did = 0;
  const work = (function* () { while (did < 6) { did++; yield; } })();
  await inTurns(work, () => did < 3);
  assert.equal(did, 3);
  await inTurns(work, () => true);
  assert.equal(did, 6);
});
