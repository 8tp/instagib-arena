// The two endless loops the water is drawn from, made once when Deep End
// loads: how the surface ripples (slope + height) and where it focuses the
// sunlight on the tiles (caustics). Both come from the same sum of waves, tile
// in space and repeat in time, so the pool never visibly restarts.

import * as THREE from 'three';

export const WAVE_TILE = 7; // metres per repeat of the ripple loop
export const CAUSTIC_TILE = 4.6;
export const LOOP_SEC = 4.8;
export const SLOPE_RANGE = 0.4; // slope stored as ±SLOPE_RANGE
export const WAVE_HEIGHT = 0.05; // height stored as ±WAVE_HEIGHT (m)
export const CAUSTIC_RANGE = 5; // brightness stored as 0…CAUSTIC_RANGE (sqrt)

export type Loops = {
  waves: THREE.DataArrayTexture; // rg slope · b height
  caustics: THREE.DataArrayTexture; // r brightness (mean 1)
  frames: number;
  causticFrames: number;
};

type Wave = { kx: number; kz: number; w: number; a: number; ph: number };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Waves whose crests fit the tile and whose periods fit the loop.
function waves(seed: number, count: number, nMin: number, nMax: number, falloff: number): Wave[] {
  const r = rng(seed);
  const out: Wave[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count * 8 && out.length < count; i++) {
    const n = nMin * Math.pow(nMax / nMin, (out.length + r()) / count);
    const th = r() * Math.PI * 2;
    const kx = Math.round(Math.cos(th) * n);
    const kz = Math.round(Math.sin(th) * n);
    const key = `${kx},${kz}`;
    const len = Math.hypot(kx, kz);
    if (len < nMin * 0.8 || used.has(key)) continue;
    used.add(key);
    // Speed grows with the square root of the wave number, a little slower
    // than real water: a calm indoor pool.
    const w = Math.max(1, Math.round((Math.sqrt(9.8 * ((2 * Math.PI * len) / WAVE_TILE)) * LOOP_SEC * 0.62) / (2 * Math.PI)));
    out.push({ kx, kz, w, a: Math.pow(len, -falloff) * (0.7 + r() * 0.6), ph: r() * Math.PI * 2 });
  }
  return out;
}

// Σ a·cos / Σ a·sin per texel, by recurrence along each row (no trig inside).
function frame(set: Wave[], size: number, t: number, h: Float32Array, sx: Float32Array, sz: Float32Array): void {
  h.fill(0);
  sx.fill(0);
  sz.fill(0);
  const step = (2 * Math.PI) / size;
  for (const w of set) {
    const cd = Math.cos(w.kx * step);
    const sd = Math.sin(w.kx * step);
    const ax = w.a * w.kx;
    const az = w.a * w.kz;
    for (let z = 0; z < size; z++) {
      const p = w.kz * z * step + w.ph - w.w * t * 2 * Math.PI;
      let c = Math.cos(p);
      let s = Math.sin(p);
      for (let x = 0, i = z * size; x < size; x++, i++) {
        h[i] += w.a * c;
        sx[i] -= ax * s;
        sz[i] -= az * s;
        const n = c * cd - s * sd;
        s = s * cd + c * sd;
        c = n;
      }
    }
  }
}

function rms(a: Float32Array): number {
  let s = 0;
  for (const v of a) s += v * v;
  return Math.sqrt(s / a.length) || 1;
}

function arrayTexture(data: Uint8Array<ArrayBuffer>, size: number, frames: number, format: THREE.PixelFormat, aniso: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, size, size, frames);
  t.format = format;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, Loops>();

// `plain` (no graphics chip, shade.ts): a single picture of the light net, read as
// cheaply as a texture can be.
export function waterLoops(low: boolean, plain = false): Loops {
  const key = plain ? 'plain' : low ? 'low' : 'high';
  const hit = cache.get(key);
  if (hit) return hit;
  const t0 = performance.now();

  // ── ripples ──
  const size = low ? 64 : 128;
  const frames = plain ? 1 : low ? 20 : 32;
  const set = waves(7, low ? 20 : 34, 2, low ? 11 : 18, 1.55);
  const n = size * size;
  const h = new Float32Array(n);
  const sx = new Float32Array(n);
  const sz = new Float32Array(n);
  const data = new Uint8Array(n * 4 * frames);
  let kS = 0;
  let kH = 0;
  for (let f = 0; f < frames; f++) {
    frame(set, size, f / frames, h, sx, sz);
    if (f === 0) {
      kS = 127 / (rms(sx) * 3.4); // rms slope lands at SLOPE_RANGE / 3.4
      kH = 127 / (rms(h) * 3.2);
    }
    for (let i = 0, o = f * n * 4; i < n; i++, o += 4) {
      data[o] = Math.max(0, Math.min(255, 127.5 + sx[i] * kS));
      data[o + 1] = Math.max(0, Math.min(255, 127.5 + sz[i] * kS));
      data[o + 2] = Math.max(0, Math.min(255, 127.5 + h[i] * kH));
      data[o + 3] = 255;
    }
  }

  // ── caustics: drop a grid of rays through the surface, count where they land ──
  const cs = low ? 128 : 256;
  const cf = plain ? 1 : low ? 20 : 32;
  const rays = low ? 192 : 320;
  const cset = waves(23, 26, 1.6, 7, 1.35);
  const m = rays * rays;
  const ch = new Float32Array(m);
  const csx = new Float32Array(m);
  const csz = new Float32Array(m);
  const grid = new Float32Array(cs * cs);
  const cdata = new Uint8Array(cs * cs * cf);
  let bend = 0;
  const per = (cs * cs) / m;
  for (let f = 0; f < cf; f++) {
    frame(cset, rays, f / cf, ch, csx, csz);
    // How far a ray lands from where it entered, in tiles: just enough that
    // neighbouring rays cross and draw the bright net.
    if (f === 0) bend = 0.034 / rms(csx);
    grid.fill(0);
    for (let z = 0, i = 0; z < rays; z++) {
      for (let x = 0; x < rays; x++, i++) {
        const px = ((x / rays + csx[i] * bend + 4) % 1) * cs;
        const pz = ((z / rays + csz[i] * bend + 4) % 1) * cs;
        const x0 = px | 0;
        const z0 = pz | 0;
        const fx = px - x0;
        const fz = pz - z0;
        const x1 = (x0 + 1) % cs;
        const r0 = (z0 % cs) * cs;
        const r1 = ((z0 + 1) % cs) * cs;
        const xm = x0 % cs;
        grid[r0 + xm] += (1 - fx) * (1 - fz) * per;
        grid[r0 + x1] += fx * (1 - fz) * per;
        grid[r1 + xm] += (1 - fx) * fz * per;
        grid[r1 + x1] += fx * fz * per;
      }
    }
    // A light blur takes the grain of the ray grid out.
    for (let z = 0, o = f * cs * cs; z < cs; z++) {
      const up = ((z + cs - 1) % cs) * cs;
      const dn = ((z + 1) % cs) * cs;
      const row = z * cs;
      for (let x = 0; x < cs; x++, o++) {
        const l = (x + cs - 1) % cs;
        const r = (x + 1) % cs;
        const v =
          grid[row + x] * 0.36 + (grid[row + l] + grid[row + r] + grid[up + x] + grid[dn + x]) * 0.11 +
          (grid[up + l] + grid[up + r] + grid[dn + l] + grid[dn + r]) * 0.05;
        cdata[o] = Math.min(255, Math.sqrt(v / CAUSTIC_RANGE) * 255);
      }
    }
  }
  const loops: Loops = {
    waves: arrayTexture(data, size, frames, THREE.RGBAFormat, low ? 2 : 8),
    caustics: arrayTexture(cdata, cs, cf, THREE.RedFormat, low ? 2 : 8),
    frames,
    causticFrames: cf,
  };
  if (plain) for (const t of [loops.waves, loops.caustics]) {
    t.minFilter = THREE.LinearMipmapNearestFilter;
    t.anisotropy = 1;
  }
  cache.set(key, loops);
  if (import.meta.env?.DEV) console.info(`[water] loops (${key}) in ${(performance.now() - t0).toFixed(0)} ms`);
  return loops;
}
