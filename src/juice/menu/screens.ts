// How one menu screen becomes the next, for setScreenMotion (src/kit): 160 ms,
// the new screen can be used from its first frame. What stands at the bottom
// goes down and comes up again, what hangs at the right goes out to the right.
import type { ScreenMotion } from '../../kit/screen-motion';
import { level } from '../level';
import { sound } from '../sound';

type Part = readonly [selector: string, x: number, y: number]; // where it goes, in px at 1440 x 810
const PARTS: Record<string, readonly Part[]> = {
  home: [['.h-logo', -60, 0], ['.h-play', 0, 90], ['.h-doors', 0, 130], ['.h-top', 0, -60], ['.h-side', 60, 0]],
  locker: [['.l-you-side', 0, 0], ['.l-tabs', 70, 0], ['.l-list', 130, 0], ['.k-page-top, header', 0, -50]],
};
const ELSE: readonly Part[] = [[':scope > *', 0, 50]];
const OUT = 'cubic-bezier(.2,.8,.3,1)';

// A screen on its way out keeps its last frame, which is invisible. Back before
// it was gone (a quick Esc, a page that can't be loaded) it is the same element.
const going = new WeakMap<HTMLElement, Animation[]>();

export const menuScreens: ScreenMotion = ({ from, to, old, into }) => {
  going.get(into)?.forEach((a) => a.cancel());
  going.delete(into);
  if (level() === 'off') return;
  const u = Math.min(window.innerWidth / 1440, window.innerHeight / 745);
  const move = (host: HTMLElement, name: string, coming: boolean): Animation[] => {
    const all: Animation[] = [];
    (PARTS[name] ?? ELSE).forEach(([q, x, y], i) => {
      const away = { transform: `translate(${Math.round(x * u)}px,${Math.round(y * u)}px)`, opacity: 0 };
      const here = { transform: 'none', opacity: 1 };
      host.querySelectorAll<HTMLElement>(q).forEach((el) => {
        all.push(coming
          ? el.animate([away, here], { duration: 160, delay: Math.min(40, i * 12), easing: OUT, fill: 'backwards' })
          : el.animate([here, { opacity: 0, offset: 0.6 }, away], { duration: 110, easing: 'ease-out', fill: 'forwards' }));
      });
    });
    return all;
  };
  sound('menuWhoosh');
  move(into, to, true);
  const out = move(old, from, false);
  going.set(old, out);
  return Promise.all(out.map((a) => a.finished));
};
