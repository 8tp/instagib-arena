#!/usr/bin/env node
// Draws the art the Parting Shots lie on (src/assets/parting/art): paint, ice, noise, ink, ducks,
// velvet and a spiral, all from arithmetic. Run it again after changing one: node scripts/parting-art.mjs [name…]
// Needs ffmpeg and cwebp.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const out = resolve(import.meta.dirname, '../src/assets/parting/art');
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'parting-art-'));
let seed = 7;
const rnd = (a = 1, b) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const x = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return b === undefined ? x * a : a + x * (b - a);
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Smooth noise.
const LAT = Float32Array.from({ length: 65536 }, () => rnd());
const at = (x, y) => LAT[((y & 255) << 8) | (x & 255)];
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j);
  return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
}
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.2;

function save(name, w, h, paint, q = 80, small = 1, alpha = 80) {
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = paint(x, y);
    for (let k = 0; k < 4; k++) px[(y * w + x) * 4 + k] = Math.round(clamp(c[k]) * 255);
  }
  writeFileSync(join(dir, `${name}.raw`), px);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', join(dir, `${name}.raw`), '-vf', `scale=${w / small}:${h / small}:flags=area`, join(dir, `${name}.png`)]);
  execFileSync('cwebp', ['-quiet', '-q', `${q}`, '-alpha_q', `${alpha}`, '-m', '6', join(dir, `${name}.png`), '-o', join(out, `${name}.webp`)]);
  console.log(name, `${w / small}x${h / small}`, statSync(join(out, `${name}.webp`)).size);
}

const ART = {
  // Thick paint, one splash and a smaller one, each with its drips, and the film each leaves on
  // the glass. Grey is the paint's own colour (kill-screen.css puts the killer's under it).
  splat() {
    for (const [name, s, W, H, cx, cy, r, arms, small] of [['splat-a', 5, 900, 900, 450, 330, 172, 30, 1.5], ['splat-b', 18, 560, 640, 280, 210, 100, 24, 1.4]]) {
      seed = s;
      const drops = [], dot = (x, y, r) => drops.push([x, y, x, y, r, r]);
      dot(cx, cy, r * 0.8);
      for (let i = 0; i < 16; i++) { const a = rnd(6.28), d = r * rnd(0.5, 1.12); dot(cx + Math.cos(a) * d * 1.15, cy + Math.sin(a) * d * 0.8, r * rnd(0.18, 0.46)); }
      for (let i = 0; i < arms; i++) {
        const a = rnd(6.283), far = r * (1.15 + 1.25 * rnd() ** 2.2), [dx, dy] = [Math.cos(a) * 1.15, Math.sin(a) * 0.8], w = r * rnd(0.05, 0.17), bend = rnd(-0.12, 0.12) * r;
        drops.push([cx + dx * r * 0.7, cy + dy * r * 0.7, cx + dx * far, cy + dy * far + bend, w * 2.1, w * 0.3]);
        if (rnd() < 0.6) dot(cx + dx * far, cy + dy * far + bend, w * rnd(0.5, 1));
        for (let k = 0; k < 4; k++) { const f = far + r * rnd(0.1, 0.8); drops.push([cx + dx * f, cy + dy * f, cx + dx * (f + w * rnd(0.4, 2)), cy + dy * (f + w * rnd(0.4, 2)), w * rnd(0.12, 0.55), w * rnd(0.1, 0.3)]); }
      }
      for (let i = 0; i < 13; i++) { const x = cx + rnd(-1.05, 1.05) * r, y = cy + r * rnd(0.1, 0.6), len = r * (0.4 + 2 * rnd() ** 1.4), w = r * rnd(0.035, 0.085); drops.push([x, y, x + rnd(-3, 3), y + len, w, w * 0.62]); dot(x, y + len, w * 1.25); }
      // Whole or not at all: nothing ends at the picture's edge, its shadow neither.
      const inside = ([ax, ay, bx, by, ra, rb]) => [[ax, ay, ra], [bx, by, rb]].every(([x, y, r]) => x - r > 6 && y - r > 6 && x + r < W - 14 && y + r < H - 18);
      const whole = drops.filter(inside);
      // How far it is to the edge of the paint (below zero: in it), drops flowing into each other.
      const far = new Float32Array(W * H).fill(60);
      for (const [ax, ay, bx, by, ra, rb] of whole) {
        const pad = 62 + Math.max(ra, rb), [ux, uy] = [bx - ax, by - ay], L = ux * ux + uy * uy || 1;
        for (let y = Math.max(0, Math.floor(Math.min(ay, by) - pad)); y < Math.min(H, Math.max(ay, by) + pad); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - pad)); x < Math.min(W, Math.max(ax, bx) + pad); x++) {
          const t = clamp(((x - ax) * ux + (y - ay) * uy) / L), d = Math.hypot(x - ax - ux * t, y - ay - uy * t) - mix(ra, rb, t), i = y * W + x, k = 9;
          const h = clamp(0.5 + (0.5 * (far[i] - d)) / k);
          far[i] = mix(far[i], d, h) - k * h * (1 - h);
        }
      }
      const high = (x, y) => { const d = far[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)]; return d > 0 ? 0 : (1 - Math.exp(d / 11)) * 15 + (noise(x / 74, y / 40) * 0.7 + noise(x / 31, y / 22) * 0.3 - 0.5) * 15 * clamp(-d / 40); };
      save(name, W, H, (x, y) => {
        const d = far[y * W + x], a = step(0.9, -0.9, d);
        const nx = high(x - 1, y) - high(x + 1, y), ny = high(x, y - 1) - high(x, y + 1), n = Math.hypot(nx, ny, 1.7), lit = (nx * -0.42 + ny * -0.62 + 1.7 * 0.66) / n;
        const half = (nx * -0.24 + ny * -0.4 + 1.7 * 0.885) / n, wet = clamp(half) ** 90 * 0.9 + clamp(half) ** 14 * 0.1;
        const g = clamp(0.14 + lit * 0.5 + wet), under = far[clamp(y - 9, 0, H - 1) * W + clamp(x - 5, 0, W - 1)];
        return a > 0.01 ? [g * a, g * a, g * a, mix(step(12, -6, under) * 0.42, 1, a)] : [0, 0, 0, step(12, -6, under) * 0.42];
      }, 62, small);
      // The film: from the highest paint in a column down, thin, in streaks.
      const top = Array.from({ length: W }, (_, x) => { for (let y = 0; y < H; y++) if (far[y * W + x] < -5) return y; return H * 2; });
      save(name.replace('splat', 'film'), W, H, (x, y) => {
        const v = 0.25 + 0.75 * noise(x / 7, y / 260) * step(0.2, 0.7, noise(x / 23, 3)), g = 0.42 + 0.3 * noise(x / 4, y / 120);
        return [g, g, g, step(0, 60, y - top[x]) * v * 0.62];
      }, 30, 5, 50);
    }
  },
  // Ice from a corner (the upper left one): needles that branch, on a frosted ground.
  frost() {
    seed = 94;
    {
      const [W, H] = [900, 620], ice = new Float32Array(W * H);
      const line = (x, y, a, len, w, bright) => {
        for (let t = 0; t < len; t += 0.7) {
          const px = x + Math.cos(a) * t, py = y + Math.sin(a) * t, r = w * (1 - t / len) + 0.35;
          for (let j = Math.floor(py - r - 1); j <= py + r + 1; j++) for (let i = Math.floor(px - r - 1); i <= px + r + 1; i++) {
            if (i < 0 || j < 0 || i >= W || j >= H) continue;
            const v = clamp(r + 0.6 - Math.hypot(i - px, j - py)) * bright * (1 - (0.55 * t) / len);
            if (v > ice[j * W + i]) ice[j * W + i] = v;
          }
        }
      };
      const fern = (x, y, a, len, deep) => {
        line(x, y, a, len, deep ? 1 + deep * 0.75 : 0.7, 0.62 + deep * 0.14);
        if (!deep) return;
        const gap = deep === 2 ? 9 : 5.5;
        for (let t = gap; t < len * 0.96; t += gap * rnd(0.75, 1.3)) for (const side of [-1, 1]) {
          const l = (len - t) * (deep === 2 ? 0.44 : 0.36) * rnd(0.55, 1.1);
          if (l > 3) fern(x + Math.cos(a) * t, y + Math.sin(a) * t, a + side * 1.02, l, deep - 1);
        }
      };
      const reach = (t) => (1 - t) ** 1.25;
      for (let i = 0; i < 25; i++) { const t = i / 25; fern(t * W * 0.98, -4, 1.57 - rnd(-0.5, 1.1), 50 + 380 * reach(t) * rnd(0.35, 1.15), 2); }
      for (let i = 0; i < 18; i++) { const t = i / 18; fern(-4, t * H * 0.98, rnd(-0.5, 1.1), 50 + 440 * reach(t) * rnd(0.35, 1.15), 2); }
      const h = (x, y) => ice[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)];
      save('frost', W, H, (x, y) => {
        const near = Math.min(x / W + (y / H) * 0.2, y / H + (x / W) * 0.2) * 2 + Math.hypot(x / W, y / H) * 0.75, cloud = step(0.95, 0.12, near + (fbm(x / 70, y / 70) - 0.5) * 0.75);
        const v = h(x, y), rim = clamp((h(x - 1, y - 1) - h(x + 1, y + 1)) * 0.9, -0.5, 0.6), body = clamp(cloud * (0.42 + 0.3 * fbm(x / 9, y / 9)) + v * 1.05 * step(1.9, 0.7, near));
        const w = clamp(0.5 + v * 0.62 + rim * 0.5);
        return [w * mix(0.7, 0.97, v), w * mix(0.9, 1, v), clamp(w * 1.12), body];
      }, 55, 1.25, 40);
    }
  },
  // An empty channel.
  snow() {
    save('snow', 200, 200, () => { const g = 0.1 + 0.9 * rnd() ** 1.3; return [g, g, g, 1]; }, 1);
  },
  // Ink from a rubber stamp: where it took (used as a mask).
  ink() {
    save('ink', 800, 400, (x, y) => {
      const v = step(0.3, 0.42, fbm(x / 34, y / 34)) * step(0.17, 0.3, noise(x / 2.3, y / 2.3) * 0.65 + fbm(x / 16, y / 16) * 0.45);
      return [1, 1, 1, clamp(v * mix(0.86, 1, noise(x / 5, y / 90)))];
    }, 1, 1.6, 20);
  },
  // Where the picture goes in (low graphics; else game/swallow.ts bends the picture itself).
  swirl() {
    const N = 900;
    save('swirl', N, N, (i, j) => {
      const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x) + Math.log(r + 0.02) * 2.6;
      const arm = 0.5 + 0.5 * Math.sin(a * 3 + fbm(x * 3 + 9, y * 3 + 9) * 2.4), hair = noise(((a / 6.2832 + 9) % 1) * 90, r * 5) * 0.5 + noise(((a / 6.2832 + 9) % 1) * 37, r * 3 + 7) * 0.5;
      const hole = step(0.15, 0.09, r), glow = step(0.11, 0.15, r) * step(0.42, 0.13, r), l = clamp(glow * (0.55 + 0.4 * arm) + arm * 0.2 * hair) * (1 - hole);
      return [l * 0.66, l * 0.47, clamp(l * 1.08 + 0.03), clamp(Math.max(hole, glow * 0.95, (0.25 + 0.75 * arm * (0.45 + 0.75 * hair)) * step(1, 0.62, r)))];
    }, 45, 1.5, 40);
  },
  // Velvet, half of the curtain: folds, a gold border and fringe below. It hangs from its rings.
  curtain() {
    const [W, H] = [720, 900];
    const xs = [0]; while (xs.at(-1) < W + 80) xs.push(xs.at(-1) + rnd(44, 78));
    const fold = (x) => { let i = 0; while (xs[i + 1] < x) i++; const t = (x - xs[i]) / (xs[i + 1] - xs[i]); return [i, t]; };
    save('curtain', W, H, (x, y) => {
      const v = y / H, sway = Math.sin(v * 3.1 + x / 190) * 9 * v + (fbm(x / 130, y / 210) - 0.5) * 26 * v, [i, t] = fold(clamp(x + sway, 0, W + 70));
      const round = Math.sin(t * Math.PI), slope = Math.cos(t * Math.PI); // each fold a half pipe
      const hem = H - 20 - round * 11, end = H - 2 - round * 11;
      if (y > end) return [0, 0, 0, 0];
      let l = 0.1 + 0.42 * round ** 1.5 + 0.2 * clamp(slope * 0.9) * round, sheen = clamp(1 - Math.abs(t - 0.3) / 0.16) ** 2 * (0.2 + 0.1 * at(i, 3));
      l *= mix(0.52, 1.08, step(0, 0.3, v)) * mix(1, 0.86, step(0.6, 1, v)) * (0.94 + 0.12 * noise(x / 1.6, y / 7));
      const gold = y > hem - 46 && y < hem - 8, fringe = y >= hem - 8;
      if (gold || fringe) {
        const g = clamp((fringe ? 0.42 + 0.5 * noise(x / 2.1, 5) : 0.62 + 0.16 * Math.sin((x + sway) / 4.4 + Math.sin(y / 6) * 2)) * (0.42 + round * 0.72) + sheen);
        return [g, g * 0.71, g * 0.25, 1];
      }
      return [clamp(l * 1.42 + sheen * 0.72), l * 0.1 + sheen * 0.1, l * 0.17 + sheen * 0.13, 1];
    }, 68, 1.2);
  },
  // Rubber ducks: one shape, looked at from three sides.
  duck() {
    const ball = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = Math.hypot(x, y, z), g = Math.hypot(x / r[0], y / r[1], z / r[2]) || 1e-6; return (k * (k - 1)) / g; };
    const join2 = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return mix(b, a, h) - k * h * (1 - h); };
    // It looks along +x. What it is made of: 0 yellow, 1 beak, 2 eye, 3 its glint.
    const duck = (p0) => {
      const p = [p0[0], p0[1], Math.abs(p0[2])];
      let d = ball(p, [-0.08, -0.42, 0], [0.86, 0.5, 0.62]);
      d = join2(d, ball(p, [-0.84, -0.06, 0], [0.3, 0.17, 0.2]), 0.3); // tail
      d = join2(d, ball(p, [0.36, 0.42, 0], [0.47, 0.45, 0.45]), 0.16); // head
      d = join2(d, ball(p, [-0.16, -0.3, 0.55], [0.46, 0.24, 0.13]), 0.05); // wing
      let m = 0;
      const beak = join2(ball(p, [0.86, 0.42, 0], [0.24, 0.075, 0.23]), ball(p, [0.82, 0.29, 0], [0.19, 0.06, 0.18]), 0.03);
      if (beak < d) { d = beak; m = 1; }
      const eye = ball(p, [0.68, 0.58, 0.245], [0.09, 0.115, 0.08]);
      if (eye < d) { d = eye; m = 2; }
      const glint = ball(p, [0.735, 0.63, 0.285], [0.035, 0.035, 0.035]);
      if (glint < d) { d = glint; m = 3; }
      return [d, m];
    };
    const COL = [[1, 0.77, 0.06], [1, 0.4, 0.06], [0.07, 0.05, 0.06], [1, 1, 1]];
    for (const [name, yaw, pitch] of [['duck-a', 0.62, 0.16], ['duck-b', 1.25, 0.12], ['duck-c', -0.35, 0.2]]) {
      const N = 640, [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
      const turn = ([x, y, z]) => { const [y1, z1] = [y * cp + z * sp, z * cp - y * sp]; return [x * cy + z1 * sy, y1, z1 * cy - x * sy]; };
      const back = turn([0, 0, -1]), key = turn([-0.48, 0.72, 0.5]), eyeH = turn([-0.27, 0.41, 0.87]);
      save(name, N, N, (i, j) => {
        const o = turn([((i + 0.5) / N - 0.5) * 2.36, (0.5 - (j + 0.5) / N) * 2.36 - 0.02, 3]);
        let t = 0, d = 1, m = 0, p = o, thin = 9;
        for (let k = 0; k < 70 && t < 6; k++) { p = o.map((v, a) => v + back[a] * t); [d, m] = duck(p); thin = Math.min(thin, d); if (d < 0.0012) break; t += d * 0.85; }
        if (d > 0.004) return [0, 0, 0, 0];
        const e = 0.004, n = [0, 1, 2].map((a) => { const q = [...p], r = [...p]; q[a] += e; r[a] -= e; return duck(q)[0] - duck(r)[0]; }), L = Math.hypot(...n);
        const dot = (v) => n.reduce((s, x, a) => s + (x / L) * v[a], 0), facing = clamp(-dot(back));
        const wrap = clamp((dot(key) + 0.45) / 1.45), up = 0.5 + 0.5 * (n[1] / L), shine = clamp(dot(eyeH)) ** (m === 2 ? 60 : 110) * 0.85, rim = (1 - facing) ** 3 * 0.28;
        const c = COL[m], lit = 0.26 + 0.86 * wrap * (0.7 + 0.3 * up);
        return [clamp(c[0] * lit + shine + rim), clamp(c[1] * lit * mix(0.86, 1, wrap) + shine * 0.95 + rim * 0.9), clamp(c[2] * lit + shine * 0.8 + rim * 0.5 + (m ? 0 : 0.02)), 1];
      }, 70, 640 / 440);
    }
  },
};
try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(ART)) ART[name]();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
