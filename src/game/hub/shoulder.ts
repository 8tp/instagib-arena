// Third person, only in the Plaza: the picture is taken from over the right shoulder, as far
// back as the walls let it. It turns exactly like the eyes do, so aiming and moving stay as
// they are; only the place it is taken from is another one. No Three.js here.
import type { AABB, Vec3 } from '../types';

// Metres from the eye: to the right, up and back.
const WALK = { side: 0.72, up: 0.2, back: 2.5 };
const SHOW = { side: 0, up: 0.3, back: 3.1 }; // a taunt: from the middle, and the mouse goes round you
const RISE = 0.5; // … and up again where it is tight beside you, to look over yourself and not at your back
const OVER = 1.25; // with your back to a wall higher still, over your head and hat, which are then below the picture
const NO_ROOM = 0.7; // m behind you: less, and up it goes
const NECK = 1.5; // m: with that below the picture, a piece of hat and the tip of the gun are all one sees of you
const PART_SEC = 0.5; // … and that long nobody minds: it does not come and go while you turn about
const LENS = { tall: 0.7, wide: 1.25 }; // the picture's edges, 1 m ahead (a normal view, 16:9)
const GAP = 0.22; // it stays this far off a wall: what is nearer than 0.1 m isn't drawn
const POLE = 0.5; // thinner than this both ways: it may stand between you and the camera
const SOON = 0.15; // s: what is coming is seen this early, so the camera slides and doesn't jump
const TURNS: readonly [turn: number, less: number][] = [[0.3, 0.3], [-0.3, 0.3], [0.7, 0.7], [-0.7, 0.7]]; // rad: the same for turning
const SWITCH_SEC = 0.32;
const CLOSE = 0.5; // nearer to the middle of the body than this it would show the inside of it

const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

let enter = 0;
let leave = 0;
// Where the line o + t·d is inside `b`, made larger by `grow`: into `enter` and `leave`.
function through(o: Vec3, d: Vec3, b: AABB, grow: number): boolean {
  enter = -Infinity;
  leave = Infinity;
  for (const a of ['x', 'y', 'z'] as const) {
    const lo = b.min[a] - grow - o[a];
    const hi = b.max[a] + grow - o[a];
    if (Math.abs(d[a]) < 1e-9) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    const t1 = lo / d[a];
    const t2 = hi / d[a];
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
    if (enter > leave) return false;
  }
  return leave > 0;
}
const apart = (o: Vec3, b: AABB) => Math.max(b.min.x - o.x, o.x - b.max.x, b.min.y - o.y, o.y - b.max.y, b.min.z - o.z, o.z - b.max.z);
const isPole = (b: AABB) => b.max.x - b.min.x < POLE && b.max.z - b.min.z < POLE;

// How far the camera gets from `o` along `d` (1 long), at most `len`.
export function room(o: Vec3, d: Vec3, len: number, boxes: readonly AABB[]): number {
  let far = len;
  for (const b of boxes) {
    if (isPole(b) || !through(o, d, b, GAP)) continue;
    if (enter >= 0) far = Math.min(far, enter);
    // It is close to this one already (a low ceiling): only never closer.
    else if (through(o, d, b, Math.max(0, apart(o, b) - 0.005))) far = Math.min(far, Math.max(0, enter));
  }
  for (const b of boxes) if (isPole(b) && through(o, d, b, GAP) && far > enter && far < leave) far = Math.max(0, enter);
  return far;
}

const wayOf = (yaw: number, pitch: number): Vec3 => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
const along = (o: Vec3, d: Vec3, t: number): Vec3 => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
const UP: Vec3 = { x: 0, y: 1, z: 0 };

export class Shoulder {
  on = false; // what was asked for
  out = 0; // how far on the way it is: 0 in your eyes, 1 over the shoulder
  at: Vec3 = { x: 0, y: 0, z: 0 };
  seen = false; // your own robot can be drawn: the camera isn't inside it
  private side = 0;
  private back = 0;
  private rise = 0;
  private show = 0;
  private part = 0; // s that only a piece of you has been in the picture

  get active(): boolean {
    return this.on || this.out > 0;
  }
  reset(): void {
    this.on = this.seen = false;
    this.out = this.show = 0;
  }

  // Once a frame. `showing`: you taunt; `still`: no moving there, reduced effects; `lens`: LENS.
  place(eye: Vec3, vel: Vec3, yaw: number, pitch: number, dt: number, boxes: readonly AABB[], showing = false, still = false, lens = LENS): void {
    const first = this.out === 0;
    const step = still ? 1 : dt / SWITCH_SEC;
    this.out = Math.max(0, Math.min(1, this.out + (this.on ? step : -step)));
    const s = this.out * this.out * (3 - 2 * this.out);
    this.show = first ? +showing : ease(this.show, +showing, 5, dt);
    const side = mix(WALK.side, SHOW.side, this.show);
    const back = mix(WALK.back, SHOW.back, this.show);
    const near = boxes.filter((b) => b.min.x < eye.x + 5 && b.max.x > eye.x - 5 && b.min.y < eye.y + 5 && b.max.y > eye.y - 5 && b.min.z < eye.z + 5 && b.max.z > eye.z - 5);

    const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
    const behind = (turn: number): Vec3 => {
      const w = wayOf(yaw + turn, pitch);
      return { x: -w.x, y: -w.y, z: -w.z };
    };
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    let soon = eye;
    if (speed > 0.5) {
      const d = { x: vel.x / speed, y: vel.y / speed, z: vel.z / speed };
      soon = along(eye, d, room(eye, d, speed * SOON, near));
    }
    const lift = (o: Vec3) => along(o, UP, room(o, UP, (mix(WALK.up, SHOW.up, this.show) + this.rise) * s, near));
    const top = lift(eye);
    const topSoon = lift(soon);
    const slide = (was: number, want: number, now: number) => Math.min(now, first ? want : ease(was, want, want < was ? 16 : 5, dt));

    const sideNow = room(top, right, side, near);
    this.side = slide(this.side, Math.min(sideNow, room(topSoon, right, side, near)), sideNow);
    const from = along(top, right, room(top, right, this.side * s, near)); // (once more: not in a pole on the way)
    const backNow = room(from, behind(0), back, near);
    let want = Math.min(backNow, room(along(topSoon, right, Math.min(this.side, room(topSoon, right, side, near)) * s), behind(0), back, near));
    for (const [turn, less] of TURNS) want = Math.min(want, mix(room(from, behind(turn), back, near), back, less));
    this.back = slide(this.back, want, backNow);
    this.at = along(from, behind(0), room(from, behind(0), this.back * s, near));

    const beside = side > 0.1 ? Math.max(0, 1 - this.side / side) : 0;
    const rise = Math.max(RISE * beside, OVER * Math.max(0, Math.min(1, (NO_ROOM - this.back) / 0.3))) * (1 - this.show);
    this.rise = first ? rise : ease(this.rise, rise, 8, dt);
    const feet = eye.y - 1.6;
    const gone = Math.hypot(this.at.x - eye.x, this.at.y - Math.max(feet, Math.min(feet + 1.8, this.at.y)), this.at.z - eye.z);
    const more = this.seen ? 0 : 0.08;
    // All of you or nothing: are head and shoulders in the picture?
    const w = wayOf(yaw, pitch);
    const x = eye.x - this.at.x, y = feet + NECK - this.at.y, z = eye.z - this.at.z;
    const ahead = x * w.x + y * w.y + z * w.z;
    const up = y * Math.cos(pitch) - (x * -Math.sin(yaw) + z * -Math.cos(yaw)) * Math.sin(pitch);
    const across = Math.abs(x * right.x + z * right.z);
    const whole = ahead > 0 && Math.abs(up) < ahead * lens.tall * (1 - more) && across < ahead * lens.wide * (1 - more);
    this.part = whole || this.show > 0.5 ? 0 : this.part + dt;
    this.seen = gone > CLOSE + more && this.part <= (this.seen && !still ? PART_SEC : 0);
  }
}

// A shot still leaves from your eye, but it goes where the middle of the picture lands: the
// way from the eye to there (1 long). Nothing between the camera and you counts.
export function underCrosshair(camera: Vec3, eye: Vec3, yaw: number, pitch: number, boxes: readonly AABB[]): Vec3 {
  const d = wayOf(yaw, pitch);
  const past = (eye.x - camera.x) * d.x + (eye.y - camera.y) * d.y + (eye.z - camera.z) * d.z;
  let far = 200;
  for (const b of boxes) if (through(camera, d, b, 0) && leave > past && enter < far) far = Math.max(enter, past + 0.5);
  const p = along(camera, d, far);
  const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}
