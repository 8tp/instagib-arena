// Whoever sits at a machine in the Plaza, as drawn: a step to the seat, how they sit while they
// wait, play and win, and the picture of yourself there. Only a picture: the server has put them
// on the seat already. No Three.js here.
import { clearLine } from '../replay-camera';
import type { AABB, Vec3 } from '../types';
import type { CornerNow } from './corner';
import type { HubSeat } from './places';
import type { HubShown } from './protocol';
import { SEAT_POSES, type SeatPose } from './seat-poses';
import { room } from './shoulder';
import { inTheWay, Swing, type Shot } from './trade-view';

const DOWN_SEC = 0.45; // from where they stood to the seat
const round = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Sitter {
  readonly pos: Vec3;
  yaw: number;
  on = false; // a round is being played
  private t = 0;
  private glad: { pose: SeatPose; left: number } | null = null;

  constructor(readonly n: number, readonly seat: HubSeat, private readonly from: Vec3 & { yaw: number }) {
    this.pos = { x: from.x, y: from.y, z: from.z };
    this.yaw = from.yaw;
  }
  get pose(): SeatPose {
    if (this.glad) return this.glad.pose;
    return this.seat.stand ? (this.on ? 'board-play' : 'board') : this.on ? 'seat-play' : 'seat';
  }
  won(what: HubShown): void {
    const pose = `${this.seat.stand ? 'board' : 'seat'}-${what === 'win' ? 'win' : 'cheer'}` as const;
    if (this.glad && this.glad.pose !== pose && what === 'win') return; // still glad about the large one
    this.glad = { pose, left: SEAT_POSES[pose].duration };
  }
  step(dt: number): void {
    this.t = Math.min(1, this.t + dt / DOWN_SEC);
    const { from, seat } = this;
    const s = this.t * this.t * (3 - 2 * this.t);
    this.pos.x = mix(from.x, seat.x, s);
    this.pos.y = mix(from.y, seat.y, s);
    this.pos.z = mix(from.z, seat.z, s);
    this.yaw = from.yaw + round(seat.yaw - from.yaw) * s;
    if (this.glad && (this.glad.left -= dt) <= 0) this.glad = null;
  }
}

export class Sitters {
  private readonly by = new Map<string, Sitter>();
  private fresh = true; // everybody who sits there already when you come in just sits

  of(id: string | null): Sitter | null {
    return (id !== null && this.by.get(id)) || null;
  }
  reset(): void {
    this.by.clear();
    this.fresh = true;
  }
  // Once a frame. `where`: where somebody is, before they sit.
  step(now: CornerNow, seats: readonly HubSeat[], where: (id: string) => (Vec3 & { yaw: number }) | null, dt: number): void {
    if (now.seats.size === 0 && this.by.size === 0) return void (this.fresh &&= !now.open);
    for (const [id, s] of this.by) if (now.seats.get(s.n)?.who !== id) this.by.delete(id);
    for (const [n, { who, on }] of now.seats) {
      const seat = seats[n];
      if (!seat) continue;
      let s = this.by.get(who);
      if (!s) {
        const at = this.fresh ? null : where(who);
        this.by.set(who, (s = new Sitter(n, seat, at && Math.hypot(at.x - seat.x, at.z - seat.z) < 5 ? at : seat)));
      }
      s.on = on;
      s.step(dt);
    }
    this.fresh = false;
  }
}

// ── The picture of yourself there ────────────────────────────────────────────
const LENS = 1.95; // m over the floor
const FAR = 2.7;
const ASIDE = [0.55, -0.55, 0.8, -0.8, 0.3, -0.3]; // rad off straight behind you
const FOV = 52;
const LOOK = { ahead: 0.45, up: 1.12 };

export function seatShot(seat: HubSeat, boxes: readonly AABB[]): Shot {
  const mid = { x: seat.x - Math.sin(seat.yaw) * LOOK.ahead, y: seat.y + LOOK.up, z: seat.z - Math.cos(seat.yaw) * LOOK.ahead };
  const head = { x: seat.x, y: seat.y + 1.5, z: seat.z };
  let best: Shot | null = null;
  let most = -Infinity;
  for (const off of ASIDE) {
    const yaw = seat.yaw + off;
    const d = { x: Math.sin(yaw) * FAR, y: LENS - LOOK.up, z: Math.cos(yaw) * FAR };
    const far = Math.hypot(d.x, d.y, d.z);
    const got = room(mid, { x: d.x / far, y: d.y / far, z: d.z / far }, far, boxes) / far;
    const at = { x: mid.x + d.x * got, y: mid.y + d.y * got, z: mid.z + d.z * got };
    const good = Math.min(1, got / 0.9) * 2 + (clearLine(boxes, at, head) ? 1 : 0) - Math.abs(off) * 0.2;
    if (good <= most + 1e-6) continue;
    most = good;
    const [x, y, z] = [mid.x - at.x, mid.y - at.y, mid.z - at.z];
    best = { at, yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)), fov: FOV };
  }
  return best!;
}

export class SeatView extends Swing {
  seat: HubSeat | null = null;
  shot: Shot | null = null;
  private was: Shot | null = null; // you are on the seat at once, the picture isn't

  // `from`: the picture as it was in the frame before.
  start(seat: HubSeat, from: Shot, boxes: readonly AABB[]): void {
    this.on = true;
    this.seat = seat;
    this.was = from;
    this.shot = seatShot(seat, boxes);
  }
  reset(): void {
    super.reset();
    this.seat = this.shot = this.was = null;
  }
  // Once a frame. `from`: the picture as it would be if you stood there.
  place(from: Shot, boxes: readonly AABB[], dt: number, still = false): Shot {
    if (!this.seat || !this.shot) return from;
    if (this.out === 1) this.was = null;
    return this.swing(this.was ?? from, this.shot, { x: this.seat.x, y: this.seat.y + 1.3, z: this.seat.z }, boxes, dt, still);
  }
  covers(feet: Vec3): boolean {
    return this.out > 0.6 && this.shot !== null && this.seat !== null && inTheWay(feet, this.shot, this.seat, this.seat);
  }
}
