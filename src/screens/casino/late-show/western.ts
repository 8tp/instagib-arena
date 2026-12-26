// The Last Bolt: an old brown film. The sun goes down with the rolls that are left, the
// Sheriff keeps watch on the roof, and every Wild is nailed on with a star.
import { level } from '../../../juice/level';
import { clamp01, lerp, Spring } from '../../../juice/spring';
import { put, shine, type ArtName } from '../art';
import type { Scene, View } from '../scene';
import { GLASS } from './layout';

type G = CanvasRenderingContext2D;
const ROOF = 157;
const BASE = 316; // where the far hills stand

export class Western {
  readonly print = 'western' as const;
  readonly shade = 0.3;
  readonly shadeColor = '#4a1a10';
  private readonly sun = new Spring(0, 0.8, 0.7); // 0 = high, 1 = down
  private readonly blaze = new Spring(0, 2.4, 0.4);
  private pose: { is: ArtName; left: number } = { is: 'rider-stand', left: 0 };
  private readonly rider = new Spring(1, 2.6, 0.5); // 1 = below the edge of the roof
  private weed: { x: number; y: number; v: number; rot: number } | null = null;
  private weedIn = 3.4;
  private t = 0;
  private spots: [number, number, number, number][] = [];
  private spotT = 0;

  constructor(private readonly m: Scene) {}
  enter(): void { this.m.later(0.5, () => { this.rider.to = 0; this.m.cue('spurs'); }); }
  left(n: number, of: number): void { this.sun.to = 1 - n / Math.max(1, of); }
  more(): void { this.blaze.kick(9); }
  nailed(): void { this.pose = { is: 'rider-draw', left: 0.7 }; this.rider.kick(-1.2); }
  won(): void { this.blaze.kick(4); }
  end(): void { this.pose = { is: 'rider-tip', left: 9 }; this.rider.kick(-1.6); this.sun.to = 1.12; this.m.cue('hat-tip'); }

  move(dt: number): void {
    this.t += dt;
    this.sun.step(dt); this.blaze.step(dt); this.rider.step(dt);
    if (this.pose.left > 0 && (this.pose.left -= dt) <= 0) this.pose = { is: 'rider-stand', left: 0 };
    if ((this.weedIn -= dt) < 0 && !this.weed && level() !== 'off') { this.weed = { x: -80, y: 0, v: 0, rot: 0 }; this.weedIn = 7; }
    if (this.weed) {
      const w = this.weed;
      w.x += 330 * dt; w.rot += 6.2 * dt; w.v += 900 * dt; w.y += w.v * dt;
      if (w.y > 0) { w.y = 0; w.v = -this.m.bits.rnd(150, 300); this.m.bits.burst({ n: 3, x: w.x, y: 668, spread: 12, speed: [20, 70], angle: -Math.PI / 2, cone: 1, colors: ['#e8b878', '#c98a50'], size: [3, 7], life: [0.3, 0.6], g: 60 }); }
      if (w.x > 1540) this.weed = null;
    }
    if ((this.spotT -= dt) < 0) { this.spotT = 0.11; const r = this.m.bits.rnd; this.spots = Array.from({ length: 5 }, () => [r(GLASS.x, GLASS.x + GLASS.w), r(GLASS.y, GLASS.y + GLASS.h), r(0.6, 2.6), r(0, 6)]); }
  }

  behind(g: G, v: View): void {
    const low = clamp01(this.sun.x);
    const s = g.createLinearGradient(0, Math.min(v.y, -30), 0, 220);
    // From a pale hot noon to the last red.
    s.addColorStop(0, mix('#c8763a', '#5a2140', low)); s.addColorStop(0.55, mix('#eaa85a', '#c4472f', low)); s.addColorStop(1, mix('#ffe9b4', '#ffb45a', low));
    g.fillStyle = s; g.fillRect(v.x, v.y, v.w, BASE - v.y + 2);
    const [x, y] = [720, lerp(66, 206, this.sun.x)];
    const r = 118 + this.blaze.x * 5;
    g.save(); g.translate(x, y); g.rotate(this.t * 0.03); g.fillStyle = 'rgba(255,226,150,.16)';
    for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(-34, 0); g.lineTo(34, 0); g.lineTo(150, -1300); g.lineTo(-150, -1300); g.fill(); }
    g.restore();
    shine(g, '#ffb45a', x, y, r * 4.4, 0.6);
    g.fillStyle = mix('#ffe9ae', '#ffb24e', low); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = mix('#fff8dc', '#ffd27a', low); g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.fill();
    // Thin clouds drift across it.
    g.fillStyle = mix('#ffe7b8', '#d8583a', low);
    for (const [cx, cy, cw, sp] of [[300, 40, 230, 5], [900, 74, 300, 8], [1230, 28, 190, 4], [60, 104, 210, 7]]) {
      const X = v.x + ((((cx + this.t * sp - v.x) % (v.w + 400)) + v.w + 400) % (v.w + 400)) - 200;
      g.globalAlpha = 0.55; g.beginPath(); g.roundRect(X - cw / 2, cy, cw, 9, 5); g.roundRect(X - cw * 0.3, cy - 8, cw * 0.5, 9, 5); g.fill();
    }
    g.globalAlpha = 1;
    const d = g.createLinearGradient(0, BASE - 10, 0, v.y + v.h);
    d.addColorStop(0, mix('#d9793c', '#a8402c', low)); d.addColorStop(1, mix('#8a3f26', '#4a1a22', low));
    g.fillStyle = d; g.fillRect(v.x, BASE - 10, v.w, v.y + v.h - BASE + 10);
    put(g, 'mesas', 720, BASE - 18, { s: Math.max(1.36, v.w / 1400), dark: 0.08 + low * 0.34, color: '#5a1a30' });
    // Dust over the plain.
    for (let i = 0; i < 4; i++) shine(g, '#e89a58', 720 + Math.sin(this.t * 0.13 + i * 2.1) * 760, BASE + 40 + i * 70, 420, 0.2);
  }

  // Over the reels: an old copy, played too often.
  film(g: G): void {
    if (level() === 'off') return;
    g.fillStyle = `rgba(255,232,180,${0.035 + 0.03 * Math.sin(this.t * 41) * Math.sin(this.t * 23)})`; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    this.spots.forEach(([x, y, r, a], i) => {
      if (i < 2) { g.strokeStyle = i ? 'rgba(255,244,214,.22)' : 'rgba(50,20,10,.2)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, GLASS.y); g.lineTo(x + a, GLASS.y + GLASS.h); g.stroke(); return; }
      g.fillStyle = 'rgba(40,16,8,.5)'; g.beginPath(); g.ellipse(x, y, r * 1.6, r, a, 0, 7); g.fill();
    });
    vignette(g, '52,20,8', 0.5);
  }
  front(g: G): void {
    if (this.rider.x < 0.98) {
      g.save(); g.beginPath(); g.rect(0, -300, 1440, 300 + ROOF); g.clip();
      put(g, this.pose.is, 322, ROOF - 77 + this.rider.x * 170, { s: 0.83, rot: Math.sin(this.t * 1.3) * 0.008 });
      g.restore();
    }
  }
  over(g: G): void {
    if (this.weed) { g.fillStyle = 'rgba(40,14,20,.3)'; g.beginPath(); g.ellipse(this.weed.x, 700, 34 + this.weed.y * 0.1, 5, 0, 0, 7); g.fill(); put(g, 'tumbleweed', this.weed.x, 668 + this.weed.y, { s: 0.68, rot: this.weed.rot }); }
  }
}

const hex = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function mix(a: string, b: string, k: number): string {
  const [p, q] = [hex(a), hex(b)];
  return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], clamp01(k)))).join()})`;
}
export function vignette(g: G, rgb: string, a: number): void {
  const [x, y] = [GLASS.x + GLASS.w / 2, GLASS.y + GLASS.h / 2];
  g.save();
  g.translate(x, y); g.scale(1, GLASS.h / GLASS.w);
  const r = g.createRadialGradient(0, 0, GLASS.w * 0.34, 0, 0, GLASS.w * 0.68);
  r.addColorStop(0, `rgba(${rgb},0)`); r.addColorStop(1, `rgba(${rgb},${a})`);
  g.fillStyle = r; g.fillRect(-GLASS.w / 2, -GLASS.w / 2, GLASS.w, GLASS.w);
  g.restore();
}
