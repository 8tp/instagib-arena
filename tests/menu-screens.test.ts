// From one menu screen to the next and back: whoever comes back sees it again.
//   node --import tsx --test tests/menu-screens.test.ts
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

mock.timers.enable({ apis: ['setTimeout'] });
Object.assign(globalThis, {
  window: { innerWidth: 1440, innerHeight: 810, addEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: NodeJS.Timeout) => clearTimeout(t) },
});
const online = (on: boolean) => Object.defineProperty(globalThis, 'navigator', { value: { onLine: on }, configurable: true });
const { menuScreens } = await import('../src/juice/menu/screens');
const { missed } = await import('../src/screens/live/missed');
const { getToasts } = await import('../src/deck-core');

// Just enough of an element: what its animations leave on it.
class Fake {
  runs: { to: number; fill?: string; on: boolean; end: () => void }[] = [];
  querySelectorAll() { return [this]; }
  animate(frames: Keyframe[], o: KeyframeAnimationOptions) {
    let end = () => {};
    let fail = (_: unknown) => {};
    const finished = new Promise<void>((ok, no) => { end = ok; fail = no; });
    const run = { to: Number(frames.at(-1)!.opacity), fill: o.fill, on: true, end };
    this.runs.push(run);
    return { finished, cancel: () => { run.on = false; fail(new Error('cancelled')); } };
  }
  get opacity() { return this.runs.filter((r) => r.on && (r.fill === 'forwards' || r.fill === 'both')).at(-1)?.to ?? 1; }
}
const change = (from: string, to: string, old: Fake, into: Fake) =>
  Promise.resolve(menuScreens({ from, to, old: old as unknown as HTMLElement, into: into as unknown as HTMLElement })).then(() => 'done', () => 'broken off');

test('back before the old screen was gone: it can be seen again', async () => {
  const [home, board] = [new Fake(), new Fake()];
  const out = change('home', 'board', home, board);
  assert.equal(home.opacity, 0);
  const back = change('board', 'home', board, home); // the same element: it was still there
  assert.equal(home.opacity, 1);
  assert.equal(board.opacity, 0);
  assert.equal(await out, 'broken off');
  board.runs.forEach((r) => r.end());
  assert.equal(await back, 'done');
  // and out and in once more
  void change('home', 'board', home, board);
  assert.deepEqual([home.opacity, board.opacity], [0, 1]);
});

test('a page that cannot be loaded: back, and a red toast says it', () => {
  for (const [on, text] of [[false, 'No connection'], [true, 'Couldn’t load, try again']] as const) {
    online(on);
    let backs = 0;
    missed(() => backs++);
    assert.equal(backs, 1);
    const last = getToasts().at(-1)!;
    assert.deepEqual([last.text, last.tone], [text, 'err']);
  }
});
