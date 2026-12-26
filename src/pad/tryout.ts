// The spot on the Controller tab where a change is felt at once: a street, robots that run
// to and fro, and you standing still. What the pad does goes through the same lines as in
// a match (hands.ts, stick-look.ts). Drawn elsewhere; nothing here knows how.
import { EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS, RAIL_COOLDOWN } from '../game/constants';
import { PULL } from '../game/pull';
import { stickLook, stickState, type StickSettings } from '../game/stick-look';
import type { Mark, Near } from './assist';
import type { PadAct, PadGame } from './now';

export const EYE = { x: -8, z: -12, yaw: Math.PI, pitch: -0.02 } as const;
// Where each runs: the direction from the eye, how far away, how far to each side, m/s.
// Free ground on the menu's street, seen from the eye all the way (tests/pad-tryout.test.ts).
export const TRACKS = [
  { deg: 184, far: 12, half: 2.6, pace: 2.6 },
  { deg: 160, far: 12, half: 3.5, pace: 4 },
  { deg: 191, far: 22, half: 3.6, pace: 5 },
  { deg: 232, far: 7, half: 3.4, pace: 3 },
  { deg: 292, far: 12, half: 3.8, pace: 5 },
  { deg: 100, far: 7, half: 3.6, pace: 3.4 },
  { deg: 336, far: 12, half: 3.6, pace: 4.4 },
] as const;
const AWAY = 1.5; // s until one that was hit is back
const RAD = Math.PI / 180;
const PITCH = 89 * RAD;

export type Target = { x: number; z: number; yaw: number; at: number; way: 1 | -1; gone: number };
export type Tryout = ReturnType<typeof tryout>;

export function tryout(fired: (hit: number | null) => void) {
  const targets: Target[] = TRACKS.map((_, i) => ({ x: 0, z: 0, yaw: 0, at: ((i * 0.37) % 1) * 2 - 1, way: i % 2 ? -1 : 1, gone: 0 }));
  const hand = stickState();
  let reload = 0;
  const place = (t: Target, i: number): void => {
    const { deg, far, half } = TRACKS[i];
    const [ax, az] = [-Math.sin(deg * RAD), -Math.cos(deg * RAD)];
    t.x = EYE.x + ax * far + az * half * t.at;
    t.z = EYE.z + az * far - ax * half * t.at;
  };
  targets.forEach(place);
  // For the aim assist, which is the same one too (assist.ts). Nothing stands in between here.
  const eye = { x: EYE.x, y: EYE_HEIGHT, z: EYE.z };
  const marks: Mark[] = targets.map((_, i) => ({ id: `${i}`, x: 0, y: 0, z: 0 }));
  const near = { eye, yaw: 0, pitch: 0, marks, n: 0, strength: PULL, sees: () => true } satisfies Near;

  const me: PadGame & { yaw: number; pitch: number; zoomed: boolean; zoomT: number; targets: readonly Target[]; hits: number; step(dt: number, pad: ((to: PadGame, dt: number) => void) | null, thumb: { x: number; y: number; s: StickSettings } | null): void } = {
    yaw: EYE.yaw, pitch: EYE.pitch, zoomed: false, zoomT: 0, lookScale: 1, list: false, targets, hits: 0,
    turn(yaw, pitch) {
      me.yaw -= yaw;
      me.pitch = Math.max(-PITCH, Math.min(PITCH, me.pitch - pitch));
    },
    walk: () => undefined,
    near() {
      near.yaw = me.yaw;
      near.pitch = me.pitch;
      near.n = 0;
      targets.forEach((t, i) => {
        if (t.gone <= 0) Object.assign(marks[near.n++], { id: `${i}`, x: t.x, z: t.z });
      });
      return near;
    },
    press(what, down) {
      if (what === 'zoom') me.zoomed = down;
      if (what !== 'fire' || !down || reload > 0) return;
      reload = RAIL_COOLDOWN;
      const hit = struck(me.yaw, me.pitch, targets);
      if (hit !== null) {
        targets[hit].gone = AWAY;
        me.hits++;
      }
      fired(hit);
    },
    act: (_what: PadAct) => undefined,
    free: () => undefined,
    // `pad` reads the controller; `thumb` is the mouse on the drawn stick.
    step(dt, pad, thumb) {
      reload = Math.max(0, reload - dt);
      if (thumb) {
        stickLook(hand, thumb.x, thumb.y, thumb.s, me.zoomT, dt);
        me.turn(hand.yaw, hand.pitch);
      } else pad?.(me, dt);
      me.zoomT += ((me.zoomed ? 1 : 0) - me.zoomT) * (1 - Math.exp(-16 * dt));
      if (me.zoomT < 0.002) me.zoomT = 0;
      targets.forEach((t, i) => {
        if (t.gone > 0) {
          t.gone = Math.max(0, t.gone - dt);
          return;
        }
        const { half, pace, deg } = TRACKS[i];
        t.at += (t.way * pace * dt) / half;
        if (Math.abs(t.at) > 1) {
          t.at = t.way;
          t.way = t.way === 1 ? -1 : 1;
        }
        place(t, i);
        // They look where they run, and turn around quickly.
        const want = deg * RAD + (t.way * Math.PI) / 2;
        t.yaw += Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)) * (1 - Math.exp(-12 * dt));
      });
    },
  };
  return me;
}

// The nearest one the middle of the picture is on: as wide and as high as in a match.
export function struck(yaw: number, pitch: number, targets: readonly Target[]): number | null {
  const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
  let best: number | null = null;
  let near = Infinity;
  targets.forEach((t, i) => {
    if (t.gone > 0) return;
    const [dx, dz] = [t.x - EYE.x, t.z - EYE.z];
    const along = dx * fx + dz * fz;
    if (along <= 0 || along > near || Math.abs(dx * fz - dz * fx) > PLAYER_RADIUS) return;
    const y = EYE_HEIGHT + along * Math.tan(pitch);
    if (y < 0 || y > PLAYER_HEIGHT) return;
    near = along;
    best = i;
  });
  return best;
}
