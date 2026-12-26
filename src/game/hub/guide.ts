// Somebody picked from the list is too far away to be asked: a chip leads the way until they
// are in reach. The screens say who (`to`) and draw it (screens/plaza/Way.tsx), the game
// moves it with every frame (hill/pointer.ts does the same for the hill).
import type { Vec3 } from '../types';
import { place } from '../hill/pointer';
import { HUB_ASK } from './protocol';

const LONG = 90_000; // ms, then it was forgotten

class Guide {
  id: string | null = null;
  el: HTMLElement | null = null;
  private until = 0;
  private readonly seen = new Set<() => void>();

  to(id: string | null): void {
    this.until = Date.now() + LONG;
    if (id === this.id) return;
    this.id = id;
    for (const fn of [...this.seen]) fn();
  }
  // Once a frame. `feet`: of whom `id` is, if they are to be seen just now; `off`: something else is on.
  step(feet: Vec3 | null, me: Vec3, yaw: number, off: boolean): void {
    if (this.id === null) return;
    const [x, z] = feet ? [feet.x - me.x, feet.z - me.z] : [0, 0];
    const far = Math.hypot(x, z);
    if (off || Date.now() > this.until || (feet && far < HUB_ASK.reach && Math.abs(feet.y - me.y) < 1.5)) return this.to(null);
    if (!this.el) return;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    place(this.el, feet && { right: x * cos - z * sin, ahead: -x * sin - z * cos, far: Math.round(far), next: false });
  }
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): string | null => this.id;
}
export const guide = new Guide();
