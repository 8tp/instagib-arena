// Mines: a lawn with things buried in it. Lift a piece of turf: a battery or a gear pays, a
// sleeping mine wakes up. Where they lie is decided before the first dig.
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { art, bigNumber, loadArt, names, put, shine, type ArtName } from '../art';
import { Scene } from '../scene';
import { N, PEEK, SIGN, TILE, tileX, tileY } from './layout';

type Piece = { open: boolean; mine: boolean; t: number; s: Spring; what: ArtName; shown: boolean };
const POP = 0.3;
const times = (v: number) => `x${v >= 1000 ? Math.floor(v).toLocaleString('en-US') : v.toFixed(2)}`;

export class Lawn extends Scene {
  private pieces: Piece[] = [];
  private now = 1;
  private next = 1;
  private first = 1;
  private bet = 50;
  private over = false; // the mine went off: nothing left to take
  hover = -1;
  private readonly lift = Array.from({ length: N * N }, () => new Spring(0, 6, 0.5));
  private readonly sign = new Spring(0, 4.4, 0.3);
  private readonly peek = new Spring(0, 3, 0.34);
  private readonly look = new Spring(0, 2.6, 0.7);
  private boom: { x: number; y: number; t: number } | null = null;
  private taken: { t: number; to: number; now: number; big: boolean; s: Spring } | null = null;
  onPay: ((v: number) => void) | null = null;

  async load(): Promise<void> {
    await Promise.all([loadArt([...names('turf-'), 'pit', 'battery', 'gear', ...names('mine-'), ...names('clod-'), 'you-peek', 'lawn', ...names('num-')] as ArtName[]), kitFontReady('text', 'NEXT x2.33')]);
  }
  begin(bet: number, next: number): void {
    this.bet = bet;
    this.now = 1;
    this.next = this.first = next;
    this.boom = null;
    this.over = false;
    this.taken = null;
    this.pieces = Array.from({ length: N * N }, (_, i) => ({ open: false, mine: false, t: 0, s: new Spring(0, 4.2, 0.34), what: (i * 7) % 3 ? 'battery' as ArtName : 'gear' as ArtName, shown: false }));
  }
  private chunks(x: number, y: number, n: number): void {
    this.bits.burst({ n, x, y: y - 10, spread: 22, speed: [160, 430], angle: -Math.PI / 2, cone: 0.95, art: ['clod-0', 'clod-1'] as ArtName[], size: [0.5, 1.05], life: [0.5, 0.9], g: 1350, floor: y + 34 });
  }
  // Straight to how it stood, for a round that was open already.
  lay(open: readonly number[], now: number, next: number): void {
    for (const i of open) { Object.assign(this.pieces[i], { open: true, t: 9 }); this.pieces[i].s.snap(1); }
    if (open.length) this.now = now;
    this.next = next;
  }
  // Where they lay all the time, still asleep.
  private asleep(where: readonly number[], from = 0): void {
    where.forEach((j, k) => this.later(from + k * 0.07, () => { const q = this.pieces[j]; Object.assign(q, { open: true, mine: true, shown: true, t: 0 }); q.s.to = 1; this.cue('pop', k); }));
  }
  dig(i: number, now: number, next: number): void {
    const p = this.pieces[i];
    p.open = true;
    p.t = 0;
    p.s.to = 1;
    p.s.v = 4;
    this.cue('dig');
    this.later(0.09, () => { this.chunks(tileX(i), tileY(i), 9); this.shove(0, 22); });
    this.later(0.17, () => {
      this.now = now;
      this.next = next;
      this.sign.kick(9);
      this.peek.kick(-90);
      this.look.to = (tileX(i) - PEEK.x) / 500;
      this.cue('found', this.pieces.filter((q) => q.open).length);
      this.bits.burst({ n: 10, x: tileX(i), y: tileY(i) - 14, speed: [90, 260], colors: ['#fff1c4', '#ffc71f'], size: [2, 4.6], life: [0.25, 0.6], drag: 3, glow: 4 });
    });
  }
  bang(i: number, others: readonly number[]): void {
    const p = this.pieces[i];
    Object.assign(p, { open: true, mine: true, t: 0 });
    p.s.to = 1;
    p.s.v = 4;
    this.cue('dig');
    this.later(0.1, () => { this.chunks(tileX(i), tileY(i), 9); this.cue('eye'); });
    // It looks at you for a moment, and then.
    this.later(0.52, () => {
      const [x, y] = [tileX(i), tileY(i) - 12];
      this.hold(0.06);
      this.boom = { x, y, t: 0 };
      this.over = true;
      this.next = this.first;
      this.sign.kick(16);
      this.cue('boom');
      this.shove(60, 170);
      this.punch(24);
      this.chunks(x, y, 34);
      this.bits.burst({ n: 34, x, y, spread: 20, speed: [120, 560], colors: ['#fff1c4', '#ffc71f', '#ff7a3c', '#e5402c'], size: [4, 11], life: [0.25, 0.7], drag: 2.6, glow: 3.2 });
      this.bits.burst({ n: 16, x, y, spread: 26, speed: [30, 150], angle: -Math.PI / 2, cone: 1.5, colors: ['#6a5470', '#4c3a56', '#87708b'], size: [16, 34], life: [0.7, 1.4], g: -90, drag: 1.4 });
      this.lift.forEach((s, j) => { const d = Math.hypot(tileX(j) - x, tileY(j) - y); s.kick(1500 / (d + 60)); });
      this.peek.to = 60;
    });
    this.asleep(others, 0.8);
    this.later(1.25, () => { this.peek.to = 0; });
  }
  take(got: number, laid: readonly number[] = [], step = 1): void {
    this.asleep(laid, 0.35);
    this.next = 0;
    this.taken = { t: 0, to: got, now: 0, big: step > 2, s: new Spring(0, 4, 0.4) };
    this.taken.s.to = 1;
    this.peek.kick(-260);
    this.punch(14);
    if (step) this.cue('win', step);
  }

  protected move(dt: number): void {
    this.lift.forEach((s, i) => { s.to = i === this.hover && !this.pieces[i]?.open ? 9 : 0; s.step(dt); });
    for (const p of this.pieces) if (p.open) { p.t += dt; if (p.t > 0.1) p.s.step(dt); }
    this.sign.step(dt);
    this.peek.step(dt);
    this.look.step(dt);
    if (this.boom) this.boom.t += dt;
    const w = this.taken;
    if (w) { w.t += dt; w.s.step(dt); const v = Math.round(w.to * clamp01((w.t - 0.1) / 0.6)); if (v !== w.now) { this.onPay?.(v - w.now); w.now = v; this.cue('tick'); if (v === w.to && w.big) this.cue('final'); } }
  }

  protected draw(g: CanvasRenderingContext2D): void {
    // Your robot looks over the fence: drawn first, then the fence once more over it.
    const y = PEEK.y + this.peek.x * 0.6 + Math.sin(this.t * 1.4) * 1.5;
    put(g, 'you-peek' as ArtName, PEEK.x + this.look.x * 10, y, { rot: this.look.x * 0.07 + this.peek.v * 0.0002 });
    const l = art('lawn' as ArtName);
    const [cx, cy, cw, ch] = [PEEK.x - 140, 128, 280, 160];
    const f = l.img.width / l.w;
    g.drawImage(l.img, (cx - 720 - l.x) * f, (cy - 405 - l.y) * f, cw * f, ch * f, cx, cy, cw, ch);
    this.drawSigns(g);
    this.pieces.forEach((p, i) => this.drawPiece(g, p, i));
    this.drawFlying(g);
    if (this.boom && this.boom.t < 0.3) { const k = this.boom.t / 0.3; shine(g, '#ffd48a', this.boom.x, this.boom.y, 90 + k * 260, 1 - k); shine(g, '#ffffff', this.boom.x, this.boom.y, 60 + k * 120, (1 - k) ** 2); }
    this.bits.draw(g);
    const w = this.taken;
    if (w) { shine(g, '#ffb45c', 507, 420, 340 * w.s.x, 0.5); bigNumber(g, `+${Math.max(1, w.now).toLocaleString('en-US')}`, 507, 420, 124 * w.s.x); }
  }

  private drawPiece(g: CanvasRenderingContext2D, p: Piece, i: number): void {
    const [x, y] = [tileX(i), tileY(i)];
    const s = TILE.w / 94;
    if (!p.open) { put(g, `turf-${[0, 2, 1, 0, 2, 0, 3, 0, 2][(i * 5 + 2) % 9]}` as ArtName, x, y + 26 - this.lift[i].x, { s }); return; }
    put(g, 'pit' as ArtName, x, y + 6, { s: s * 0.98 });
    const k = p.s.x;
    if (p.t < 0.1 || k < 0.02) return;
    const gone = this.boom && p.mine && !p.shown;
    if (gone) { g.fillStyle = 'rgba(20,8,24,.72)'; g.beginPath(); g.ellipse(x, y + 4, 33, 22, 0, 0, 7); g.fill(); return; }
    const bob = Math.sin(this.t * 2.4 + i) * 1.6;
    g.fillStyle = 'rgba(20,8,24,.42)'; g.beginPath(); g.ellipse(x + 2, y + 16, 21 * k, 8 * k, 0, 0, 7); g.fill();
    if (p.mine) {
      const wake = !p.shown && p.t > 0.28;
      const shake = wake ? Math.sin(this.t * 90) * 1.6 : 0;
      if (wake) shine(g, '#ff4a2a', x, y - 6, 66, 0.55 + 0.35 * Math.sin(this.t * 40));
      put(g, (wake ? 'mine-awake' : 'mine-asleep') as ArtName, x + shake, y + 18, { s: k * (wake ? 1.1 : 0.94) });
      return;
    }
    shine(g, p.what === ('gear' as ArtName) ? '#ffb43c' : '#6fe0c0', x, y - 6, 58, 0.42 + 0.1 * Math.sin(this.t * 2.4 + i));
    put(g, p.what, x, y + 16 - bob, { s: k * 1.08, rot: p.what === ('gear' as ArtName) ? Math.sin(this.t * 1.1 + i) * 0.12 : 0 });
  }
  // The turf that was lifted turns over in the air and is gone.
  private drawFlying(g: CanvasRenderingContext2D): void {
    this.pieces.forEach((p, i) => {
      if (!p.open || p.t > POP * 1.7) return;
      const k = p.t / POP;
      const [x, y] = [tileX(i), tileY(i)];
      const side = i % 2 ? 1 : -1;
      put(g, 'turf-0' as ArtName, x + side * k * 46, y + 26 - (k * 150 - k * k * 72), { s: (TILE.w / 94) * lerp(1, 0.72, clamp01(k)), rot: side * k * 1.1, a: 1 - ease.in(clamp01((k - 0.9) / 0.8)) });
    });
  }
  private drawSigns(g: CanvasRenderingContext2D): void {
    const k = this.sign.x;
    const text = (t: string, x: number, y: number, size: number, c: string) => { g.font = `800 ${size}px ${kitFont('text')}`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    g.save(); g.translate(SIGN.x, SIGN.y + 14); g.rotate(-0.012); g.scale(1 + k * 0.03, 1 + k * 0.03);
    const now = this.over ? 'Boom!' : times(this.now);
    text(now, 0, -20, now.length > 6 ? 66 : 84, this.over ? '#c0432e' : '#241630');
    text(`${(this.over ? 0 : Math.floor(this.bet * this.now)).toLocaleString('en-US')} coins`, 0, 42, 32, this.over ? '#7d6063' : '#c0432e');
    g.restore();
    g.save(); g.translate(SIGN.x, SIGN.y + 162); g.rotate(0.02);
    text(this.taken ? 'Taken' : `Next  ${times(this.next)}`, 0, 1, 38, '#1f6d68');
    g.restore();
  }
}
