// Two painted posters on ropes: tonight's films. Painted once from what the films are made of.
import { canvasOf, put, roundRect, shine } from '../art';
import { kitFont } from '../../../juice/kit-font';
import { clamp01, ease, Spring } from '../../../juice/spring';
import { FILMS, type Film } from '../../../game/casino/slots';
import type { Bits } from '../bits';
import { GLASS } from './layout';

type G = CanvasRenderingContext2D;
export const POSTER = { w: 318, h: 432, y: 384, x: { western: 494, monster: 946 } } as const;
const { w: W, h: H } = POSTER;
const BAR = GLASS.y - 42; // over the screen: the ropes hang from it, below every word of the sign
export const FILM_NAMES: Record<Film, readonly [string, string]> = { western: ['THE LAST BOLT', 'Every Wild stays'], monster: ['BIG RUST', 'Every win adds x1'] };

// Big letters, each a little different in size, as if somebody had painted them.
function title(g: G, text: string, x: number, y: number, size: number, bow: number, fill: string, side: string, edge: string): void {
  g.font = `800 ${size}px ${kitFont('big')}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const wide = [...text].map((c) => g.measureText(c).width + size * 0.02);
  const all = wide.reduce((a, b) => a + b, 0);
  let at = x - all / 2;
  [...text].forEach((c, i) => {
    const m = at + wide[i] / 2;
    const k = (m - x) / (all / 2);
    g.save();
    g.translate(m, y + k * k * bow);
    g.rotate(k * bow * 0.006);
    g.scale(1, 1 + Math.abs(k) * 0.16 * Math.sign(bow));
    g.lineJoin = 'round';
    for (let d = 9; d > 0; d -= 1.5) { g.fillStyle = side; g.fillText(c, d * 0.5, d); }
    g.strokeStyle = edge; g.lineWidth = size * 0.045; g.strokeText(c, 0, 0);
    g.fillStyle = fill; g.fillText(c, 0, 0);
    g.restore();
    at += wide[i];
  });
}
function strip(g: G, text: string, bg: string, ink: string): void {
  g.fillStyle = bg; g.fillRect(0, H - 62, W, 62);
  g.font = `800 31px ${kitFont('text')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
  g.fillText(text, W / 2, H - 30);
}
const PAINT: Record<Film, (g: G) => void> = {
  western: (g) => {
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#d9562c'); s.addColorStop(0.42, '#f2973f'); s.addColorStop(0.72, '#ffd27a');
    g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,214,130,.3)';
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2 + 0.06; g.beginPath(); g.moveTo(W / 2, 236); g.arc(W / 2, 236, 460, a, a + Math.PI / 18); g.fill(); }
    g.fillStyle = '#ffe9b0'; g.beginPath(); g.arc(W / 2, 236, 104, 0, 7); g.fill();
    g.fillStyle = '#fff6da'; g.beginPath(); g.arc(W / 2, 236, 88, 0, 7); g.fill();
    put(g, 'mesas', 232, 334, { s: 0.52 });
    g.fillStyle = '#c4512c'; g.fillRect(0, 344, W, 90);
    g.fillStyle = 'rgba(80,20,20,.35)'; g.beginPath(); g.ellipse(W / 2 + 34, 364, 92, 9, 0, 0, 7); g.fill();
    put(g, 'rider-draw', W / 2 + 4, 254, { s: 1.24 });
    title(g, 'THE LAST', W / 2, 44, 50, 9, '#fff3d6', '#7a1f1c', '#5b1420');
    title(g, 'BOLT', W / 2, 108, 92, 10, '#ffcf3f', '#7a1f1c', '#5b1420');
    strip(g, FILM_NAMES.western[1], '#5b1420', '#ffe3a4');
  },
  monster: (g) => {
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#0d1838'); s.addColorStop(0.5, '#1c4f63'); s.addColorStop(0.85, '#7fc49a');
    g.fillStyle = s; g.fillRect(0, 0, W, H);
    for (const [x, a] of [[18, 0.2], [300, -0.22]]) { g.save(); g.translate(x, H - 40); g.rotate(a); const b = g.createLinearGradient(0, 0, 0, -430); b.addColorStop(0, 'rgba(220,255,160,.65)'); b.addColorStop(1, 'rgba(220,255,160,.05)'); g.fillStyle = b; g.beginPath(); g.moveTo(-9, 0); g.lineTo(9, 0); g.lineTo(56, -430); g.lineTo(-56, -430); g.fill(); g.restore(); }
    put(g, 'rust-body', W / 2, 226, { s: 0.36 });
    put(g, 'rust-head', W / 2, 238, { s: 0.6 });
    put(g, 'rust-jaw', W / 2, 254, { s: 0.6 });
    for (const [x, y, r] of [[W / 2 - 41, 159, 84], [W / 2 + 41, 159, 84]]) shine(g, '#e8ff9a', x, y, r, 0.7);
    put(g, 'city', 110, 372, { s: 0.62 });
    g.fillStyle = '#101533'; g.fillRect(0, 376, W, 60);
    title(g, 'BIG RUST', W / 2, 318, 78, -7, '#d8ff6a', '#0c3a3f', '#081a30');
    strip(g, FILM_NAMES.monster[1], '#081a30', '#d8ff8f');
    g.strokeStyle = 'rgba(200,235,255,.22)'; g.lineWidth = 1.3; g.beginPath();
    for (let i = 0; i < 90; i++) { const [x, y] = [(i * 73.7) % (W + 40), (i * 131.3) % (H - 70)]; g.moveTo(x, y); g.lineTo(x - 5, y + 19); }
    g.stroke();
  },
};
// Old paper: a pale edge, two folds, a little grain.
const paper = (f: Film) => (g: G): void => {
  g.fillStyle = '#f7ead0'; roundRect(g, 0, 0, W, H, 4); g.fill();
  g.save();
  g.translate(10, 10); g.scale((W - 20) / W, (H - 20) / H);
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  PAINT[f](g);
  g.restore();
  for (const y of [H / 3, (H * 2) / 3]) { const v = g.createLinearGradient(0, y - 5, 0, y + 5); v.addColorStop(0, 'rgba(40,14,30,0)'); v.addColorStop(0.48, 'rgba(40,14,30,.15)'); v.addColorStop(0.54, 'rgba(255,244,220,.3)'); v.addColorStop(1, 'rgba(255,244,220,0)'); g.fillStyle = v; g.fillRect(0, y - 5, W, 10); }
  let r = 7;
  for (let i = 0; i < 900; i++) { r = (r * 16807) % 2147483647; const x = (r % 1000) / 1000 * W; r = (r * 16807) % 2147483647; const y = (r % 1000) / 1000 * H; g.fillStyle = i % 2 ? 'rgba(255,244,220,.13)' : 'rgba(40,14,30,.13)'; g.fillRect(x, y, 1.2, 1.2); }
};

type Sheet = { y: Spring; swing: Spring; near: Spring; x: Spring; loose: number; vy: number; up: number };
export class Posters {
  private art: Partial<Record<Film, HTMLCanvasElement>> = {};
  private sheets: Record<Film, Sheet> | null = null;
  private at: Film | null = null; // under the mouse, or where the keys are
  private took: Film | null = null;
  private t = 0;

  paint(k: number): void { for (const f of FILMS) this.art[f] ??= canvasOf(W, H, k * 1.12, paper(f)); }
  get up(): boolean { return !!this.sheets; }
  drop(f: Film): void {
    this.sheets ??= { western: sheet('western'), monster: sheet('monster') };
    this.took = this.at = null;
    this.sheets[f].y.to = 0;
    this.sheets[f].swing.kick(f === 'western' ? 0.62 : -0.62);
  }
  look(f: Film | null): boolean {
    if (this.took || f === this.at || !this.sheets) return false;
    this.at = f;
    for (const o of FILMS) this.sheets[o].near.to = f === o ? 1 : f ? -0.5 : 0;
    if (f) this.sheets[f].swing.kick(f === 'western' ? 0.16 : -0.16);
    return !!f;
  }
  take(f: Film): void {
    if (!this.sheets) return;
    this.took = f;
    this.at = null;
    for (const o of FILMS) this.sheets[o].near.to = o === f ? 1.3 : 0;
    this.sheets[f].near.kick(-16);
    const other = this.sheets[f === 'western' ? 'monster' : 'western'];
    other.loose = 0.001; // its rope is let go
    other.vy = -120;
  }
  center(): void { if (this.took) this.sheets![this.took].x.to = 720; }
  away(): void { if (this.took) this.sheets![this.took].up = 0.001; }
  move(dt: number): void {
    this.t += dt;
    if (!this.sheets) return;
    for (const f of FILMS) {
      const s = this.sheets[f];
      s.y.step(dt); s.swing.step(dt); s.near.step(dt); s.x.step(dt);
      if (s.loose) { s.loose += dt; s.vy += 2600 * dt; s.y.x += s.vy * dt; s.y.to = s.y.x; s.swing.x += (f === 'western' ? -1.5 : 1.5) * dt; s.swing.to = s.swing.x; }
      if (s.up) s.up += dt;
    }
    if (this.took && this.sheets[this.took].up > 0.6) this.sheets = null;
  }
  draw(g: G): void {
    if (!this.sheets) return;
    for (const f of this.at === 'western' ? (['monster', 'western'] as const) : FILMS) {
      const s = this.sheets[f];
      const img = this.art[f]!;
      const k = 1 + s.near.x * 0.055;
      const rise = s.up ? ease.in(clamp01(s.up / 0.55)) * 760 : 0;
      const top = POSTER.y - H / 2 - 26;
      const hang = (): void => {
        g.translate(s.x.x, top);
        g.rotate(s.swing.x * 0.16 + Math.sin(this.t * 1.1 + (f === 'western' ? 0 : 2)) * 0.007);
        g.translate(0, s.y.x - rise - s.near.x * 5);
      };
      if (!s.loose) {
        g.save();
        g.beginPath(); g.rect(0, BAR, 1440, 810 - BAR); g.clip();
        hang();
        g.strokeStyle = '#caa27a'; g.lineWidth = 4; g.lineCap = 'round'; for (const x of [-W * 0.36, W * 0.36]) { g.beginPath(); g.moveTo(x, -900); g.lineTo(x, 34); g.stroke(); }
        g.restore();
      }
      g.save();
      hang();
      g.translate(0, 26 + H / 2);
      g.scale(k, k);
      g.fillStyle = 'rgba(14,4,26,.42)'; roundRect(g, -W / 2 + 5, -H / 2 + 12 + s.near.x * 5, W, H, 6); g.fill();
      if (this.at === f || this.took === f) { g.fillStyle = '#ffc71f'; roundRect(g, -W / 2 - 6, -H / 2 - 6, W + 12, H + 12, 9); g.fill(); }
      g.drawImage(img, -W / 2, -H / 2, W, H);
      const dim = Math.max(0, -s.near.x) * 0.7;
      if (dim > 0.01) { g.fillStyle = `rgba(20,6,34,${dim})`; g.fillRect(-W / 2, -H / 2, W, H); }
      // Light runs over the one that is looked at.
      const lit = clamp01(s.near.x);
      if (lit > 0.01) { const q = ((this.t * 0.55) % 1.6) * 1.5 - 0.7; const v = g.createLinearGradient(-W / 2 + q * W, -H / 2, -W / 2 + q * W + 110, -H / 2 + 60); v.addColorStop(0, 'rgba(255,250,230,0)'); v.addColorStop(0.5, `rgba(255,250,230,${0.26 * lit})`); v.addColorStop(1, 'rgba(255,250,230,0)'); g.fillStyle = v; g.fillRect(-W / 2, -H / 2, W, H); }
      for (const x of [-W * 0.36, W * 0.36]) { g.fillStyle = '#6d5262'; g.beginPath(); g.arc(x, -H / 2 + 9, 6, 0, 7); g.fill(); g.fillStyle = '#e9dcc8'; g.beginPath(); g.arc(x - 1, -H / 2 + 7.5, 4, 0, 7); g.fill(); }
      g.restore();
    }
  }
  dust(bits: Bits, x: number): void { bits.burst({ n: 10, x, y: 172, spread: 150, speed: [20, 90], angle: Math.PI / 2, cone: 1, colors: ['#ffe9c4', '#e9c9a0'], size: [2, 4], life: [0.4, 0.8], g: 160 }); }
}
const sheet = (f: Film): Sheet => ({ y: new Spring(-640, 2.5, 0.52), swing: new Spring(0, 1.15, 0.13), near: new Spring(0, 4.4, 0.5), x: new Spring(POSTER.x[f], 2.2, 0.72), loose: 0, vy: 0, up: 0 });
