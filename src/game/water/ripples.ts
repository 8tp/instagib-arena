// Ripples and foam from what happens in the pool: bodies, shots, boosts and
// the pumps push a height field, which runs outward, bounces off the walls and
// dies away. Runs on the CPU at a fixed step; the shaders read `rgba`.
// Visual only: nobody's movement or aim reads it. THREE-free.

import type { Grid } from './shore';

export const RIPPLE_SLOPE = 0.7; // slope stored as ±RIPPLE_SLOPE
export const RIPPLE_HEIGHT = 0.35; // height stored as ±RIPPLE_HEIGHT (m)

const SPEED = 2.6; // m/s
const DAMP = 0.85; // 1/s
const FOAM_FADE = 0.55; // 1/s

export class Ripples {
  readonly rgba: Uint8Array<ArrayBuffer>;
  private readonly h: Float32Array;
  private readonly v: Float32Array;
  private readonly foam: Float32Array;
  private solid: Uint8Array;
  private acc = 0;
  private live = 0; // seconds until the pool is flat again
  dirty = true;

  constructor(readonly g: Grid, private readonly dt: number) {
    const n = g.nx * g.nz;
    this.h = new Float32Array(n);
    this.v = new Float32Array(n);
    this.foam = new Float32Array(n);
    this.solid = new Uint8Array(n);
    this.rgba = new Uint8Array(n * 4);
    this.write();
  }

  setSolid(solid: Uint8Array) {
    this.solid = solid;
    for (let i = 0; i < solid.length; i++) if (solid[i]) this.h[i] = this.v[i] = this.foam[i] = 0;
  }

  // Push the surface over a disc: `kick` m/s at the centre (− = down), `foam`
  // 0..1 left behind.
  push(x: number, z: number, r: number, kick: number, foam = 0) {
    const { nx, nz, cell, x0, z0 } = this.g;
    const cx = (x - x0) / cell - 0.5;
    const cz = (z - z0) / cell - 0.5;
    const rc = Math.max(1, r / cell);
    const ax = Math.max(0, Math.ceil(cx - rc));
    const bx = Math.min(nx - 1, Math.floor(cx + rc));
    const az = Math.max(0, Math.ceil(cz - rc));
    const bz = Math.min(nz - 1, Math.floor(cz + rc));
    for (let iz = az; iz <= bz; iz++) {
      for (let ix = ax; ix <= bx; ix++) {
        const i = iz * nx + ix;
        if (this.solid[i]) continue;
        const q = 1 - ((ix - cx) ** 2 + (iz - cz) ** 2) / (rc * rc);
        if (q <= 0) continue;
        this.v[i] += kick * q * q;
        if (foam > 0) this.foam[i] = Math.min(1, this.foam[i] + foam * q);
      }
    }
    this.live = 7;
  }

  step(dt: number) {
    this.acc = Math.min(this.acc + dt, this.dt * 3);
    let ran = false;
    while (this.acc >= this.dt) {
      this.acc -= this.dt;
      if (this.live > 0) {
        this.live -= this.dt;
        this.tick();
        ran = true;
      }
    }
    if (ran) this.write();
  }

  private tick() {
    const { nx, nz, cell } = this.g;
    const { h, v, foam, solid } = this;
    const k = ((SPEED * SPEED) / (cell * cell)) * this.dt;
    const damp = Math.exp(-DAMP * this.dt);
    const fade = Math.exp(-FOAM_FADE * this.dt);
    const quiet = this.live <= 0;
    for (let iz = 0, i = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++, i++) {
        if (solid[i]) continue;
        const c = h[i];
        const l = ix > 0 && !solid[i - 1] ? h[i - 1] : c;
        const r = ix < nx - 1 && !solid[i + 1] ? h[i + 1] : c;
        const u = iz > 0 && !solid[i - nx] ? h[i - nx] : c;
        const d = iz < nz - 1 && !solid[i + nx] ? h[i + nx] : c;
        v[i] = (v[i] + (l + r + u + d - 4 * c) * k) * damp;
      }
    }
    for (let i = 0; i < h.length; i++) {
      h[i] = quiet ? 0 : (h[i] + v[i] * this.dt) * 0.9992;
      foam[i] = quiet ? 0 : foam[i] * fade;
      if (quiet) v[i] = 0;
    }
  }

  private write() {
    const { nx, nz, cell } = this.g;
    const { h, foam, solid, rgba } = this;
    const ks = 127 / RIPPLE_SLOPE / (2 * cell);
    const kh = 127 / RIPPLE_HEIGHT;
    for (let iz = 0, i = 0, o = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++, i++, o += 4) {
        const c = h[i];
        const l = ix > 0 && !solid[i - 1] ? h[i - 1] : c;
        const r = ix < nx - 1 && !solid[i + 1] ? h[i + 1] : c;
        const u = iz > 0 && !solid[i - nx] ? h[i - nx] : c;
        const d = iz < nz - 1 && !solid[i + nx] ? h[i + nx] : c;
        const sx = 127.5 + (r - l) * ks;
        const sz = 127.5 + (d - u) * ks;
        const y = 127.5 + c * kh;
        rgba[o] = sx < 0 ? 0 : sx > 255 ? 255 : sx;
        rgba[o + 1] = sz < 0 ? 0 : sz > 255 ? 255 : sz;
        rgba[o + 2] = y < 0 ? 0 : y > 255 ? 255 : y;
        rgba[o + 3] = foam[i] * 255;
      }
    }
    this.dirty = true;
  }
}
