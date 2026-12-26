// Fireworks over a machine, for the one time somebody takes the jackpot.
import type { Bits } from './bits';
import { shine } from './art';

const COLORS = [['#ffc71f', '#fff1c4'], ['#ff5a34', '#ffb08a'], ['#4fd0c4', '#d7fff6'], ['#c58bff', '#f3e2ff'], ['#ff8fc0', '#ffe1ee']] as const;
type Rocket = { x: number; y: number; tx: number; ty: number; t: number; c: number };

export class Fireworks {
  private up: Rocket[] = [];
  private flash: { x: number; y: number; c: string; t: number }[] = [];
  private n = 0;

  fire(x: number, y: number, bits: Bits): void {
    this.up.push({ x: x + bits.rnd(-60, 60), y: 640, tx: x, ty: y, t: 0, c: this.n++ % COLORS.length });
  }
  step(dt: number, bits: Bits, cue: (name: string) => void): void {
    this.up = this.up.filter((r) => {
      r.t += dt / 0.5;
      if (r.t < 1) return true;
      const colors = COLORS[r.c];
      cue('firework');
      this.flash.push({ x: r.tx, y: r.ty, c: colors[0], t: 0 });
      for (const [n, v] of [[34, 330], [20, 190]]) bits.burst({ n, x: r.tx, y: r.ty, speed: [v * 0.86, v], colors, size: [3, 5.5], life: [0.8, 1.35], g: 150, drag: 1.7, glow: 5 });
      return false;
    });
    this.flash = this.flash.filter((f) => (f.t += dt) < 0.4);
  }
  draw(g: CanvasRenderingContext2D): void {
    for (const f of this.flash) shine(g, f.c, f.x, f.y, 260, 0.6 * (1 - f.t / 0.4));
    for (const r of this.up) {
      const k = 1 - (1 - r.t) ** 2;
      const at = (q: number) => [r.x + (r.tx - r.x) * q, r.y + (r.ty - r.y) * q] as const;
      const [[x, y], [a, b]] = [at(k), at(Math.max(0, k - 0.12))];
      g.strokeStyle = 'rgba(255,226,170,.8)'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke();
      shine(g, '#ffd48a', x, y, 18, 1);
    }
  }
}
