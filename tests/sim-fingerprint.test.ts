// Runs whose every tick is known to the last bit. The server plays a player's run
// again and has to get the same, whatever browser it came from.
//
// Red here and green there: something in the simulation leaves its maths to the
// engine (tests/sim-math.test.ts says where). Red everywhere: movement, bots, robots
// or a map changed. If that was meant, write the new numbers in. What the training
// range uses has a number of its own: TAPE_RULES (tests/tape.test.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MAPS } from '../src/game/arena-map-data';
import { TICK_DT } from '../src/game/constants';
import { TRAINING } from '../src/game/maps/training';
import { Player } from '../src/game/player';
import { COURSE } from '../src/game/training/layout';
import { Session } from '../src/game/training/session';
import { PEOPLE, play } from './helpers/aim-player';
import { botFight } from './helpers/bot-fight';

class Fingerprint {
  private sum = 0x811c9dc5;
  private readonly bits = new DataView(new ArrayBuffer(8));
  add(...values: number[]) {
    for (const v of values) {
      this.bits.setFloat64(0, v);
      this.sum = Math.imul(this.sum ^ this.bits.getUint32(0), 16777619);
      this.sum = Math.imul(this.sum ^ this.bits.getUint32(4), 16777619);
    }
  }
  toString() {
    return (this.sum >>> 0).toString(16);
  }
}

// A simulated player's hands, not a person's.
test('the whole course, key press by key press', () => {
  // Whole numbers: per tick the steps of yaw and pitch, the keys, with a boost its aim.
  const tape: number[] = JSON.parse(readFileSync(new URL('./fixtures/course-run.json', import.meta.url), 'utf8'));
  const GRID = 262144;
  const s = new Session('course', 1);
  const p = new Player(COURSE.start.pos);
  const print = new Fingerprint();
  let yaw = 0;
  let pitch = 0;
  for (let i = 0; i < tape.length; ) {
    p.yaw = (yaw += tape[i++]) / GRID;
    p.pitch = (pitch += tape[i++]) / GRID;
    const keys = tape[i++];
    const boostAim = keys & 4 ? { yaw: tape[i++] / GRID, pitch: tape[i++] / GRID } : undefined;
    p.step({
      forward: true, back: false, left: false, right: false, jump: false, jumpPressed: !!(keys & 1), dash: false, dashPressed: !!(keys & 2),
      boost: false, boostPressed: !!boostAim, boostAim, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
    }, TICK_DT, TRAINING);
    s.step(TICK_DT, { pos: p.pos, yaw: p.yaw, pitch: p.pitch, onGround: p.onGround, gun: 0 });
    for (const e of s.events.splice(0)) {
      if (e.kind !== 'back') continue;
      p.pos = { ...e.pos };
      p.resetMotion();
    }
    print.add(p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.y, p.vel.z);
  }
  assert.equal(`${s.phase} ${s.t.toFixed(3)} s, ${s.falls} falls, ${print}`, 'done 20.828 s, 1 falls, dba29585');
});

for (const [id, who, known] of [['flick', 'good', '25 hits, 32 shots, 1 lost, d136c130'], ['warmup', 'fair', '28 hits, 49 shots, 0 lost, cc00cfd9']] as const) {
  test(`${id}: every robot, every shot`, () => {
    const s = new Session(id, 500, 4);
    const print = new Fingerprint();
    const step = s.step.bind(s);
    s.step = (dt, me) => {
      step(dt, me);
      for (const a of s.actors()) print.add(a.pos.x, a.pos.y, a.pos.z, a.yaw, a.pitch);
    };
    play(s, PEOPLE[who], 507);
    assert.equal(`${s.score} hits, ${s.shots} shots, ${s.lost} lost, ${print}`, known);
  });
}

for (const [id, known] of [['derrick', '19 kills, 25a6f484'], ['backrooms', '15 kills, b9730260']] as const) {
  test(`six bots on ${id}`, () => {
    const print = new Fingerprint();
    const kills = botFight(MAPS.find((m) => m.id === id)!.map, 3, 20, (bots) => {
      for (const b of bots) print.add(b.pos.x, b.pos.y, b.pos.z, b.yaw, b.pitch);
    });
    assert.equal(`${kills} kills, ${print}`, known);
  });
}
