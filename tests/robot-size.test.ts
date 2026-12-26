// Every robot is the same size: a choice of body must never change how much of a
// player there is to see, to hit, or to aim at and miss. Classic sets the size.
//   node --import tsx --test tests/robot-size.test.ts
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { getBodyGeometry, getPartGeometry, prepareBody } from '../src/game/character/body';
import { Character } from '../src/game/character/character';
import { B, SOCKETS, type SocketName } from '../src/game/character/rig';
import { BODY_IDS, bodyOfLooks, bodyReady, toBodyId } from '../src/game/character/robots/registry';
import { HEADSHOT_FRAC, HIT_HEIGHT, HIT_RADIUS, PLAYER_HEIGHT, PLAYER_RADIUS } from '../src/game/constants';
import { HALF, TALL, box, shape, type Shape } from './robot-measure';

const POSES = {
  standing: [['idle', 2]],
  running: [['run', 2], ['run', 2.12], ['run', 2.24], ['run', 2.36]],
  strafing: [['strafeR', 2], ['strafeR', 2.2], ['back', 2.1]],
  'in the air': [['jump', 1.12], ['jump', 1.35], ['jump', 1.6], ['hop', 1.35]],
} as const;
const OTHERS = BODY_IDS.slice(1);

before(async () => {
  for (const id of BODY_IDS) assert.ok(await prepareBody(id));
});

test('measured against the real hitbox', () => {
  assert.equal(HALF, PLAYER_RADIUS);
  assert.equal(TALL, PLAYER_HEIGHT);
  // Solo bots and practice targets are hit in the same box.
  assert.equal(HIT_RADIUS, PLAYER_RADIUS);
  assert.equal(HIT_HEIGHT, PLAYER_HEIGHT);
});

for (const [name, poses] of Object.entries(POSES)) {
  test(`${name}: outline, colour and the part outside the hitbox match Classic`, () => {
    const classic = shape('body.classic', poses);
    for (const id of OTHERS) {
      const s = shape(id, poses);
      const near = (k: keyof Shape & ('area' | 'bright'), tol: number) =>
        assert.ok(Math.abs(s[k] / classic[k] - 1) <= tol, `${id} ${name}: ${k} ${s[k].toFixed(4)} against ${classic[k].toFixed(4)}`);
      near('area', 0.03);
      near('bright', 0.05);
      assert.ok(Math.abs(s.paint - classic.paint) <= 0.04, `${id} ${name}: player colour on ${(s.paint * 100).toFixed(1)}% of it, Classic ${(classic.paint * 100).toFixed(1)}%`);
      assert.ok(s.light + s.lamp <= classic.light + classic.lamp + 0.03, `${id} ${name}: light parts ${((s.light + s.lamp) * 100).toFixed(1)}%`);
      // 1 cm² is the measuring grid's own error.
      assert.ok(s.outside <= classic.outside + 0.0001, `${id} ${name}: ${(s.outside * 1e4).toFixed(0)} cm² outside the hitbox, Classic ${(classic.outside * 1e4).toFixed(0)} cm²`);
    }
  });
}

test('height, shoulders, head, hands and feet are where Classic has them', () => {
  const all = Object.values(B);
  for (const id of OTHERS) {
    const close = (what: string, bones: readonly number[], k: number, tol: number) => {
      const a = box(id, bones)[k];
      const b = box('body.classic', bones)[k];
      assert.ok(Math.abs(a - b) <= tol, `${id}: ${what} ${a.toFixed(3)} m, Classic ${b.toFixed(3)} m`);
    };
    close('top', all, 2, 0.01);
    close('soles', all, 1, 0.012);
    close('shoulder width (half)', [B.clavicleL, B.clavicleR], 0, 0.012);
    close('underside of the head', [B.head], 1, 0.025);
    close('top of the head', [B.head, B.crest], 2, 0.012);
    close('head width (half)', [B.head], 0, 0.03);
    // Nothing that looks like a head may sit below the headshot line.
    assert.ok(box(id, [B.head])[1] > PLAYER_HEIGHT * HEADSHOT_FRAC, `${id}: head below the headshot line`);
  }
});

test('one draw and no more triangles than the frame budget allows', () => {
  const classic = getBodyGeometry('body.classic').triangles;
  for (const id of OTHERS) assert.ok(getBodyGeometry(id).triangles <= classic * 1.07, `${id}: ${getBodyGeometry(id).triangles} triangles`);
});

test('unknown robots are Classic, and a choice only changes the look', async () => {
  assert.equal(toBodyId('body.from-next-year'), 'body.classic');
  assert.equal(bodyOfLooks(undefined), 'body.classic');
  assert.equal(bodyOfLooks({ body: { d: 'body.dart' } } as never), 'body.dart');
  const ch = new Character();
  const gun = ch.sockets.gun.position.clone();
  const bones = ch.rig.bones.length;
  for (const id of BODY_IDS) {
    await ch.setBody(id);
    assert.equal(ch.body, id);
    assert.ok(bodyReady(id));
    assert.equal(ch.mesh.geometry, getBodyGeometry(id).geometry);
    assert.ok(ch.sockets.gun.position.equals(gun), 'the gun moved');
    assert.equal(ch.rig.bones.length, bones);
  }
  await ch.setBody('nonsense');
  assert.equal(ch.body, 'body.classic');
  for (const name of Object.keys(SOCKETS) as SocketName[]) assert.deepEqual(ch.sockets[name].position.toArray(), [...SOCKETS[name].pos], name);
  ch.dispose();
});

test('hands and forearms can be taken on their own', () => {
  for (const id of BODY_IDS) {
    const whole = getBodyGeometry(id).geometry.getAttribute('skinIndex');
    let n = 0;
    for (let i = 0; i < whole.count; i++) if (whole.getX(i) === B.foreArmR || whole.getX(i) === B.handR) n++;
    const g = getPartGeometry(id, [B.foreArmR, B.handR]);
    assert.ok(n > 300);
    assert.equal(g.getAttribute('position').count, n);
    assert.equal(g, getPartGeometry(id, [B.foreArmR, B.handR]));
  }
});
