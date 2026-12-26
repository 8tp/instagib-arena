// Robot heads in the map vote: whoever changes their mind hops from map to map,
// whoever votes for the first time comes up from behind the slab. Give each head
// a data-who, and call after every render (useLayoutEffect).
import { level } from '../level';
import { sound } from '../sound';
import { act, OUT, rise } from './play';

export class Hops {
  private was = new Map<string, DOMRect>();

  look(box: HTMLElement | null): void {
    if (!box) return;
    const now = new Map<string, DOMRect>();
    const els = [...box.querySelectorAll<HTMLElement>('[data-who]')];
    for (const el of els) now.set(el.dataset.who!, el.getBoundingClientRect());
    const first = !this.was.size;
    if (level() !== 'off' && !first) {
      for (const el of els) {
        const to = now.get(el.dataset.who!)!;
        const from = this.was.get(el.dataset.who!);
        if (!from) {
          act(el, rise, 300);
          this.lands(el, 228);
        } else if (Math.abs(from.left - to.left) > 2 || Math.abs(from.top - to.top) > 2) this.hop(el, from, to);
      }
    }
    this.was = now;
  }

  private lands(el: HTMLElement, ms: number): void {
    window.setTimeout(() => el.isConnected && sound('headLand', el.classList.contains('is-me') ? 1 : 0), ms);
  }

  private hop(el: HTMLElement, from: DOMRect, to: DOMRect): void {
    const dx = from.left - to.left;
    const dy = from.bottom - to.bottom;
    // A step closer together is a shuffle, another map is a jump.
    const far = Math.min(1, Math.hypot(dx, dy) / 300);
    const top = -to.height * (0.12 + 0.6 * far);
    const ms = 160 + 120 * far;
    if (far > 0.3) this.lands(el, ms * 0.84);
    act(el, [
      { transform: `translate(${dx}px,${dy}px) scale(1.06,.88)`, easing: OUT },
      { transform: `translate(${dx * 0.5}px,${dy * 0.5 + top}px) scale(.96,1.07)`, offset: 0.46, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: 'scale(1.08,.86)', offset: 0.84, easing: OUT },
      { transform: 'none' },
    ], ms);
  }
}
