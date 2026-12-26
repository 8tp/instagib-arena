// One loop for everything that moves on the Controller tab, and only while it is shown.
import { useEffect, useRef } from 'react';
import { padNow } from '../../pad/now';
import { curveAt, push, stickLook, stickState } from '../../game/stick-look';
import { DEFAULT_PAD, type PadSettings } from '../../pad/settings';

const DEG = 180 / Math.PI;
const st = stickState();
const side = stickState();

// What both sticks and the triggers do in this frame, and what the game makes of it.
export const feel = {
  pad: DEFAULT_PAD as PadSettings,
  there: false,
  thumb: null as { x: number; y: number } | null, // the mouse on the right stick
  axes: [0, 0, 0, 0],
  rest: [0, 0, 0, 0],
  far: 0, // how far the right stick is pushed
  much: 0, // … and how much of its speed that is
  speed: 0, // °/s, the way it is pushed
  sideways: 0, // … as if it was pushed sideways
};
function sense(dt: number): void {
  const { tools } = padNow;
  feel.there = tools?.here() ?? false;
  for (let i = 0; i < 4; i++) {
    feel.axes[i] = feel.there ? tools!.now.axes[i] : 0;
    feel.rest[i] = feel.there ? tools!.rest[i] : 0;
  }
  if (feel.thumb) [feel.axes[2], feel.axes[3]] = [feel.thumb.x, feel.thumb.y];
  const [, , x, y] = feel.axes;
  const s = feel.pad;
  feel.far = Math.min(1, Math.hypot(x, y));
  feel.much = curveAt(s.curve, push(x, y, s.dead, s.full));
  stickLook(st, x, y, s, 0, dt);
  stickLook(side, Math.hypot(x, y), 0, s, 0, dt);
  feel.speed = (Math.hypot(st.yaw, st.pitch) / dt) * DEG;
  feel.sideways = (side.yaw / dt) * DEG;
}

type Paint = (dt: number, now: number) => void;
const all = new Set<Paint>();
let id = 0;
let last = 0;
const loop = (now: number): void => {
  id = requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  sense(dt);
  for (const p of all) p(dt, now);
};
export function usePaint(paint: Paint): void {
  const now = useRef(paint);
  useEffect(() => { now.current = paint; });
  useEffect(() => {
    const p: Paint = (dt, t) => now.current(dt, t);
    all.add(p);
    if (!id) id = requestAnimationFrame(loop);
    return () => {
      all.delete(p);
      if (all.size) return;
      cancelAnimationFrame(id);
      id = 0;
    };
  }, []);
}
