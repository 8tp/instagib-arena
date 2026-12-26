// The curtain in front of the screen: two halves that gather in folds at the sides, and
// the lamps of the cars on it.
import { art, put, shine } from '../art';
import { clamp01, ease, lerp } from '../../../juice/spring';
import { CARS, GLASS } from './layout';

type G = CanvasRenderingContext2D;
const SLICES = 30;

export class Curtain {
  private at = 0; // 0 = away, 1 = closed
  private from = 0;
  private to = 0;
  private t = 9;
  private dur = 1;
  private v = 0;
  private sway = 0;
  readonly lamps = [0, 0, 0, 0, 0];

  draws(to: 0 | 1, dur: number): void { [this.from, this.to, this.t, this.dur] = [this.at, to, 0, dur]; }
  get there(): boolean { return this.at > 0.004; }
  move(dt: number): void {
    this.t += dt;
    const was = this.at;
    this.at = lerp(this.from, this.to, ease.inOut(clamp01(this.t / this.dur)));
    this.v = lerp(this.v, dt > 0 ? (this.at - was) / dt : 0, 1 - Math.exp(-9 * dt));
    this.sway += dt * (1.1 + Math.abs(this.v) * 5);
  }
  draw(g: G): void {
    if (!this.there) return;
    const { img } = art('curtain');
    const [top, h] = [GLASS.y - 10, GLASS.h + 12];
    const w = this.at * (GLASS.w / 2 + 9);
    for (const side of [-1, 1]) {
      const edge = side < 0 ? GLASS.x - 4 : GLASS.x + GLASS.w + 4;
      let a = 0;
      for (let i = 0; i < SLICES; i++) {
        const f = (i + 1) / SLICES;
        // The cloth follows the hand that pulls it: the inner edge first.
        const b = w * (f + Math.sin(f * 15 - this.sway * 5) * 0.012 - this.v * (1 - f) * f * 0.09);
        const lift = Math.sin(this.sway * 1.7 + f * 8) * 1.4 + Math.abs(this.v) * f * 5;
        const sw = img.naturalWidth / SLICES;
        const [x, dw] = [side < 0 ? edge + a : edge - b, Math.max(0.5, b - a) + 0.7];
        g.drawImage(img, side < 0 ? i * sw : img.naturalWidth - (i + 1) * sw, 0, sw, img.naturalHeight, x, top - lift, dw, h);
        a = b;
      }
      // Its inner edge throws a shadow on what is behind.
      if (this.at < 0.99) {
        const x = edge - side * w;
        const s = g.createLinearGradient(x, 0, x - side * 46, 0);
        s.addColorStop(0, 'rgba(16,4,24,.55)'); s.addColorStop(1, 'rgba(16,4,24,0)');
        g.fillStyle = s; g.fillRect(side < 0 ? x : x - 46, GLASS.y, 46, GLASS.h);
      }
    }
    // Dark at the top, and wherever no lamp reaches.
    const lit = Math.max(...this.lamps);
    const d = g.createLinearGradient(0, GLASS.y, 0, GLASS.y + GLASS.h);
    d.addColorStop(0, `rgba(24,4,34,${0.62 * this.at})`); d.addColorStop(0.45, `rgba(24,4,34,${0.34 * this.at})`); d.addColorStop(1, `rgba(24,4,34,${(0.5 - lit * 0.36) * this.at})`);
    g.fillStyle = d; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    this.lamps.forEach((on, i) => {
      if (on < 0.01) return;
      for (const s of [-1, 1]) { shine(g, '#ffd48a', CARS[i].x + s * 38, GLASS.y + GLASS.h - 74, 168, on * 0.34 * this.at); shine(g, '#fff0c8', CARS[i].x + s * 38, GLASS.y + GLASS.h - 62, 84, on * 0.4 * this.at); }
    });
    put(g, 'valance', 724, GLASS.y - 5 - (1 - ease.out(clamp01(this.at * 1.6))) * 70, { s: 0.965 });
  }
}
