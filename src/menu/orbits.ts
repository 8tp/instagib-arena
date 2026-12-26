// Where the camera stands for a picture of an arena (make-stills.ts): every orbit
// is scored by casting rays at the map's boxes. No three.js, no DOM.

import type { ArenaMap, Shot } from '../game/arena-map-data';
import { rayAabb } from '../game/collision';
import type { AABB, Vec3 } from '../game/types';

export type { Shot };

function inside(p: Vec3, b: AABB, pad: number): boolean {
  return (
    p.x > b.min.x - pad && p.x < b.max.x + pad &&
    p.y > b.min.y - pad && p.y < b.max.y + pad &&
    p.z > b.min.z - pad && p.z < b.max.z + pad
  );
}

// Distance along `d` (normalized) to the first solid, capped at `max`.
function freeDistance(o: Vec3, d: Vec3, solids: AABB[], max: number): number {
  let best = max;
  for (const b of solids) {
    const t = rayAabb(o, d, b);
    if (t !== null && t < best) best = t;
  }
  return best;
}

function orbitPoint(s: Shot, a: number, out: Vec3): Vec3 {
  out.x = s.cx + Math.cos(a) * s.rx;
  out.z = s.cz + Math.sin(a) * s.rz;
  out.y = s.y;
  return out;
}

function ceilingOf(map: ArenaMap): number {
  return map.boxes[1]?.min.y ?? map.bounds.max.y;
}

// Score a candidate orbit: every sample along the arc must sit in open air and
// see the target through a clear cone (nothing parked in front of the lens).
// Returns -1 for an unusable shot.
function scoreShot(map: ArenaMap, s: Shot, solids: AABB[]): number {
  const b = map.bounds;
  const ceil = ceilingOf(map);
  const p = { x: 0, y: 0, z: 0 };
  const d = { x: 0, y: 0, z: 0 };
  let score = 0;
  const N = 9;
  for (let i = 0; i < N; i++) {
    orbitPoint(s, s.a0 + (s.span * i) / (N - 1), p);
    if (p.x < b.min.x + 1.5 || p.x > b.max.x - 1.5 || p.z < b.min.z + 1.5 || p.z > b.max.z - 1.5) return -1;
    if (p.y > ceil - 1.2) return -1;
    for (const box of solids) {
      if (inside(p, box, 0.9)) return -1;
      // A platform edge at lens height slices the frame into a flat line.
      const hx = Math.max(box.min.x - p.x, 0, p.x - box.max.x);
      const hz = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
      if (Math.hypot(hx, hz) < 14 && (Math.abs(p.y - box.max.y) < 1.1 || Math.abs(p.y - box.min.y) < 1.1)) return -1;
    }
    const dx = s.target.x - p.x;
    const dy = s.target.y - p.y;
    const dz = s.target.z - p.z;
    const dist = Math.hypot(dx, dy, dz);
    // Five rays: centre + a small cone (±9° yaw, ±5° pitch).
    const yaw = Math.atan2(dz, dx);
    const pitch = Math.asin(dy / dist);
    let open = 0;
    for (const [oy, op] of [[0, 0], [0.16, 0], [-0.16, 0], [0, 0.09], [0, -0.09]] as const) {
      const cy = Math.cos(pitch + op);
      d.x = Math.cos(yaw + oy) * cy;
      d.z = Math.sin(yaw + oy) * cy;
      d.y = Math.sin(pitch + op);
      const free = freeDistance(p, d, solids, dist);
      if (oy === 0 && op === 0 && free < Math.min(7, dist * 0.45)) return -1; // wall in the lens
      open += free / dist;
    }
    score += open / 5;
    // Frame clutter: every third sample, sweep a grid across the frame
    // (±34° yaw, ±16° pitch). Nothing may sit right against the lens, and
    // near geometry anywhere in frame costs score — a slab sliced at eye level
    // across the wordmark is the look to avoid.
    if (i % 4 === 0) {
      let near = 0;
      for (const oy of [-0.6, -0.3, 0, 0.3, 0.6]) {
        for (const op of [-0.28, 0, 0.28]) {
          const cy = Math.cos(pitch + op);
          d.x = Math.cos(yaw + oy) * cy;
          d.z = Math.sin(yaw + oy) * cy;
          d.y = Math.sin(pitch + op);
          const free = freeDistance(p, d, solids, 12);
          if (free < 3.2) return -1;
          if (free < 8) near++;
        }
      }
      score -= near * 0.04;
    }
  }
  return score / N;
}

// The best orbits of a map, cleanest first (none when every one hits something).
export function planOrbits(map: ArenaMap): Shot[] {
  if (map.shots) return map.shots;
  const b = map.bounds;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const hx = (b.max.x - b.min.x) / 2;
  const hz = (b.max.z - b.min.z) / 2;
  const ceil = ceilingOf(map);
  const solids = map.boxes.slice(2);
  // Aim at the floor near the centre; lift it over any centrepiece.
  let ty = 0.6;
  for (const box of solids) {
    if (cx > box.min.x && cx < box.max.x && cz > box.min.z && cz < box.max.z) ty = Math.max(ty, box.max.y + 0.6);
  }
  ty = Math.min(ty, ceil * 0.45);
  const target = { x: cx, y: ty, z: cz };

  // An elevated "intermission camera": sit above most of the cover/platform
  // tops (perimeter walls excluded) so the arena reads as a layout instead of
  // a slab sliced at eye level.
  const edge = 0.6;
  const interior = solids.filter(
    (s) =>
      s.min.x > b.min.x + edge &&
      s.max.x < b.max.x - edge &&
      s.min.z > b.min.z + edge &&
      s.max.z < b.max.z - edge,
  );
  const tops = interior.map((s) => s.max.y).sort((p, q) => p - q);
  const coverTop = tops.length ? tops[Math.min(tops.length - 1, Math.floor(tops.length * 0.8))] : 2;
  const baseH = Math.min(ceil - 2.5, Math.max(3.6, coverTop + 2.4));
  const candidates: { s: Shot; score: number }[] = [];
  const heights = [baseH, baseH + 1.8, baseH - 1.3, baseH + 3.6].map((h) => Math.min(ceil - 1.6, Math.max(3.2, h)));
  for (const rf of [0.62, 0.5, 0.74, 0.4]) {
    for (const y of heights) {
      for (let k = 0; k < 16; k++) {
        const a0 = (k / 16) * Math.PI * 2;
        for (const dir of [1, -1]) {
          const s: Shot = { cx, cz, rx: hx * rf, rz: hz * rf, y, a0, span: dir * 0.62, target };
          const score = scoreShot(map, s, solids);
          if (score > 0) candidates.push({ s, score: score + (y === heights[0] ? 0.04 : 0) });
        }
      }
    }
    if (candidates.length >= 6) break;
  }
  candidates.sort((a, b2) => b2.score - a.score);
  return candidates.slice(0, 4).map((c) => c.s);
}
