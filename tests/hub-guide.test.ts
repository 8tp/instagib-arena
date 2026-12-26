// The way to somebody picked from the list, and who sits at the machines.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guide } from '../src/game/hub/guide';
import { HubHere } from '../src/game/hub/here';

const at = (x: number, z: number, y = 0) => ({ x, y, z });

test('the way ends where they can be asked, not a floor below them', () => {
  guide.to('kettle');
  guide.step(at(0, -20), at(0, 0), 0, false);
  assert.equal(guide.id, 'kettle');
  guide.step(at(0, -2, 4), at(0, 0), 0, false);
  assert.equal(guide.id, 'kettle');
  guide.step(null, at(0, 0), 0, false); // not to be seen just now
  assert.equal(guide.id, 'kettle');
  guide.step(at(0, -2), at(0, 0), 0, false);
  assert.equal(guide.id, null);
});

test('the way is forgotten when a trade begins', () => {
  guide.to('kettle');
  guide.step(at(0, -20), at(0, 0), 0, true);
  assert.equal(guide.id, null);
});

test('left is left, whichever way you look', () => {
  const box = () => ({ dataset: {} as Record<string, string>, style: {} as Record<string, string>, textContent: '' });
  const [arrow, num] = [box(), box()];
  const el = { ...box(), offsetParent: { clientWidth: 1000, clientHeight: 600 }, children: [box(), arrow, num] };
  guide.to('kettle');
  guide.el = el as unknown as HTMLElement;
  const turn = (yaw: number) => { guide.step(at(-20, 0), at(0, 0), yaw, false); return Number(/rotate\((.*)rad/.exec(arrow.style.transform)![1]); };
  assert.ok(turn(0) < -1.5 && turn(0) > -1.6); // looking north, they are in the west
  assert.ok(Math.abs(turn(Math.PI / 2)) < 0.01); // looking west
  assert.equal(num.textContent, '20');
  guide.el = null;
  guide.to(null);
});

test('who sits where, message by message; nobody when it is closed', () => {
  const here = new HubHere();
  here.hear({ type: 'hub-corner', open: true, seats: [{ seat: 1, who: 'a' }, { seat: 4, who: 'b' }] });
  here.hear({ type: 'hub-corner', seats: [{ seat: 1, who: null }, { seat: 2, who: 'c' }] });
  assert.deepEqual([...here.now.sits.values()].sort(), ['b', 'c']);
  assert.equal(here.now.open, true);
  here.hear({ type: 'hub-corner', open: false });
  assert.equal(here.now.sits.size, 0);
});
