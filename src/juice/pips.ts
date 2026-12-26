// The case meter: a pip drops into its place and clicks; the last one sets the
// whole row off.
import { emit } from './canvas';
import { bump, centre, knock } from './moves';
import { clamp01, ease } from './spring';
import { level } from './level';
import { sound } from './sound';
import type { Timeline } from './timeline';

// Both ways a pip can be drawn as filled: the kit's class and the attribute.
export function setPip(pip: HTMLElement, on: boolean): void {
  pip.classList.toggle('on', on);
  if (on) pip.dataset.on = '';
  else delete pip.dataset.on;
}

export function addPip(tl: Timeline, t: number, pip: HTMLElement, o: { last?: boolean; row?: HTMLElement | null; color?: string } = {}): Timeline {
  const color = o.color ?? '#ffc71f';
  tl.at(t, () => setPip(pip, true));
  tl.tween(t, 0.2, (k) => {
    if (k >= 1 || level() === 'off') {
      pip.style.translate = pip.style.scale = pip.style.opacity = '';
      return;
    }
    pip.style.translate = `0 ${(-22 * (1 - ease.in(k))).toFixed(1)}px`;
    pip.style.scale = `1 ${(1 + 0.5 * (1 - k)).toFixed(2)}`;
    pip.style.opacity = String(clamp01(k * 3));
  }, ease.linear);
  tl.at(t + 0.2, () => {
    sound(o.last ? 'pipFull' : 'pip', [...(pip.parentElement?.children ?? [])].indexOf(pip));
    bump(pip, 1.1);
    if (o.row) knock(o.row, { y: o.last ? 120 : 50 });
    const c = centre(pip);
    emit({ shape: 'spark', n: o.last ? 16 : 5, x: c.x, y: c.y, speed: [100, o.last ? 420 : 220], life: [0.16, 0.36], size: [1.8, 3], colors: [color, '#fff3d6'], drag: 4 });
  });
  return tl;
}
