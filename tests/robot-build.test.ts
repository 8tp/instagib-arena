// A robot is built over several frames, so its first appearance in a fight costs no
// frame: same result as building it at once, one robot at a time, in small steps.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyBuilt, getBodyGeometry, prepareBody } from '../src/game/character/body';
import { Character } from '../src/game/character/character';
import { CharacterOutline, OutlineStyle } from '../src/game/character/outline';
import { loadBody, robotDef } from '../src/game/character/robots/registry';

// A frame clock that counts.
let frames = 0;
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (cb: (t: number) => void) => {
  frames++;
  setTimeout(() => cb(0), 0);
  return frames;
};

test('a robot half built is finished on the spot when something needs it now', async () => {
  await loadBody('body.dart');
  const p = prepareBody('body.dart');
  while (frames < 2) await new Promise((r) => setTimeout(r, 0));
  assert.ok(!bodyBuilt('body.dart'));
  const g = getBodyGeometry('body.dart');
  assert.ok(bodyBuilt('body.dart'));
  assert.equal(await p, true);
  assert.equal(getBodyGeometry('body.dart'), g);
  // Every part is in it exactly once.
  const work = robotDef('body.dart')!.parts();
  let s = work.next();
  while (!s.done) s = work.next();
  const tris = s.value.reduce((n, q) => n + (q.geo.index ? q.geo.index.count : q.geo.getAttribute('position').count) / 3, 0);
  assert.equal(g.triangles, tris);
});

test('a robot arrives in steps; the wearer is Classic until then', async () => {
  frames = 0;
  const [a, b, c, d] = ['body.chunk', 'body.chunk', 'body.crumb', 'body.crumb'].map((body) => new Character({ body }));
  void d.setBody('body.classic'); // changed their mind
  const outline = new CharacterOutline(a, new OutlineStyle());
  outline.setVisible(true);
  assert.equal(a.body, 'body.classic');
  await Promise.all([a.setBody('body.chunk'), b.setBody('body.chunk'), c.setBody('body.crumb')]);
  assert.deepEqual([a, b, c, d].map((ch) => ch.body), ['body.chunk', 'body.chunk', 'body.crumb', 'body.classic']);
  assert.equal(a.mesh.geometry, b.mesh.geometry);
  assert.ok(frames >= 6, `built in only ${frames} frames`);
  // A robot that is built already goes on at once.
  void d.setBody('body.chunk');
  assert.equal(d.body, 'body.chunk');
});
