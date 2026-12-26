// What others do in the Drive-in, as heard from where you stand (audio.playAt): their case
// battles, with the recordings of the case screen, and the cars they sell from.
import type { SampleName } from './samples';
import { UI_SAMPLES } from './ui-sounds';

export type CaseCue =
  | 'crateDrop' // both cases land
  | 'crateRattle'
  | 'crateShot' // both burst, and both reels begin to turn
  | 'reelTick' // a card goes past the mark. detail: 0 fast … 1 nearly still
  | 'reelLand' // one of them has stopped
  | 'reveal' // what was in it. detail: its tier, 0 Common … 6 Unobtainable, 7 Anomalous
  | 'battleWon'; // everything flies to the winner

// detail: which car, from carNo.
export type CarCue =
  | 'carIn' // rolls in and stops after 1.8 s, the motor goes off
  | 'carOff' // starts, and away: 2.8 s
  | 'carHonk'
  | 'carSold'; // two short honks, the stamp, coins. The same for every car

type How = { file: SampleName; which?: (detail: number) => number; level?: (detail: number) => number };
const { reveal } = UI_SAMPLES;
export const CASE_CUES: Record<CaseCue, How> = {
  crateDrop: { file: 'crate-drop' },
  crateRattle: { file: 'crate-rattle' },
  crateShot: { file: 'crate-shot' },
  reelTick: { file: 'reel-tick', level: UI_SAMPLES.reelTick!.vol },
  reelLand: { file: 'reel-land' },
  reveal: { file: 'reveal', which: reveal!.which, level: reveal!.vol },
  battleWon: { file: 'battle-sweep' },
};
// Its files, by the car's id (hub/cars.ts). One we don't know sounds like the first.
const MOTORS = ['car.hatchback', 'car.pickup', 'car.muscle', 'car.sports', 'car.super', 'car.monster'];
export const carNo = (id: string): number => Math.max(0, MOTORS.indexOf(id));
const car = (n: number): number => n + 1;
export const CAR_CUES: Record<CarCue, How> = {
  carIn: { file: 'car-in', which: car },
  carOff: { file: 'car-off', which: car },
  carHonk: { file: 'car-honk', which: car },
  carSold: { file: 'car-sold' },
};

const SAME = 3; // m: closer together than this it is one battle
const OVER = 7; // s without a sound (a round is 4.5): it is over

/** Lets the nearest few battles be heard. A battle is known by its place. */
export class NearestBattles {
  private heard: { x: number; z: number; far: number; at: number }[] = [];
  constructor(private readonly most = 3) {}

  near(x: number, z: number, far: number, now: number): boolean {
    this.heard = this.heard.filter((b) => now - b.at < OVER);
    const known = this.heard.find((b) => Math.hypot(b.x - x, b.z - z) < SAME);
    if (known) {
      Object.assign(known, { far, at: now });
      return true;
    }
    if (this.heard.length >= this.most) {
      const last = this.heard.reduce((a, b) => (b.far > a.far ? b : a));
      if (last.far <= far) return false;
      this.heard.splice(this.heard.indexOf(last), 1);
    }
    this.heard.push({ x, z, far, at: now });
    return true;
  }
}
