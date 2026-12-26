// An intro on the menu's stage, worn by the robot that stands there: the Locker and the Market
// show it as a match does. A download of its own, when the first one is looked at.
import * as THREE from 'three';
import { railColorById } from '../../game/cosmetics';
import { heardOn, INTROS } from '../../game/intros';
import { EXPOSURE } from '../../game/intros/match';
import { Show, type Within } from '../../game/intros/show';
import type { IntroDef } from '../../game/intros/types';
import type { WorldOverlay } from '../../game/renderer';
import type { RobotLook } from '../look';

export type FilmHear = {
  load: (def: IntroDef) => void; // fetch what is heard in it
  begin: (def: IntroDef) => void;
  named: () => void; // the name slams in
  end: () => void; // over, called off or not to be had
};

export class StageIntro implements WorldOverlay {
  readonly scene = new THREE.Scene(); // (nothing is drawn over the stage)
  readonly bloom = 1;
  readonly exposure = EXPOSURE;
  private readonly show: Show;
  private hear: FilmHear | null = null; // while it plays
  private def: IntroDef | null = null;
  private named = false;

  constructor(renderer: THREE.WebGLRenderer, low: boolean, private readonly within: Within) {
    this.show = new Show(renderer, { low });
  }

  get active(): boolean {
    return this.hear !== null;
  }
  render(): void {}
  takeFrame(): boolean {
    this.show.draw();
    return true;
  }

  // Makes it ready while the stage goes on, and starts it. False: called off, or it can't be.
  async start(key: string, look: RobotLook, hear: FilmHear, alive: () => boolean): Promise<boolean> {
    const def = heardOn(await INTROS[key](), look.items);
    if (!alive()) return false;
    hear.load(def);
    const beam = `#${railColorById(look.items.beam?.d ?? '').data.helix.toString(16).padStart(6, '0')}`;
    if (!(await this.show.ready(def, look, beam, this.within, alive))) return false;
    this.def = def;
    this.hear = hear;
    this.named = false;
    this.show.play();
    hear.begin(def);
    return true;
  }

  // Up to now. False: it is over.
  step(): boolean {
    if (this.show.step() <= 0) return false;
    if (!this.named && this.show.time >= this.def!.name) {
      this.named = true;
      this.hear?.named();
    }
    return true;
  }
  end(): void {
    this.hear = null;
    this.show.rest();
  }
  dispose(): void {
    this.hear = null;
    this.show.dispose();
  }
}
