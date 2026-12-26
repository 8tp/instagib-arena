// The person you are looking at in the Plaza: the one within reach whom you could mean now.
// It stays with one while two stand side by side. No Three.js here.
import { clearLine } from '../replay-camera';
import type { AABB, Vec3 } from '../types';
import { HUB_ASK } from './protocol';

export type Person = { id: string; name: string; bot: boolean; pos: Vec3 }; // `pos`: the feet

const DEG = Math.PI / 180;
// To begin with somebody, and to stay with them.
const REACH = { begin: HUB_ASK.reach, stay: HUB_ASK.reach + 0.4 }; // m
const VIEW = { begin: 12 * DEG, stay: 24 * DEG }; // from the middle of the picture to their edge
const WIDE = 0.35; // m, half a robot
const FEET = 0.25; // m over the floor to the top of the head: looking at any of it counts
const HEAD = 1.75;
const TURN = 2.5; // m that a radian off the middle counts for: who is nearer, and who is more in view
const BETTER = 0.5; // m: somebody else has to be this much better …
const SURE = 0.15; // … for this long (s)
const GRACE = 0.3; // s: a jump or a glance aside doesn't lose them

const flat = (yaw: number, d: Vec3) => (-Math.sin(yaw) * d.x - Math.cos(yaw) * d.z) / (Math.hypot(d.x, d.z) || 1);

export class Facing {
  at: Person | null = null;
  private lost = 0;
  private rival = '';
  private rivalFor = 0;

  // `me`: your feet; `from`: where the picture is taken from.
  update(me: Vec3, from: Vec3, yaw: number, pitch: number, people: Iterable<Person>, boxes: readonly AABB[], dt: number): Person | null {
    const look = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
    const eye = { x: me.x, y: me.y + 1.6, z: me.z };
    let best: Person | null = null;
    let least = Infinity;
    let held: Person | null = null;
    let mine = Infinity;
    let there = false;
    for (const p of people) {
      const had = this.at?.id === p.id;
      if (had) there = true;
      const near = had ? 'stay' : 'begin';
      const away = { x: p.pos.x - me.x, y: p.pos.y - me.y, z: p.pos.z - me.z };
      const far = Math.hypot(away.x, away.y, away.z);
      if (far > REACH[near] || flat(yaw, away) < (had ? 0 : 0.3)) continue; // (in third person the camera sees behind you)
      const off = offMiddle(from, look, p.pos);
      if (off > VIEW[near]) continue;
      const seen = (h: number) => clearLine(boxes, eye, { x: p.pos.x, y: p.pos.y + h, z: p.pos.z });
      if (!seen(1.2) && !seen(1.7)) continue;
      const cost = far + TURN * off + (p.bot ? REACH.stay * 2 : 0); // one of ours is only meant when nobody else is
      if (had) {
        held = p;
        mine = cost;
      }
      if (cost < least) {
        least = cost;
        best = p;
      }
    }
    if (!held) {
      this.lost += dt;
      if (this.at && there && this.lost < GRACE && !best) return this.at;
      this.rival = '';
      return (this.at = best);
    }
    this.lost = 0;
    this.at = held; // (its name and place may be new)
    if (best && best !== held && mine - least > BETTER) {
      this.rivalFor = this.rival === best.id ? this.rivalFor + dt : 0;
      this.rival = best.id;
      if (this.rivalFor >= SURE) {
        this.at = best;
        this.rival = '';
      }
    } else this.rival = '';
    return this.at;
  }

  clear(): void {
    this.at = null;
    this.rival = '';
  }
}

// The angle from the middle of the picture to the edge of a body standing at `feet`.
function offMiddle(from: Vec3, look: Vec3, feet: Vec3): number {
  const x = feet.x - from.x;
  const z = feet.z - from.z;
  const floor = Math.hypot(x, z);
  // The height at which the look passes them, or the end of them that is nearest to it.
  const rise = look.y / (Math.hypot(look.x, look.z) || 1e-6);
  const y = Math.max(feet.y + FEET, Math.min(feet.y + HEAD, from.y + rise * floor)) - from.y;
  const len = Math.hypot(floor, y) || 1e-6;
  const cos = (look.x * x + look.y * y + look.z * z) / len;
  return Math.max(0, Math.acos(Math.max(-1, Math.min(1, cos))) - Math.atan2(WIDE, len));
}
