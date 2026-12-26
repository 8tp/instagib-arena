// The one particle canvas of the menus: a fixed pool, drawn over everything,
// never in the way of the pointer, hidden (and off the loop) when it is empty.
// Only the rectangle that was drawn on is cleared.
import { amount, level } from './level';
import { hushed } from './sound';
import { run, type Stop } from './loop';
import { coinSprite, COIN_FRAMES } from './coin-sprite';

export type Shape = 'coin' | 'spark' | 'chip' | 'dust';
type P = {
  on: boolean;
  shape: Shape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number; // px/s²
  drag: number; // 1/s
  age: number; // < 0 = waiting
  life: number;
  size: number;
  rot: number;
  spin: number;
  color: string;
  path: Path | null;
};
// A particle that flies from a to b on a curve and reports when it lands.
export type Path = { ax: number; ay: number; bx: number; by: number; cx: number; cy: number; dx: number; dy: number; ease: (k: number) => number; land?: () => void };

const MAX = 320;
const pool: P[] = [];
let used = 0; // high-water mark
let cv: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let stop: Stop | null = null;
let dpr = 1;
let w = 0;
let h = 0;
let dirty: [number, number, number, number] | null = null;

function fit(): void {
  if (!cv) return;
  w = window.innerWidth;
  h = window.innerHeight;
  dpr = level() === 'full' ? Math.min(1.5, window.devicePixelRatio || 1) : 1;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  dirty = null;
}

function open(): boolean {
  if (typeof document === 'undefined') return false;
  if (!cv) {
    cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.className = 'jc-canvas';
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9000;contain:strict';
    ctx = cv.getContext('2d');
    document.body.append(cv);
    window.addEventListener('resize', fit);
    fit();
  }
  if (!ctx) return false;
  if (!stop) {
    cv.style.display = '';
    stop = run(step);
  }
  return true;
}

function close(): void {
  stop?.();
  stop = null;
  used = 0;
  if (cv) cv.style.display = 'none';
}

function take(): P | null {
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].on) {
      used = Math.max(used, i + 1);
      return pool[i];
    }
  }
  if (pool.length >= MAX) return null;
  const p: P = { on: false, shape: 'dust', x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, age: 0, life: 1, size: 1, rot: 0, spin: 0, color: '#fff', path: null };
  pool.push(p);
  used = Math.max(used, pool.length);
  return p;
}

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export type Emit = {
  shape: Shape;
  n: number;
  x: number;
  y: number;
  spread?: number; // px around the point
  speed: [number, number];
  angle?: number; // radians, 0 = right, -PI/2 = up
  cone?: number; // half width, default all round
  life: [number, number];
  size: [number, number];
  colors: readonly string[];
  g?: number;
  drag?: number;
  delay?: number; // s, spread over
};

// Decoration only: dropped while skipping, thinned on weak machines, gone when
// motion is off. Anything that carries a result must not depend on it.
export function emit(e: Emit): void {
  const n = Math.round(e.n * amount());
  if (n <= 0 || hushed() || !open()) return;
  for (let i = 0; i < n; i++) {
    const p = take();
    if (!p) return;
    const a = (e.angle ?? 0) + rnd(-1, 1) * (e.cone ?? Math.PI);
    const v = rnd(e.speed[0], e.speed[1]);
    p.on = true;
    p.shape = e.shape;
    p.x = e.x + rnd(-1, 1) * (e.spread ?? 0);
    p.y = e.y + rnd(-1, 1) * (e.spread ?? 0);
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v;
    p.g = e.g ?? 0;
    p.drag = e.drag ?? 0;
    p.age = -rnd(0, e.delay ?? 0);
    p.life = rnd(e.life[0], e.life[1]);
    p.size = rnd(e.size[0], e.size[1]);
    p.rot = rnd(0, Math.PI * 2);
    p.spin = rnd(-9, 9);
    p.color = e.colors[(Math.random() * e.colors.length) | 0];
    p.path = null;
  }
}

// One carried particle (a coin, a chip). Returns false when it can't be drawn:
// the caller then lands it itself.
export function carry(shape: Shape, path: Path, o: { delay: number; dur: number; size: number; color?: string; spin?: number }): boolean {
  if (hushed() || level() === 'off' || !open()) return false;
  const p = take();
  if (!p) return false;
  p.on = true;
  p.shape = shape;
  p.x = path.ax;
  p.y = path.ay;
  p.vx = p.vy = p.g = p.drag = 0;
  p.age = -o.delay;
  p.life = o.dur;
  p.size = o.size;
  p.rot = rnd(0, Math.PI * 2);
  p.spin = o.spin ?? rnd(9, 15);
  p.color = o.color ?? '#ffc71f';
  p.path = path;
  return true;
}

// Land everything in the air now (a skip, a hidden tab, a closed screen).
export function landAll(): void {
  for (let i = 0; i < used; i++) {
    const p = pool[i];
    if (!p.on) continue;
    p.on = false;
    const land = p.path?.land;
    p.path = null;
    land?.();
  }
  if (ctx && cv) ctx.clearRect(0, 0, cv.width, cv.height);
  close();
}

function step(dt: number): boolean | void {
  if (!ctx || !cv) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (dirty) ctx.clearRect(dirty[0], dirty[1], dirty[2] - dirty[0], dirty[3] - dirty[1]);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let alive = 0;
  let top = 0;
  const trails = level() === 'full';
  for (let i = 0; i < used; i++) {
    const p = pool[i];
    if (!p.on) continue;
    p.age += dt;
    if (p.age < 0) {
      alive++;
      top = i + 1;
      continue;
    }
    const k = p.age / p.life;
    if (k >= 1) {
      p.on = false;
      const land = p.path?.land;
      p.path = null;
      land?.();
      continue;
    }
    alive++;
    top = i + 1;
    p.rot += p.spin * dt;
    let px = p.x;
    let py = p.y;
    if (p.path) {
      const q = p.path;
      const u = q.ease(k);
      const v = 1 - u;
      const a = v * v * v;
      const b = 3 * v * v * u;
      const c = 3 * v * u * u;
      const d = u * u * u;
      px = p.x;
      py = p.y;
      p.x = a * q.ax + b * q.cx + c * q.dx + d * q.bx;
      p.y = a * q.ay + b * q.cy + c * q.dy + d * q.by;
    } else {
      const f = Math.exp(-p.drag * dt);
      p.vx *= f;
      p.vy = p.vy * f + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    let r = p.size;
    switch (p.shape) {
      case 'coin': {
        // Grows out of the source, shrinks a touch into the counter.
        const s = p.size * Math.min(1, 0.35 + k * 5) * (k > 0.86 ? 1 - (k - 0.86) * 2 : 1);
        const f = ((Math.floor((p.rot / (Math.PI * 2)) * COIN_FRAMES) % COIN_FRAMES) + COIN_FRAMES) % COIN_FRAMES;
        if (trails && p.path && k > 0.3) {
          const mx = p.x - px;
          const my = p.y - py;
          const m = Math.hypot(mx, my);
          if (m > 3) {
            const len = Math.min(46, m * 2.2);
            ctx.globalAlpha = 0.28;
            ctx.strokeStyle = '#ffd95c';
            ctx.lineWidth = s * 0.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - (mx / m) * len, p.y - (my / m) * len);
            ctx.stroke();
            r += len;
          }
        }
        ctx.globalAlpha = 1;
        const img = coinSprite(dpr);
        if (img) ctx.drawImage(img, f * img.height, 0, img.height, img.height, p.x - s * 0.6, p.y - s * 0.6, s * 1.2, s * 1.2);
        break;
      }
      case 'spark': {
        const len = Math.min(34, Math.hypot(p.vx, p.vy) * 0.045) * (1 - k);
        const m = Math.hypot(p.vx, p.vy) || 1;
        ctx.globalAlpha = 1 - k * k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - (p.vx / m) * len, p.y - (p.vy / m) * len);
        ctx.stroke();
        r += len;
        break;
      }
      case 'chip': {
        // A flat square tumbling in the air: seen edge-on twice a turn.
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        const flat = Math.cos(p.rot * 1.7 + p.spin);
        ctx.globalAlpha = k > 0.75 ? 1 - (k - 0.75) * 4 : 1;
        ctx.fillStyle = p.color;
        ctx.setTransform(c * dpr, s * dpr, -s * flat * dpr, c * flat * dpr, p.x * dpr, p.y * dpr);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        break;
      }
      default: {
        // A solid lump that swells, then shrinks away: the 3D stage's dust.
        r = p.size * Math.min(1, k * 7) * (1 - k * k);
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let j = 0; j < 6; j++) {
          const a = p.rot * 0.3 + (j / 6) * Math.PI * 2;
          const q = r * (j % 2 ? 0.86 : 1);
          ctx.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q);
        }
        ctx.fill();
      }
    }
    r += 4;
    if (p.x - r < x0) x0 = p.x - r;
    if (p.y - r < y0) y0 = p.y - r;
    if (p.x + r > x1) x1 = p.x + r;
    if (p.y + r > y1) y1 = p.y + r;
  }
  ctx.globalAlpha = 1;
  dirty = x1 > x0 ? [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)] : null;
  used = top;
  if (!alive) close();
}

export const inFlight = (): number => pool.reduce((n, p) => n + (p.on ? 1 : 0), 0);
