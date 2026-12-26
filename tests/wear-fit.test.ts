// Do worn things sit right on every robot? (robot-wear.test.ts asks whether they fit the
// others as well as Classic.) The measuring is in wear-fit.ts.
//   node --import tsx --test tests/wear-fit.test.ts
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { prepareBody } from '../src/game/character/body';
import { Character } from '../src/game/character/character';
import { BODY_IDS, type BodyId } from '../src/game/character/robots/registry';
import { WornGear, wearableBounds, wearableIds, wearableTris, type GearSlot } from '../src/game/wearables';
import { backMoves, eyeCover, hatFace, held, join, levelHead, slung, solidOf } from './wear-fit';
import { dressed, type Soup } from './wear-scene';

const SLOTS = ['hat', 'face', 'back'] as const;
const name = (id: string, body: BodyId) => `${id} on ${body.slice(5)}`;
// Every item of a slot on every robot; what `f` says about it is a complaint.
function each(slot: GearSlot, f: (body: BodyId, id: string) => string | false): string[] {
  return wearableIds(slot).flatMap((id) => BODY_IDS.flatMap((body) => {
    const bad = f(body, id);
    return bad ? [`${name(id, body)}: ${bad}`] : [];
  }));
}

before(() => Promise.all(BODY_IDS.map((b) => prepareBody(b))));

test('nothing stands higher than 1.92 m', () => {
  for (const slot of SLOTS) {
    assert.deepEqual(each(slot, (body, id) => {
      const top = wearableBounds(id, body)!.max.y;
      return top > 1.9201 && `${top.toFixed(3)} m`;
    }), []);
  }
});

// In a match nothing may cost more triangles than the dearest item did before the refit.
test('triangles stay within the budget of a match', () => {
  const most: Record<GearSlot, [number, number]> = { hat: [1234, 1752], face: [1428, 1796], back: [1266, 1326] };
  for (const slot of SLOTS) {
    for (const detail of [0, 1] as const) {
      assert.deepEqual(each(slot, (body, id) => {
        const n = wearableTris(id, detail, body);
        return n > most[slot][detail] && `${n} triangles at detail ${detail}`;
      }), []);
    }
  }
});

test('everything is held by the robot', () => {
  // The furthest a hat stands off anywhere round the head. These only touch the sides or the brow.
  const part = ['hat.headphones', 'hat.catears', 'hat.devil'];
  assert.deepEqual(each('hat', (body, id) => {
    const at = held(body, 'hat', id);
    if (part.includes(id)) return at.filter((mm) => mm < 5).length < 4 && `touches in too few places (${at.map(Math.round)})`;
    return Math.max(...at) > 17 && `${Math.max(...at).toFixed(0)} mm off the head`;
  }), []);
  assert.deepEqual(each('face', (body, id) => {
    const sides = held(body, 'face', id);
    const mm = id === 'face.monocle' ? Math.min(...sides) : Math.max(...sides);
    return mm > 9 && `${mm.toFixed(0)} mm off the face`;
  }), []);
  assert.deepEqual(each('back', (body, id) => {
    const [mm] = held(body, 'back', id);
    return mm > 4 && `${mm.toFixed(0)} mm off the back`;
  }), []);
});

test('no hat covers the eyes, and no face item more than it should', () => {
  const cover = (body: BodyId, slot: GearSlot, id: string) => {
    const [robot, ...item] = dressed({ body, [slot]: id });
    return eyeCover(robot, join(...item.map(solidOf)));
  };
  assert.deepEqual(each('hat', (body, id) => cover(body, 'hat', id) > 0 && 'over the eyes'), []);
  // Per cent of the eyes behind something solid, a little over the worst robot's today.
  const most: Record<string, number> = { aviators: 53, shades: 58, goggles: 55, hockey: 52, incognito: 39, glasses3d: 33, cyber: 36, skull: 32, monocle: 13, sovereign: 12, gasmask: 7, moustache: 5, bandit: 3 };
  assert.deepEqual(each('face', (body, id) => {
    const n = cover(body, 'face', id);
    return n > (most[id.slice(5)] ?? 0) && `${n.toFixed(1)}% of the eyes`;
  }), []);
});

// Every face item under hats of different shapes, the robots taking turns. (Every pair on
// every robot takes minutes.) The Skull is the tallest and Crumb's face the flattest:
// those two meet every hat.
test('no mask comes out through a hat', () => {
  const bad: string[] = [];
  const meet = (body: BodyId, hat: string, face: string) => {
    const { out } = hatFace(body, hat, face);
    if (out > 4.5) bad.push(`${name(face, body)} under ${hat}: ${out.toFixed(1)} cm²`);
  };
  ['cap', 'cowboy', 'beanie', 'tophat', 'wizard', 'knight', 'samurai', 'void', 'beehive', 'colander', 'nightcap'].forEach((hat, i) => wearableIds('face').forEach((face, k) => {
    meet(BODY_IDS[(i + k) % BODY_IDS.length], `hat.${hat}`, face);
  }));
  for (const hat of wearableIds('hat')) meet('body.crumb', hat, 'face.skull');
  assert.deepEqual(bad, []);
});

test('hats and back items stay clear of each other', () => {
  const bad: string[] = [];
  const meet = (body: BodyId, back: string, hat: string, pitch: number) => {
    const mm = backMoves(body, back, { pose: 'idle', pitch, hat: `hat.${hat}` }).hat;
    if (mm > (pitch ? 30 : 5)) bad.push(`${name(back, body)} cuts ${mm.toFixed(0)} mm into hat.${hat}${pitch ? ', looking up' : ''}`);
  };
  wearableIds('back').forEach((back, k) => ['cowboy', 'wizard', 'knight', 'samurai'].forEach((hat, i) => meet(BODY_IDS[(i + k) % BODY_IDS.length], back, hat, 0)));
  // As far up as anybody looks these are pushed up from behind.
  for (const hat of ['samurai', 'knight', 'wizard']) for (const back of ['pack', 'aapack', 'guitar', 'quiver', 'sovereign']) for (const body of BODY_IDS) meet(body, `back.${back}`, hat, 1.3);
  assert.deepEqual(bad, []);
});

test('looking up, a pack pushes the hat up behind and never down over the eyes', () => {
  for (const id of ['hat.samurai', 'hat.knight', 'hat.wizard']) {
    for (const body of BODY_IDS) {
      const rest = dressed({ body, hat: id });
      const up = (back?: string) => levelHead(dressed({ body, hat: id, back, pose: 'idle', pitch: 1.3 }), rest[0]);
      const moved = ([, hat]: Soup[]) => hat.pos.reduce((m, x, i) => Math.max(m, Math.abs(x - rest[1].pos[i])), 0) * 1000;
      const say = name(id, body);
      assert.ok(moved(up()) < 2, `${say} moves with nothing behind it`);
      const [robot, hat] = up('back.pack');
      assert.ok(moved([robot, hat]) > 10, `${say} is not pushed up`);
      assert.equal(eyeCover(robot, hat.pos), 0, `${say} comes down over the eyes`);
    }
  }
});

// The hat presses the head in under it; without a hat (it flies off with the head, or is
// taken off) the head has its own shape again.
test('the head gets its shape back when the hat goes', () => {
  const ch = new Character({ colorHex: '#27b8ff', body: 'body.crumb' });
  const gear = new WornGear(ch);
  const pressed = () => ch.uniforms.uHat.value.x < 100;
  assert.ok(!pressed());
  gear.setLook('hat', { d: 'hat.beanie' });
  assert.ok(pressed());
  ch.showHat(false);
  assert.ok(!pressed());
  ch.showHat(true);
  assert.ok(pressed());
  gear.setLook('hat', null);
  assert.ok(!pressed());
  gear.dispose();
  ch.dispose();
});

test('what is slung across the back lies against it', () => {
  for (const body of BODY_IDS) {
    for (const id of ['back.katana', 'back.quiver', 'back.guitar']) {
      const s = slung(body, id);
      const say = `${id} on ${body}: ${JSON.stringify(s)}`;
      assert.ok(s.touch < 3, `${say} does not touch`);
      assert.ok(s.near >= 14, `${say} stands off the back`);
      assert.ok(s.lean < 0.15, `${say} leans out at the top`);
    }
  }
});
