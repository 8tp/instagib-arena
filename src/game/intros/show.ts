// Shows an intro with somebody's robot: a robot of its own, wearing what they wear, and the
// stage it plays on. What is needed for it is made ahead of time, a little per frame. A download
// of its own: matches (match.ts) and the Locker fetch it when somebody has an intro.

import type * as THREE from 'three';
import type { RobotLook } from '../../screens/look';
import { Robot } from '../../screens/stage/robot';
import { applyFinishLook } from '../look-runtime';
import { painted } from '../warm';
import { unusualKindOf } from '../wearables';
import { IntroStage, type StageOptions } from './stage';
import type { IntroDef } from './types';

export type Within = (draw: () => void) => Promise<void>;
const STEP = 0.05; // s; a longer pause is caught up with in steps like this

export class Show {
  private readonly stage: IntroStage;
  private robot: Robot | null = null;
  private worn = '';
  private from = 0;
  private sec = 0;

  constructor(renderer: THREE.WebGLRenderer, o: StageOptions) {
    this.stage = new IntroStage(renderer, o);
  }

  // True: from now on `play` starts it without a stop. `within` runs what it gets inside a frame,
  // right before that is drawn. `hurry`: nothing else is on the screen.
  async ready(def: IntroDef, look: RobotLook, beam: string, within: Within, alive: () => boolean, hurry = false): Promise<boolean> {
    const robot = await this.dress(look, alive);
    if (!robot || !alive()) return false;
    const { group: root, ch, gun, anim, gear } = robot;
    this.sec = def.sec;
    return this.stage.ready(def, { root, ch, gun, anim, gear }, beam, within, alive, hurry);
  }

  // One thing a frame.
  private async dress(look: RobotLook, alive: () => boolean): Promise<Robot | null> {
    const worn = JSON.stringify(look);
    if (this.worn !== worn) {
      this.undress();
      const { hat, face, back, ...rest } = look.items;
      const robot = (this.robot = new Robot({ ...look, items: rest }, { gun: true }));
      await painted();
      for (const [slot, it] of [['hat', hat], ['face', face], ['back', back]] as const) {
        if (!it || !alive() || this.robot !== robot) continue;
        robot.gear.setLook(slot, it);
        if (slot === 'hat') robot.gear.setUnusual(unusualKindOf(it));
        await painted();
      }
      if (this.robot !== robot || !alive()) {
        if (this.robot === robot) this.undress();
        return null;
      }
      applyFinishLook(robot.gun, rest.finish, rest);
      this.worn = worn;
    }
    await this.robot?.dressed;
    return this.robot;
  }

  // Its first picture is the next one. It goes by the clock on the wall, as its sound does.
  play(): void {
    this.from = performance.now();
  }
  // Up to now. Seconds that are left.
  step(): number {
    const { stage } = this;
    const now = Math.min(this.sec, (performance.now() - this.from) / 1000);
    while (stage.time < now - 1e-4) stage.step(Math.min(STEP, now - stage.time));
    return this.sec - now;
  }
  get time(): number {
    return this.stage.time;
  }
  draw(): void {
    this.stage.draw();
  }

  // Until the next one: the robot, the programs and nothing large stay.
  rest(): void {
    this.stage.rest();
  }
  private undress(): void {
    this.stage.rest();
    this.robot?.dispose();
    this.robot = null;
    this.worn = '';
  }
  dispose(): void {
    this.undress();
    this.stage.dispose();
  }
}
