// What stands on the market's twelve spots.
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { boothsOf, HOUSE, placeOf } from '../src/game/hub/booth';
import { DEFAULT_CAR } from '../src/game/hub/cars';
import type { HubCar, HubForSale } from '../src/game/hub/protocol';
import { PLAZA, SPOTS } from '../src/game/maps/plaza';

const thing = (id: number): HubForSale => ({ id, item: { uid: `u${id}`, def: 'hat.tophat', mint: 1, quality: [], attrs: {}, origin: 'case', tradable: true, state: 'listed', createdAt: 1 } as unknown as HubForSale['item'], tier: 'epic', price: 100 * id, usual: null });
const car = (place: number, at = 1): HubCar => ({ place, who: `p${place}`, car: 'car.monster', show: [thing(1), thing(2)], sale: 7, at });

it('shows whose car it is, and on a free spot one thing from the Market', () => {
  const all = boothsOf(12, [car(3), car(5)], [{ ...thing(9), place: 0, seller: 'x' }, { ...thing(8), place: 3, seller: 'x' }], (id) => (id === 'p3' ? { name: 'Pip', plain: '#fff', looks: {} } : null));
  assert.deepEqual(all.map((b) => b.place), [...Array(12).keys()]);
  assert.deepEqual([all[3].name, all[3].car, all[3].sale, all[3].show.length], ['Pip', 'car.monster', 7, 2]);
  assert.deepEqual([all[0].name, all[0].car, all[0].sale, all[0].show[0].price], [HOUSE, DEFAULT_CAR, 0, 900]);
  assert.equal(all[5].who, undefined, 'its owner is not known yet');
  assert.deepEqual([[0, 1], [0, 2], [1, 2], [2, 3]].map(([i, of]) => placeOf(i, of)), [1, 0, 2, 2]);
});
it('has its place before every trunk, looking where the trunk does', () => {
  for (const [i, s] of PLAZA.hub!.stalls.entries()) {
    const c = SPOTS[i], to = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) };
    assert.ok(s.y === 0 && s.x === c.x && Math.abs(s.z - to.z * 3.6 - c.z) < 1e-9 && Math.sign(to.z) === -c.nose, `${i}`);
  }
});
