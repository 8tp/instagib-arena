// One thing leaves its place and lands in another: a reward into the Locker
// button, a crate onto a slab, a robot head onto a map. A copy of the element
// flies, so the layout never notices; the target reacts when it arrives.
import { emit } from './canvas';
import { level } from './level';
import { centre, hop, type Where } from './moves';
import { clamp01, ease, lerp } from './spring';
import { hushed } from './sound';
import { Timeline } from './timeline';

export type FlyOpts = {
  ms?: number;
  arc?: number; // px it rises above the straight line
  size?: number; // scale on arrival (1 = as it left)
  spin?: number; // degrees over the flight
  landed?: () => void;
  react?: HTMLElement | null; // hops when it lands (default: the target)
};

export function flyTo(el: HTMLElement, to: Where, o: FlyOpts = {}): Timeline {
  const tl = new Timeline();
  const land = () => {
    ghost?.remove();
    if (!hushed()) {
      const c = centre(to);
      emit({ shape: 'spark', n: 10, x: c.x, y: c.y, speed: [120, 420], life: [0.2, 0.42], size: [2, 3], colors: ['#fff3d6', '#ffd95c'], drag: 4 });
      hop(o.react ?? (to instanceof HTMLElement ? to : null));
    }
    o.landed?.();
  };
  let ghost: HTMLElement | null = null;
  if (level() === 'off' || hushed()) return tl.at(0, land).play();
  const r = el.getBoundingClientRect();
  ghost = el.cloneNode(true) as HTMLElement;
  ghost.setAttribute('aria-hidden', 'true');
  for (const n of [ghost, ...ghost.querySelectorAll('[id]')]) n.removeAttribute('id');
  Object.assign(ghost.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    margin: '0', zIndex: '8990', pointerEvents: 'none', opacity: '1', translate: '', scale: '', rotate: '', willChange: 'translate, scale',
  });
  document.body.append(ghost);
  const g = ghost;
  const a = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const b = centre(to);
  const arc = o.arc ?? Math.min(220, 60 + Math.hypot(b.x - a.x, b.y - a.y) * 0.22);
  tl.tween(0, (o.ms ?? 520) / 1000, (k) => {
    const u = k * (0.55 + 0.45 * k); // gathers speed
    const x = lerp(0, b.x - a.x, ease.inOut(clamp01(u * 0.5 + k * 0.5)));
    const y = lerp(0, b.y - a.y, u) - arc * 4 * k * (1 - k);
    // A small swell as it lifts, then down to size.
    const s = lerp(1, o.size ?? 0.35, ease.in(k)) * (1 + 0.16 * Math.sin(Math.min(1, k * 2.4) * Math.PI));
    g.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    g.style.scale = s.toFixed(3);
    g.style.rotate = `${((o.spin ?? 14) * k).toFixed(1)}deg`;
  }, ease.linear);
  tl.at((o.ms ?? 520) / 1000, land);
  return tl.play();
}
