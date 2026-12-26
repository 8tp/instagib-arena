// A shelf goes along with the mouse: the wheel, or taken anywhere and pulled. Let go while
// it moves and it runs on a little. (Fingers do that by themselves.)
import { useEffect, type RefObject } from 'react';

const FAR = 6; // px: until then it is a press
const SLOW = 4.5; // per second

export function useDrag(ref: RefObject<HTMLElement | null>, calm: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let from: { at: number; id: number } | null = null;
    let pulled = false;
    let speed = 0; // px/s
    let seen = 0;
    let frame = 0;
    const still = () => { cancelAnimationFrame(frame); frame = 0; };
    const run = (was: number) => {
      frame = requestAnimationFrame((t) => {
        const dt = Math.min(0.05, (t - was) / 1000);
        el.scrollLeft += speed * dt;
        speed *= Math.exp(-SLOW * dt);
        if (Math.abs(speed) > 12) run(t);
      });
    };
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // the browser does that
      e.preventDefault();
      still();
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    };
    const down = (e: PointerEvent) => {
      still();
      pulled = false;
      if (e.pointerType === 'mouse' && e.button === 0) from = { at: e.clientX, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!from) return;
      const by = from.at - e.clientX;
      if (!pulled && Math.abs(by) < FAR) return;
      if (!pulled) {
        pulled = true;
        speed = 0;
        el.setPointerCapture(from.id);
        el.classList.add('is-pulled');
      } else {
        const dt = Math.max(1, e.timeStamp - seen) / 1000;
        speed += (by / dt - speed) * (1 - Math.exp(-dt * 25));
      }
      el.scrollLeft += by;
      from.at = e.clientX;
      seen = e.timeStamp;
    };
    const up = (e: PointerEvent) => {
      if (!from) return;
      from = null;
      if (!pulled) return;
      el.classList.remove('is-pulled');
      if (!calm && e.timeStamp - seen < 60) run(performance.now());
    };
    const click = (e: MouseEvent) => { // it was pulled, not pressed
      if (!pulled || !e.detail) return;
      pulled = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const all = [['wheel', wheel], ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click]] as [string, EventListener][];
    for (const [what, fn] of all) el.addEventListener(what, fn, { capture: what === 'click', passive: false });
    return () => {
      still();
      for (const [what, fn] of all) el.removeEventListener(what, fn, { capture: what === 'click' });
    };
  }, [ref, calm]);
}
