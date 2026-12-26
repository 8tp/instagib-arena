// Every pad that is plugged in, and the one that was used last. Read when somebody
// needs it (a frame of the match, a frame of the menu), never by a timer of its own.
import { idOf, type PadId } from './families';
import { pressed, Rest } from './look';
import { at, BUTTONS } from './settings';

const N = BUTTONS.length;
const LT = at('lt');
const RT = at('rt');
export type Reading = { axes: Float64Array; values: Float64Array };
export const reading = (): Reading => ({ axes: new Float64Array(4), values: new Float64Array(N) });

// Browsers bring nearly every pad into one order ("standard"). Firefox on Linux doesn't
// with some: then it is the order Linux's own Xbox driver has, which most pads follow.
const LINUX = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8];
// No browser knows the Switch 2 Pro Controller yet: this is the order of its own report.
// Up is more, and a stick ends at about 0.8.
const SWITCH2 = [0, 1, 2, 3, 12, 4, 13, 5, 14, 6, 15, 7, 11, 8, 10, 9, 16, 17, 19, 18, 20];
const REACH = 0.8;
// Chrome on Windows puts an Elite's paddles where other pads have a touchpad or Share.
const PADDLES = at('p1') - at('touch');
export function fill(out: Reading, gp: Pick<Gamepad, 'mapping' | 'axes' | 'buttons'>, triggers: { seen: number }, id?: PadId): void {
  const { axes, values } = out;
  const { axes: a, buttons: b } = gp;
  if (gp.mapping !== 'standard' && id?.model === 'switch2' && b.length >= SWITCH2.length) {
    const right = a.length >= 6 ? 3 : 2;
    axes[0] = far(a[0]);
    axes[1] = -far(a[1]);
    axes[2] = far(a[right]);
    axes[3] = -far(a[a.length >= 6 ? 5 : 3]);
    for (let i = 0; i < N; i++) values[i] = i < SWITCH2.length && b[SWITCH2[i]].pressed ? 1 : 0;
    return;
  }
  if (gp.mapping !== 'standard' && a.length >= 8) {
    axes[0] = a[0]; axes[1] = a[1]; axes[2] = a[3]; axes[3] = a[4];
    for (let i = 0; i < N; i++) values[i] = i < LINUX.length && LINUX[i] >= 0 ? b[LINUX[i]]?.value ?? 0 : 0;
    // A trigger says 0, the middle, until it was moved once: only then it counts.
    if (a[2] < -0.5) triggers.seen |= 1;
    if (a[5] < -0.5) triggers.seen |= 2;
    values[LT] = triggers.seen & 1 ? (a[2] + 1) / 2 : 0;
    values[RT] = triggers.seen & 2 ? (a[5] + 1) / 2 : 0;
    values[at('left')] = a[6] < -0.5 ? 1 : 0;
    values[at('right')] = a[6] > 0.5 ? 1 : 0;
    values[at('up')] = a[7] < -0.5 ? 1 : 0;
    values[at('down')] = a[7] > 0.5 ? 1 : 0;
    return;
  }
  for (let i = 0; i < 4; i++) axes[i] = a[i] ?? 0;
  const paddles = id?.family === 'xbox' && b.length >= at('touch') + 4;
  for (let i = 0; i < N; i++) {
    const v = paddles && i >= at('touch') ? (i === at('touch') ? undefined : b[i - PADDLES]) : b[i];
    values[i] = v ? Math.max(v.value, v.pressed && v.value === 0 ? 1 : 0) : 0;
  }
}

const far = (v: number): number => Math.max(-1, Math.min(1, v / REACH));

// The state of a pad with a sensor comes over another line, all of it (gyro/).
export type Line = { vendor: number; product: number; live(): boolean; copy(out: Reading): void };

type Seen = { name: string; id: PadId; mask: number; left: Rest; right: Rest; triggers: { seen: number }; far: number };
const seenAs = (name: string, says: string): Seen => {
  const id = idOf(says);
  const near = id.model === 'switch2' ? 0.2 : undefined; // as it comes from the shop
  return { name, id, mask: 0, left: new Rest(near), right: new Rest(near), triggers: { seen: 0 }, far: 0 };
};
const get = (): readonly (Gamepad | null)[] => {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return [];
  }
};

const LINE = 15; // the line's own place, when the browser lost the pad to it

export class Pads {
  readonly now = reading();
  readonly rest = new Float64Array(4); // taken off already
  gp: Gamepad | null = null; // this frame's; null when only its line is left
  id: PadId | null = null;
  here = false;
  down = 0; // a bit for each button
  point = 0.35; // where a trigger fires
  line: Line | null = null;
  // Something was pressed or pushed since the last look.
  touched = false;
  // Only Chrome on Windows tells an Elite's paddles from what they copy; an Edge's come over its line.
  get backs(): boolean {
    const model = this.id?.model;
    return model === 'elite' ? (this.gp?.buttons.length ?? 0) >= at('touch') + 4 : model !== 'edge' || (this.line?.live() ?? false);
  }
  private readonly raw = reading(); // before the middle is taken off
  private readonly seen: (Seen | null)[] = [];
  private using = -1;
  private lastAt = 0;

  poll(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - this.lastAt) / 1000));
    this.lastAt = now;
    this.touched = false;
    const { line } = this;
    const live = line !== null && line.live();
    let known = false;
    const list = get();
    const last = this.using;
    this.here = false;
    for (let i = 0; i < list.length; i++) {
      const gp = list[i];
      if (!gp || !gp.connected) {
        this.seen[i] = null;
        continue;
      }
      let s = this.seen[i];
      if (!s || s.name !== gp.id) s = this.seen[i] = seenAs(gp.id, gp.id);
      if (live && line.vendor === s.id.vendor && line.product === s.id.product) {
        line.copy(this.raw);
        known = true;
      } else fill(this.raw, gp, s.triggers, s.id);
      this.one(i, s, gp, dt);
    }
    if (live && !known) {
      const s = (this.seen[LINE] ??= seenAs('', `Vendor: ${line.vendor.toString(16)} Product: ${line.product.toString(16)}`));
      line.copy(this.raw);
      this.one(LINE, s, null, dt);
    }
    if (this.here) return;
    // The one in use is gone; another may be there.
    if (last >= 0) {
      this.using = -1;
      return this.poll(now);
    }
    this.gp = null;
    this.id = null;
    this.down = 0;
    this.now.axes.fill(0);
    this.now.values.fill(0);
  }

  // Which one was used last, and if it is this one, what it says.
  private one(i: number, s: Seen, gp: Gamepad | null, dt: number): void {
    const { axes, values } = this.raw;
    let mask = 0;
    for (let b = 0; b < N; b++) if (pressed(values[b], (s.mask & (1 << b)) !== 0, b === LT || b === RT ? this.point : 0.5)) mask |= 1 << b;
    s.left.see(axes[0], axes[1], dt);
    s.right.see(axes[2], axes[3], dt);
    const far = Math.max(Math.hypot(axes[0] - s.left.x, axes[1] - s.left.y), Math.hypot(axes[2] - s.right.x, axes[3] - s.right.y));
    const used = (mask & ~s.mask) !== 0 || (far > 0.4 && s.far <= 0.4);
    s.far = far;
    s.mask = mask;
    if (used) this.touched = true;
    if (used || this.using < 0) this.using = i;
    if (this.using !== i) return;
    this.here = true;
    this.gp = gp;
    this.id = s.id;
    this.down = mask;
    const to = this.now;
    to.values.set(values);
    to.axes[0] = axes[0] - s.left.x;
    to.axes[1] = axes[1] - s.left.y;
    to.axes[2] = axes[2] - s.right.x;
    to.axes[3] = axes[3] - s.right.y;
    this.rest[0] = s.left.x;
    this.rest[1] = s.left.y;
    this.rest[2] = s.right.x;
    this.rest[3] = s.right.y;
  }
}
