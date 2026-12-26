import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildStandard } from './standard';

// ─────────────────────────────────────────────────────────────────────────
// Railgun geometry (procedural, no asset). A chunky Q3-style rail: a heavy
// receiver with heat-sink fins on top and a charge window in each flank, a
// rear capacitor in a strut cage, a skeletal stock, an angled rubber grip, and
// an accelerator — a glowing energy core running the whole barrel in an
// open-top channel (vented side walls on a keel), ringed by four bold coils,
// ending in a pronged emitter.
//
// Every part is merged into ONE geometry per LOD (built once, module-cached,
// shared by every gun). A `gun` vec3 attribute tells the surface shader
// (gun-material.ts) what each triangle is:
//   x = part id (PART below)
//   y = edge flag, 1 on chamfer faces (machined edge highlight), else 0
//   z = pattern mapping: the lathe axis height (cylindrical UVs around the
//       barrel) or NO_AXIS for flat box-projected parts.
//
// MODEL SPACE (stable — third-person hand sockets depend on it):
//   origin = the grip / trigger point (the right palm sits just below and
//            behind it, around (0, -0.12, 0.09)); forward = -Z; up = +Y;
//   symmetric about X = 0; 1 unit = 1 m at scale 1, ~1.36 long (butt +0.45
//   → prong tips -0.92), muzzle marker at (0, BARREL_Y, MUZZLE_Z).
// ─────────────────────────────────────────────────────────────────────────

export const PART = {
  BODY: 0, // receiver shell — the finish pattern's main canvas
  METAL: 1, // gunmetal frame, rails, coil housings
  METAL_LT: 2, // bright machined bits: fins, prongs, bezels, struts
  RUBBER: 3, // grip, pads, dark recesses + apertures
  CARBON: 4, // stock bars + foregrip
  GLOW: 5, // accent status strips + emitter ring (the Game's glow knob)
  CORE: 6, // the energy core down the barrel
  WINDOW: 7, // side charge windows (a segmented charge gauge)
  CAP: 8, // rear capacitor core
  COIL0: 9, // coils: COIL0 + i, i = 0 front (muzzle) … COIL_COUNT-1 back (lights first)
  PAINT: 13, // painted plates: the gun's second colour, chipped at the edges
  VENT: 14, // heat sinks + the chamber: glow after a shot, cool over the recharge
} as const;

// Moving parts. Each vertex carries one id (`move` attribute); gun-material.ts
// shifts it in the vertex shader from uMove / uSpin, so the gun stays one draw.
export const MOVE = {
  NONE: 0,
  BREECH: 1, // slides back on the shot
  PUMP: 2, // the foregrip, worked by the left hand
  TRIGGER: 3,
  FINS: 4, // heat sinks lift to breathe
  PRONGS: 5, // the emitter's prongs open
  COIL0: 6, // coil rotors, COIL0 + i
} as const;
export const TRAVEL = { breech: 0.056, pump: 0.05, trigger: 0.007, fins: 0.007, prongs: 0.007 } as const;

export const COIL_COUNT = 4;
export const BARREL_Y = 0.03;
export const MUZZLE_Z = -0.9;
// Coil centres, index 0 = front (relights last on the recharge).
export const COIL_Z = [-0.655, -0.56, -0.465, -0.37] as const;
export const COIL_R = 0.066; // glowing band's outer radius
export const CORE_R = 0.016;
export const CORE_Y = BARREL_Y + 0.012; // rides high in the barrel channel
export const CORE_Z = [-0.862, -0.27] as const; // front, back
// Charge window (each flank), filling rear → front with the charge.
export const WINDOW_Z = [0.006, -0.136] as const; // rear, front
export const NO_AXIS = -10;

export type GunLod = 'high' | 'low';

// Where the Tracked kill counter (tracker.ts) seats on the standard gun: the
// lower −X flank of the receiver, under the charge window (the flank the
// first-person view sees). Model space; the module's local x = 0 is the flank.
export type TrackerMount = { position: [number, number, number]; rotationY?: number; scale?: number };
export const TRACKER_MOUNT: TrackerMount = { position: [-0.051, -0.013, -0.035] };

export type V3 = [number, number, number];
type EdgeMode = 'hull' | 'none' | 'all';

// A box with every edge chamfered by `c` (convex hull of the 24 cut corners):
// flat-shaded bevels that catch a highlight on each edge.
export function chamferBox(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2;
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pts.push(
          new THREE.Vector3(sx * x, sy * (y - c), sz * (z - c)),
          new THREE.Vector3(sx * (x - c), sy * y, sz * (z - c)),
          new THREE.Vector3(sx * (x - c), sy * (y - c), sz * z),
        );
      }
    }
  }
  return new ConvexGeometry(pts);
}

// Hull through chamfered rectangles ("stations") along Z: tapered receivers,
// wedges and stocks. Each station is [z, width, height, yCentre]; the first and
// last get a chamfered end face.
export function stationPrism(stations: Array<[number, number, number, number]>, c: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const ring = (z: number, w: number, h: number, yc: number) => {
    const x = w / 2, y = h / 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        pts.push(new THREE.Vector3(sx * x, yc + sy * (y - c), z), new THREE.Vector3(sx * (x - c), yc + sy * y, z));
      }
    }
  };
  stations.forEach(([z, w, h, yc], i) => {
    const end = i === 0 ? 1 : i === stations.length - 1 ? -1 : 0;
    if (end === 0) {
      ring(z, w, h, yc);
      return;
    }
    const dir = Math.sign(stations[i === 0 ? 1 : i - 1][0] - z) || 1;
    ring(z + dir * c, w, h, yc);
    ring(z, w - 2 * c, h - 2 * c, yc);
  });
  return new ConvexGeometry(pts);
}

// Surface of revolution about the Z axis from a [radius, z] profile, one band
// per profile segment so each band keeps its own normal (smooth around the
// axis, crisp at every chamfer). List the profile with z increasing for an
// outward-facing side. Bands that change radius AND z are chamfers: they get
// the edge flag (a per-vertex `edge` attribute read by put()).
export function latheZ(profile: Array<[number, number]>, seg: number): THREE.BufferGeometry {
  const bands: THREE.BufferGeometry[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    const g = new THREE.LatheGeometry([new THREE.Vector2(a[0], a[1]), new THREE.Vector2(b[0], b[1])], seg);
    g.rotateX(Math.PI / 2); // lathe +Y → +Z
    const p = prep(g);
    const chamfer = a[0] !== b[0] && a[1] !== b[1] && a[0] > 0 && b[0] > 0 ? 1 : 0;
    p.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(p.attributes.position.count).fill(chamfer), 1));
    bands.push(p);
  }
  const merged = mergeGeometries(bands, false);
  for (const g of bands) g.dispose();
  return merged ?? new THREE.BufferGeometry();
}

// Normalise to non-indexed position/normal (+ optional edge) so every part merges.
function prep(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g;
  if (g.index) {
    out = g.toNonIndexed();
    g.dispose();
  }
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'edge') out.deleteAttribute(name);
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  return out;
}

// ── Builder ─────────────────────────────────────────────────────────────────

export class GunBuilder {
  readonly parts: THREE.BufferGeometry[] = [];
  move: number = MOVE.NONE; // the moving part everything put() next belongs to
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  // Add a part in model space. `axisY` marks a lathe around (0, axisY) so the
  // finish pattern wraps it cylindrically.
  put(part: number, geo: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot?: V3, edge: EdgeMode = 'hull', axisY = NO_AXIS) {
    const g = prep(geo);
    const n = g.attributes.position.count;
    const nor = g.attributes.normal;
    const lathe = g.attributes.edge as THREE.BufferAttribute | undefined;
    const attr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let e = 0;
      if (lathe) e = lathe.getX(i);
      else if (edge === 'all') e = 1;
      else if (edge === 'hull') {
        // Chamfer faces are the ones whose (local, pre-rotation) normal is not
        // axis-aligned: the second-largest component is large.
        const a = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))].sort((u, v) => v - u);
        e = a[1] > 0.4 ? 1 : 0;
      }
      attr[i * 3] = part;
      attr[i * 3 + 1] = e;
      attr[i * 3 + 2] = axisY;
    }
    if (lathe) g.deleteAttribute('edge');
    g.setAttribute('gun', new THREE.BufferAttribute(attr, 3));
    g.setAttribute('move', new THREE.BufferAttribute(new Float32Array(n).fill(this.move), 1));
    this.q.setFromEuler(this.e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0));
    g.applyMatrix4(this.m.compose(this.p.set(...pos), this.q, this.one));
    this.parts.push(g);
  }

  lathe(part: number, profile: Array<[number, number]>, seg: number, y = BARREL_Y) {
    this.put(part, latheZ(profile, seg), [0, y, 0], undefined, 'none', y);
  }

  moving(move: number, build: () => void) {
    this.move = move;
    build();
    this.move = MOVE.NONE;
  }

  merge(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false) ?? new THREE.BufferGeometry();
    for (const g of this.parts) g.dispose();
    this.parts.length = 0;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    return merged;
  }
}

const cache = new Map<GunLod, THREE.BufferGeometry>();

// The whole gun as one geometry for a LOD. Shared: never dispose it.
export function railgunGeometry(lod: GunLod): THREE.BufferGeometry {
  let g = cache.get(lod);
  if (!g) {
    g = buildStandard(lod);
    g.name = `railgun-${lod}`;
    g.userData.shared = true;
    cache.set(lod, g);
  }
  return g;
}

// Glowing parts (drawn by a per-gun material in third person) vs the rest.
export function isEnergyPart(part: number): boolean {
  return part >= PART.GLOW && part < PART.PAINT;
}

const splitCache = new Map<GunLod, { lit: THREE.BufferGeometry; energy: THREE.BufferGeometry }>();

// The LOD split into its lit shell and its glowing parts (third person: the
// shell shares a per-finish material, the glow is per gun). Shared + cached.
export function railgunGeometrySplit(lod: GunLod): { lit: THREE.BufferGeometry; energy: THREE.BufferGeometry } {
  let s = splitCache.get(lod);
  if (s) return s;
  const src = railgunGeometry(lod);
  const pos = src.attributes.position;
  const nor = src.attributes.normal;
  const gun = src.attributes.gun;
  const pick = (energy: boolean) => {
    const idx: number[] = [];
    for (let t = 0; t < pos.count; t += 3) {
      if (isEnergyPart(Math.round(gun.getX(t))) === energy) idx.push(t, t + 1, t + 2);
    }
    const g = new THREE.BufferGeometry();
    const copy = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) => {
      const out = new Float32Array(idx.length * size);
      idx.forEach((v, j) => {
        for (let k = 0; k < size; k++) out[j * size + k] = a.getComponent(v, k);
      });
      return new THREE.BufferAttribute(out, size);
    };
    g.setAttribute('position', copy(pos, 3));
    g.setAttribute('normal', copy(nor, 3));
    g.setAttribute('gun', copy(gun, 3));
    g.setAttribute('move', copy(src.attributes.move, 1));
    g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  };
  s = { lit: pick(false), energy: pick(true) };
  s.lit.name = `railgun-${lod}-lit`;
  s.energy.name = `railgun-${lod}-energy`;
  splitCache.set(lod, s);
  return s;
}
