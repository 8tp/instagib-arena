// What lies on the ground of the drive-in: worn paint, tire marks, oil, gravel, puddles, and
// the light of the film. Paint and marks are one mesh that makes the ground under it lighter or
// darker (grey leaves it as it is), so all light and every shadow on it stays right. Puddles
// work out themselves what they mirror: the sky, the big screen, the lamps, the hall's neon.
import * as THREE from 'three';
import { AVENUE, BANKS, GATE, HALL, lampsOn, PLAZA_PLACES, SCREEN, STRINGS } from '../maps/plaza';
import { PLAZA_LOOK } from '../world/looks/plaza';

const OVER = 0.03; // m over the ground: seen from the far end it still doesn't flicker

// ── The picture all marks come from ─────────────────────────────────────────
const SIZE = 1024, TALL = 1280;
const GREY = 'rgb(128,128,128)';
type Cell = readonly [x: number, y: number, w: number, h: number];
const CELL = {
  line: [0, 0, 48, 400], arrow: [60, 0, 180, 400], skid: [250, 0, 110, 400], loop: [370, 0, 330, 330], oil: [710, 0, 310, 300],
  gravel: [0, 860, 1024, 160], crack: [700, 310, 320, 260], turn: [0, 600, 260, 250], patch: [370, 340, 320, 230], carpet: [0, 1024, 256, 256],
} as const satisfies Record<string, Cell>;
const digit = (d: number): Cell => [270 + (d % 5) * 150, 580 + (d > 4 ? 140 : 0), 140, 134];
type Mark = keyof typeof CELL;

// The same dots every time.
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function paint(x: CanvasRenderingContext2D): void {
  const r = dice(7);
  x.globalAlpha = 1;
  x.fillStyle = GREY;
  x.fillRect(0, 0, SIZE, TALL);
  const inside = ([cx, cy, w, h]: Cell, draw: (w: number, h: number) => void) => {
    x.save();
    x.beginPath();
    x.rect(cx, cy, w, h);
    x.clip();
    x.translate(cx, cy);
    draw(w, h);
    x.restore();
  };
  // Paint somebody drove over for years: grey shows through it.
  const wear = (w: number, h: number, n: number) => {
    x.fillStyle = GREY;
    for (let i = 0; i < n; i++) {
      x.globalAlpha = 0.25 + r() * 0.6;
      const q = 0.5 + r() * r() * 5;
      x.fillRect(r() * w, r() * h, q * (0.6 + r()), q * (0.6 + r() * 2));
    }
    x.globalAlpha = 1;
  };
  const WHITE = 'rgb(236,230,214)';
  inside(CELL.line, (w, h) => { x.fillStyle = WHITE; x.fillRect(8, 6, w - 16, h - 12); wear(w, h, 420); });
  inside(CELL.arrow, (w, h) => {
    x.fillStyle = WHITE;
    x.beginPath();
    for (const [u, v] of [[0.5, 0.02], [0.93, 0.4], [0.64, 0.4], [0.64, 0.98], [0.36, 0.98], [0.36, 0.4], [0.07, 0.4]]) x.lineTo(u * w, v * h);
    x.fill();
    wear(w, h, 1500);
  });
  inside(CELL.turn, (w, h) => { // ahead, then left
    x.strokeStyle = x.fillStyle = WHITE;
    x.lineWidth = 44;
    x.beginPath();
    x.moveTo(w * 0.8, h * 0.97);
    x.quadraticCurveTo(w * 0.8, h * 0.4, w * 0.4, h * 0.4);
    x.stroke();
    x.beginPath();
    for (const [u, v] of [[0.03, 0.4], [0.46, 0.05], [0.46, 0.75]]) x.lineTo(u * w, v * h);
    x.fill();
    wear(w, h, 1100);
  });
  for (let d = 0; d < 10; d++) inside(digit(d), (w, h) => {
    x.fillStyle = WHITE;
    x.font = "150px 'Arena Big', 'Arial Narrow', sans-serif";
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    const m = x.measureText(String(d));
    x.fillText(String(d), w / 2, h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    x.fillStyle = GREY; // sprayed through a plate: the plate's bridges
    x.fillRect(w / 2 - 5, 0, 10, h);
    wear(w, h, 420);
  });
  const rubber = (path: () => void, width: number) => {
    for (const k of [-1, 1]) for (let i = 0; i < 5; i++) {
      x.save();
      x.translate(k * width + (i - 2) * 3.6, (i - 2) * 1.2);
      x.strokeStyle = `rgba(48,46,52,${0.32 + r() * 0.3})`;
      x.lineWidth = 2.4;
      x.beginPath();
      path();
      x.stroke();
      x.restore();
    }
  };
  inside(CELL.skid, (w, h) => {
    rubber(() => { x.moveTo(w * 0.5, 10); x.bezierCurveTo(w * 0.44, h * 0.3, w * 0.58, h * 0.7, w * 0.5, h - 10); }, 30);
    const g = x.createLinearGradient(0, 0, 0, h); // it begins and ends slowly
    for (const [t, a] of [[0, 1], [0.35, 0], [0.8, 0], [1, 1]]) g.addColorStop(t, `rgba(128,128,128,${a})`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  });
  inside(CELL.loop, (w, h) => { for (const [a, q] of [[0.2, 104], [1.1, 92], [2.3, 112]]) rubber(() => x.ellipse(w / 2, h / 2, q, q * 0.9, a, 0.3 + a, 5.4 + a * 0.6), 20); });
  inside(CELL.oil, (w, h) => {
    for (let i = 0; i < 26; i++) {
      const [a, q] = [r() * 6.3, r() * 78], s = 14 + r() * 46;
      const g = x.createRadialGradient(w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q, 0, w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q, s);
      g.addColorStop(0, 'rgba(56,52,60,0.34)');
      g.addColorStop(1, 'rgba(90,86,92,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }
  });
  inside(CELL.gravel, (w, h) => { // thick along the bottom, single stones towards the top
    for (let i = 0; i < 5200; i++) {
      const v = 1 - r() * r();
      const [px, py, q] = [r() * w, h * (0.04 + 0.96 * v), 1 + r() * 3.4], tone = 96 + r() * 100;
      x.fillStyle = 'rgb(70,66,70)';
      x.fillRect(px, py + q * 0.5, q * 1.3, q);
      x.fillStyle = `rgb(${tone + 8},${tone},${tone - 8})`;
      x.fillRect(px, py, q * 1.2, q * 0.9);
    }
  });
  inside(CELL.crack, (w, h) => {
    x.strokeStyle = 'rgba(52,50,56,0.85)';
    for (const [a, b] of [[0.04, 0.5], [0.4, 0.05], [0.96, 0.62], [0.55, 0.97]]) {
      x.beginPath();
      let [px, py] = [a * w, b * h];
      x.moveTo(px, py);
      for (let i = 1; i < 12; i++) {
        px += (w * 0.52 - a * w) / 11 + (r() - 0.5) * 18;
        py += (h * 0.5 - b * h) / 11 + (r() - 0.5) * 18;
        x.lineWidth = 0.8 + (i / 11) * 2.2;
        x.lineTo(px, py);
      }
      x.stroke();
    }
  });
  inside(CELL.patch, (w, h) => { // where it was mended
    x.fillStyle = 'rgb(86,84,92)';
    x.fillRect(10, 12, w - 22, h - 24);
    x.strokeStyle = 'rgb(58,56,64)';
    x.lineWidth = 7;
    x.strokeRect(10, 12, w - 22, h - 24);
    for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '140,136,140' : '60,58,64'},0.5)`; x.fillRect(r() * w, r() * h, 2, 2); }
  });
  // The hall's carpet, as every old cinema has one: it goes on over its edges.
  inside(CELL.carpet, (w, h) => {
    x.fillStyle = 'rgb(62,34,66)';
    x.fillRect(0, 0, w, h);
    const BITS = ['rgb(40,196,176)', 'rgb(236,176,40)', 'rgb(214,92,72)', 'rgb(150,110,206)'];
    for (let i = 0; i < 22; i++) {
      const [px, py, a, tint] = [r() * w, r() * h, r() * 6.3, BITS[i % 4]];
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        x.save();
        x.translate(px + ox, py + oy);
        x.rotate(a);
        x.strokeStyle = x.fillStyle = tint;
        x.lineWidth = 5;
        x.lineCap = 'round';
        x.beginPath();
        if (i % 3 === 0) { x.moveTo(-24, 0); x.bezierCurveTo(-12, -22, -6, 18, 4, 0); x.bezierCurveTo(12, -16, 18, 12, 26, -4); x.stroke(); }
        else if (i % 3 === 1) { for (const [u, v] of [[0, -12], [11, 8], [-11, 8]]) x.lineTo(u, v); x.closePath(); x.stroke(); }
        else { for (let k = 0; k < 10; k++) x.lineTo(Math.sin((k * Math.PI) / 5) * (k % 2 ? 4 : 10), -Math.cos((k * Math.PI) / 5) * (k % 2 ? 4 : 10)); x.fill(); }
        x.restore();
      }
    }
  });
}

const MARKS_VERT = /* glsl */ `
attribute float k;
varying vec2 vUv;
varying float vK;
void main() {
  vUv = uv;
  vK = k;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
// The canvas is mixed as 2 * this * what is there.
const MARKS_FRAG = /* glsl */ `
uniform sampler2D uMarks;
varying vec2 vUv;
varying float vK;
void main() {
  vec3 m = texture2D( uMarks, vUv ).rgb * 2.0 - 1.0;
  m = mix( m, m * 2.6, step( 0.0, m ) );
  gl_FragColor = vec4( 0.5 * max( vec3( 0.0 ), 1.0 + m * vK ), 1.0 );
}`;
const timesWhatIsThere = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

class Marks {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly k: number[] = [];
  // Its middle, its size, and how far it is turned (0: its top is north).
  add(cell: Cell, x: number, z: number, w: number, h: number, turn = 0, strength = 1, y = OVER): this {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [u0, u1, v0, v1] = [(cell[0] + 1) / SIZE, (cell[0] + cell[2] - 1) / SIZE, 1 - (cell[1] + cell[3] - 1) / TALL, 1 - (cell[1] + 1) / TALL];
    const q = [[-1, 1, u0, v0], [1, 1, u1, v0], [1, -1, u1, v1], [-1, 1, u0, v0], [1, -1, u1, v1], [-1, -1, u0, v1]];
    for (const [a, b, u, v] of q) {
      const [dx, dz] = [(a * w) / 2, (b * h) / 2];
      this.pos.push(x + dx * c + dz * s, y, z - dx * s + dz * c);
      this.uv.push(u, v);
      this.k.push(strength);
    }
    return this;
  }
  mark(name: Mark, x: number, z: number, w: number, h: number, turn = 0, strength = 1, y = OVER): this {
    return this.add(CELL[name], x, z, w, h, turn, strength, y);
  }
  // A number, `h` high, read by somebody who looks along `turn`.
  number(n: number, x: number, z: number, h: number, turn = 0, y = OVER): this {
    const s = String(n), w = h * 0.78;
    [...s].forEach((d, i) => {
      const off = (i - (s.length - 1) / 2) * w * 0.86;
      this.add(digit(Number(d)), x + off * Math.cos(turn), z - off * Math.sin(turn), w, h * 1.05, turn, 1, y);
    });
    return this;
  }
  // Gravel along a straight edge, thick on the side of `turn`'s south.
  edge(x: number, z: number, along: number, wide: number, turn: number, y = OVER): this {
    for (let d = 0, n = Math.max(1, Math.round(along / 9)); d < n; d++) {
      const off = ((d + 0.5) / n - 0.5) * along;
      this.mark('gravel', x + off * Math.cos(turn), z - off * Math.sin(turn), along / n, wide, turn, 1, y);
    }
    return this;
  }
}

const { PI } = Math;
function lay(): Marks {
  const m = new Marks();
  // The market: twelve bays with their numbers, read from the lane.
  (PLAZA_PLACES.stalls ?? []).forEach((s, i) => {
    const south = s.yaw === 0;
    const k = south ? 1 : -1; // towards its car
    for (const d of [-1.65, 1.65]) m.mark('line', s.x + d, s.z + k * 3.4, 0.17, 5.4);
    m.number(i + 1, s.x, s.z - k * 1.3, 0.85, south ? PI : 0);
    m.mark('oil', s.x + (i % 3) * 0.2, s.z + k * 4.4, 2.4, 2.4, i, 0.9);
  });
  // From the gate: straight on to the screen, left to the hall.
  m.mark('arrow', -21.4, 37, 1.5, 3.8, 0.02).mark('arrow', -28.6, 37.4, 1.5, 3.8, 0.02).mark('arrow', -23.7, 14.4, 1.4, 3.4, -0.2).mark('turn', -25.6, 5.4, 2.6, 2.6).mark('arrow', -5.4, -9, 1.3, 3.2).mark('arrow', 5.4, -9, 1.3, 3.2);
  for (const x of [-32.2, -25, -17.9]) for (const z of [35, 39, 43]) m.mark('line', x, z, 0.17, 3);
  for (const z of [27.6, 22.6, 17.6, 12.6, 7.6, 2.6]) m.mark('line', -29.6, z, 0.16, 3);
  for (let i = 0; i < 6; i++) m.mark('line', -28.2 + i * 1.9, 32.6, 1.1, 0.36); // the line one waits at
  // The rows: a line behind every bank, the row's number at the aisle
  BANKS.forEach((b, i) => {
    const row = (i >> 1) + 1, west = i % 2 === 0;
    m.number(row, west ? b.x1 + 1.3 : b.x0 - 1.3, b.z, 1.25);
    for (const z of [b.z - 4.3, b.z + 4.3]) m.edge((b.x0 + b.x1) / 2, z, b.x1 - b.x0, 0.7, z < b.z ? 0 : PI);
  });
  for (const [x, z] of [[-22, -13], [-16, -13], [-10.4, -13], [10, -13], [21.6, -13], [-22, -3], [-10.4, -3], [10.4, -3], [16, -3], [-22, 7], [-16.4, 7], [-11, 7], [11, 7], [16.6, 7]]) m.mark('oil', x, z, 2.2, 3.6, x, 0.7, 0.4 + OVER);
  // Somebody was in a hurry, somebody had fun.
  m.mark('loop', -31.6, 17, 7.6, 7.4, 0.4, 0.9).mark('loop', 12.6, 16.6, 6.4, 6, 2, 0.8).mark('skid', -22.2, 29.6, 2.2, 8.6, 0.1).mark('skid', -27.4, 36.4, 2.2, 7.6, -0.24).mark('skid', 1.6, 17.2, 2.1, 7.4, 1.4).mark('skid', -2.2, -19.6, 2.2, 8, 0.3).mark('skid', 27.4, 34, 2.1, 9, 0.05)
    .mark('skid', -29.4, 3.6, 2.2, 8.4, 0.5).mark('skid', 0.6, 27.4, 2, 9, 1.5, 0.8).mark('skid', 26.4, 2, 2.2, 9, 0.02);
  m.mark('crack', -20, 38.6, 4.4, 3.6, 0.5).mark('crack', -33.6, 26.4, 5, 4, 2.2).mark('crack', 3.4, -14.6, 4.6, 3.7, 1.2).mark('crack', 9.4, 27.6, 4, 3.4, 3).mark('crack', -30, -8.6, 4.6, 3.8, 0.9).mark('crack', 27, 17, 4.4, 3.6, 0.2);
  m.mark('patch', -28.8, 30, 3.4, 2.2, 0.08).mark('patch', -4.6, 18, 3.2, 2, 0.02).mark('patch', 3.6, -21.6, 3.6, 2.4, 0.05).mark('patch', -34.4, 9.4, 3, 2.2, 1.5);
  m.mark('oil', -28.4, 33.2, 2.4, 2.2, 1, 1.1).mark('oil', -21, 21.4, 2, 2, 4).mark('oil', -34, -9.6, 1.8, 1.8, 2).mark('oil', 3.2, 1.8, 2, 2, 5);
  // Gravel where nobody drives: along the fence, round the booth, the snack bar and the hall.
  m.edge(0, 42.6, 87, 2.8, 0).edge(42.6, 8, 70, 2.8, PI / 2).edge(-42.6, 30, 26, 2.6, -PI / 2).edge(-38.4, 32.4, 9.4, 2.6, PI);
  m.edge(0, 13.7, 14, 1.2, PI).edge(0, 3.3, 14, 1.2, 0).edge(-7.7, 8.5, 9, 1.2, PI / 2).edge(GATE.booth.x, 33.5, 3.2, 0.9, PI).edge(GATE.booth.x + 1.9, GATE.booth.z, 3, 0.9, -PI / 2);
  const [cx, cz, nx, nz] = [HALL.x1 - HALL.x0 - 0.6, HALL.z1 - HALL.z0 - 0.4, 5, 6]; // the hall's floor, in tiles
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) m.mark('carpet', HALL.x0 + 0.3 + ((i + 0.5) * cx) / nx, HALL.z0 + 0.4 + ((k + 0.5) * cz) / nz, cx / nx, cz / nz, 0, 1, 0.04);
  for (const z of AVENUE.poles) m.mark('gravel', AVENUE.x, z - 0.4, 1.6, 0.7).mark('gravel', AVENUE.x, z + 0.4, 1.6, 0.7, PI);
  return m;
}

// ── Puddles ─────────────────────────────────────────────────────────────────
// The rows of lamps they mirror: those over the lot, and those round the name over the gate.
const ROWS = [
  ...STRINGS.map((l) => ({ a: l[0], b: l[1], sag: l[2], n: lampsOn(l) })),
  ...[-1, 1].flatMap((k) => [GATE.y0 + 0.17, GATE.y1 - 0.17].map((y) => ({ a: [GATE.x0 + 0.2, y, GATE.z + k * 0.45], b: [GATE.x1 - 0.2, y, GATE.z + k * 0.45], sag: 0, n: 22 }))),
];
// Middle, size, turn. Where one walks towards something that shines.
const PUDDLES: readonly (readonly [x: number, z: number, w: number, d: number, turn: number])[] = [
  [-24.2, 33.2, 5.2, 4.2, 0.35], [-29.2, 34.9, 2.4, 1.6, -0.3], [-21.6, 26.4, 3.8, 2.6, -0.2], [-24.2, 21.2, 3.2, 1.8, 0.6], [-28.9, 13, 2.8, 3.8, 0.1], [-24.8, 1.6, 3, 2, 0.4], [-31.6, -9.9, 4.6, 1.7, 0.05], [-26.4, -12.4, 2.4, 3.4, 0.2],
  [-2.4, -12.6, 4, 2.2, 0.2], [3.2, -18.6, 5, 2.2, -0.15], [-7.6, -21.8, 3.4, 1.9, 0.3], [8.8, 16.8, 3.6, 1.8, -0.3], [-3, 26.4, 3, 1.4, 0.15], [11, 28.8, 3.2, 1.4, -0.1], [27, 5, 1.8, 3.6, 0.1],
];
const PUDDLE_VERT = /* glsl */ `
attribute vec4 of; // where in it, -1 to 1, which one, and a bit for every row of lamps near enough to be seen in it
varying vec3 vOf;
varying vec3 vAt;
flat out int vRows;
void main() {
  vOf = of.xyz;
  vRows = int( of.w );
  vAt = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const puddleFrag = (rich: boolean) => /* glsl */ `
uniform sampler2D uFilm;
uniform vec4 uRect; // the screen: its middle's x and y, half its width, half its height
uniform float uPlane;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uNeon;
uniform float uLit;
${rich ? `uniform vec4 uFrom[${ROWS.length}];
uniform vec4 uTo[${ROWS.length}];` : ''}
varying vec3 vOf;
varying vec3 vAt;
flat in int vRows;
// How near the ray passes a stretch between two points: squared, by the way it had to go.
float past( vec3 r, vec3 a, vec3 b, out float t ) {
  vec3 d = b - a, w = vAt - a;
  float dd = dot( d, d ), rd = dot( r, d ), rw = dot( r, w ), dw = dot( d, w );
  t = clamp( ( dw - rd * rw ) / max( 1e-4, dd - rd * rd ), 0.0, 1.0 );
  vec3 p = a + d * t - vAt;
  float s = max( 0.5, dot( p, r ) );
  vec3 o = p - r * s;
  return dot( o, o ) / ( s * s );
}
void main() {
  float a = atan( vOf.y, vOf.x );
  float edge = 0.8 + 0.09 * sin( a * 3.0 + vOf.z * 2.3 ) + 0.07 * sin( a * 5.0 - vOf.z * 4.1 ) + 0.035 * sin( a * 11.0 + vOf.z );
  float in_ = edge - length( vOf.xy );
  if ( in_ < -0.14 ) discard;
  float water = smoothstep( 0.0, 0.05, in_ );
  float wet = smoothstep( -0.14, 0.0, in_ );
  vec3 v = normalize( vAt - cameraPosition );
  vec3 r = vec3( v.x, abs( v.y ), v.z );
  r.xz += 0.008 * vec2( sin( vAt.x * 9.0 + vAt.z * 5.0 ), sin( vAt.z * 11.0 - vAt.x * 4.0 ) );
  r = normalize( r );
  vec3 c = mix( uLow, uMid, smoothstep( 0.02, 0.24, r.y ) );
  c = mix( c, uTop, smoothstep( 0.2, 0.7, r.y ) );
  // the film
  float t = ( uPlane - vAt.z ) / min( r.z, -1e-3 );
  vec2 p = ( vAt.xy + r.xy * t - uRect.xy ) / uRect.zw;
  if ( r.z < -1e-3 && abs( p.x ) < 1.0 && abs( p.y ) < 1.0 ) {
    vec3 f = texture2D( uFilm, vec2( p.x * 0.5 + 0.5, 0.5 - p.y * 0.5 ) ).rgb;
    c = f * f * 1.15;
  } else if ( r.z < -1e-3 && abs( p.x ) < 1.05 && p.y > -1.6 && p.y < 1.0 ) c *= 0.25;
  float k;
  vec3 shine = vec3( 0.0 );
  #define NEON( A, B ) { float q = past( r, A, B, k ); shine += uNeon * ( exp( -q * 9000.0 ) * 1.6 + exp( -q * 160.0 ) * 0.35 ); }
  NEON( vec3( -43.0, 4.27, -12.4 ), vec3( -28.4, 4.27, -12.4 ) )
  NEON( vec3( -28.4, 4.27, -12.4 ), vec3( -28.4, 4.27, -26.4 ) )
  shine *= uLit;
  ${rich ? `for ( int i = 0; i < ${ROWS.length}; i ++ ) {
    if ( ( vRows >> i & 1 ) == 0 ) continue;
    vec3 A = uFrom[ i ].xyz, B = uTo[ i ].xyz;
    vec3 sag = vec3( 0.0, uFrom[ i ].w, 0.0 );
    past( r, A - sag * 0.7, B - sag * 0.7, k );
    float n = uTo[ i ].w, j = clamp( floor( k * n + 0.5 ), 1.0, n - 1.0 ) / n;
    vec3 L = mix( A, B, j ) - sag * 4.0 * j * ( 1.0 - j ) - vAt;
    float s = max( 0.5, dot( L, r ) );
    vec3 o = L - r * s;
    o.y *= 0.45;
    float q = dot( o, o ) / ( s * s );
    shine += vec3( 1.0, 0.55, 0.2 ) * ( exp( -q * 12000.0 ) * 1.5 + exp( -q * 900.0 ) * 0.07 );
  }` : ''}
  float f = 0.1 + 0.9 * pow( 1.0 - abs( v.y ), 3.5 );
  gl_FragColor = vec4( ( c * f + shine * ( 0.25 + 0.75 * f ) ) * water, 1.0 - ( 1.0 - 0.42 * wet ) * ( 1.0 - 0.5 * water ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ── The film's light ────────────────────────────────────────────────────────
// Twelve pieces of the picture, each a lamp in its color of just now, on a coarse net over
// ground and banks. It takes the corners' word for what lies between them.
const FILM_VERT = /* glsl */ `
uniform sampler2D uFilm;
uniform vec4 uRect;
uniform float uPlane;
attribute vec3 normal2;
varying vec3 vL;
void main() {
  vec3 sum = vec3( 0.0 );
  for ( int j = 0; j < 3; j ++ ) for ( int i = 0; i < 4; i ++ ) {
    vec2 s = vec2( ( float( i ) + 0.5 ) / 4.0, ( float( j ) + 0.5 ) / 3.0 );
    vec3 f = textureLod( uFilm, vec2( s.x, 1.0 - s.y ), 0.0 ).rgb;
    vec3 d = vec3( uRect.x + ( s.x * 2.0 - 1.0 ) * uRect.z, uRect.y + ( s.y * 2.0 - 1.0 ) * uRect.w, uPlane ) - position;
    float q = dot( d, d );
    sum += f * f * max( 0.0, -d.z ) * max( 0.0, dot( d, normal2 ) ) / ( q * q );
  }
  float far = smoothstep( 16.0, 2.0, position.z ) * smoothstep( 27.0, 19.0, abs( position.x ) );
  vL = sum * ( uRect.z * uRect.w / 3.0 ) * far;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const FILM_FRAG = /* glsl */ `
varying vec3 vL;
void main() {
  gl_FragColor = vec4( 0.5 + 0.5 * vL * 1.2, 1.0 );
}`;
function net(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [];
  const patch = (x0: number, x1: number, z0: number, y0: number, z1: number, y1: number) => {
    const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / 2.6)), Math.max(1, Math.round((z1 - z0) / 2.6))];
    const l = Math.hypot(z1 - z0, y1 - y0), n = [0, (z1 - z0) / l, -(y1 - y0) / l];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
      const v = (j + b) / nz;
      pos.push(x0 + ((x1 - x0) * (i + a)) / nx, y0 + (y1 - y0) * v + OVER + 0.008, z0 + (z1 - z0) * v);
      nrm.push(...n);
    }
  };
  patch(-27, 27, -26.5, 0, -17.2, 0);
  for (const b of BANKS) {
    patch(b.x0, b.x1, b.z - 4.2, 0, b.z - 3.2, 0.4);
    patch(b.x0, b.x1, b.z - 3.2, 0.4, b.z + 3.2, 0.4);
    patch(b.x0, b.x1, b.z + 3.2, 0.4, b.z + 4.2, 0);
    if (b.z > -13) for (const [x0, x1] of [[-27, -8.2], [8.2, 27]]) if (b.x0 >= x0 && b.x1 <= x1) patch(x0, x1, b.z - 5.8, 0, b.z - 4.2, 0);
  }
  patch(-8.2, 8.2, -17.2, 0, 3.4, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal2', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

// `film`: the screen's own uniform, so that both always show the same picture.
export class Ground {
  readonly group = new THREE.Group();
  private readonly marks: THREE.CanvasTexture;
  private readonly lit = { value: 1 };
  private readonly light: THREE.Mesh | null = null;
  private gone = false;

  constructor(low: boolean, film: { value: THREE.Texture | null }) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [SIZE, TALL];
    const x = canvas.getContext('2d')!;
    paint(x);
    this.marks = new THREE.CanvasTexture(canvas);
    this.marks.anisotropy = low ? 2 : 8;
    void document.fonts?.load("100px 'Arena Big'").then(() => {
      if (this.gone) return;
      paint(x);
      this.marks.needsUpdate = true;
    }, () => {});
    const m = lay();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
    g.setAttribute('k', new THREE.Float32BufferAttribute(m.k, 1));
    this.add('marks', 1, g, new THREE.ShaderMaterial({ ...timesWhatIsThere, uniforms: { uMarks: { value: this.marks } }, vertexShader: MARKS_VERT, fragmentShader: MARKS_FRAG }));

    const { at, w, h } = SCREEN;
    const rect = { uFilm: film, uRect: { value: new THREE.Vector4(at.x, at.y, w / 2, h / 2) }, uPlane: { value: at.z } };
    if (!low) this.light = this.add('film light', 2, net(), new THREE.ShaderMaterial({ ...timesWhatIsThere, uniforms: rect, vertexShader: FILM_VERT, fragmentShader: FILM_FRAG }));

    const sky = PLAZA_LOOK.sky;
    this.add('puddles', 3, puddles(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...rect, uTop: { value: new THREE.Color(sky.top) }, uMid: { value: new THREE.Color(sky.mid) }, uLow: { value: new THREE.Color(sky.horizon) }, uNeon: { value: new THREE.Color(0xff4fa0).multiplyScalar(1.6) }, uLit: this.lit,
        ...(!low && { uFrom: { value: ROWS.map(({ a, sag }) => new THREE.Vector4(a[0], a[1] - 0.1, a[2], sag)) }, uTo: { value: ROWS.map(({ b, n }) => new THREE.Vector4(b[0], b[1] - 0.1, b[2], n)) } }),
      },
      vertexShader: PUDDLE_VERT, fragmentShader: puddleFrag(!low),
    }));
  }
  private add(name: string, order: number, g: THREE.BufferGeometry, m: THREE.ShaderMaterial): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `plaza:${name}`;
    mesh.renderOrder = order - 10; // on the ground: before whatever else one can see through
    this.group.add(mesh);
    return mesh;
  }
  setCasino(on: boolean): void {
    this.lit.value = on ? 1 : 0;
  }
  // No film: its light stands still in the map's own.
  setFilm(on: boolean): void {
    if (this.light) this.light.visible = on;
  }
  dispose(): void {
    this.gone = true;
    this.marks.dispose();
    for (const o of this.group.children as THREE.Mesh[]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}

function puddles(): THREE.BufferGeometry {
  const pos: number[] = [], of: number[] = [];
  PUDDLES.forEach(([x, z, w, d, turn], i) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const rows = ROWS.reduce((bits, r, k) => bits + (Math.hypot((r.a[0] + r.b[0]) / 2 - x, (r.a[2] + r.b[2]) / 2 - z) < 27 ? 2 ** k : 0), 0);
    for (const [a, b] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) {
      const [dx, dz] = [(a * w) / 2, (b * d) / 2];
      pos.push(x + dx * c + dz * s, OVER + 0.012, z - dx * s + dz * c);
      of.push(a, b, i, rows);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('of', new THREE.Float32BufferAttribute(of, 4));
  return g;
}
