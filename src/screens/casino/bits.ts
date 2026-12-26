// Things that fly about on a machine: popcorn, sparks, soil. A fixed pool in the machine's
// own units, drawn by the machine where it belongs in the picture.
import { amount } from '../../juice/level';
import { put, shine, type ArtName } from './art';

type Bit = { on: boolean; art: ArtName | null; color: string; x: number; y: number; vx: number; vy: number; g: number; drag: number; rot: number; spin: number; s: number; grow: number; age: number; life: number; floor: number; glow: number };
export type Burst = {
  n: number; x: number; y: number;
  spread?: number;
  speed: [number, number];
  angle?: number; // -PI/2 = up
  cone?: number;
  art?: readonly ArtName[];
  colors?: readonly string[];
  size: [number, number];
  grow?: number; // per second: towards you
  life: [number, number];
  g?: number;
  drag?: number;
  floor?: number; // where it bounces
  delay?: number;
  glow?: number;
};
const MAX = 420;

export class Bits {
  private readonly pool: Bit[] = [];
  live = 0;
  // Its own dice: what flies never touches the dice of the game.
  private r = 1234567;
  rnd = (a = 0, b = 1): number => {
    this.r = (this.r * 48271) % 2147483647;
    return a + ((this.r - 1) / 2147483646) * (b - a);
  };

  burst(b: Burst): void {
    const n = Math.round(b.n * amount());
    for (let i = 0; i < n; i++) {
      let p = this.pool.find((q) => !q.on);
      if (!p) {
        if (this.pool.length >= MAX) return;
        this.pool.push((p = { on: false } as Bit));
      }
      const a = (b.angle ?? 0) + this.rnd(-1, 1) * (b.cone ?? Math.PI);
      const v = this.rnd(...b.speed);
      Object.assign(p, {
        on: true, art: b.art ? b.art[Math.floor(this.rnd(0, b.art.length))] : null, color: b.colors ? b.colors[Math.floor(this.rnd(0, b.colors.length))] : '#ffffff',
        x: b.x + this.rnd(-1, 1) * (b.spread ?? 0), y: b.y + this.rnd(-1, 1) * (b.spread ?? 0) * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        g: b.g ?? 0, drag: b.drag ?? 0, rot: this.rnd(0, 6.3), spin: this.rnd(-9, 9), s: this.rnd(...b.size), grow: b.grow ? this.rnd(0, b.grow) : 0,
        age: -this.rnd(0, b.delay ?? 0), life: this.rnd(...b.life), floor: b.floor ?? 1e9, glow: b.glow ?? 0,
      });
    }
  }

  step(dt: number): void {
    this.live = 0;
    for (const p of this.pool) {
      if (!p.on) continue;
      this.live++;
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age > p.life || p.y > 1000) { p.on = false; continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      p.s *= 1 + p.grow * dt;
      if (p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.34; p.vx *= 0.6; p.spin *= 0.5; if (p.vy > -40) { p.vy = 0; p.g = 0; p.vx = 0; p.spin = 0; } }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    for (const p of this.pool) {
      if (!p.on || p.age < 0) continue;
      const a = Math.min(1, (p.life - p.age) / Math.min(0.3, p.life * 0.5));
      if (p.art) { put(g, p.art, p.x, p.y, { s: p.s, rot: p.rot, a }); continue; }
      if (p.glow) shine(g, p.color, p.x, p.y, p.s * p.glow, a * 0.8);
      g.globalAlpha = a;
      g.fillStyle = p.color;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.glow ? Math.atan2(p.vy, p.vx) : p.rot);
      const long = p.glow ? Math.min(4, 1 + Math.hypot(p.vx, p.vy) / 260) : 1;
      g.fillRect(-p.s * long / 2, -p.s / 2, p.s * long, p.s);
      g.restore();
      g.globalAlpha = 1;
    }
  }
}
