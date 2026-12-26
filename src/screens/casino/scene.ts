// One machine's moving part: a canvas over its baked picture, in units of a 1440x810
// window, stepped by the menus' own clock (so a video can drive it by hand).
import { run, type Stop } from '../../juice/loop';
import { level } from '../../juice/level';
import { Spring } from '../../juice/spring';
import { Bits } from './bits';

export type Cue = { t: number; name: string; pitch?: number };
export type View = { x: number; y: number; w: number; h: number }; // the whole browser window, in the machine's units
type G = CanvasRenderingContext2D;

export abstract class Scene {
  protected g: CanvasRenderingContext2D | null = null;
  t = 0;
  protected slow = 1; // time runs slower for a moment
  private freeze = 0;
  private waits: { t: number; fn: () => void }[] = [];
  private stop: Stop | null = null;
  k = 1; // canvas pixels per unit
  // Behind the machine, as large as the browser window: only while `sky` > 0.
  sky = 0;
  private far: HTMLCanvasElement | null = null;
  private farG: G | null = null;
  private view: View = { x: 0, y: 0, w: 1440, h: 810 };
  // The light going: over the baked picture, and over the place around it while no sky is there.
  shade = 0;
  shadeColor = '#0c0620';
  private cloths: readonly (HTMLElement | null)[] = [];
  rush = 1; // somebody is in a hurry: so many steps in the time of one
  readonly bits = new Bits();
  // The whole machine: a shove, and a step towards you.
  private readonly sx = new Spring(0, 9, 0.28);
  private readonly sy = new Spring(0, 9, 0.28);
  private readonly zoom = new Spring(0, 5, 0.42);
  private readonly lean = new Spring(0, 1.9, 0.95); // the view leans in on something
  private readonly leanX = new Spring(720, 2.4, 1);
  private readonly leanY = new Spring(405, 2.4, 1);
  readonly cues: Cue[] = []; // what is to be heard, and when
  onCue: ((c: Cue) => void) | null = null;
  box: HTMLElement | null = null;

  abstract load(): Promise<void>;
  protected abstract move(dt: number): void;
  protected abstract draw(g: CanvasRenderingContext2D): void;
  protected ready(): void {}
  protected behind?(g: G, view: View): void;

  private opened = 0;
  async open(canvas: HTMLCanvasElement, box: HTMLElement, far?: HTMLCanvasElement | null, cloths: readonly (HTMLElement | null)[] = []): Promise<void> {
    this.box = box;
    this.far = this.behind ? far ?? null : null;
    this.farG = this.far?.getContext('2d') ?? null;
    this.cloths = cloths;
    this.fit(canvas);
    const mine = ++this.opened;
    await this.load();
    if (mine !== this.opened) return; // closed again before it was there
    this.g = canvas.getContext('2d');
    this.ready();
    this.paint();
    this.stop = run((dt) => this.step(dt));
  }
  close(): void {
    this.opened++;
    this.stop?.();
    this.g = this.farG = null;
  }
  fit(canvas: HTMLCanvasElement): void {
    const u = (canvas.clientWidth || 1440) / 1440;
    const dpr = level() === 'full' ? Math.min(2, devicePixelRatio || 1) : 1;
    this.k = u * dpr;
    canvas.width = Math.round(1440 * this.k);
    canvas.height = Math.round(810 * this.k);
    if (!this.far) return;
    const [w, h] = [window.innerWidth / u, window.innerHeight / u];
    this.view = { x: 720 - w / 2, y: 405 - h / 2, w, h };
    const k = Math.min(this.k, u * 1.25); // it is far away: no need for every pixel
    this.far.width = Math.round(w * k);
    this.far.height = Math.round(h * k);
  }

  private step(raw: number): void {
    for (let i = 0; i === 0 || i < this.rush; i++) this.tick(raw);
    if (this.box) {
      const [x, y, z] = [this.sx.step(raw), this.sy.step(raw), this.zoom.step(raw)];
      const s = (1 + z / 100) * (1 + this.lean.step(raw));
      // What it leans in on stays where it is.
      const [fx, fy] = [(1 - s) * (this.leanX.step(raw) - 720), (1 - s) * (this.leanY.step(raw) - 445)];
      const still = Math.abs(x) + Math.abs(y) < 0.02 && Math.abs(s - 1) < 0.0002;
      this.box.style.transform = still ? '' : `translate(calc(${(x + fx).toFixed(2)} * var(--u)), calc(${(y + fy).toFixed(2)} * var(--u))) scale(${s.toFixed(4)})`;
    }
    this.paint();
  }
  private tick(raw: number): void {
    if (this.freeze > 0) { this.freeze -= raw; raw = 0; }
    const dt = raw * this.slow;
    this.t += dt;
    for (let i = 0; i < this.waits.length; i++) {
      const w = this.waits[i];
      if (w.t > this.t) continue;
      this.waits.splice(i--, 1);
      w.fn();
    }
    this.move(dt);
    this.bits.step(dt);
  }
  private paint(): void {
    const { g } = this;
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.imageSmoothingQuality = 'high';
    this.draw(g);
    const [f, { far, view }] = [this.farG, this];
    if (f && far) {
      const on = this.sky > 0.004;
      far.style.display = on ? 'block' : 'none';
      far.style.opacity = this.sky.toFixed(3);
      if (on) {
        const k = far.width / view.w;
        f.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
        this.behind!(f, view);
      }
    }
    this.cloths.forEach((c, i) => { if (c) { c.style.opacity = (i ? this.shade : this.shade * (1 - this.sky)).toFixed(3); c.style.background = this.shadeColor; } });
  }

  later(s: number, fn: () => void): void { this.waits.push({ t: this.t + s, fn }); }
  forget(): void { this.waits = []; }
  hold(s: number): void { if (level() === 'full') this.freeze = Math.max(this.freeze, s); }
  cue(name: string, pitch?: number): void {
    const c = { t: this.t, name, pitch };
    if (this.cues.push(c) > 4000) this.cues.splice(0, 2000);
    this.onCue?.(c);
  }
  leanIn(by: number, x = 720, y = 405): void {
    this.lean.to = level() === 'full' ? by : 0;
    if (!by) return;
    if (this.lean.x < 0.004) { this.leanX.snap(x); this.leanY.snap(y); }
    this.leanX.to = x;
    this.leanY.to = y;
  }
  // Units per second.
  shove(x: number, y: number): void { if (level() !== 'off') { this.sx.kick(x); this.sy.kick(y); } }
  punch(v: number): void { if (level() !== 'off') this.zoom.kick(v); }
}
