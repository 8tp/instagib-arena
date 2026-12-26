// How light the wall is that a player sees behind somebody (character/far-edge.ts).
// Worked out from what the cheap wall material draws there (low-material.ts):
// the texture's average colour, the box's tint and the baked light at the very
// spot. Nothing is read back from the screen.

import * as THREE from 'three';
import { doorWays, inFrame, outOf, outward, type DoorPair, type DoorWay } from '../doors/doors';
import type { AABB, Vec3 } from '../types';
import { faceUv, type LmFace, type Lightmap, type V3 } from './lightmap';
import type { PoolShade } from '../water/shade';
import type { lowLighting } from './low-material';
import type { MapShading } from './map-material';

export type Lab = [l: number, a: number, b: number];

// What a colour in light looks like on screen: three's ACES curve
// (tonemapping_pars_fragment), then CIE Lab, where a distance is a difference
// somebody sees.
const IN = new THREE.Matrix3(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const OUT = new THREE.Matrix3(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const curve = (x: number) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
const root = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const tmp = new THREE.Vector3();
export function seen(r: number, g: number, b: number, exposure: number): Lab {
  tmp.set(r, g, b).multiplyScalar(exposure / 0.6).applyMatrix3(IN);
  tmp.set(curve(tmp.x), curve(tmp.y), curve(tmp.z)).applyMatrix3(OUT).clampScalar(0, 1);
  return labOf(tmp.x, tmp.y, tmp.z);
}
export function labOf(r: number, g: number, b: number): Lab {
  const x = root((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = root(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = root((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const averages = new WeakMap<THREE.Texture, THREE.Color>();
export function averageColor(map: THREE.Texture): THREE.Color {
  let sum = averages.get(map);
  if (sum) return sum;
  const data = (map.image as { data?: ArrayLike<number> } | null)?.data;
  sum = new THREE.Color(0, 0, 0);
  if (data) {
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < data.length; i += 4 * 97, n++) sum.add(c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace));
    sum.multiplyScalar(1 / n);
  } else sum.setRGB(0.5, 0.5, 0.5);
  averages.set(map, sum);
  return sum;
}

const AXES = ['x', 'y', 'z'] as const;
const KEYS = ['r', 'g', 'b'] as const;
const LIT = [0.26, 0.085, 0.05]; // light lost on its way down, per metre…
const VEIL = [0.36, 0.062, 0.04]; // …and on its way back up
const DEEP = [0.35, 0.62, 0.95];
const BODY = [[0.2, 0.05], [-0.2, 0.35], [0.2, 0.65], [-0.2, 0.95], [0.2, 1.25], [-0.2, 1.55], [0, 1.8]]; // boots to head: metres sideways and up
const DOORWAY: Lab = [8, 0, 0]; // a noclip door's black sheet

export class WallTone {
  constructor(
    private readonly boxes: ReadonlyArray<AABB>,
    private readonly drawn: ReadonlyArray<boolean>,
    protected readonly lm: Lightmap,
    private readonly albedo: (f: LmFace, p: V3) => THREE.Color, // linear, tint and floor paint included
    protected readonly light: ReturnType<typeof lowLighting>,
    protected readonly shading: Pick<MapShading, 'uIblRef' | 'uWorldSat' | 'uSatCap'>,
    private readonly sky: Lab, // where no wall is
    readonly exposure: number,
    private readonly map: { doors?: readonly DoorPair[] },
    private readonly water: Pick<PoolShade, 'uPoolLevel' | 'uPoolBox' | 'uPoolHaze'> | null = null,
  ) {}

  // Average over the body of somebody whose feet are at `at`, seen from `eye`.
  behind(eye: Vec3, at: Vec3): Lab {
    const x = at.x - eye.x;
    const z = at.z - eye.z;
    const flat = Math.hypot(x, z) || 1;
    const rays = BODY.map(([side, up]) => this.past(eye, x + (z / flat) * side, at.y + up - eye.y, z - (x / flat) * side));
    return [0, 1, 2].map((k) => rays.reduce((sum, r) => sum + r[k], 0) / rays.length) as Lab;
  }

  // The first face along eye + t·d with t > 1.
  private past(eye: Vec3, dx: number, dy: number, dz: number): Lab {
    const o: V3 = [eye.x, eye.y, eye.z];
    const d: V3 = [dx, dy, dz];
    let best = Infinity;
    let box = -1;
    let axis = 0;
    for (let i = 0; i < this.boxes.length; i++) {
      if (!this.drawn[i]) continue;
      const b = this.boxes[i];
      let near = -Infinity;
      let far = best;
      let ax = 0;
      for (let a = 0; a < 3 && near <= far; a++) {
        const k = AXES[a];
        if (Math.abs(d[a]) < 1e-9) {
          if (o[a] < b.min[k] || o[a] > b.max[k]) far = -Infinity;
          continue;
        }
        const t0 = (b.min[k] - o[a]) / d[a];
        const t1 = (b.max[k] - o[a]) / d[a];
        if (Math.min(t0, t1) > near) {
          near = Math.min(t0, t1);
          ax = a;
        }
        far = Math.min(far, Math.max(t0, t1));
      }
      if (near > far || near <= 1 || near >= best) continue;
      best = near;
      box = i;
      axis = ax;
    }
    const inTo = (w: DoorWay) => {
      const n = outward(w.from);
      const t = -outOf(w.from, eye) / (dx * n.x + dz * n.z);
      return dx * n.x + dz * n.z < 0 && t > 1 && t < best && inFrame(w.from, { x: eye.x + dx * t, y: eye.y + dy * t, z: eye.z + dz * t }, 0);
    };
    if (doorWays(this.map).some(inTo)) return DOORWAY;
    if (box < 0) return this.sky;
    return this.at(box, axis as 0 | 1 | 2, d[axis] > 0 ? -1 : 1, d, [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best]);
  }

  private at(box: number, axis: 0 | 1 | 2, sign: 1 | -1, d: V3, p: V3): Lab {
    const f = this.lm.byBox.get(box)?.find((q) => q.axis === axis && q.sign === sign && p[q.ua] >= q.u0 - 0.01 && p[q.ua] <= q.u1 + 0.01 && p[q.va] >= q.v0 - 0.01 && p[q.va] <= q.v1 + 0.01);
    if (!f) return this.sky;
    const [r, g, b] = this.wet(this.painted(f, p), d, p);
    return seen(r, g, b, this.exposure);
  }

  // The wall itself, in light, before the tone mapping. (world/flat.ts has its own.)
  protected painted(f: LmFace, p: V3): number[] {
    const { axis, sign } = f;
    const { data } = this.lm.texture.image as { data: ArrayLike<number> };
    const [u, v] = faceUv(this.lm, f, p);
    const i = (Math.floor(v * this.lm.height) * this.lm.width + Math.floor(u * this.lm.width)) * 4;
    const l = this.light;
    const up = axis === 1 ? sign * 0.5 + 0.5 : 0.5;
    const sun = Math.max(0, sign * l.uLowSunDir.value.getComponent(axis)) * (data[i + 3] / 255);
    const bake = [0, 1, 2].map((k) => (data[i + k] / 255) ** 2 * this.lm.scale);
    const lit = Math.min(1, (bake[0] * 0.2126 + bake[1] * 0.7152 + bake[2] * 0.0722) / this.shading.uIblRef.value);
    const albedo = this.albedo(f, p);
    const c = KEYS.map((k, n) =>
      albedo[k] * (bake[n] / Math.PI + l.uLowStudio.value * (0.05 + 0.95 * lit) + sun * l.uLowSun.value[k] + l.uLowGround.value[k] * (1 - up) + l.uLowSky.value[k] * up));
    // The world grade (map-material.ts): duller, and never very colourful.
    const grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    const dull = c.map((q) => grey + (q - grey) * this.shading.uWorldSat.value);
    const most = Math.max(...dull);
    const sat = most > 1e-5 ? (most - Math.min(...dull)) / most : 0;
    const k = Math.min(1, this.shading.uSatCap.value / Math.max(sat, 1e-5));
    return dull.map((q) => most - (most - q) * k);
  }

  // Through the water, looking down into it (water/shade.ts, VEIL).
  private wet(c: number[], d: V3, p: V3): number[] {
    const w = this.water;
    if (!w) return c;
    const deep = w.uPoolLevel.value - p[1];
    const box = w.uPoolBox.value;
    if (deep <= 0 || p[0] < box.x - 0.03 || p[0] > box.z + 0.03 || p[2] < box.y - 0.03 || p[2] > box.w + 0.03) return c;
    const down = -d[1] / Math.hypot(...d);
    const path = deep / Math.sqrt(1 - (1 - down * down) / 1.77);
    const far = Math.exp(-0.16 * path);
    return KEYS.map((k, n) => {
      const haze = w.uPoolHaze.value[k];
      return c[n] * Math.exp(-LIT[n] * deep - VEIL[n] * path) + (haze * DEEP[n] + haze * (1 - DEEP[n]) * far) * (1 - Math.exp(-0.24 * path));
    });
  }
}
