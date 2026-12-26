// The popcorn cart: kettles over two heaps of corn, a tub under each reel. While the reels
// run it pops; what wins flies out of the tubs.
import { clamp01, Spring } from '../../../juice/spring';
import { amount, level } from '../../../juice/level';
import { names, put, shine } from '../art';
import type { Cell } from '../late-show/rolls';
import { CASES, CELL, cellX, HEAP, SHELF } from './layout';
import type { Roll } from './rolls';
import { mid, Trio } from './Trio';

type G = CanvasRenderingContext2D;
type Hop = { x: number; y: number; up: number; v: number; rot: number; spin: number; k: number };
const CORN = names('crumb-');
const TUB = SHELF - 40;

export class Popcorn extends Trio {
  private readonly tubs = [0, 1, 2].map(() => ({ y: new Spring(0, 5, 0.3), rot: new Spring(0, 3.4, 0.4) }));
  private readonly swing = CASES.map(() => new Spring(0, 1.7, 0.16));
  private readonly hops: Hop[][] = CASES.map((c, side) => Array.from({ length: 9 }, (_, i) => {
    const k = (i + 0.5) / 9;
    return { x: c.x + 14 + k * (c.w - 28), y: HEAP + 16 - Math.sin(k * Math.PI) * 22, up: 0, v: 0, rot: i * 1.7 + side, spin: 0, k: i % 3 };
  }));
  private hot = 0; // how much it pops, 0 … 1
  private next = 0;
  constructor() {
    super('popcorn', { ink: '#241630', red: '#d5331d', rim: '#fff3d6', dim: '#3a0f1c', glow: '#ffd696', back: '#2c0f1c', rays: ['#6d1524', '#a3271f', '#ffb45c'], big: 'POP POP POP', pot: 'THE WHOLE POT' }, [...CORN, 'popcorn', 'pop-kettle']);
  }
  protected starts(): void { this.hot = 1; this.swing.forEach((s, i) => s.kick(i ? -1.2 : 1.2)); this.tubs.forEach((t, i) => t.y.kick(-60 - i * 10)); }
  protected stops(i: number): void {
    this.tubs[i].y.kick(-190);
    this.tubs[i].rot.kick(i % 2 ? 1.1 : -1.1);
    this.corn(4, cellX(i) + CELL.w / 2, TUB - 30, [120, 330], 0.7);
  }
  protected stand(tier: Roll['tier']): void {
    this.hot = tier === 'big' ? 1 : tier === 'good' ? 0.7 : tier === 'small' ? 0.4 : 0;
    if (tier === 'none') this.tubs.forEach((t, i) => t.rot.kick(i % 2 ? 0.7 : -0.7));
    if (tier === 'big') { this.swing.forEach((s, i) => s.kick(i ? -3 : 3)); this.later(3.4, () => { this.hot = 0.25; }); }
  }
  protected pays(cells: readonly Cell[], i: number, tier: Roll['tier']): void {
    const n = tier === 'small' ? 5 : tier === 'good' ? 10 : 16;
    cells.forEach((c) => { const [x, y] = mid(c); this.corn(n, x, y + 20, [160, 520], 1.1); });
    const at = cells[0][0];
    this.tubs[at].y.kick(tier === 'small' ? -240 : -380);
    this.tubs[at].rot.kick(i % 2 ? 2 : -2);
  }
  protected counting(i: number): void { this.hot = 0.4 + i * 0.3; this.tubs[i].y.kick(-420); this.corn(8 + i * 5, cellX(i) + CELL.w / 2, TUB - 30, [250, 620], 0.6); }
  private corn(n: number, x: number, y: number, speed: [number, number], cone: number): void {
    this.bits.burst({ n, x, y, spread: 26, speed, angle: -Math.PI / 2, cone, art: CORN, size: [0.45, 0.95], life: [0.7, 1.3], g: 1150, drag: 0.3 });
  }
  party(k: number, x?: number, y?: number): void {
    if (x !== undefined) { this.corn(k * 80, x, y!, [180, 620], 1.4); return; }
    this.tubs.forEach((t, i) => { t.y.kick(k < 0.1 ? -170 : -460); this.bits.burst({ n: k < 0.1 ? 1 : 34 * k, x: cellX(i) + CELL.w / 2, y: TUB - 30, spread: 24, speed: [460, 1080], angle: -Math.PI / 2 + (i - 1) * 0.22, cone: 0.36, art: CORN, size: [0.6, 1.25], grow: 0.8, life: [1.3, 2.2], g: 1250, drag: 0.35, delay: k < 0.1 ? 0 : 0.7 }); });
  }

  protected live(dt: number): void {
    for (const t of this.tubs) { t.y.step(dt); t.rot.step(dt); if (t.y.x > 0) { t.y.x = 0; t.y.v *= -0.3; } }
    for (const s of this.swing) s.step(dt);
    if (amount() && this.hot > 0.02 && (this.next -= dt) <= 0) {
      this.next = 0.035 / this.hot;
      const h = this.hops[Math.floor(this.bits.rnd(0, 2))][Math.floor(this.bits.rnd(0, 9))];
      if (!h.up) { h.v = this.bits.rnd(230, 520) * (0.6 + this.hot * 0.4); h.spin = this.bits.rnd(-9, 9); }
    }
    for (const side of this.hops) for (const h of side) {
      if (!h.up && !h.v) continue;
      h.v -= 1250 * dt; h.up += h.v * dt; h.rot += h.spin * dt;
      if (h.up <= 0) h.up = h.v = 0;
    }
  }
  protected front(g: G): void {
    const dark = this.shade * 0.82;
    CASES.forEach((c, i) => {
      g.save();
      g.beginPath(); g.rect(c.x + 1, c.y + 1, c.w - 2, c.h - 2); g.clip();
      const warm = level() === 'off' ? 0.5 : 0.42 + this.hot * 0.2;
      shine(g, '#ffb45c', c.x + c.w / 2, c.y + 100, 190, warm);
      for (const h of this.hops[i]) put(g, CORN[h.k], h.x, h.y - h.up, { s: 0.95, rot: h.rot, dark, color: this.shadeColor });
      const a = this.swing[i].x * 0.16 + (this.hot && level() !== 'off' ? Math.sin(this.t * 31 + i) * 0.012 * this.hot : 0);
      g.save(); g.translate(c.x + c.w / 2, c.y + 26); g.rotate(a); put(g, 'pop-kettle', 0, 52, { s: 0.92, dark, color: this.shadeColor }); g.restore();
      // The pane.
      g.fillStyle = 'rgba(255,244,220,.1)';
      for (const [x, w] of [[18, 34], [66, 12]] as const) { g.beginPath(); g.moveTo(c.x + x + 60, c.y); g.lineTo(c.x + x + w + 60, c.y); g.lineTo(c.x + x + w - 60, c.y + c.h); g.lineTo(c.x + x - 60, c.y + c.h); g.fill(); }
      g.restore();
    });
    this.tubs.forEach((t, i) => {
      const x = cellX(i) + CELL.w / 2;
      const up = clamp01(-t.y.x / 60);
      g.fillStyle = `rgba(27,12,22,${0.42 - up * 0.2})`; g.beginPath(); g.ellipse(x, SHELF - 1, 28 - up * 8, 5, 0, 0, 7); g.fill();
      put(g, 'popcorn', x, TUB + t.y.x * 0.5, { s: 0.66, rot: t.rot.x * 0.12, dark, color: this.shadeColor });
    });
  }
}
