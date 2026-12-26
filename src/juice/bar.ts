// The XP bar. `fill` is a scaleX on an inner element, so filling never lays the
// page out. A chunk runs in with a bright leading edge; crossing the end is the
// caller's moment (level up), then the bar starts again from empty.
import { levelForXp, MAX_LEVEL, totalXpForLevel } from '../game/progression';
import { emit } from './canvas';
import { level } from './level';
import { clamp01, ease, lerp } from './spring';
import { hushed } from './sound';

export type BarParts = {
  root: HTMLElement; // the track
  fill: HTMLElement; // scaleX, transform-origin left
  edge?: HTMLElement | null; // a bright line that rides the front
};

// The bright front, for a bar that was drawn without one.
export function addEdge(root: HTMLElement): HTMLElement {
  const have = root.querySelector<HTMLElement>('[data-edge]');
  if (have) return have;
  const e = document.createElement('i');
  e.dataset.edge = '';
  e.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none';
  const glow = document.createElement('span');
  glow.style.cssText = 'position:absolute;right:100%;top:0;bottom:0;width:34px;background:linear-gradient(90deg,transparent,#fff)';
  e.append(glow);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.append(e);
  return e;
}

export class Bar {
  at: number;
  constructor(
    readonly p: BarParts,
    at: number,
  ) {
    this.at = at;
    this.write(at, 0);
  }

  private write(at: number, glow: number): void {
    this.at = at;
    this.p.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, at)).toFixed(4)})`;
    const e = this.p.edge;
    if (!e) return;
    e.style.opacity = String(glow);
    // The rider is as wide as the track, so a percentage is a share of the bar.
    e.style.transform = `translateX(${(Math.max(0, Math.min(1, at)) * 100).toFixed(2)}%)`;
  }

  set(at: number): void {
    this.write(at, 0);
  }

  // For a Timeline tween: k 0..1 from `a` to `b`.
  sweep(a: number, b: number, k: number): void {
    const u = ease.inOut(k);
    this.write(lerp(a, b, u), k >= 1 || level() === 'off' ? 0 : Math.min(1, 4 * k * (1 - k) + 0.25));
  }

  tip(): { x: number; y: number } {
    const r = this.p.root.getBoundingClientRect();
    return { x: r.left + r.width * Math.min(1, this.at), y: r.top + r.height / 2 };
  }

  // The front breaks through the end of the bar.
  burst(colors: readonly string[]): void {
    if (hushed()) return;
    const r = this.p.root.getBoundingClientRect();
    const y = r.top + r.height / 2;
    emit({ shape: 'chip', n: 26, x: r.right, y, spread: r.height * 0.5, angle: -0.25, cone: 0.9, speed: [160, 620], life: [0.45, 0.95], size: [5, 11], colors, g: 1500, drag: 1.2 });
    emit({ shape: 'spark', n: 14, x: r.right, y, angle: 0, cone: 1.1, speed: [240, 760], life: [0.18, 0.4], size: [2, 3.4], colors: ['#fff', ...colors], drag: 4 });
  }
}

// ── XP on it ────────────────────────────────────────────────────────────────
export type BarRun = { level: number; from: number; to: number; up: boolean };
const fill = (total: number, lv: number): number => {
  if (lv >= MAX_LEVEL) return 1;
  const lo = totalXpForLevel(lv);
  return clamp01((total - lo) / Math.max(1, totalXpForLevel(lv + 1) - lo));
};
// Passes of the bar between two totals, one per level touched.
export function barRuns(from: number, to: number): BarRun[] {
  const a = levelForXp(from);
  const b = levelForXp(to);
  const out: BarRun[] = [];
  for (let lv = a; lv <= b; lv++) out.push({ level: lv, from: lv === a ? fill(from, lv) : 0, to: lv === b ? fill(to, lv) : 1, up: lv < b });
  return out;
}
