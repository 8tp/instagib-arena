import * as THREE from 'three';
import type { KillEffectStyle, SpawnEffectStyle } from './cosmetics';
import {
  disposeFxContext,
  getFxContext,
  peekFxContext,
  getFxQuality,
  setFxQuality,
  type FxContext,
  type FxPool,
} from './fx-pool';
import { liveViewmodelMuzzle } from './fx/rail-state';
import { killBlast } from './fx/finishers';
import { findDeath, killStep, noteKill, shotThrough, viewPos, type Struck } from './fx/fx-settings';
import { hitPop, muzzleBlast, wallHit } from './fx/shot-fx';
import type { Surface } from './fx/surfaces';
import type { AABB } from './types';

// ─────────────────────────────────────────────────────────────────────────
// Burst recipes on top of the shared per-scene FX pool (see fx-pool.ts). No
// geometry or material is created here — every primitive claims an instance
// slot from the pool, so a burst is allocation-free and draws in 2-3 calls.
// Growth is expressed as a frame-rate-independent exponential, and the fades
// are baked into instance colour. Shots, walls and kills: fx/shot-fx.ts, fx/finishers.ts.
// ─────────────────────────────────────────────────────────────────────────

const TWO_PI = Math.PI * 2;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
// Rings lie flat in the horizontal plane: the torus's +Z axis → world +Y.
const FLAT = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, UP);

// Brightness gains on top of the style colours.
const CORE_GAIN = 1.6;
const MOTE_GAIN = 1.15;

// The old per-frame `scale *= 1 + g·dt` at 60 fps equals e^{k·t} with this k.
const growRate = (g: number) => 60 * Math.log(1 + g / 60);

// ── Primitives ──────────────────────────────────────────────────────────────

type SprayOpts = {
  count: number;
  y: number; // origin offset above `y`
  radial: [number, number]; // base + random horizontal speed
  up: [number, number]; // base + random vertical speed
  size: number;
  life: number;
  gravity: number;
  fadePow: number;
};

// Radial mote spray: `count` (thinned by quality) icosahedron motes flung out
// and up from a point above the origin.
function spray(pool: FxPool, x: number, y: number, z: number, color: number, o: SprayOpts) {
  const count = Math.max(2, Math.round(o.count * getFxQuality()));
  for (let i = 0; i < count; i++) {
    const p = pool.alloc('ico');
    if (!p) return;
    p.x = x; p.y = y + o.y; p.z = z;
    p.setScale(o.size);
    const theta = Math.random() * TWO_PI;
    const radial = o.radial[0] + Math.random() * o.radial[1];
    p.vx = Math.cos(theta) * radial;
    p.vy = o.up[0] + Math.random() * o.up[1];
    p.vz = Math.sin(theta) * radial;
    p.gravity = o.gravity;
    p.life = o.life;
    p.fadePow = o.fadePow;
    p.setColor(color, MOTE_GAIN);
  }
}

// ── Kills ───────────────────────────────────────────────────────────────────
// Drawn by fx/finishers.ts, in the killer's style (cosmetics.ts) and rail color, and the
// victim's own color for its paint.

const kTint = new THREE.Color(); // the killer's rail (or the style's own)
const pendingTint = new THREE.Color();
const kBody = new THREE.Color(); // the victim's own color (the burst's, when unknown)
const kTmp = new THREE.Color();
const struck: Struck = { dx: 0, dy: 0, dz: -1, x: 0, y: 0, z: 0, far: 0 };

// A thin, bright, fast shockwave flat on the floor (textured annulus — no
// thick torus "pool toy").
function groundRing(pool: FxPool, x: number, y: number, z: number, c: THREE.Color, gain: number, r0: number, grow: number, life: number, fadePow: number, delay = 0) {
  const p = pool.alloc('ring');
  if (!p) return;
  p.x = x; p.y = y + 0.03; p.z = z;
  p.setScale(r0 / 0.31); // the ring texture's bright annulus sits at ~0.31 of the quad
  p.setQuaternion(FLAT);
  p.grow = growRate(grow);
  p.life = life;
  p.fadePow = fadePow;
  p.delay = delay;
  p.setRGB(c.r * gain, c.g * gain, c.b * gain);
}

// Style key colours used when no victim tint is given.
const STYLE_KEY: Partial<Record<KillEffectStyle, number>> = {
  pulse: 0x3fb4ff, nova: 0x9fdcff, starburst: 0x8ad8ff, voxel: 0x7fe6ff, gibstorm: 0xff7a55,
  derez: 0x39d8ff, shatter: 0xbfe6ff,
};

// Every rail colour bursts equally bright: dark hues are paled, bright ones
// turned down, to the brightness of the stock blue.
const KEY_LIGHT = 0.35;
export function evenLight(c: THREE.Color): THREE.Color {
  const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (light > KEY_LIGHT) return c.multiplyScalar(KEY_LIGHT / light);
  return c.lerp(kTmp.setRGB(1, 1, 1), (KEY_LIGHT - light) / (1 - light));
}

function setKillPalette(style: KillEffectStyle, tint: THREE.Color | number | null | undefined) {
  if (tint instanceof THREE.Color) kTint.copy(tint);
  else if (typeof tint === 'number') kTint.setHex(tint);
  else kTint.setHex(STYLE_KEY[style] ?? 0x3fb4ff);
  // Keep the key saturated but never too dark to see: lift its peak to 1.
  const peak = Math.max(kTint.r, kTint.g, kTint.b, 1e-3);
  kTint.multiplyScalar(1 / peak);
  if (typeof tint === 'number') evenLight(kTint);
}

// ── Spawn-in styles ─────────────────────────────────────────────────────────
// A materialize burst at a (re)spawn point. `at` is the player's FEET. Rule:
// it reads as ENERGY (thin bright rings, a hairline column) and is short —
// the player spawning inside it must stay clearly visible. No thick floor
// discs, no opaque slabs; all flush with the floor or thinner than a limb.

const sHot = new THREE.Color();
const sCol = new THREE.Color();

// A thin horizontal ring that scans up the body from the feet to the head.
function scanRing(pool: FxPool, at: THREE.Vector3, c: THREE.Color, gain: number, life: number, delay = 0) {
  const p = pool.alloc('torusThin');
  if (!p) return;
  p.x = at.x; p.y = at.y + 0.05; p.z = at.z;
  p.vy = 1.75 / life; // feet → head over its life
  p.setScale(0.42);
  p.setQuaternion(FLAT);
  p.life = life;
  p.fadePow = 1.2;
  p.delay = delay;
  p.setRGB(c.r * gain, c.g * gain, c.b * gain);
}

// A hairline light column (much thinner than the body; see-through).
function hairColumn(pool: FxPool, at: THREE.Vector3, c: THREE.Color, gain: number, life: number) {
  const p = pool.alloc('column');
  if (!p) return;
  p.x = at.x; p.y = at.y + 1.3; p.z = at.z;
  p.setScale(0.09, 2.6, 0.09);
  p.life = life;
  p.grow = growRate(-2);
  p.fadePow = 1.8;
  p.setRGB(c.r * gain, c.g * gain, c.b * gain);
}

// Teleport (default): thin floor rings, a scan ring up the body, a hairline
// column and a few motes — gone in ~0.35 s.
function spawnBeamIn(ctx: FxContext, at: THREE.Vector3, fp: boolean) {
  const pool = ctx.pool;
  sHot.setHex(0xa8f0ff);
  sCol.setHex(0x37a6ff);
  groundRing(pool, at.x, at.y, at.z, sCol, 2.2, 0.3, 5, 0.32, 1.4);
  if (fp) return; // first person: nothing rises through the camera
  groundRing(pool, at.x, at.y, at.z, sHot, 1.6, 0.2, 3, 0.26, 1.6, 0.05);
  scanRing(pool, at, sHot, 1.8, 0.3);
  hairColumn(pool, at, sHot, 1.6, 0.2);
  spray(pool, at.x, at.y, at.z, 0xa8f0ff, { count: 8, y: 0.1, radial: [0.4, 0.5], up: [3.5, 2], size: 0.035, life: 0.35, gravity: 4, fadePow: 1.2 });
}

// Shockwave: a hard double thin ground ring racing out. Low + wide.
function spawnRing(ctx: FxContext, at: THREE.Vector3) {
  const pool = ctx.pool;
  sHot.setHex(0xbfeaff);
  groundRing(pool, at.x, at.y, at.z, sHot, 2.4, 0.3, 9, 0.3, 1.3);
  groundRing(pool, at.x, at.y, at.z, sHot, 1.5, 0.2, 6, 0.36, 1.5, 0.06);
  spray(pool, at.x, at.y, at.z, 0x8ad8ff, { count: 8, y: 0.08, radial: [2.2, 1.4], up: [1, 1], size: 0.04, life: 0.3, gravity: 7, fadePow: 1.2 });
}

// Cinder: a thin warm floor ring, a warm scan ring and rising embers.
function spawnEmberIn(ctx: FxContext, at: THREE.Vector3, fp: boolean) {
  const pool = ctx.pool;
  sHot.setHex(0xffb15a);
  sCol.setHex(0xff7b3a);
  groundRing(pool, at.x, at.y, at.z, sCol, 2.2, 0.28, 5, 0.32, 1.4);
  if (fp) return; // first person: nothing rises through the camera
  scanRing(pool, at, sHot, 1.8, 0.3);
  spray(pool, at.x, at.y, at.z, 0xff7b3a, { count: 12, y: 0.1, radial: [0.3, 0.7], up: [3, 2.5], size: 0.035, life: 0.4, gravity: 6, fadePow: 1.1 });
}

// Rift: a hairline violet tear that flares, with motes drawn inward.
function spawnRift(ctx: FxContext, at: THREE.Vector3, fp: boolean) {
  const pool = ctx.pool;
  sHot.setHex(0xe9d5ff);
  sCol.setHex(0xa855f7);
  groundRing(pool, at.x, at.y, at.z, sCol, 2.2, 0.26, 6, 0.32, 1.4);
  if (fp) return; // first person: no tear / motes through the camera
  const slab = pool.alloc('box');
  if (slab) {
    slab.x = at.x; slab.y = at.y + 1.05; slab.z = at.z;
    slab.setScale(0.025, 2.1, 0.025);
    slab.life = 0.24;
    slab.fadePow = 1.8;
    slab.setRGB(sHot.r * CORE_GAIN, sHot.g * CORE_GAIN, sHot.b * CORE_GAIN);
  }
  const n = 8;
  for (let i = 0; i < n; i++) {
    const p = pool.alloc('mote');
    if (!p) break;
    const theta = (i / n) * TWO_PI;
    const dx = Math.cos(theta);
    const dz = Math.sin(theta);
    p.x = at.x + dx * 0.6; p.y = at.y + 0.9; p.z = at.z + dz * 0.6;
    p.setScale(0.08);
    p.vx = dx * -2.0; p.vy = 1.2; p.vz = dz * -2.0;
    p.life = 0.3;
    p.fadePow = 1.0;
    p.setRGB(sCol.r * 1.6, sCol.g * 1.6, sCol.b * 1.6);
  }
}

// Signed For: a cardboard box has landed, and its four sides fall open. It is lower than
// the hips, and whoever stands in it is drawn over it (fx-pool.ts SOLID).
const CARD = [0xc99a63, 0xb98850, 0xd2a570, 0xb98850] as const;
const pAt = new THREE.Vector3();
const pTurn = new THREE.Quaternion();
function spawnParcel(ctx: FxContext, at: THREE.Vector3, fp: boolean) {
  const pool = ctx.pool;
  const W = 0.86, H = 0.66, turn = Math.random() * TWO_PI;
  for (let i = 0; i < 4; i++) {
    const p = pool.alloc('panel');
    if (!p) break;
    const a = turn + (i * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a);
    p.x = at.x + s * W * 0.5; p.y = at.y + 0.02; p.z = at.z + c * W * 0.5;
    p.setQuaternion(pTurn.setFromAxisAngle(UP, a));
    p.setScale(W, H, i ? H : H * 1.25); // the first has the address on it
    // It turns outwards round its lower edge.
    p.sax = c; p.say = 0; p.saz = -s;
    p.hinge = Math.PI / 2 - 0.03; p.hingeT = 0.24;
    p.life = 0.85;
    p.scaleFade = true;
    p.setColor(CARD[i]);
  }
  // Dust from under it.
  for (let i = 0; i < 8; i++) {
    const p = pool.alloc('puff');
    if (!p) break;
    const a = turn + (i / 8) * TWO_PI, c = Math.cos(a), s = Math.sin(a);
    p.x = at.x + c * 0.5; p.y = at.y + 0.08; p.z = at.z + s * 0.5;
    p.vx = c * 3.4; p.vz = s * 3.4; p.vy = 0.4;
    p.drag = 6;
    p.setScale(0.24);
    p.swell = 0.8; p.swellRate = 10;
    p.hard = 1;
    p.life = 0.34;
    p.rot = a * 3;
    p.scaleFade = true;
    p.setColor(i % 2 ? 0xcdbda2 : 0xb7a488);
  }
  if (fp) return; // first person: nothing rises through the camera
  // Paper it was packed in.
  for (let i = 0; i < 12; i++) {
    const p = pool.alloc('flake');
    if (!p) break;
    const a = Math.random() * TWO_PI, r = 0.3 + Math.random() * 0.25;
    pAt.set(Math.cos(a), 0, Math.sin(a));
    p.x = at.x + pAt.x * r; p.y = at.y + 0.35; p.z = at.z + pAt.z * r;
    p.vx = pAt.x * (1.6 + Math.random()); p.vz = pAt.z * (1.6 + Math.random()); p.vy = 2.6 + Math.random() * 1.8;
    p.drag = 2.4; p.gravity = 11;
    p.floor = at.y + 0.01;
    p.setScale(0.07, 0.13, 1);
    p.randomOrientation();
    p.randomSpin(6 + Math.random() * 8);
    p.life = 0.6 + Math.random() * 0.25;
    p.scaleFade = true;
    p.setColor(i % 3 ? 0xf0e7d6 : 0xd9c7a6);
  }
}

// ── Weapon flashes ──────────────────────────────────────────────────────────

const tmpMuzzle = new THREE.Vector3();

// The flash at a muzzle. For your own shot the gun carries its flare on the barrel
// (fx/flare.ts), so here the world part moves to that real muzzle and stays small.
function muzzleFlash(ctx: FxContext, at: THREE.Vector3, color: number, dir: THREE.Vector3 | undefined, ownShot: boolean) {
  // Only the local player's own shot snaps to the viewmodel barrel (an enemy
  // firing from 1–2 m away used to have its flash drawn on your gun).
  const own = ownShot && liveViewmodelMuzzle(tmpMuzzle);
  const p = own ? tmpMuzzle : at;
  muzzleBlast(ctx, p.x, p.y, p.z, dir && dir.lengthSq() > 1e-6 ? dir : null, tmpColor.setHex(color), own);
}

const tmpColor = new THREE.Color();
const PLAIN_WALL: Surface = { stuff: 'stone', dust: 0xb0aca4, lit: 0.6 };

// Where a rail beam ends on the map, at `point` on a face with unit `normal`, the beam
// travelling along unit `dir` (fx/shot-fx.ts). Called by weapon.ts for every beam that
// ends on the map (never for beams that stop on a player).
export function spawnRailImpact(
  scene: THREE.Scene,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  dir: THREE.Vector3,
  core: number,
  helix: number,
  faceBox?: AABB,
  surface: Surface = PLAIN_WALL,
  own = false,
) {
  wallHit(getFxContext(scene), point, normal, dir, core, helix, surface, faceBox, own);
}

// ── Manager ─────────────────────────────────────────────────────────────────

export class EffectsManager {
  // 1 = full particle counts + decals + light pulses; 0.5 (low-spec) thins
  // sprays and turns decals / light pulses off. Shared across scenes.
  setQuality(q: number) {
    setFxQuality(q);
  }

  // A small pop: a robot that was struck, something that opens. Optional `normal` throws it
  // off a surface.
  spawnHitFlash(scene: THREE.Scene, at: THREE.Vector3, color = 0x99ddff, normal?: THREE.Vector3) {
    hitPop(getFxContext(scene), at.x, at.y, at.z, tmpColor.setHex(color), normal);
  }

  // Muzzle flash at the gun muzzle on fire. `dir` (the beam direction, any
  // length) orients the discharge ring; without it the ring faces the camera.
  spawnMuzzleFlash(scene: THREE.Scene, at: THREE.Vector3, color = 0x9fe8ff, dir?: THREE.Vector3, own = false) {
    muzzleFlash(getFxContext(scene), at, color, dir, own);
  }

  // The killer's finisher burst at `at` (the victim's body centre). `rail` =
  // the killer's rail colour: sparks, rings and flash take it, so a frag looks
  // like its shooter's; the pieces keep the victim's colour (gibs.ts). The
  // burst waits one frame for the body that bursts this frame near `at`
  // (GibBurst.start → noteDeath) and adopts its rendered position (remote
  // bodies are interpolation-delayed, the kill event's victimPos is not), and
  // its colour when no rail colour is known; no body → at `at`. A ready-made
  // colour (previews, icons) bursts at once.
  spawnKillBurst(
    scene: THREE.Scene,
    at: THREE.Vector3,
    headshot = false,
    style: KillEffectStyle = 'pulse',
    rail: number | THREE.Color | null = null,
  ) {
    noteKill(at.x, at.y, at.z, headshot);
    for (const q of this.pending) {
      if (q.busy || rail instanceof THREE.Color) continue;
      q.busy = true;
      q.scene = scene;
      q.at.copy(at);
      q.headshot = headshot;
      q.style = style;
      q.rail = rail;
      return;
    }
    this.burstNow(scene, at, headshot, style, rail);
  }

  private burstNow(scene: THREE.Scene, at: THREE.Vector3, headshot: boolean, style: KillEffectStyle, tint?: THREE.Color | number | null, body?: THREE.Color) {
    const ctx = getFxContext(scene);
    setKillPalette(style, tint);
    kBody.copy(body ?? kTint);
    if (!shotThrough(at.x, at.y, at.z, struck)) {
      // Nobody's rail (a preview, the edge of the map): away from whoever looks.
      const dx = viewPos.set ? at.x - viewPos.x : 0, dz = viewPos.set ? at.z - viewPos.z : -1, l = Math.hypot(dx, dz) || 1;
      struck.dx = dx / l; struck.dy = 0; struck.dz = dz / l;
      struck.x = at.x; struck.y = at.y + 0.2; struck.z = at.z;
    }
    killBlast(ctx, style, struck, kBody, kTint, headshot, killStep(at.x, at.y, at.z));
  }

  // Bursts waiting one frame for their victim's body (see spawnKillBurst).
  private readonly pending = Array.from({ length: 8 }, () => ({
    busy: false,
    scene: null as THREE.Scene | null,
    at: new THREE.Vector3(),
    headshot: false,
    style: 'pulse' as KillEffectStyle,
    rail: null as number | null,
  }));

  private flushPending(scene: THREE.Scene) {
    for (const q of this.pending) {
      if (!q.busy || q.scene !== scene) continue;
      q.busy = false;
      q.scene = null;
      const d = findDeath(q.at.x, q.at.y, q.at.z, 3, 250);
      if (d) {
        q.at.set(d.x, d.y, d.z);
        pendingTint.setRGB(d.r, d.g, d.b);
      }
      this.burstNow(scene, q.at, q.headshot, q.style, q.rail ?? (d ? pendingTint : null), d ? pendingTint : undefined);
    }
  }

  // Cosmetic-only materialize burst at a (re)spawn point; `beam` is the default.
  // `firstPerson`: the LOCAL player's own spawn, seen from eye height inside
  // it — only the ground ring. The column/slab, torso flash and rising motes
  // all pass through the camera and fill the screen with translucent shapes.
  spawnInBurst(scene: THREE.Scene, at: THREE.Vector3, style: SpawnEffectStyle = 'beam', firstPerson = false) {
    const ctx = getFxContext(scene);
    switch (style) {
      case 'ring': return spawnRing(ctx, at);
      case 'ember': return spawnEmberIn(ctx, at, firstPerson);
      case 'rift': return spawnRift(ctx, at, firstPerson);
      case 'parcel': return spawnParcel(ctx, at, firstPerson);
      case 'beam':
      default: return spawnBeamIn(ctx, at, firstPerson);
    }
  }

  step(dt: number, scene: THREE.Scene) {
    this.flushPending(scene);
    const ctx = getFxContext(scene);
    ctx.managed = true;
    ctx.step(dt);
  }

  // Create the scene's FX context up front (its two permanent point lights
  // included), so the first frames compile every lit material with the final
  // light count instead of re-keying them all when the first effect appears.
  warm(scene: THREE.Scene) {
    getFxContext(scene);
  }

  // Clears every live effect (map switch) but KEEPS the pooled GPU resources
  // and the point lights — removing the lights re-keys (recompiles) every lit
  // material on the next frame.
  clear(scene: THREE.Scene) {
    for (const q of this.pending) if (q.scene === scene) { q.busy = false; q.scene = null; }
    peekFxContext(scene)?.clear();
  }

  // Clears every live effect and releases the scene's pooled GPU resources
  // (teardown).
  dispose(scene: THREE.Scene) {
    for (const q of this.pending) if (q.scene === scene) { q.busy = false; q.scene = null; }
    disposeFxContext(scene);
  }
}
