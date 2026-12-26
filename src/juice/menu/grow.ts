// A picture on a slab grows until it is the whole screen: the map photo of Play
// into the loading screen, the winner of the vote into the next match. It lies
// over everything, takes no clicks and holds nothing up: what comes next loads
// underneath from the first moment, and leave() may be called at any time.
import { level } from '../level';
import { sound } from '../sound';
import { ease } from '../spring';

export type Grown = {
  el: HTMLElement;
  done: Promise<void>; // it fills the screen
  leave: () => Promise<void>; // what it covers is ready
};
type Box = { x: number; y: number; w: number; h: number };
const STEPS = 12;

export function growPhoto(img: HTMLImageElement, o: { ms?: number; host?: HTMLElement } = {}): Grown {
  const host = o.host ?? img.closest<HTMLElement>('.k') ?? document.body;
  const b = host.getBoundingClientRect();
  const r = img.getBoundingClientRect();
  const from: Box = { x: r.left - b.left, y: r.top - b.top, w: Math.max(1, r.width), h: Math.max(1, r.height) };
  const to: Box = { x: 0, y: 0, w: b.width, h: b.height };
  const nw = img.naturalWidth || 16;
  const nh = img.naturalHeight || 9;

  const win = document.createElement('div');
  win.className = 'jg-photo';
  win.setAttribute('aria-hidden', 'true');
  win.style.cssText = 'position:absolute;inset:0;z-index:60;overflow:hidden;pointer-events:none;transform-origin:0 0;will-change:transform,opacity;background:#352146';
  const pic = document.createElement('img');
  pic.src = img.currentSrc || img.src;
  pic.alt = '';
  pic.style.cssText = `position:absolute;left:0;top:0;width:${nw}px;height:${nh}px;max-width:none;transform-origin:0 0;will-change:transform`;
  win.appendChild(pic);
  host.appendChild(win);

  // The window goes from the slab to the screen; the picture in it always covers
  // the window without being stretched, so it is scaled back by the same amount.
  const at = (k: number): [string, string] => {
    const e = ease.out3(k);
    const w = from.w + (to.w - from.w) * e;
    const h = from.h + (to.h - from.h) * e;
    const x = from.x + (to.x - from.x) * e;
    const y = from.y + (to.y - from.y) * e;
    const [ox, oy] = [w / to.w, h / to.h];
    const s = Math.max(w / nw, h / nh);
    return [
      `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${ox.toFixed(5)},${oy.toFixed(5)})`,
      `translate(${((w - nw * s) / 2 / ox).toFixed(2)}px,${((h - nh * s) / 2 / oy).toFixed(2)}px) scale(${(s / ox).toFixed(5)},${(s / oy).toFixed(5)})`,
    ];
  };
  const [end, endPic] = at(1);
  win.style.transform = end;
  pic.style.transform = endPic;
  let done: Promise<void> = Promise.resolve();
  if (level() !== 'off' && typeof win.animate === 'function') {
    sound('menuWhoosh');
    const all = Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS));
    const t = { duration: o.ms ?? 200 };
    pic.animate(all.map((f) => ({ transform: f[1] })), t);
    done = win.animate(all.map((f) => ({ transform: f[0] })), t).finished.catch(() => undefined).then(() => sound('matchOn'));
  }
  // Play goes fullscreen on the way: the picture fills the new size at once.
  const fill = () => {
    for (const a of win.getAnimations?.({ subtree: true }) ?? []) a.cancel();
    pic.style.cssText = 'width:100%;height:100%;object-fit:cover';
  };
  window.addEventListener('resize', fill, { once: true });
  let going: Promise<void> | null = null;
  return {
    el: win,
    done,
    leave: () =>
      (going ??= (async () => {
        if (level() !== 'off' && win.isConnected) {
          await win.animate([{ transform: end, opacity: 1 }, { transform: `${end} translate(-2%,-2%) scale(1.04)`, opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => undefined);
        }
        window.removeEventListener('resize', fill);
        win.remove();
      })()),
  };
}
