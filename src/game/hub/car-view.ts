// At the cars people sell from (docs/hub.md, "Your car is your booth"): which spot is before you,
// and the picture while its window is open: the open trunk from behind, over the window.
// No Three.js here.
import type { AABB, Vec3 } from '../types';
import type { HubSpot } from './places';
import { HUB_CARS } from './protocol';
import { inTheWay, OVER_THE_WINDOW, pairShot, Swing, type Free, type Shot } from './trade-view';

const TRUNK = 1.9; // m from the spot to the middle of what is in the trunk
const TOWARDS = 0.5; // cos of how far off one may look
const STAYS = 0.15; // … a little farther once it is before you
const LEVEL = 1.2; // m: not from a roof

// From the spot towards the car. (Its yaw is where the trunk opens to: from the car to whoever stands there.)
const ahead = (s: HubSpot, m: number): Vec3 => ({ x: s.x + Math.sin(s.yaw) * m, y: s.y, z: s.z + Math.cos(s.yaw) * m });

// The nearest one you look at. `was`: the one of the frame before.
export function spotBefore(pos: Vec3, yaw: number, spots: readonly HubSpot[], was: number | null): number | null {
  let best: number | null = null;
  let least = Infinity;
  for (const [n, s] of spots.entries()) {
    const far = Math.hypot(s.x - pos.x, s.z - pos.z);
    if (far > HUB_CARS.reach || Math.abs(s.y - pos.y) > LEVEL) continue;
    const t = ahead(s, TRUNK);
    const [x, z] = [t.x - pos.x, t.z - pos.z];
    const d = Math.max(0.01, Math.hypot(x, z));
    const facing = (-Math.sin(yaw) * x - Math.cos(yaw) * z) / d;
    if (facing < TOWARDS - (n === was ? STAYS : 0)) continue;
    const off = d - facing - (n === was ? 0.4 : 0);
    if (off < least) [best, least] = [n, off];
  }
  return best;
}

// From the price tags up to the sign, a little from above.
const HALF = 1; // m, of the car
const LOW = 0.3;
const FREE: Free = { ...OVER_THE_WINDOW, top: 0.02, tall: 2.5, low: 1.7 };
const TURNS = [0.28, -0.28, 0]; // rad off straight behind it

export function carShot(s: HubSpot, boxes: readonly AABB[], aspect: number): { shot: Shot; ends: [Vec3, Vec3] } {
  const tail = ahead(s, 1);
  const right = { x: -Math.cos(s.yaw) * HALF, z: Math.sin(s.yaw) * HALF }; // as one looks at it
  const ends: [Vec3, Vec3] = [{ x: tail.x - right.x, y: s.y + LOW, z: tail.z - right.z }, { x: tail.x + right.x, y: s.y + LOW, z: tail.z + right.z }];
  const car = ahead(s, TRUNK + 1.7);
  const others = boxes.filter((b) => b.max.x < car.x - 1.4 || b.min.x > car.x + 1.4 || b.max.z < car.z - 2.7 || b.min.z > car.z + 2.7);
  let best: Shot | null = null;
  let most = -Infinity;
  for (const turn of TURNS) {
    const shot = pairShot(...ends, { turn, rise: 0 }, others, aspect, FREE);
    const far = Math.hypot(shot.at.x - tail.x, shot.at.z - tail.z);
    if (far > most + 0.05) [best, most] = [shot, far];
  }
  return { shot: best!, ends };
}

export class CarView extends Swing {
  private spot: HubSpot | null = null;
  private ends: [Vec3, Vec3] | null = null;
  shot: Shot | null = null;

  start(spot: HubSpot): void {
    this.on = true;
    this.spot = spot;
  }
  reset(): void {
    super.reset();
    this.spot = this.ends = this.shot = null;
  }
  // Once a frame. `from`: the picture as it would be without the window.
  place(from: Shot, boxes: readonly AABB[], aspect: number, dt: number, still = false): Shot {
    if (!this.spot) return from;
    const { shot, ends } = carShot(this.spot, boxes, aspect);
    [this.shot, this.ends] = [shot, ends];
    return this.swing(from, shot, { ...ahead(this.spot, 1), y: this.spot.y + 1.4 }, boxes, dt, still);
  }
  covers(feet: Vec3): boolean {
    return this.out > 0.3 && this.shot !== null && this.ends !== null && inTheWay(feet, this.shot, ...this.ends);
  }
}
