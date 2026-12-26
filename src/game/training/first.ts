// The first minute: look, shoot, jump, boost, dash, one thing at a time on the
// lane beside the hub, then into a match. Whoever is already further along the
// lane is further: nobody has to wait for a lesson. No picture in here
// (first-marks.ts draws the boards), so tests can play it.

import type { Vec3 } from '../types';
import { DECK } from '../maps/training';
import type { FirstStep } from './hud';
import { FIRST, cut } from './layout';
import { Robot, still, type Me } from './robots';
import { aimAt, between } from './shots';

const ORDER: readonly FirstStep[] = ['look', 'shoot', 'jump', 'boost', 'dash', 'go'];
const LOOKED = 9; // degrees: near enough to a robot to have looked at it
const map = cut(FIRST.zone);

export type FirstEvent = { kind: 'step'; step: FirstStep } | { kind: 'back'; pos: Vec3 } | { kind: 'left' };

export class FirstMinute {
  step: FirstStep = 'look';
  robots: Robot[] = [];
  events: FirstEvent[] = [];
  private held = 0;
  private hits = 0;

  constructor() {
    this.robot(0);
  }

  private robot(i: number) {
    this.robots = [new Robot(`first${i}`, '', FIRST.robots[i], still)];
  }

  // What to do next is there; the arrow hangs over it.
  get goal(): Vec3 {
    if (this.robots.length) return { ...this.robots[0].pos, y: this.robots[0].pos.y + 2.3 };
    return FIRST.goals[this.step === 'look' || this.step === 'shoot' ? 'jump' : this.step];
  }
  // Which of the two robots is up: its board stands beside it.
  get up(): number {
    return Math.min(this.hits, FIRST.robots.length - 1);
  }

  update(dt: number, me: Me) {
    for (const r of this.robots) r.step(dt, map, me);
    if (this.step === 'look') {
      this.held = between(me, aimAt(me.pos, this.robots[0].pos)) < LOOKED ? this.held + dt : 0;
      if (this.held > 0.12) this.to('shoot');
    }
    if (me.onGround) {
      const at = ORDER.indexOf(this.step);
      const { x, y, z } = me.pos;
      const here: FirstStep | null = z < 28 ? null : x > 34 ? 'go' : x > 13.5 && y > DECK + 6.5 ? 'dash' : x > 8.5 && x < 14.5 && y > DECK + 1 ? 'boost' : null;
      if (here && ORDER.indexOf(here) > at) this.to(here);
    }
    const p = me.pos;
    const z = FIRST.zone;
    if (this.step === 'go' && p.z < 26) this.events.push({ kind: 'left' }); // they go and look around
    else if (p.y < DECK - 2.5 || p.x < z.min.x || p.z < z.min.z) this.events.push({ kind: 'back', pos: FIRST.back[this.step] });
  }

  // True: that was the robot, and it is out.
  hit(id: string): boolean {
    if (this.robots[0]?.id !== id) return false;
    this.hits++;
    if (this.hits < FIRST.robots.length) {
      this.to('shoot');
      this.robot(this.hits);
    } else this.to('jump');
    return true;
  }

  private to(step: FirstStep) {
    if (step !== 'look' && step !== 'shoot') this.robots = [];
    if (step !== this.step) this.events.push({ kind: 'step', step });
    this.step = step;
  }
}
