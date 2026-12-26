// Pictures of items and robots are drawn into a target of their own. three.js
// builds another program for a target than for the page, so what is prepared
// ahead has to be prepared for that target: otherwise the first draw builds it
// again and the page stands still meanwhile (180 ms at the end of a match on a
// Linux machine with an AMD chip).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';

// What only Vite can load.
registerHooks({
  resolve: (id, from, next) => (/^virtual:|\/custom\/load$|\.(css|webp|png|jpg|svg|woff2)$|\?(url|raw)$/.test(id) ? { url: 'data:text/javascript,export default ""', shortCircuit: true } : next(id, from)),
  load: (url, from, next) => {
    const got = next(url, from);
    const code = got.source && url.includes('/src/') ? String(got.source) : '';
    return code.includes('import.meta.') ? { ...got, source: `import.meta.env ??= {};import.meta.glob ??= () => ({});${code}` } : got;
  },
});
const { lightsFor } = await import('../src/game/renderer');
const { ItemStudio } = await import('../src/screens/case/item-studio');
const { Studio } = await import('../src/screens/stage/studio');
const { programsReady } = await import('../src/game/warm');

// Writes down where it was asked to prepare and to draw.
function renderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  const seen: { what: 'compile' | 'render'; target: THREE.WebGLRenderTarget | null; shadows: boolean }[] = [];
  const shadowMap = { enabled: false };
  const note = (what: 'compile' | 'render') => () => void seen.push({ what, target, shadows: shadowMap.enabled });
  const r = {
    shadowMap, autoClear: true, info: { programs: [] },
    getContext: () => ({}),
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => undefined,
    compile: note('compile'), render: note('render'),
    readRenderTargetPixelsAsync: () => Promise.resolve(),
  };
  return { r: r as unknown as THREE.WebGLRenderer, seen, state: () => ({ target, shadows: shadowMap.enabled }) };
}

test('a picture for the menu is prepared for the target it is drawn into, and the page gets its renderer back', async () => {
  const { r, seen, state } = renderer();
  const studio = new Studio(r, null) as unknown as { draw(view: object, shadows: boolean): Promise<unknown> };
  await studio.draw({ w: 8, h: 8, look: [0, 1, 0], dist: 3 }, true);
  const ahead = seen.filter((s) => s.what === 'compile');
  const drawn = seen.filter((s) => s.what === 'render');
  assert.equal(drawn.length, 2); // the thing itself, and what turns it into a file
  assert.equal(seen.indexOf(drawn[0]), ahead.length, 'everything is prepared before the first draw');
  assert.ok(drawn[0].target && drawn[1].target);
  assert.deepEqual(ahead.map((s) => s.target), drawn.map((s) => s.target));
  assert.ok(ahead[0].shadows && drawn[0].shadows);
  assert.deepEqual(state(), { target: null, shadows: false });
});

test('so is the picture of an item in a case', async () => {
  const { r, seen, state } = renderer();
  const studio = new ItemStudio(r, null, 8, '#ffffff');
  Object.assign(studio, { stand: () => undefined, pose: () => () => undefined }); // the item itself doesn't matter here
  assert.ok(await studio.draw('finish', { d: 'gun.stock' }));
  assert.deepEqual(seen.map((s) => s.what), ['compile', 'render']);
  assert.ok(seen[0].target);
  assert.equal(seen[0].target, seen[1].target);
  assert.equal(state().target, null);
});

test('the results row is prepared with its own lights only, a body for a portrait with those of the portrait', () => {
  const portrait = new THREE.Scene();
  const row = new THREE.Scene();
  assert.equal(lightsFor(row, portrait), null); // three.js: null is "its own"
  assert.equal(lightsFor(new THREE.Group(), portrait), portrait);
});

test('waiting for your own programs never asks about one that somebody else starts meanwhile', async () => {
  const asked: string[] = [];
  const program = (name: string, readyAt: number) => ({ program: {}, isReady: () => performance.now() >= readyAt, getUniforms: () => void asked.push(name) });
  const now = performance.now();
  const programs = [program('mine', now + 20)];
  let checks = 0;
  const gl = {
    fenceSync: () => ({}), flush: () => undefined, deleteSync: () => undefined, isContextLost: () => false, SIGNALED: 1,
    // While the card finishes, a robot walks in elsewhere: its program is far from ready, and asking would stop the page.
    getSyncParameter: () => { if (!checks++) programs.push(program('theirs', Infinity)); return checks > 2 ? 1 : 0; },
  };
  await programsReady({ info: { programs }, getContext: () => gl } as unknown as THREE.WebGLRenderer, () => true);
  assert.deepEqual(asked, ['mine']);
  assert.ok(performance.now() - now >= 19, 'but it waits for its own');
});
