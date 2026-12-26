// The pool as you see and hear it: moves the level and the clock the arena
// material reads, runs the ripples, throws the splashes and tells the sound
// what to do. Loaded only on a map with water. Reads the match, never changes
// it: movement and hits know nothing of what happens here.

import * as THREE from 'three';
import { peekFxContext } from '../fx-pool';
import { waterHit } from '../fx/shot-fx';
import type { ArenaMap } from '../arena-map-data';
import type { RoomsLook } from '../world/theme-kit';
import { Lens } from './lens';
import { LOOP_SEC, waterLoops } from './loops';
import type { PoolEvent } from './pool-handle';
import { tideFor, type WaterSpec } from './pool';
import { Ripples } from './ripples';
import { roomLights } from './room-lights';
import { waterSound } from './sfx';
import type { PoolShade } from './shade';
import { bandOf, buildShore, gridFor, shoreBands, type Grid } from './shore';
import { Splashes } from './splash';
import { Surface } from './surface';
import { secondsSinceWet, tideAt, type Tide } from './tide';

const WET_ROWS = 48;
const WET_HZ = 5;
// Colours of things that aren't the building (players, guns) when the camera
// is under: a light haze, thin enough that nobody hides in it.
const UNDER_NEAR = 5;
const UNDER_FAR = 95;

type Body = { x: number; y: number; z: number; depth: number; seen: number; stroke: number; travel: number; stride: number };

export type PoolLook = {
  rooms?: RoomsLook;
  sunDir: readonly number[];
  hall: { x: number; z: number; y: number; line: number };
  fog: { color: number; near: number; far: number };
};

function dataTexture(data: Uint8Array<ArrayBuffer>, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// What three's ACES curve + exposure turns a colour into, as a linear colour:
// fog drawn straight to the canvas skips the curve.
function throughAces(c: THREE.Color, exposure: number, out: THREE.Color): THREE.Color {
  const k = exposure / 0.6;
  const r = c.r * k;
  const g = c.g * k;
  const b = c.b * k;
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const ar = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const ag = fit(0.076 * r + 0.90834 * g + 0.01566 * b);
  const ab = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return out.setRGB(
    clamp(1.60475 * ar - 0.53108 * ag - 0.07367 * ab),
    clamp(-0.10208 * ar + 1.10813 * ag - 0.00605 * ab),
    clamp(-0.00327 * ar - 0.07276 * ag + 1.07602 * ab),
    THREE.LinearSRGBColorSpace,
  );
}

export class PoolView {
  readonly group = new THREE.Group();
  private readonly spec: WaterSpec;
  private readonly grid: Grid;
  private readonly bands: number[];
  private band = -1;
  private readonly ripples: Ripples;
  private readonly surface: Surface;
  private readonly splashes: Splashes;
  readonly lens: Lens;
  private readonly rippleTex: THREE.DataTexture;
  private readonly shoreTex: THREE.DataTexture;
  private readonly wet = new Uint8Array(WET_ROWS * 4);
  private readonly wetTex: THREE.DataTexture;
  private wetAt = -1e9;
  private readonly bodies = new Map<string, Body>();
  private tide: Tide;
  private frames = 0;
  private last = -1;
  private sec = Math.random() * 500;
  private under = false;
  private lapT = 0;
  private wasWarn = false;
  private readonly haze = new THREE.Color();

  constructor(private readonly map: ArenaMap, private readonly shade: PoolShade, private readonly look: PoolLook, private readonly low: boolean, plain = false) {
    this.spec = map.water!;
    this.group.name = 'pool';
    this.grid = gridFor(this.spec, low ? 0.5 : 0.25);
    this.bands = shoreBands(map.boxes, this.spec);
    this.ripples = new Ripples(this.grid, low ? 1 / 30 : 1 / 60);
    this.rippleTex = dataTexture(this.ripples.rgba, this.grid.nx, this.grid.nz);
    this.shoreTex = dataTexture(new Uint8Array(this.grid.nx * this.grid.nz * 4), this.grid.nx, this.grid.nz);
    this.wetTex = dataTexture(this.wet, WET_ROWS, 1);
    const loops = waterLoops(low, plain);
    const s = this.shade;
    s.uPoolWave.value = loops.waves;
    s.uPoolCaustic.value = loops.caustics;
    s.uPoolPhase.value.set(0, 0, loops.frames, loops.causticFrames);
    s.uPoolRipple.value = this.rippleTex;
    s.uPoolShore.value = this.shoreTex;
    s.uPoolWet.value = this.wetTex;
    const t = this.spec.tide;
    s.uPoolWetY.value.set(t.low - 0.2, 1 / (t.high + 0.4 - (t.low - 0.2)));
    this.surface = new Surface(this.spec, shade, look.sunDir, look.hall, low);
    this.splashes = new Splashes(low ? 90 : 360);
    this.lens = new Lens(shade, low);
    this.lens.bare = plain;
    this.group.add(this.surface.mesh, this.splashes.mesh, this.lens.group);
    this.tide = tideAt(t, 0);
  }

  // Everything that happened in or near the water since the last frame.
  event(e: PoolEvent) {
    const L = this.tide.level;
    if (e.kind === 'body') return this.body(e.id, e.x, e.y, e.z, e.alive);
    if (e.kind === 'shot') {
      const { from: a, to: b } = e;
      if (a.y > L === b.y > L) return;
      const t = (L - a.y) / (b.y - a.y);
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (!this.wetAtXZ(x, z)) return;
      // A thin column where it goes in, thrown on the way it was going, and a crown.
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
      const px = ((b.x - a.x) / len) * 1.8, pz = ((b.z - a.z) / len) * 1.8;
      this.ripples.push(x, z, 1.0, -8, 0.75);
      this.splashes.burst(x, L, z, this.low ? 8 : 24, 7.6, 0.45, 0.08, px, pz);
      this.splashes.burst(x, L, z, this.low ? 6 : 22, 3.6, 2.1, 0.2, px * 0.5, pz * 0.5);
      this.splashes.add(x, L + 0.2, z, px * 0.3, 2.6, pz * 0.3, 0.5, 0.55, true);
      let scene: THREE.Object3D = this.group;
      while (scene.parent) scene = scene.parent;
      const ctx = peekFxContext(scene as THREE.Scene);
      if (ctx) waterHit(ctx, x, L, z, px / 1.8, pz / 1.8);
      waterSound.sink.world('shot', x, L, z, 0.8);
      return;
    }
    // A boost: its blast reaches the surface as a plume.
    const d = L - e.at.y;
    if (d < -1.5 || !this.wetAtXZ(e.at.x, e.at.z)) return;
    const k = Math.max(0.25, 1 - Math.max(0, d) / 7) * (d < 0 ? 1 + d / 1.5 : 1);
    this.ripples.push(e.at.x, e.at.z, 1.5, 11 * k, 0.95);
    this.splashes.burst(e.at.x, L, e.at.z, this.low ? 22 : 90, 9.5 * k, 2.4, 0.7);
    for (let i = 0; i < (this.low ? 3 : 9); i++) {
      this.splashes.add(e.at.x + (Math.random() - 0.5) * 0.9, L + 0.2, e.at.z + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 1.6, (4 + Math.random() * 4) * k, (Math.random() - 0.5) * 1.6, 0.35 + Math.random() * 0.3, 0.7 + Math.random() * 0.4, true);
    }
    waterSound.sink.world('plume', e.at.x, L, e.at.z, k);
  }

  private wetAtXZ(x: number, z: number): boolean {
    const s = this.spec;
    if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) return false;
    const L = this.tide.level;
    for (let i = 2; i < this.map.boxes.length; i++) {
      const b = this.map.boxes[i];
      if (b.min.y < L && b.max.y > L && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) return false;
    }
    return true;
  }

  private body(id: string, x: number, y: number, z: number, alive: boolean) {
    const L = this.tide.level;
    const s = this.spec;
    const inside = x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1;
    const depth = inside ? L - y : -1;
    const b = this.bodies.get(id);
    if (!alive || !b || Math.hypot(b.x - x, b.y - y, b.z - z) > 4) {
      if (alive) this.bodies.set(id, { x, y, z, depth, seen: this.frames, stroke: 0, travel: 0, stride: 0 });
      else this.bodies.delete(id);
      return;
    }
    const dx = x - b.x;
    const dy = y - b.y;
    const dz = z - b.z;
    const moved = Math.hypot(dx, dz);
    const dt = Math.max(1 / 240, (this.sec - b.stroke));
    b.stroke = this.sec;
    b.seen = this.frames;
    const vy = dy / dt;
    const vh = moved / dt;
    if (depth > 0 && b.depth <= 0) {
      const hard = Math.min(1, Math.hypot(Math.min(0, vy), vh * 0.35) / 15);
      this.ripples.push(x, z, 0.5 + hard * 0.7, -4 - hard * 12, 0.35 + hard * 0.65);
      this.splashes.burst(x, L, z, Math.round((this.low ? 14 : 50) * (0.25 + hard)), 2.5 + hard * 5, 1 + hard * 1.6, 0.35, dx / dt * 0.3, dz / dt * 0.3);
      if (hard > 0.35) for (let i = 0; i < (this.low ? 1 : 4); i++) this.splashes.add(x, L + 0.2, z, (Math.random() - 0.5) * 2, 2 + hard * 3, (Math.random() - 0.5) * 2, 0.3 + hard * 0.3, 0.6, true);
      waterSound.sink.world(vy < -9 ? 'in-big' : 'in', x, L, z, 0.3 + hard * 0.7);
    } else if (depth <= 0 && b.depth > 0) {
      this.ripples.push(x - dx, z - dz, 0.6, 5, 0.4);
      this.splashes.burst(x, L, z, this.low ? 6 : 20, 2.2 + Math.max(0, vy) * 0.25, 0.7, 0.3, dx / dt * 0.35, dz / dt * 0.35);
      waterSound.sink.world('out', x, L, z, 0.7);
    } else if (depth > 0 && depth < 2.3 && moved > 0) {
      // Moving at the surface: a wake, denser the faster you go.
      b.travel += moved;
      b.stride += moved;
      if (b.stride > (depth < 1.2 ? 2.6 : 3.8)) {
        b.stride = 0;
        waterSound.sink.world(depth < 1.2 ? 'wade' : 'swim', x, L, z, 0.25 + Math.min(1, vh / 14) * 0.45);
      }
      const plane = vh > 11 && depth < 0.9;
      if (b.travel > (plane ? 0.35 : 0.5)) {
        b.travel = 0;
        const k = Math.min(1, vh / 14) * (depth < 2 ? 1 : 0.35);
        this.ripples.push(x, z, 0.55, -3.4 * k, 0.24 * k + (plane ? 0.4 : 0));
        if (plane) this.splashes.burst(x, L, z, this.low ? 3 : 9, 2.6, 1.6, 0.25, dx / dt * 0.4, dz / dt * 0.4);
        else if (Math.random() < 0.3) this.splashes.burst(x, L, z, 2, 1.5, 0.6, 0.3, dx / dt * 0.3, dz / dt * 0.3);
      }
    }
    b.x = x;
    b.y = y;
    b.z = z;
    b.depth = depth;
  }

  // Called as the scene starts to draw.
  frame(matchMs: number, camera: THREE.Camera, direct: boolean, exposure: number, fog: THREE.Fog | null) {
    const now = performance.now() / 1000;
    const dt = this.last < 0 ? 1 / 60 : Math.min(0.1, now - this.last);
    if (this.last < 0 || dt > 0.001) this.advance(matchMs, dt);
    this.last = now;
    if (this.look.rooms) roomLights(this.shade, this.look.rooms, matchMs, this.lens.reduced);

    // Which side of the surface is the camera on? (Camera of this very draw.)
    const p = camera.matrixWorld.elements;
    const s = this.spec;
    const L = this.tide.level;
    const under = p[12] > s.x0 && p[12] < s.x1 && p[14] > s.z0 && p[14] < s.z1 && p[13] < L;
    this.shade.uPoolUnder.value = under ? 1 : 0;
    if (under !== this.under) {
      this.under = under;
      if (!under) this.lens.surfaced();
      waterSound.sink.under(under);
    }
    this.lens.frame(camera, under, dt);
    if (fog) {
      if (under) {
        const haze = this.shade.uPoolHaze.value;
        if (direct) throughAces(haze, exposure, fog.color);
        else fog.color.copy(haze);
        fog.near = UNDER_NEAR;
        fog.far = UNDER_FAR;
      } else {
        fog.color.copy(this.haze.setHex(this.look.fog.color));
        fog.near = this.look.fog.near;
        fog.far = this.look.fog.far;
      }
    }
  }

  private advance(matchMs: number, dt: number) {
    this.frames++;
    this.sec += dt;
    const sh = this.shade;
    this.tide = tideFor(this.map, matchMs)!;
    const L = this.tide.level;
    sh.uPoolLevel.value = L;
    sh.uPoolSec.value = this.sec % 3000;
    const u = (this.sec / LOOP_SEC) % 1;
    sh.uPoolPhase.value.x = u * sh.uPoolPhase.value.z;
    sh.uPoolPhase.value.y = u * sh.uPoolPhase.value.w;

    const band = bandOf(this.bands, L);
    if (band !== this.band) {
      this.band = band;
      const shore = buildShore(this.map.boxes, this.grid, L + 0.001);
      (this.shoreTex.image.data as Uint8Array).set(shore.data);
      this.shoreTex.needsUpdate = true;
      this.ripples.setSolid(shore.solid);
    }
    if (this.sec - this.wetAt > 1 / WET_HZ || this.sec < this.wetAt) {
      this.wetAt = this.sec;
      const y0 = sh.uPoolWetY.value.x;
      const h = 1 / sh.uPoolWetY.value.y;
      for (let i = 0; i < WET_ROWS; i++) this.wet[i * 4] = (secondsSinceWet(this.spec.tide, matchMs, y0 + ((i + 0.5) / WET_ROWS) * h) / 60) * 255;
      this.wetTex.needsUpdate = true;
    }

    // The pumps: amber light before the tide rises and while it does.
    const { phase, rate } = this.tide;
    const amber = phase === 'warn' ? 0.55 + 0.45 * Math.sin(this.tide.t * Math.PI * 9) : phase === 'rise' ? Math.max(0, 0.6 - this.tide.t * 0.8) : 0;
    sh.uPoolWarn.value += (amber - sh.uPoolWarn.value) * (1 - Math.exp(-7 * dt));
    if ((phase === 'warn') !== this.wasWarn) {
      this.wasWarn = phase === 'warn';
      if (this.wasWarn) waterSound.sink.pumps();
    }
    const rush = Math.min(1, Math.abs(rate) / 0.32);
    this.surface.rush = rush;
    waterSound.sink.rising(rate > 0 ? rush : 0);
    waterSound.sink.draining(rate < 0 ? rush : 0);

    // Small laps so the pool never lies still, more while the level moves.
    this.lapT -= dt;
    if (this.lapT <= 0) {
      this.lapT = this.low ? 0.5 : 0.22;
      const x = s2(this.spec.x0, this.spec.x1);
      const z = s2(this.spec.z0, this.spec.z1);
      this.ripples.push(x, z, 0.9 + Math.random(), (Math.random() - 0.5) * (1.1 + rush * 3), rush * 0.12);
      // The pumps push up through the middle of the well; the drain pulls down.
      const w = this.spec.well;
      if (rate > 0) {
        this.ripples.push(w.x + s2(-0.9, 0.9), w.z + s2(-0.9, 0.9), 1.5, 8 * rush, 0.28 * rush);
        this.splashes.burst(w.x + s2(-0.6, 0.6), L, w.z + s2(-0.6, 0.6), this.low ? 2 : 6, 2.2 * rush, 0.9, 0.4);
      } else if (rate < 0) this.ripples.push(w.x + Math.cos(this.sec * 3) * 0.5, w.z + Math.sin(this.sec * 3) * 0.5, 1.2, -7 * rush, 0.3 * rush);
    }
    this.splashes.step(dt, L, (x, z) => this.ripples.push(x, z, 0.3, -1.4, 0.12));
    this.ripples.step(dt);
    if (this.ripples.dirty) {
      this.ripples.dirty = false;
      this.rippleTex.needsUpdate = true;
    }
    for (const [id, b] of this.bodies) if (this.frames - b.seen > 60) this.bodies.delete(id);
  }

  dispose() {
    this.rippleTex.dispose();
    this.shoreTex.dispose();
    this.wetTex.dispose();
    for (const m of [this.surface.mesh, this.splashes.mesh]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.lens.dispose();
    if (this.under) waterSound.sink.under(false);
    waterSound.sink.rising(0);
    waterSound.sink.draining(0);
  }
}

const s2 = (a: number, b: number) => a + Math.random() * (b - a);
