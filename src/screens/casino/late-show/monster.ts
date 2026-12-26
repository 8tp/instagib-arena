// Big Rust: a wet night. A searchlight throws the number that multiplies onto the clouds,
// and with every roll that wins the giant takes a step towards the screen.
import { amount, level } from '../../../juice/level';
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { TIMES_MOST } from '../../../game/casino/slots';
import { bigNumber, put, shine } from '../art';
import type { Scene, View } from '../scene';
import { GLASS } from './layout';
import { mix, vignette } from './western';

type G = CanvasRenderingContext2D;
const ROOF = 157;
const BASE = 300;
export const CLOUD = { x: 204, y: 68 } as const; // where the number stands
const GRIP = 236; // his hands left and right of the middle
// How large he is and where his neck is: a small figure between the houses at x1, over the
// roof with both hands at x10. Seen whole at every size, from the antennas to the teeth.
const sizeAt = (n: number): number => lerp(0.15, 0.6, clamp01(n / (TIMES_MOST - 1)) ** 0.9);
const TALL = 310; // from his neck to the tips of the antennas
const neckAt = (n: number): number => 6 + TALL * sizeAt(n);

export class Monster {
  readonly print = 'monster' as const;
  readonly shade = 0.44;
  readonly shadeColor = '#061030';
  times = 1;
  private n = 0; // steps he has taken, and the part of the one he takes
  private walk = { from: 0, to: 0, t: 9 };
  private foot = 1;
  private readonly thud = new Spring(0, 5, 0.3);
  private readonly jaw = new Spring(0, 3.4, 0.4);
  private readonly look = new Spring(0, 1.4, 0.8);
  private readonly grip = new Spring(1, 3.2, 0.5); // 1 = not there
  private readonly number = new Spring(0, 4.2, 0.36);
  private flash = 0;
  private t = 0;
  private bye = 0;
  private drops: [number, number, number][] = [];

  constructor(private readonly m: Scene) {
    this.drops = Array.from({ length: Math.round(150 * Math.max(0, amount())) }, () => [m.bits.rnd(-60, 1560), m.bits.rnd(-40, 860), m.bits.rnd(0.7, 1.25)]);
  }
  enter(): void { this.m.later(0.4, () => { this.m.cue('siren'); this.number.to = 1; }); this.m.later(0.9, () => { this.bolt(0.8); this.m.cue('thunder'); }); }
  left(): void { /* the night is as long as it is */ }
  more(): void { this.bolt(0.7); this.roar(0.7); }
  won(): void { this.jaw.kick(5); }
  roar(s: number): void { this.jaw.to = 1; this.m.cue('roar'); this.m.later(s, () => { this.jaw.to = 0; }); }
  // One step closer, and one more on the clouds.
  step(times: number): void {
    if (times === this.times) { this.roar(0.5); return; }
    this.walk = { from: this.n, to: times - 1, t: 0 };
    this.foot *= -1;
    this.m.later(STEP * 0.72, () => {
      this.times = times;
      this.number.x = 1.6; this.number.v = -4;
      this.thud.kick(26);
      const hard = 0.4 + 0.6 * (times / TIMES_MOST);
      this.m.shove(this.foot * 30 * hard, 150 * hard);
      this.m.cue('step', times - 2);
      this.bolt(0.35 + 0.4 * hard);
      this.onThud?.(hard);
      if (times === TIMES_MOST) { this.grip.to = 0; this.m.later(0.12, () => { this.m.cue('grip'); this.m.shove(0, 120); this.m.bits.burst({ n: 26, x: 720, y: ROOF + 10, spread: 330, speed: [60, 260], angle: Math.PI / 2, cone: 1.2, colors: ['#8fb0a8', '#5a7a78', '#c8d8c0'], size: [3, 9], life: [0.5, 1], g: 700 }); this.roar(0.9); }); }
    });
  }
  onThud: ((hard: number) => void) | null = null;
  private bolt(a: number): void { if (level() !== 'off') this.flash = Math.max(this.flash, a); }
  end(): void { this.bye = 0.001; this.jaw.to = 0.25; this.m.cue('rust-sigh'); }

  move(dt: number): void {
    this.t += dt;
    this.walk.t += dt;
    if (this.bye) this.bye += dt;
    this.n = lerp(this.walk.from, this.walk.to, ease.inOut(clamp01(this.walk.t / STEP)));
    this.thud.step(dt); this.jaw.step(dt); this.look.step(dt); this.grip.step(dt); this.number.step(dt);
    this.flash *= Math.exp(-7 * dt);
    this.look.to = Math.sin(this.t * 0.7) * 0.7;
    for (const d of this.drops) { d[1] += 1150 * d[2] * dt; d[0] -= 260 * d[2] * dt; if (d[1] > 860) { d[1] -= 900; d[0] = this.m.bits.rnd(-20, 1740); } }
  }

  behind(g: G, v: View): void {
    const f = this.flash;
    const s = g.createLinearGradient(0, Math.min(v.y, -40), 0, 210);
    s.addColorStop(0, mix('#0b1638', '#7fa4c8', f)); s.addColorStop(0.45, mix('#17466e', '#a8d0d8', f)); s.addColorStop(0.8, mix('#3a9a8a', '#d0f0d8', f)); s.addColorStop(1, mix('#a5dd9a', '#eafadc', f));
    g.fillStyle = s; g.fillRect(v.x, v.y, v.w, v.h);
    // Clouds, low and slow.
    for (let i = 0; i < 9; i++) {
      const w = v.w + 700;
      const x = v.x - 350 + ((((i * 311 + this.t * (9 + (i % 3) * 5)) % w) + w) % w);
      const y = -16 + ((i * 47) % 92);
      g.fillStyle = mix(i % 2 ? '#122a52' : '#1d4468', '#90b4cc', f * 0.8); g.globalAlpha = 0.6;
      g.beginPath(); for (const [dx, dy, r] of [[-120, 12, 34], [-62, -6, 50], [10, -14, 60], [84, 0, 46], [138, 14, 30]]) { g.moveTo(x + dx + r, y + dy); g.ellipse(x + dx, y + dy, r * 1.5, r * 0.8, 0, 0, 7); } g.fill();
      g.globalAlpha = 1;
    }
    const size = sizeAt(this.n);
    const neck = neckAt(this.n) + this.thud.x * 0.7 - Math.sin(clamp01(this.walk.t / STEP) * Math.PI) * 40 * size;
    // One light on the clouds, one that keeps finding him.
    beam(g, 60, 560, CLOUD.x, CLOUD.y, 118, 0.5);
    beam(g, 1392 + Math.sin(this.t * 0.5) * 20, 600, 720 + Math.sin(this.t * 0.9) * 260 * (1 - size), neck - 90 * size, 60 + 200 * size, 0.42);
    g.save(); g.translate(CLOUD.x, CLOUD.y); g.scale(1, 0.72);
    const c = g.createRadialGradient(0, 0, 20, 0, 0, 150); c.addColorStop(0, 'rgba(226,255,170,.92)'); c.addColorStop(0.72, 'rgba(190,240,140,.72)'); c.addColorStop(0.86, 'rgba(170,230,140,.18)'); c.addColorStop(1, 'rgba(170,230,140,0)');
    g.fillStyle = c; g.fillRect(-160, -160, 320, 320); g.restore();
    this.rust(g, 720, neck, size, f);
    put(g, 'city', 720, BASE - 4, { s: Math.max(1.32, v.w / 1400), dark: 0.25, color: '#0a1838' });
    const d = g.createLinearGradient(0, BASE - 8, 0, v.y + v.h); d.addColorStop(0, '#12183c'); d.addColorStop(1, '#070a20');
    g.fillStyle = d; g.fillRect(v.x, BASE - 6, v.w, v.y + v.h - BASE + 6);
    // The city's lights on the wet ground.
    for (let i = 0; i < 26; i++) { const x = v.x + ((i * 97.3) % v.w); g.fillStyle = `rgba(255,232,130,${0.08 + 0.05 * Math.sin(this.t * 3 + i)})`; g.fillRect(x, BASE + 6, 5 + (i % 3) * 3, 60 + ((i * 37) % 90)); }
  }

  private rust(g: G, x: number, neck: number, s: number, flash: number): void {
    // Far away the air is between him and us.
    const haze = { dark: (1 - this.n / (TIMES_MOST - 1)) * 0.3 * (1 - flash), color: '#0f3a52' };
    const lean = Math.sin(clamp01(this.walk.t / STEP) * Math.PI) * this.foot * 0.05 + Math.sin(this.t * 0.8) * 0.012;
    const wave = this.bye ? Math.sin(Math.min(this.bye, 1.6) * 9) * 0.3 : 0;
    g.save();
    g.translate(x + this.look.x * 10 * s, neck);
    g.rotate(lean);
    const up = 1 - clamp01(this.grip.x);
    for (const side of [-1, 1]) {
      const swing = Math.sin(this.t * 1.6 + side) * 0.05 + lean * side * 4;
      if (this.bye && side > 0 && this.n < 6) put(g, 'rust-arm', side * 352 * s, 60 * s, { s, rot: -2.65 + wave, ...haze });
      else if (up < 0.5) put(g, 'rust-arm', side * 352 * s, 60 * s, { s, rot: -side * 0.12 + swing, ...haze });
    }
    put(g, 'rust-body', 0, 0, { s, ...haze });
    const [hx, hy] = [this.look.x * 16 * s, -4 * s + Math.sin(this.t * 1.7) * 3 * s];
    g.translate(hx, hy); g.rotate(this.look.x * 0.05);
    put(g, 'rust-head', 0, 0, { s, ...haze });
    put(g, 'rust-jaw', 0, (14 + Math.max(0, this.jaw.x) * 46) * s, { s, ...haze });
    // At the end he winks.
    const shut = this.bye > 0.35 && this.bye < 0.62;
    const glow = 0.8 + 0.2 * Math.sin(this.t * 5) + Math.max(0, this.jaw.x) * 0.4;
    for (const e of [-1, 1]) if (shut && e > 0) { g.fillStyle = '#2f5552'; g.beginPath(); g.ellipse(68 * s, -132 * s, 48 * s, 46 * s, 0, 0, 7); g.fill(); g.fillStyle = '#16323a'; g.fillRect(26 * s, -126 * s, 84 * s, 8 * s); } else { shine(g, '#e8ff9a', e * 68 * s, -132 * s, Math.max(44, 200 * s), glow); shine(g, '#ffffe0', e * 68 * s, -132 * s, Math.max(17, 74 * s), glow); }
    g.restore();
  }

  film(g: G): void {
    // His eyes and the lightning reach the screen.
    if (this.flash > 0.02) { g.fillStyle = `rgba(200,240,255,${this.flash * 0.22})`; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); }
    const near = this.n / (TIMES_MOST - 1);
    if (near > 0.3) { g.globalCompositeOperation = 'lighter'; const v = g.createLinearGradient(0, GLASS.y, 0, GLASS.y + 220); v.addColorStop(0, `rgba(190,240,110,${0.2 * near})`); v.addColorStop(1, 'rgba(190,240,110,0)'); g.fillStyle = v; g.fillRect(GLASS.x, GLASS.y, GLASS.w, 220); g.globalCompositeOperation = 'source-over'; }
    vignette(g, '4,10,36', 0.5);
  }
  front(g: G): void {
    if (this.grip.x < 0.97) for (const s of [-1, 1]) put(g, 'rust-grip', 720 + s * GRIP, ROOF - 14 - this.grip.x * 150 + this.thud.x * 0.3, { s: 0.86, sx: s, rot: this.look.x * 0.012 });
    // The number, thrown onto the cloud.
    const k = this.number.x;
    if (k > 0.02) bigNumber(g, `x${this.times}`, CLOUD.x, CLOUD.y, 96 * k);
  }
  over(g: G): void {
    if (!this.drops.length) return;
    g.strokeStyle = 'rgba(190,225,255,.3)'; g.lineWidth = 1.5; g.beginPath();
    for (const [x, y, k] of this.drops) { g.moveTo(x, y); g.lineTo(x + 6 * k, y - 27 * k); }
    g.stroke();
    g.strokeStyle = 'rgba(210,238,255,.5)'; g.lineWidth = 1.4; g.beginPath();
    // Splashes on the roof and on the desk.
    this.drops.forEach(([x, y], i) => { if (i % 3) return; const q = ((y + 40) % 300) / 300; if (q > 0.35) return; const X = 210 + ((x * 3.1 + i * 61) % 1020 + 1020) % 1020; const Y = i % 2 ? ROOF : 701; const r = 3 + q * 26; g.moveTo(X + r, Y); g.ellipse(X, Y, r, r * 0.3, 0, 0, Math.PI, true); });
    g.stroke();
  }
}
export const STEP = 0.56;

function beam(g: G, x0: number, y0: number, x1: number, y1: number, r: number, a: number): void {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const l = Math.hypot(dx, dy);
  const [nx, ny] = [-dy / l, dx / l];
  const v = g.createLinearGradient(x0, y0, x1, y1);
  v.addColorStop(0, `rgba(230,255,180,${a})`); v.addColorStop(1, `rgba(200,250,160,${a * 0.32})`);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = v;
  for (const w of [1, 0.62]) { g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x0 + nx * 8, y0 + ny * 8); g.lineTo(x1 + nx * r * w, y1 + ny * r * w); g.lineTo(x1 - nx * r * w, y1 - ny * r * w); g.lineTo(x0 - nx * 8, y0 - ny * 8); g.fill(); }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
