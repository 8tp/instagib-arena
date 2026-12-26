// What a case is made of: boards, bands, a badge with the coin's bolt, a latch and
// metal corners. All of it is one geometry with a bone for every piece, so a case is
// one mesh with a few materials, whole or in pieces, and all cases share it.
import * as THREE from 'three';

export const CRATE = { w: 1, h: 0.72, d: 0.78 };
export const PAINTS = ['body', 'trim', 'ink', 'metal', 'deep', 'bolt'] as const; // one material each
export type Paint = (typeof PAINTS)[number];
export type PieceName = 'board' | 'floor' | 'band' | 'lid' | 'plate' | 'tongue' | 'badge' | 'corner';
export type CratePiece = { name: PieceName; lid: boolean; at: readonly [number, number, number] }; // lid: moves with it; `at` from its hinge then

// The bolt of public/ui/coin.svg.
const BOLT = [[146, 58], [58, 166], [107, 177], [101, 251], [195, 142], [143, 132]] as const;

// A box with round edges, standing on nothing: its middle is the origin.
function roundBox(a: number, b: number, c: number, r = 0.012, n = 2): THREE.BufferGeometry {
  const seg = n * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position;
  const q = g.attributes.normal;
  const round = Math.min(r, a / 2.1, b / 2.1, c / 2.1);
  const inner = new THREE.Vector3(a, b, c).divideScalar(2).subScalar(round);
  const [at, side, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    side.set(Math.sign(at.x), Math.sign(at.y), Math.sign(at.z));
    out.copy(at).addScaledVector(side, -0.5 / seg).normalize();
    p.setXYZ(i, inner.x * side.x + out.x * round, inner.y * side.y + out.y * round, inner.z * side.z + out.z * round);
    q.setXYZ(i, out.x, out.y, out.z);
  }
  return g;
}
const stud = (r: number) => new THREE.SphereGeometry(r, 8, 5);
// Turned: [radius, towards you], up the outside and then in.
const turned = (points: readonly (readonly [number, number])[]) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateX(Math.PI / 2);
const bolt = (size: number, deep: number) =>
  new THREE.ExtrudeGeometry(new THREE.Shape(BOLT.map(([x, y]) => new THREE.Vector2(((x - 128) / 135) * size, ((153 - y) / 135) * size))), {
    depth: deep, bevelEnabled: true, bevelSize: size * 0.035, bevelThickness: size * 0.05, bevelSegments: 1,
  });

type Part = readonly [Paint, THREE.BufferGeometry, x?: number, y?: number, z?: number];

export type CrateShape = { geometry: THREE.BufferGeometry; pieces: readonly CratePiece[] };

export function crateShape(): CrateShape {
  const pieces: CratePiece[] = [];
  const parts: { paint: Paint; bone: number; geo: THREE.BufferGeometry }[] = [];
  const { w, h, d } = CRATE;
  // `y`, `z` as on the closed case, for what is on the lid too.
  const piece = (name: PieceName, lid: boolean, x: number, y: number, z: number, ...of: Part[]): void => {
    for (const [paint, geo, a = 0, b = 0, c = 0] of of) parts.push({ paint, bone: pieces.length, geo: geo.translate(a, b, c) });
    pieces.push({ name, lid, at: lid ? [x, y - h, z + d / 2] : [x, y, z] });
  };

  // Three boards a side, so it reads as wood when it comes apart.
  const t = 0.07;
  const bh = h / 3;
  for (let i = 0; i < 3; i++) {
    const y = bh * (i + 0.5);
    const wide = (): Part => ['body', roundBox(w, bh - 0.004, t, 0.02)];
    const deep = (): Part => ['body', roundBox(t, bh - 0.004, d - t * 2, 0.02)];
    // The top one in front carries the staple the latch goes over.
    if (i < 2) piece('board', false, 0, y, d / 2 - t / 2, wide());
    else piece('board', false, 0, y, d / 2 - t / 2, wide(), ['ink', roundBox(0.1, 0.075, 0.012), 0, 0.6 - y, t / 2 + 0.004], ['metal', roundBox(0.05, 0.036, 0.115), 0, 0.6 - y, t / 2 + 0.055]);
    piece('board', false, 0, y, -d / 2 + t / 2, wide());
    piece('board', false, w / 2 - t / 2, y, 0, deep());
    piece('board', false, -w / 2 + t / 2, y, 0, deep());
  }
  piece('floor', false, 0, 0.04, 0, ['ink', roundBox(w - t * 2, 0.06, d - t * 2, 0.02)]);
  for (const s of [-0.32, 0.32]) {
    const band = (): Part => ['trim', roundBox(0.13 * w, h + 0.01, 0.03)];
    piece('band', false, s * w, h / 2, d / 2 + 0.012, band(), ...[0.09, 0.36, 0.63].map((y): Part => ['metal', stud(0.02), 0, y - h / 2, 0.015]));
    piece('band', false, s * w, h / 2, -d / 2 - 0.012, band());
    piece('band', true, s * w, h + 0.1, 0, ['trim', roundBox(0.13 * w, 0.23, d + 0.18, 0.02)], ['metal', stud(0.022), 0, 0, d / 2 + 0.09]);
  }
  piece('lid', true, 0, h + 0.1, 0, ['body', roundBox(w + 0.12, 0.2, d + 0.14, 0.05)]);

  // The latch: a plate on the lid, and a tongue on a hinge that hangs over the staple.
  const front = d / 2 + 0.07;
  piece('plate', true, 0, h + 0.105, front,
    ['ink', roundBox(0.24, 0.155, 0.016), 0, 0, 0.006], ['metal', roundBox(0.2, 0.115, 0.024), 0, 0, 0.012],
    ['ink', stud(0.014), -0.07, 0.02, 0.024], ['ink', stud(0.014), 0.07, 0.02, 0.024]);
  piece('tongue', true, 0, h + 0.036, front + 0.03,
    ['metal', new THREE.CylinderGeometry(0.017, 0.017, 0.17, 12).rotateZ(Math.PI / 2)], ['metal', roundBox(0.13, 0.19, 0.022, 0.01), 0, -0.105, 0],
    ['ink', roundBox(0.066, 0.052, 0.026, 0.008), 0, -0.156, 0], ['ink', stud(0.017), 0, -0.06, 0.008]);
  // The badge: a dark edge, a raised rim, a deeper field, and the bolt standing out of it.
  // (Its back is seen when it flies off.)
  piece('badge', false, 0, 0.3, d / 2,
    ['ink', turned([[0.19, 0], [0.216, 0], [0.216, 0.018], [0.21, 0.024], [0.19, 0.024]])],
    ['metal', turned([[0.2, 0.01], [0.2, 0.034], [0.196, 0.046], [0.186, 0.052], [0.166, 0.052], [0.158, 0.046], [0.152, 0.03]])],
    ['deep', turned([[0.156, 0.03], [0, 0.03]])], ['deep', turned([[0, 0], [0.19, 0]])], ['bolt', bolt(0.2, 0.016), 0, 0, 0.034]);
  // Metal corners, with studs: four below, four on the lid.
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    piece('corner', false, x * (w / 2 - 0.046), 0.066, z * (d / 2 - 0.046),
      ['metal', roundBox(0.12, 0.13, 0.12, 0.022)], ['ink', stud(0.015), 0, 0, z * 0.06], ['ink', stud(0.015), x * 0.06, 0, 0]);
    piece('corner', true, x * (w / 2 + 0.004), h + 0.1, z * (d / 2 + 0.014),
      ['metal', roundBox(0.14, 0.216, 0.14, 0.04)], ['ink', stud(0.017), 0, 0, z * 0.07], ['ink', stud(0.017), x * 0.07, 0, 0]);
  }
  return { geometry: joined(parts), pieces };
}

function joined(parts: readonly { paint: Paint; bone: number; geo: THREE.BufferGeometry }[]): THREE.BufferGeometry {
  const count = parts.reduce((n, p) => n + p.geo.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const bone = new Uint8Array(count * 4);
  const weight = new Uint8Array(count * 4);
  const index: number[] = [];
  const g = new THREE.BufferGeometry();
  let v = 0;
  PAINTS.forEach((paint, m) => {
    const from = index.length;
    for (const p of parts) {
      if (p.paint !== paint) continue;
      const a = p.geo.attributes.position;
      position.set(a.array, v * 3);
      normal.set(p.geo.attributes.normal.array, v * 3);
      for (let i = 0; i < a.count; i++) {
        bone[(v + i) * 4] = p.bone;
        weight[(v + i) * 4] = 255;
      }
      const ix = p.geo.index;
      for (let i = 0, n = ix ? ix.count : a.count; i < n; i++) index.push(v + (ix ? ix.getX(i) : i));
      v += a.count;
    }
    g.addGroup(from, index.length - from, m);
  });
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  g.setIndex(index);
  return g;
}
