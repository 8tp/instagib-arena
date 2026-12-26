// Drop: a robot throws its own head down through strings of lights; a pickup catches it.
// The way down is known before it falls; this only shows it.
import { amount } from '../../../juice/level';
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { art, bigNumber, loadArt, names, put, shine, type ArtName } from '../art';
import { Scene } from '../scene';
import { FLOOR, gapX, LAST, MID, PARK, pinX, pinY, PLANK, pocketX, type Rows } from './layout';

export type Fall = { way: readonly (0 | 1)[]; got: number }; // 1 = to the right; got: the coins it brings
type Hat = { on: boolean; x: number; y: number; vx: number; vy: number; rot: number; t: number; home: boolean };
type Head = {
  way: readonly (0 | 1)[]; got: number; t: number; leg: number; k: number; dur: number;
  ax: number; ay: number; bx: number; by: number; hop: number;
  x: number; y: number; rot: number; spin: number; squash: Spring; trail: [number, number][];
  hat: Hat; pocket: number; in: number; bounce: Spring;
};
type Truck = { y: Spring; lit: number; tag: Spring; beam: number };
type Note = { text: string; x: number; y: number; t: number; big: boolean };
type Pose = 'stand' | 'cheer' | 'oops' | 'shrug';

const HOLD = 0.1; // the body bends its knees first
const HATS = names('toss-');

export class Drop extends Scene {
  rows: Rows = 12;
  pays: readonly number[] = [];
  private heads: Head[] = [];
  private lit: number[][] = [];
  private dip: Spring[][] = [];
  private trucks: Truck[] = [];
  private notes: Note[] = [];
  private readonly body = new Spring(0, 4.6, 0.3); // up is negative
  private readonly neck = new Spring(1, 4.4, 0.34); // the next head growing
  private pose: { is: Pose; left: number } = { is: 'stand', left: 0 };
  private wave: { x: number; t: number } | null = null;
  private big: { t: number; to: number; now: number; done: boolean; x: number; s: Spring } | null = null;
  private digits = Array.from({ length: 8 }, () => new Spring(0, 7, 0.4));
  private near = 0; // how close it is to a big one, 0..1
  private tense = false;
  onPay: ((v: number) => void) | null = null;
  onLand: (() => void) | null = null; // one is down, and paid

  async load(): Promise<void> {
    await Promise.all([loadArt([...names('truck-'), ...names('bulb-'), ...names('you-'), ...HATS, ...names('num-')]), kitFontReady('text', 'x0.24')]);
  }
  set(rows: Rows, pays: readonly number[]): void {
    this.rows = rows;
    this.pays = pays;
    this.lit = Array.from({ length: rows }, (_, r) => new Array<number>(r + 3).fill(0));
    this.dip = Array.from({ length: rows }, (_, r) => Array.from({ length: r + 3 }, () => new Spring(0, 5.2, 0.2)));
    this.trucks = Array.from({ length: rows + 1 }, () => ({ y: new Spring(0, 4.8, 0.22), lit: 0, tag: new Spring(0, 5, 0.35), beam: 0 }));
  }
  private get size(): number { return (gapX(this.rows) / 62) * 0.88; }
  private get r(): number { return 17 * this.size; } // from its middle to its chin

  drop(f: Fall): void {
    this.body.to = 9;
    this.neck.to = 1;
    const b = this.big;
    if (b && !b.done) { b.done = true; this.onPay?.(b.to - b.now); this.onLand?.(); }
    this.big = null;
    this.later(HOLD, () => {
      this.body.to = 0;
      this.body.kick(-230);
      this.cue('boing');
      const y = this.neckY - 14;
      this.heads.push({
        ...f, t: 0, leg: -1, k: 1, dur: 0.36, ax: MID, ay: y, bx: MID + this.bits.rnd(-3, 3), by: pinY(this.rows, 0) - this.r, hop: 34,
        x: MID, y, rot: 0, spin: this.bits.rnd(-3, 3), squash: new Spring(0, 7, 0.3), trail: [], pocket: -1, in: 0, bounce: new Spring(0, 3.4, 0.35),
        hat: { on: true, x: 0, y: 0, vx: 0, vy: 0, rot: 0, t: 0, home: false },
      });
      this.neck.snap(0);
      this.later(0.16, () => { this.neck.to = 1; this.neck.v = 5; this.cue('pop'); });
    });
  }
  private get neckY(): number { return PLANK - 62; }

  private hit(h: Head): void {
    const r = h.leg; // the string it stands on now
    const n = this.rows;
    if (r >= n) { this.land(h); return; }
    const k = h.k;
    this.lit[r][k] = 1;
    this.dip[r][k].kick(150);
    for (const s of [-1, 1]) this.dip[r][k + s]?.kick(64);
    this.cue('ping', 2 * (k - 1) - r); // to the right so often, less to the left
    h.squash.kick(-5.5);
    const dir = h.way[r] ? 1 : -1;
    h.spin = dir * this.bits.rnd(3.5, 8);
    this.bits.burst({ n: 3, x: h.x, y: h.y + this.r, speed: [40, 130], angle: -Math.PI / 2, cone: 1.3, colors: ['#ffe9b8', '#ffc56b'], size: [1.6, 3], life: [0.18, 0.4], g: 300, glow: 3 });
    if (h.hat.on && r === 0) { Object.assign(h.hat, { on: false, x: h.x, y: h.y - 18, vx: -dir * 46, vy: -210, t: 0 }); }
    h.ax = h.bx;
    h.ay = h.by;
    h.t = 0;
    h.k = k + (h.way[r] ? 1 : 0);
    // Faster and faster, as things that fall are.
    const last = r === n - 1;
    h.dur = lerp(0.19, 0.138, r / n) * (12 / n) ** 0.35 * (last ? 1.15 : 1);
    h.hop = this.bits.rnd(8, 15) * this.size;
    if (last) { h.bx = pocketX(n, h.k - 1); h.by = PARK - 34; } else { h.bx = pinX(n, r + 1, h.k) + this.bits.rnd(-3.5, 3.5) * this.size; h.by = pinY(n, r + 1) - this.r; }
  }

  // Only while a big one is really still in reach, near the end.
  private reach(h: Head): number {
    const left = this.rows - h.leg;
    if (h.leg < 1 || left > 3 || h.pocket >= 0) return 0;
    const from = h.k - 1;
    let best = 0;
    for (let i = from; i <= Math.min(this.rows, from + Math.max(0, left - 1)); i++) best = Math.max(best, this.pays[i]);
    return best >= 20 ? 1 : 0;
  }

  private land(h: Head): void {
    const i = h.k - 1;
    h.pocket = i;
    h.in = 0;
    h.bounce.snap(0);
    h.bounce.v = -150;
    const pay = this.pays[i];
    const { got } = h;
    const t = this.trucks[i];
    t.y.kick(pay >= 20 ? 230 : 120);
    t.lit = 1;
    t.tag.kick(9);
    this.cue(pay >= 20 ? 'jackpot-pocket' : pay >= 1 ? 'land-win' : 'land', i);
    this.shove(0, pay >= 20 ? 95 : 22);
    this.bits.burst({ n: 8, x: h.x, y: FLOOR - 4, spread: 26, speed: [30, 120], angle: -Math.PI / 2, cone: 1.5, colors: ['#d9c3d8', '#b59cc0'], size: [2, 5], life: [0.25, 0.5], g: 200 });
    if (pay < 20) {
      this.notes.push({ text: `+${got}`, x: h.x, y: PARK - 84, t: 0, big: pay >= 1 });
      this.stand(pay >= 2 ? 'cheer' : 'shrug', pay >= 2 ? 0.8 : 0.45);
      if (pay > 1) this.later(0.1, () => this.cue('win', pay >= 5 ? 2 : 1));
      this.onPay?.(got);
      this.onLand?.();
      return;
    }
    this.win(h, got);
  }

  private win(h: Head, got: number): void {
    this.hold(0.1);
    this.leanIn(0);
    this.wave = { x: h.x, t: 0 };
    this.stand('cheer', 9);
    const i = h.pocket;
    this.later(0.02, () => { this.punch(30); this.trucks[i].beam = 1; this.sparks(h.x, FLOOR - 50, 34); });
    this.later(0.12, () => { this.big = { t: 0, to: got, now: 0, done: false, x: h.x, s: new Spring(0, 3.6, 0.42) }; this.big.s.to = 1; this.cue('win', 3); this.cue('rise'); });
    this.trucks.forEach((t, j) => this.later(0.1 + Math.abs(j - i) * 0.045, () => { t.y.kick(-120); t.lit = 1.2; t.beam = 1; this.cue('honk', j); this.toss(pocketX(this.rows, j), 2); }));
    this.later(0.55, () => this.trucks.forEach((_, j) => this.toss(pocketX(this.rows, j), 1)));
  }
  private stand(is: Pose, left: number): void {
    if (this.pose.is === 'cheer' && this.pose.left > 1 && is !== 'cheer') return;
    this.pose = { is, left };
    if (is !== 'stand') this.body.kick(is === 'cheer' ? -170 : -40);
  }
  private sparks(x: number, y: number, n: number): void {
    this.bits.burst({ n, x, y, spread: 12, speed: [140, 620], angle: -Math.PI / 2, cone: 1.25, colors: ['#fff1c4', '#ffc71f', '#ff8a3c', '#ff5a34'], size: [2.6, 5.4], life: [0.4, 1], g: 620, drag: 1.4, glow: 4 });
  }
  private toss(x: number, n: number): void {
    this.bits.burst({ n, x, y: FLOOR - 40, spread: 14, speed: [560, 1000], angle: -Math.PI / 2, cone: 0.24, art: HATS, size: [0.5, 0.8], grow: 0.25, life: [1.6, 2.3], g: 1000, drag: 0.3 });
  }

  protected move(dt: number): void {
    const tight = Math.max(0, ...this.heads.map((h) => this.reach(h)));
    this.near = lerp(this.near, tight, 1 - Math.exp(-(tight ? 9 : 5) * dt));
    this.slow = lerp(1, 0.46, this.near);
    if (tight && !this.tense) this.cue('drumroll');
    this.tense = !!tight;
    const lead = this.heads.find((h) => this.reach(h));
    this.leanIn(lead ? 0.17 : 0, lead?.x, lead ? Math.min(lead.y + 40, 600) : undefined);
    // The big ones hear it coming: they rev.
    if (lead) for (let i = lead.k - 1; i <= this.rows; i++) if (this.pays[i] >= 20) { this.trucks[i].lit = Math.max(this.trucks[i].lit, 0.5 + 0.4 * Math.sin(this.t * 40)); this.trucks[i].y.x += Math.sin(this.t * 90) * 0.5; }
    this.body.step(dt);
    this.neck.step(dt);
    if (this.pose.left > 0 && (this.pose.left -= dt) <= 0) this.pose = { is: 'stand', left: 0 };
    if (this.pose.is === 'cheer' && this.pose.left > 1 && Math.abs(this.body.x) < 2 && Math.abs(this.body.v) < 25) this.body.kick(-170);
    for (const l of this.lit) for (let i = 0; i < l.length; i++) l[i] *= Math.exp(-1.15 * dt);
    for (const l of this.dip) for (const s of l) s.step(dt);
    for (const t of this.trucks) { t.y.step(dt); t.tag.step(dt); t.lit *= Math.exp(-(this.big ? 1.4 : 4) * dt); }
    if (this.wave) this.wave.t += dt;
    for (const h of this.heads) this.fall(h, dt);
    this.heads = this.heads.filter((h) => h.pocket < 0 || h.in < (this.pays[h.pocket] >= 20 ? 30 : 0.95));
    this.notes = this.notes.filter((n) => (n.t += dt) < (n.big ? 1.1 : 0.75));
    for (const d of this.digits) d.step(dt);
    const b = this.big;
    if (b) {
      b.t += dt;
      b.s.step(dt);
      if (!b.done && b.t > 0.06) {
        const k = clamp01((b.t - 0.06) / 1.05);
        const v = Math.round(b.to * (k < 1 ? k * 0.22 + k ** 2 * 0.78 : 1));
        if (v !== b.now) {
          const [p, q] = [`+${Math.max(1, b.now).toLocaleString('en-US')}`, `+${v.toLocaleString('en-US')}`];
          for (let i = 1; i < q.length; i++) if (p[i] !== q[i]) this.digits[i].x = Math.max(this.digits[i].x, 0.45);
          this.onPay?.(v - b.now);
          b.now = v;
          if (Math.floor(b.t * 18) !== Math.floor((b.t - dt) * 18)) this.cue('tick', k);
        }
        if (k >= 1) {
          b.done = true;
          this.onLand?.();
          this.cue('final');
          b.s.kick(8);
          this.punch(26);
          this.shove(0, 70);
          for (const d of this.digits) d.x = 1;
          this.wave = { x: MID, t: 0 };
          this.trucks.forEach((t, j) => { t.y.kick(-140); t.lit = 1.4; this.toss(pocketX(this.rows, j), 2); });
        }
      }
    }
  }

  private fall(h: Head, dt: number): void {
    const { hat } = h;
    if (h.pocket < 0) {
      h.t += dt / h.dur;
      while (h.t >= 1 && h.pocket < 0) {
        const over = (h.t - 1) * h.dur;
        h.x = h.bx;
        h.y = h.by;
        h.leg++;
        this.hit(h);
        h.t = over / h.dur;
      }
    }
    if (h.pocket < 0) {
      const q = clamp01(h.t);
      h.x = lerp(h.ax, h.bx, q);
      // Up a little, then down: the same curve a thrown thing has.
      const [d, up] = [h.by - h.ay, h.hop];
      const v = 2 * (up + Math.sqrt(up * (up + d)));
      h.y = h.ay - v * q + (d + v) * q * q;
      h.rot += h.spin * dt;
      h.trail.push([h.x, h.y]);
      if (h.trail.length > 9) h.trail.shift();
    } else {
      h.in += dt;
      const s = h.bounce;
      s.step(dt);
      if (s.x > 0) { s.x = 0; s.v = -Math.abs(s.v) * 0.42; }
      h.x = pocketX(this.rows, h.pocket);
      h.y = PARK - 34 + s.x + this.trucks[h.pocket].y.x * 0.3;
      h.rot = lerp(h.rot, Math.round(h.rot / (Math.PI * 2)) * Math.PI * 2, 1 - Math.exp(-13 * dt));
      h.trail.length = 0;
    }
    h.squash.step(dt);
    if (hat.on) return;
    // The hat sails after it and finds its way home.
    hat.t += dt;
    if (hat.home) return;
    const down = h.pocket >= 0;
    hat.vy = Math.min(hat.vy + 620 * dt, down ? 420 : 215);
    hat.vx = lerp(hat.vx, (h.x - hat.x) * (down ? 7 : 1.6) + Math.sin(hat.t * 7) * 60, 1 - Math.exp(-5 * dt));
    hat.x += hat.vx * dt;
    hat.y += hat.vy * dt;
    hat.rot = Math.sin(hat.t * 7 + 0.6) * 0.42;
    if (hat.y < h.y - 17 * this.size && !down) return;
    if (down && hat.y >= h.y - 17 * this.size) { hat.home = true; h.squash.kick(-4); this.cue('hat'); }
    else if (!down) { hat.y = h.y - 17 * this.size; hat.vy = 0; }
  }

  protected draw(g: CanvasRenderingContext2D): void {
    g.save();
    if (this.near > 0.01) { g.fillStyle = `rgba(20,8,40,${this.near * 0.34})`; g.beginPath(); g.moveTo(MID, 62); g.lineTo(1232, 306); g.lineTo(1232, FLOOR); g.lineTo(208, FLOOR); g.lineTo(208, 306); g.fill(); }
    this.drawTrucks(g, false);
    this.drawStrings(g);
    this.drawBody(g);
    for (const q of this.heads) this.drawTrail(g, q);
    for (const q of this.heads) this.drawHead(g, q);
    this.drawTrucks(g, true);
    this.bits.draw(g);
    this.drawNotes(g);
    g.restore();
  }

  private drawStrings(g: CanvasRenderingContext2D): void {
    const n = this.rows;
    const gx = gapX(n);
    // Two guy lines hold everything.
    g.strokeStyle = '#2a1838'; g.lineWidth = 2.6; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(MID + s * 20, PLANK + 14); g.lineTo(MID + s * ((n + 1.9) / 2) * gx, LAST + 16); g.stroke(); }
    for (let r = 0; r < n; r++) {
      const y = pinY(n, r);
      const d = this.dip[r];
      const c = r + 3;
      const px = (k: number) => pinX(n, r, k);
      const py = (k: number) => y + (d[k]?.x ?? 0) * 0.32;
      g.strokeStyle = '#2a1838'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(px(0) - gx * 0.42, y - 3);
      g.quadraticCurveTo(px(0) - gx * 0.2, y + 1, px(0), py(0));
      for (let k = 1; k < c; k++) g.quadraticCurveTo((px(k - 1) + px(k)) / 2, Math.max(py(k - 1), py(k)) + 4, px(k), py(k));
      g.quadraticCurveTo(px(c - 1) + gx * 0.2, y + 1, px(c - 1) + gx * 0.42, y - 3);
      g.stroke();
      for (let k = 0; k < c; k++) {
        let on = this.lit[r][k];
        if (this.wave) { const far = Math.hypot(px(k) - this.wave.x, y - LAST) - this.wave.t * 900; if (far < 0) on = Math.max(on, Math.max(0, 1 + far / 500), this.big ? 0.45 + 0.45 * Math.sin(this.t * 11 - (r + k) * 0.9) : 0); }
        const idle = 0.2 + 0.08 * Math.sin(this.t * 1.5 + r * 2.1 + k * 1.3);
        const swing = (d[k].x) * 0.012 * (k % 2 ? 1 : -1);
        const s = Math.min(1, gx / 62) * 0.92;
        const [x, by] = [px(k), py(k) + 13 * s];
        shine(g, '#ff9f45', x, by, 30 * s, idle + on * 0.5);
        put(g, 'bulb-off', x, by, { s, rot: swing });
        if (on > 0.02) { put(g, 'bulb-on', x, by, { s: s * (1 + on * 0.16), rot: swing, a: Math.min(1, on * 1.6) }); shine(g, '#ffd37a', x, by, 46 * s * (0.7 + on * 0.5), on * 0.95); }
      }
    }
  }

  private drawBody(g: CanvasRenderingContext2D): void {
    const y = PLANK + 1;
    const lift = Math.min(0, this.body.x) * 0.5;
    const sq = Math.max(0, this.body.x) * 0.016;
    const s = 0.62;
    const name = `you-body-${this.pose.is}` as ArtName;
    const a = art(name);
    const feet = (a.y + a.h) * s;
    g.fillStyle = 'rgba(40,14,40,.35)'; g.beginPath(); g.ellipse(MID, y - 1, 22 + lift * 0.1, 3.5, 0, 0, 7); g.fill();
    g.save();
    g.translate(MID, y + lift);
    g.scale(1 + sq * 0.6, 1 - sq);
    put(g, name, 0, -feet, { s });
    g.restore();
    const k = this.neck.x;
    if (k > 0.02) {
      const top = this.neckY + lift + sq * 60 - 12;
      const nod = Math.sin(this.t * 1.9) * 0.05;
      const m = Math.max(0, k);
      // A spring for a neck, seen while the head settles.
      const out = Math.max(0, k - 1) * 40;
      if (out > 0.5) this.coil(g, MID, top + 12, top + 14 - out);
      put(g, 'you-head', MID, top - out, { s: m, rot: nod, sy: 1 });
      this.hatOn(g, MID, top - out, nod, m);
    } else this.coil(g, MID, this.neckY + lift, this.neckY + lift - 7 - Math.abs(Math.sin(this.t * 40)) * 5);
  }
  private coil(g: CanvasRenderingContext2D, x: number, y0: number, y1: number): void {
    g.strokeStyle = '#cfc3d8'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 12; i++) g.lineTo(x + (i % 2 ? 4 : -4) * (i && i < 12 ? 1 : 0), lerp(y0, y1, i / 12));
    g.stroke();
  }
  private hatOn(g: CanvasRenderingContext2D, x: number, y: number, rot: number, s: number, lift = 0): void {
    g.save(); g.translate(x, y); g.rotate(rot); put(g, 'you-hat', 0, -lift, { s }); g.restore();
  }

  private drawTrail(g: CanvasRenderingContext2D, h: Head): void {
    if (amount() < 0.5) return;
    h.trail.forEach(([x, y], i) => shine(g, '#a4dd2b', x, y, 17 * this.size * (0.5 + i / 12), (i / h.trail.length) * 0.2));
  }
  private drawHead(g: CanvasRenderingContext2D, h: Head): void {
    const gone = h.pocket >= 0 && this.pays[h.pocket] < 20 ? clamp01((h.in - 0.7) / 0.22) : 0;
    const start = h.leg < 0 ? lerp(1, this.size, clamp01(h.t * 1.6)) : this.size;
    const q = h.squash.x * 0.1;
    const y = h.y + gone * 12;
    if (gone >= 1) return;
    put(g, 'you-head', h.x, y, { s: start * (1 - gone * 0.7), rot: h.rot, sx: 1 - q, sy: 1 + q });
    const { hat } = h;
    const hs = start * (1 - gone * 0.7);
    if (hat.on) this.hatOn(g, h.x, y, h.rot, hs);
    else if (hat.home) this.hatOn(g, h.x, y, h.rot, hs, q * -20);
    else this.hatOn(g, hat.x, hat.y + 17 * this.size, hat.rot, hs);
  }

  private drawTrucks(g: CanvasRenderingContext2D, front: boolean): void {
    const n = this.rows;
    const s = gapX(n) / 62;
    const order = this.trucks.map((_, i) => i);
    for (const i of order) {
      const t = this.trucks[i];
      const far = Math.abs(i - n / 2) / (n / 2);
      const name = `truck-${Math.round(far * 6)}` as ArtName;
      const p = art(name);
      const x = pocketX(n, i);
      const y = PARK + t.y.x * 0.3;
      const sq = t.y.x * 0.003;
      const cut = 39; // the bed's edge: from here down it stands before the head
      g.save();
      g.translate(x, y);
      g.scale(s * (1 + sq * 0.4), s * (1 - sq));
      if (!front) {
        if (t.beam > 0.02) {
          g.globalCompositeOperation = 'lighter';
          for (const e of [-1, 1]) { const a = -Math.PI / 2 + e * 0.13 + Math.sin(this.t * 2.3 + i) * 0.12; const v = g.createRadialGradient(e * 15, -52, 4, e * 15, -52, 330); v.addColorStop(0, `rgba(255,208,130,${0.22 * t.beam})`); v.addColorStop(1, 'rgba(255,160,90,0)'); g.fillStyle = v; g.beginPath(); g.moveTo(e * 15, -52); g.arc(e * 15, -52, 330, a - 0.07, a + 0.07); g.fill(); }
          g.globalCompositeOperation = 'source-over';
        }
        g.fillStyle = 'rgba(27,12,42,.35)'; g.beginPath(); g.ellipse(0, 1, 29, 4, 0, 0, 7); g.fill();
        g.drawImage(p.img, p.x, p.y, p.w, p.h);
      } else {
        const from = (-cut - p.y) / p.h;
        g.drawImage(p.img, 0, p.img.height * from, p.img.width, p.img.height * (1 - from), p.x, -cut, p.w, p.h * (1 - from));
        const b = t.tag.x;
        const text = `x${this.pays[i]}`;
        g.font = `800 ${(text.length > 3 ? 17 : 19) * (1 + b * 0.16)}px ${kitFont('text')}`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#241630';
        g.fillText(text, 0, -26.5 - b * 1.4);
        if (t.lit > 0.03) { for (const e of [-1, 1]) shine(g, '#ff4a2a', e * 25, -27, 22, t.lit); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,220,160,${Math.min(0.4, t.lit * 0.34)})`; g.fillRect(-22, -36, 44, 18); g.globalCompositeOperation = 'source-over'; }
      }
      g.restore();
    }
  }

  private drawNotes(g: CanvasRenderingContext2D): void {
    for (const n of this.notes) {
      const k = clamp01(n.t / 0.16);
      const y = n.y - ease.out3(clamp01(n.t / 0.6)) * (n.big ? 34 : 22);
      const a = 1 - clamp01((n.t - (n.big ? 0.8 : 0.5)) / 0.25);
      if (n.big) { bigNumber(g, n.text, n.x, y, 30 * ease.back(k), { a }); continue; }
      g.globalAlpha = a;
      g.font = `800 23px ${kitFont('text')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = '#241630'; g.strokeText(n.text, n.x, y);
      g.fillStyle = '#fbf0dc'; g.fillText(n.text, n.x, y);
      g.globalAlpha = 1;
    }
    const b = this.big;
    if (!b || b.s.x < 0.02) return;
    // Out of the pickup, up into the sky.
    const k = ease.out3(clamp01(b.t / 0.42));
    const x = lerp(b.x, MID, k);
    const y = lerp(FLOOR - 60, 352, k) - Math.sin(k * Math.PI) * 50;
    const text = `+${Math.max(1, b.now).toLocaleString('en-US')}`;
    const size = 128 * b.s.x;
    shine(g, '#ff9a4a', x, y, size * 3.1, 0.55);
    g.save(); g.translate(x, y); g.rotate(-0.035 + Math.sin(this.t * 5) * (b.done ? 0.02 : 0)); bigNumber(g, text, 0, 0, size, { bump: (i) => this.digits[i]?.x ?? 0 }); g.restore();
  }
}
