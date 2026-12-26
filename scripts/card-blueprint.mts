// Draws the plan on the Blueprint player card from a real map's collision
// boxes: node --import tsx scripts/card-blueprint.mts causeway
import { writeFileSync } from 'node:fs';
import { mapById } from '../src/game/arena-map-data';

const id = process.argv[2] ?? 'causeway';
const m = mapById(id);
const S = 2.45; // card units per metre
const { min, max } = m.bounds;
const f = (v: number) => (Math.round(v * 10) / 10).toString();
const X = (x: number) => (x - min.x) * S;
const Y = (z: number) => (z - min.z) * S;
const seen = new Set<string>();
const out = { wall: '', solid: '', high: '' };
for (const b of m.boxes) {
  const w = b.max.x - b.min.x;
  const d = b.max.z - b.min.z;
  const h = b.max.y - b.min.y;
  if (w * d > (max.x - min.x) * (max.z - min.z) * 0.5) continue; // floor, ceiling
  if (Math.max(w, d) < 1.6 || w * d < 1.2) continue; // too small to read
  if (b.min.y > 14) continue;
  const r = `M${f(X(b.min.x))} ${f(Y(b.min.z))}h${f(w * S)}v${f(d * S)}h${f(-w * S)}z`;
  if (seen.has(r)) continue;
  seen.add(r);
  const edge = Math.max(w, d) > (max.x - min.x) * 0.6 && Math.min(w, d) < 3;
  if (edge) out.wall += r;
  else if (b.max.y > 4 && h < 2) out.high += r;
  else out.solid += r;
}
const spawns = m.spawns.filter((_, i) => i % Math.ceil(m.spawns.length / 6) === 0).map((s) => `[${f(X(s.x))}, ${f(Y(s.z))}]`);
writeFileSync(
  new URL('../src/ui/card/blueprint.ts', import.meta.url),
  `// Made by scripts/card-blueprint.mts from the real "${id}" map. Do not edit.
export const BLUEPRINT = {
  w: ${f((max.x - min.x) * S)},
  h: ${f((max.z - min.z) * S)},
  metres: ${Math.round(max.x - min.x)},
  wall: '${out.wall}',
  solid: '${out.solid}',
  high: '${out.high}',
  spawns: [${spawns.join(', ')}] as readonly (readonly [number, number])[],
};
`,
);
console.log(id, seen.size, 'shapes');
