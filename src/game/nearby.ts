// Whom a controller's help may know about (src/pad/assist.ts): enemies who can be shot and
// seen right now, where they are drawn. Everything that says "nobody gets help here"
// stands in this file too. The game asks it once a frame, only for somebody with a pad.
import type { Mark, Near, Place } from '../pad/assist';
import type { AimKind } from './aim-kind';
import type { ArenaMap } from './arena-map-data';
import { EYE_HEIGHT } from './constants';
import { isOn, NO_PULL, type Strength } from './pull';
import { sightClear } from './spawns';

const ALONE_MS = 3000; // since the last mouse or key
const CHEST = 1; // m above the feet …
const HEAD = 1.6;

export type Moment = {
  strength: Strength; // what the server said, or pull.ts without one
  aim: AimKind;
  sinceOther: number; // ms since the last mouse or key
  ranked: boolean;
  counted: boolean; // a drill with a best, the weekly challenge
  watching: boolean; // no hands on anything: dead, a taunt, a replay, the end
};
export const mayHelp = (m: Moment): boolean =>
  isOn(m.strength) && m.aim === 'pad' && m.sinceOther >= ALONE_MS && !m.ranked && !m.counted && !m.watching;

type Body = { id: string; from: Place; to: Place; at: number };
type Remote = { pos: Place; invulnMs: number; team?: number | null };

export class Nearby implements Near {
  readonly eye: Place = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  strength: Strength = NO_PULL;
  readonly marks: Mark[] = [];
  n = 0;
  private map: ArenaMap | null = null;
  // Whoever moves in steps of 1/64 s, robots, is drawn on the way between two of them.
  private readonly bodies = new Map<string, Body>();
  private steps = 0;

  // `feet`: what the picture was drawn from.
  look(map: ArenaMap, feet: Place, yaw: number, pitch: number, strength: Strength): void {
    this.map = map;
    this.eye.x = feet.x;
    this.eye.y = feet.y + EYE_HEIGHT;
    this.eye.z = feet.z;
    this.yaw = yaw;
    this.pitch = pitch;
    this.strength = strength;
    this.n = 0;
  }
  // Others in the match. Nobody is in `all` who is down or gone. `mine`: the team that is
  // no enemy, null: everybody is one.
  others(all: ReadonlyMap<string, Remote>, mine: number | null): void {
    for (const [id, o] of all) if (o.invulnMs <= 0 && (mine === null || o.team !== mine)) this.mark(id, o.pos.x, o.pos.y, o.pos.z);
  }
  // Robots: once a step, those who stand there …
  step(): void {
    this.steps++;
  }
  body(id: string, pos: Place): void {
    let b = this.bodies.get(id);
    if (!b) this.bodies.set(id, (b = { id, from: { ...pos }, to: { ...pos }, at: 0 }));
    const { from, to } = b;
    const last = b.at === this.steps - 1 ? to : pos; // new here: from where it is
    from.x = last.x;
    from.y = last.y;
    from.z = last.z;
    to.x = pos.x;
    to.y = pos.y;
    to.z = pos.z;
    b.at = this.steps;
  }
  // … and once a frame, `part` of the way into the step.
  robots(part: number): void {
    for (const b of this.bodies.values()) {
      const { from, to } = b;
      if (b.at !== this.steps) this.bodies.delete(b.id);
      else this.mark(b.id, from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part, from.z + (to.z - from.z) * part);
    }
  }

  private mark(id: string, x: number, y: number, z: number): void {
    const m = (this.marks[this.n++] ??= { id, x, y, z });
    m.id = id;
    m.x = x;
    m.y = y;
    m.z = z;
  }

  // Not through anything solid. Asked about somebody at the crosshair only.
  readonly sees = (m: Mark): boolean => {
    const { map, eye } = this;
    return !!map && (sightClear(map, eye, { x: m.x, y: m.y + CHEST, z: m.z }) || sightClear(map, eye, { x: m.x, y: m.y + HEAD, z: m.z }));
  };
}
