// The transformer: a needle, a tube, two insulators. The reels run and it hums; a win jumps
// from the insulators into what pays.
import { clamp01, lerp, Spring } from '../../../juice/spring';
import { level } from '../../../juice/level';
import { put, shine } from '../art';
import type { Cell } from '../late-show/rolls';
import { BALLS, CELL, cellX, DIAL, GLASS, seen, SHELF, SIGN, TUBE } from './layout';
import type { Roll } from './rolls';
import { mid, Trio } from './Trio';

type G = CanvasRenderingContext2D;
const COOL = ['#e9fbff', '#8fe4ff', '#5fb4ff'];
const KNOBS = BALLS.map((b) => seen(b.x, b.y, -20));
// Nothing jumps across a word: into the ends of the sign, and past the letter board.
const ENDS = [seen(SIGN.x, SIGN.y + 22, 70), seen(SIGN.x + SIGN.w, SIGN.y + 22, 70)];
const CORNERS = [[GLASS.x - 14, GLASS.y - 12], [GLASS.x + GLASS.w + 14, GLASS.y - 12]] as const;
const TOP = { none: 0.03, back: 0.24, small: 0.46, good: 0.7, big: 0.985 } as const; // where the needle goes
const [DX, DY] = seen(DIAL.x, DIAL.y, 18);

export class Overcharge extends Trio {
  private readonly needle = new Spring(0.03, 2.3, 0.36);
  private readonly lamps = [0, 0, 0].map(() => ({ on: 0, to: 0 }));
  private power = 0.12; // in the tube
  private powerTo = 0.12;
  private arc = 0; // between the insulators
  private arcTo = 0;
  private idle = 2.5;
  private zaps: { side: 0 | 1; to: readonly [number, number] | null; t: number; life: number }[] = []; // null: into the sign
  private seed = 1;
  private reseed = 0;
  private runs = false;
  constructor() {
    super('overcharge', { ink: '#1d2358', red: '#2f49d8', rim: '#c9f3ff', dim: '#0e1136', glow: '#9fdcff', back: '#14183f', rays: ['#232a86', '#3a48c8', '#7fd4ff'], big: 'FULL POWER', pot: 'OFF THE DIAL' }, ['amp-dome']);
  }
  protected starts(): void { this.runs = true; this.arcTo = 0.35; this.powerTo = 0.55; this.needle.to = 0.34; this.lamps.forEach((l) => { l.to = 0; }); }
  protected stops(i: number): void {
    this.lamps[i].on = 1.3; this.lamps[i].to = 0.5;
    this.needle.kick(0.9);
    this.sparks(8, cellX(i) + CELL.w / 2, SHELF - 24, 0.9);
  }
  protected stand(tier: Roll['tier']): void {
    this.runs = false;
    this.needle.to = TOP[tier];
    this.arcTo = tier === 'big' ? 1 : tier === 'good' ? 0.8 : tier === 'small' ? 0.5 : 0;
    this.powerTo = tier === 'big' ? 1 : tier === 'good' ? 0.8 : tier === 'small' ? 0.6 : 0.12;
    if (tier === 'none') this.lamps.forEach((l) => { l.to = 0; });
    else if (tier !== 'back') { this.lamps.forEach((l) => { l.to = 1; }); if (tier !== 'big') this.later(1.6, () => { this.arcTo = 0; this.powerTo = 0.3; this.needle.to = 0.12; }); }
  }
  protected pays(cells: readonly Cell[], i: number, tier: Roll['tier']): void {
    for (const c of cells) {
      const to = mid(c);
      this.zap(c[0] === 0 ? 0 : c[0] === 2 ? 1 : i % 2 ? 1 : 0, to, tier === 'small' ? 0.26 : 0.42);
      if (tier === 'big') this.zap(c[0] === 0 ? 1 : 0, to, 0.42);
      this.sparks(tier === 'small' ? 9 : 20, ...to, Math.PI);
    }
  }
  protected counting(i: number): void { this.needle.to = 0.36 + i * 0.3; this.lamps[i].on = 1.4; this.lamps[i].to = 1; this.powerTo = 0.4 + i * 0.3; this.arcTo = 0.3 + i * 0.3; this.sparks(12, cellX(i) + CELL.w / 2, SHELF - 24, 0.9); }
  party(k: number, x?: number, y?: number): void {
    if (x !== undefined) { this.zap(x < 720 ? 0 : 1, [x, y! - 60], 0.2); this.sparks(k * 90, x, y!, Math.PI); return; }
    this.needle.kick(k < 0.1 ? 0.5 : 1.6);
    if (k < 0.1) return;
    KNOBS.forEach(([bx, by], i) => { this.sparks(46 * k, bx, by, Math.PI, 620); this.zap(i ? 1 : 0, [720 + (i ? 330 : -330), 480], 0.4); });
    this.bits.burst({ n: 70 * k, x: 720, y: 440, spread: 300, speed: [260, 900], angle: -Math.PI / 2, cone: 1.2, colors: ['#ffc71f', '#fff3cf', '#8fe4ff'], size: [3, 7], life: [0.8, 1.7], g: 900, drag: 0.6, glow: 3 });
  }
  private zap(side: 0 | 1, to: readonly [number, number] | null, life: number): void { if (level() !== 'off') this.zaps.push({ side, to, t: 0, life }); }
  private sparks(n: number, x: number, y: number, cone: number, top = 330): void {
    this.bits.burst({ n, x, y, spread: 12, speed: [90, top], angle: -Math.PI / 2, cone, colors: COOL, size: [2.2, 4.6], life: [0.25, 0.65], g: 420, drag: 1.6, glow: 4 });
  }

  protected live(dt: number): void {
    // While they run the needle trembles; it says how much came only when they stand.
    if (this.runs && level() !== 'off') this.needle.v += Math.sin(this.t * 47) * 26 * dt;
    this.needle.step(dt);
    if (this.needle.x > 1.02) { this.needle.x = 1.02; this.needle.v *= -0.5; }
    if (this.needle.x < 0) { this.needle.x = 0; this.needle.v *= -0.4; }
    this.power = lerp(this.power, this.powerTo, 1 - Math.exp(-7 * dt));
    this.arc = lerp(this.arc, this.arcTo, 1 - Math.exp(-9 * dt));
    for (const l of this.lamps) l.on = lerp(l.on, l.to, 1 - Math.exp(-5 * dt));
    for (const z of this.zaps) z.t += dt;
    this.zaps = this.zaps.filter((z) => z.t < z.life);
    // A bolt looks new about eighteen times a second, however fast the pictures come.
    if ((this.reseed -= dt) <= 0) { this.reseed = 0.055; this.seed = (this.seed * 48271) % 2147483647; }
    if (!this.runs && !this.arcTo && (this.idle -= dt) <= 0) { this.idle = this.bits.rnd(2.4, 5.5); this.zap(0, null, 0.24); this.zap(1, null, 0.24); }
  }
  // A jagged line of light. `n`: which of its shapes.
  private bolt(g: G, a: readonly [number, number], b: readonly [number, number], k: number, n: number, rough = 1): void {
    if (k < 0.02) return;
    let r = (this.seed + n * 7919) % 2147483647;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy) || 1;
    const steps = Math.max(4, Math.round(len / 30));
    g.beginPath(); g.moveTo(...(a as [number, number]));
    for (let i = 1; i < steps; i++) { const q = i / steps, o = rnd() * 17 * rough * Math.sin(q * Math.PI) ** 0.5; g.lineTo(a[0] + dx * q - (dy / len) * o, a[1] + dy * q + (dx / len) * o); }
    g.lineTo(...(b as [number, number]));
    g.lineJoin = g.lineCap = 'round';
    const op = g.globalCompositeOperation;
    g.globalCompositeOperation = 'lighter';
    for (const [w, c, al] of [[15, '#3a6cff', 0.3], [7, '#6fd0ff', 0.55], [2.6, '#f2fdff', 1]] as const) { g.globalAlpha = Math.min(1, k) * al; g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
    g.globalAlpha = 1;
    g.globalCompositeOperation = op;
  }
  protected front(g: G): void {
    // The tube.
    const { x, y, w, h } = TUBE;
    g.save();
    g.beginPath(); g.rect(x - w / 2, y - h / 2 + 2, w, h - 4); g.clip();
    shine(g, '#4f7dff', x, y, 170, this.power * 0.8);
    for (let i = 0; i < (this.power > 0.5 ? 3 : 1); i++) this.bolt(g, [x, y - h / 2 + 26], [x, y + h / 2 - 26], this.power * (i ? 0.7 : 1), 20 + i, 1.1);
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x - w / 2 + 10, y - h / 2, 8, h); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + w / 2 - 18, y - h / 2, 5, h);
    g.restore();
    // The dial.
    const a = Math.PI * (0.83 + clamp01(this.needle.x) * 1.34);
    if (this.needle.x > 0.76) shine(g, '#ff5a34', DX + 34, DY - 20, 86, (this.needle.x - 0.76) * 2.6);
    for (const [o, c] of [[2.5, 'rgba(36,22,48,.25)'], [0, '#c9331b']] as const) {
      g.save(); g.translate(DX + o, DY + o); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(-16, -4.5); g.lineTo(DIAL.r - 16, -1.2); g.lineTo(DIAL.r - 16, 1.2); g.lineTo(-16, 4.5); g.fill(); g.restore();
    }
    g.fillStyle = '#241630'; g.beginPath(); g.arc(DX, DY, 10, 0, 7); g.fill();
    g.fillStyle = '#e6dcea'; g.beginPath(); g.arc(DX - 1.5, DY - 1.5, 5, 0, 7); g.fill();
    // The lamps.
    this.lamps.forEach((l, i) => {
      const [lx, ly] = seen(cellX(i) + CELL.w / 2, SHELF - 32, 26);
      put(g, 'amp-dome', lx, ly);
      shine(g, '#5fc4ff', lx, ly - 4, 62, l.on * 0.9); shine(g, '#f2fdff', lx, ly - 4, 24, l.on);
    });
  }
  protected over(g: G): void {
    if (level() !== 'off') {
      for (const s of [0, 1] as const) {
        this.bolt(g, KNOBS[s], ENDS[s], this.arc, 1 + s, 1.2);
        if (this.arc > 0.6) this.bolt(g, KNOBS[s], ENDS[s], this.arc * 0.7, 3 + s, 1.8);
      }
      this.zaps.forEach(({ side, to, t, life }, i) => {
        const k = 1 - (t / life) ** 2;
        if (!to) return this.bolt(g, KNOBS[side], ENDS[side], k, 40 + i);
        this.bolt(g, KNOBS[side], CORNERS[side], k, 40 + i, 0.8);
        this.bolt(g, CORNERS[side], to, k, 60 + i);
      });
    }
    for (const [x, y] of KNOBS) shine(g, '#8fdcff', x, y, 46, 0.18 + this.arc * 0.6 + (this.zaps.length ? 0.3 : 0));
  }
}
