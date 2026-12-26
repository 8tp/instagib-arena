// The hill in the world: its edge on the floor, and a thin column of light over
// it to find it by. White while nobody has it, the holder's color while somebody
// does, half and half while two fight over it. The one that comes next is gold,
// like the seconds in the HUD: the edge and a column half as high, both broken
// into dashes, and on top of it the seconds until it counts.
//
// It never helps or hides anybody: the edge is paint on the floor with a hand's
// breadth of it standing up, so it is also seen from the side; the column starts
// over everyone's head, and so do the seconds; nothing glows or is seen through a
// wall. Two draw calls, three more for the last ten seconds, no light: the same on
// every graphics setting.
import * as THREE from 'three';
import type { ArenaMap } from '../arena-map-data';
import { behindBeams } from '../world/flat-sets';
import type { Hill } from './hills';

const WIDE = 0.16; // m, the line
const RIM = 0.05; // …and the dark on both sides of it, so white reads on a white roof
const BAND = 0.7; // …and the room it has to stay a pixel and a half wide from far away
const LIFT = 0.025;
const STEP = 0.25; // m, the pieces it is laid in, so it climbs a crate or a step
const HEAD_ROOM = 4.2; // the column starts this far over the floor
const TALL = 36;
const THIN = 0.3; // the column's radius at most; it looks equally thick from everywhere
const LOW = 0.3; // m, what stands up along the edge; from far away a little more
const SEEN = 0.5; // …and how much of it there is at its foot: a boot behind it is still a boot
const NEXT = '#ffd95c'; // --on-gold (screens/match/theme.css)
const NEXT_TALL = 16;
const DASH = 1.1; // m, the pieces of its column…
const GAP = 0.9; // …and what is left out between them

type Look = { a: string; b: string }; // the two halves

// The floor at a point of the hill: the highest thing there that still counts as on it.
function floorAt(map: ArenaMap, h: Hill, x: number, z: number): number | null {
  let top: number | null = null;
  for (const b of map.boxes) {
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
    const y = b.max.y;
    if (y > h.y - 0.7 && y < h.y + 3 && (top === null || y > top)) top = y;
  }
  return top;
}

type Parts = { pos: number[]; more: number[] };

// The edge: flat pieces from just outside it to BAND inside, in which the line is
// drawn, and a low strip standing on it. `more`: whether it stands (1), and how
// high up it is there (0 to 1). `dashes`: every other metre is left out, and nothing stands.
function edge(map: ArenaMap, h: Hill, dashes: boolean): Parts {
  const pos: number[] = [];
  const more: number[] = [];
  const strip: Parts = { pos: [], more: [] }; // drawn after all of the floor's, or it would cover only some of it
  const [hw, hd] = [h.w / 2, h.d / 2];
  const lay = (along: 'x' | 'z', side: 1 | -1) => {
    const [len, at] = along === 'x' ? [h.w, side * hd] : [h.d, side * hw];
    const n = Math.round(len / STEP);
    const [lo, hi] = [Math.min(at + side * RIM, at - side * BAND), Math.max(at + side * RIM, at - side * BAND)];
    const line = at - (side * WIDE) / 2;
    for (let i = 0; i < n; i++) {
      const s = -len / 2 + (i * len) / n;
      const e = s + len / n;
      if (dashes && Math.floor((s + len / 2) / 0.75) % 2) continue;
      const m = (s + e) / 2;
      const y = along === 'x' ? floorAt(map, h, h.x + m, h.z + line) : floorAt(map, h, h.x + line, h.z + m);
      if (y === null) continue; // over the edge of the building
      const [x0, x1, z0, z1] = along === 'x' ? [h.x + s, h.x + e, h.z + lo, h.z + hi] : [h.x + lo, h.x + hi, h.z + s, h.z + e];
      const t = y + LIFT;
      pos.push(x0, t, z0, x0, t, z1, x1, t, z1, x0, t, z0, x1, t, z1, x1, t, z0);
      more.push(...Array<number>(12).fill(0));
      if (dashes) continue; // standing, they look like cards
      const [ax, az, bx, bz] = along === 'x' ? [x0, h.z + line, x1, h.z + line] : [h.x + line, z0, h.x + line, z1];
      strip.pos.push(ax, t, az, bx, t, bz, bx, t, bz, ax, t, az, bx, t, bz, ax, t, az);
      strip.more.push(1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1);
    }
  };
  for (const side of [1, -1] as const) {
    lay('x', side);
    lay('z', side);
  }
  return { pos: [...pos, ...strip.pos], more: [...more, ...strip.more] };
}

// A thin tube from over the heads to the roof. With a roof right over the hill
// it goes on above that, so it is still found from across the map.
export function free(map: ArenaMap, h: Hill): [from: number, to: number][] {
  const over = map.boxes
    .filter((b) => h.x > b.min.x - THIN && h.x < b.max.x + THIN && h.z > b.min.z - THIN && h.z < b.max.z + THIN && b.max.y > h.y + HEAD_ROOM)
    .sort((p, q) => p.min.y - q.min.y);
  const parts: [number, number][] = [];
  let from = h.y + HEAD_ROOM;
  let got = 0;
  for (const b of over) {
    if (b.min.y > from) {
      parts.push([from, b.min.y]);
      got += b.min.y - from;
    }
    if (got > 2) break;
    from = Math.max(from, b.max.y + HEAD_ROOM);
  }
  if (got <= 2 && from < h.y + TALL) parts.push([from, h.y + TALL]);
  return parts;
}

// The next one's: half as high, in dashes from the foot up.
export function dashed(h: Hill, whole: readonly [number, number][]): [number, number][] {
  const parts: [number, number][] = [];
  for (const [y0, y1] of whole) {
    const end = Math.min(y1, Math.max(h.y + NEXT_TALL, y0 + 6));
    for (let y = y0; y < end; y += DASH + GAP) parts.push([y, Math.min(end, y + DASH)]);
  }
  return parts;
}

// `more`: which way out from its middle.
function column(h: Hill, parts: readonly [number, number][]): Parts {
  const pos: number[] = [];
  const more: number[] = [];
  const N = 6;
  for (const [y0, y1] of parts) {
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2];
      for (const [at, y] of [[a, y0], [a, y1], [b, y1], [a, y0], [b, y1], [b, y0]]) {
        pos.push(h.x, y, h.z);
        more.push(Math.cos(at), Math.sin(at));
      }
    }
  }
  return { pos, more };
}

// Where the seconds go: on top of that column, or down from the ceiling when it
// ends at one. From close by that is out of the picture: they slide down it then,
// as far as `low`. `most`: as large as they can get there and stay over everyone's head.
const ON_HEAD = 2.1;
export function above(map: ArenaMap, h: Hill, parts: readonly [number, number][]): { y: number; low: number; hangs: boolean; most: number } {
  const [w, d] = [h.w / 2 + 1, h.d / 2 + 1]; // the lowest one there: out of a shaft it would only be seen from below
  const ceiling = Math.min(...map.boxes
    .filter((b) => h.x + w > b.min.x && h.x - w < b.max.x && h.z + d > b.min.z && h.z - d < b.max.z && b.min.y > h.y + 2.6)
    .map((b) => b.min.y));
  const low = h.y + ON_HEAD;
  if (ceiling < h.y + NEXT_TALL + 3) return { y: ceiling - 0.05, low, hangs: true, most: ceiling - low };
  return { y: parts.at(-1)?.[1] ?? h.y + HEAD_ROOM, low: h.y + HEAD_ROOM, hangs: false, most: 5 };
}

const VERTEX = /* glsl */ `
attribute vec2 more;
varying vec2 at;
varying vec2 up;
uniform vec2 middle;
uniform float rim;
void main() {
  vec3 p = position;
  float far = distance(cameraPosition, p);
  #ifdef EDGE
    up = more;
    p.y += more.y * clamp(far * 0.012, ${LOW.toFixed(2)}, 0.5);
  #else
    vec2 look = normalize(middle - cameraPosition.xz + vec2(1e-4));
    up = vec2(dot(more, vec2(-look.y, look.x)), 0.0);
    #ifdef BROKEN
      p.xz += more * clamp(distance(cameraPosition.xz, middle) * 0.0075, 0.06, 0.5);
    #else
      p.xz += more * clamp(distance(cameraPosition.xz, middle) * 0.0042, 0.035, ${THIN.toFixed(2)}) * (1.0 + rim);
    #endif
  #endif
  at = p.xz - middle;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
// `d`: how far inside the edge. Far off the line grows inwards to a pixel and a
// half and its rim fades, instead of both breaking up into dots.
const FRAGMENT = /* glsl */ `
varying vec2 at;
varying vec2 up;
uniform vec2 size;
uniform vec3 a, b;
uniform float opacity, rim;
void main() {
  vec3 color = at.x < 0.0 ? a : b;
  float alpha = opacity;
  #ifdef EDGE
  if (up.x > 0.5) {
    alpha *= ${SEEN.toFixed(2)} * (1.0 - up.y);
  } else {
    float d = min(size.x - abs(at.x), size.y - abs(at.y));
    float px = max(fwidth(d), 1e-4);
    float wide = clamp(px * 1.5, ${WIDE.toFixed(2)}, ${BAND.toFixed(2)});
    float line = clamp(d / px + 0.5, 0.0, 1.0) * clamp((wide - d) / px + 0.5, 0.0, 1.0);
    float rim = clamp((wide + ${RIM.toFixed(2)} - d) / px + 0.5, 0.0, 1.0) * clamp(${RIM.toFixed(2)} / px, 0.0, 1.0);
    alpha *= max(line, rim);
    color = mix(vec3(0.008), color, line / max(max(line, rim), 1e-4));
  }
  #endif
  #ifdef BROKEN
  color = mix(color, vec3(0.008), step(0.6, abs(up.x))); // a dark rim, so gold reads on gold
  #elif !defined(EDGE)
  color = mix(color, vec3(0.008), rim * step(0.5, abs(up.x))); // …and white on a map in light colors
  #endif
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

class Drawn {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private look = '';

  constructor(scene: THREE.Object3D, h: Hill, kind: 'edge' | 'column' | 'dashes', { pos, more }: Parts, opacity: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('more', new THREE.Float32BufferAttribute(more, 2));
    // Not toned and no fog: the color stays the color, near and far.
    const m = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: kind === 'edge' ? { EDGE: '' } : kind === 'dashes' ? { BROKEN: '' } : {},
      uniforms: {
        middle: { value: new THREE.Vector2(h.x, h.z) }, size: { value: new THREE.Vector2(h.w / 2, h.d / 2) },
        a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, opacity: { value: opacity }, rim: { value: 0 },
      },
      toneMapped: false, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, // after the map, whatever the opacity
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = -1;
    this.mesh.visible = pos.length > 0;
    scene.add(this.mesh);
  }

  paint(l: Look): void {
    const key = l.a + l.b;
    if (key === this.look) return;
    this.look = key;
    const { a, b } = this.mesh.material.uniforms;
    a.value.set(l.a);
    b.value.set(l.b);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// 1 to 10 on the HUD's dark panel, side by side in one picture, so a second costs
// nothing but another look at it.
const CELL = [104, 80] as const;
let digits: THREE.CanvasTexture | null = null;
function numbers(): THREE.CanvasTexture {
  if (digits) return digits;
  const canvas = document.createElement('canvas');
  const [w, h] = CELL;
  canvas.width = w * 10;
  canvas.height = h;
  const map = (digits = new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const font = `400 62px ${getComputedStyle(document.documentElement).getPropertyValue('--k-font-big') || 'system-ui, sans-serif'}`;
  const draw = () => {
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, h);
    Object.assign(g, { font, textAlign: 'center' });
    for (let n = 1; n <= 10; n++) {
      const x = (n - 0.5) * w;
      const half = n < 10 ? 34 : 48;
      g.fillStyle = 'rgba(12, 12, 14, 0.86)';
      g.beginPath();
      g.roundRect(x - half, 2, 2 * half, h - 4, 9);
      g.fill();
      g.fillStyle = NEXT;
      const t = g.measureText(`${n}`);
      g.fillText(`${n}`, x, h / 2 + (t.actualBoundingBoxAscent - t.actualBoundingBoxDescent) / 2);
    }
    map.needsUpdate = true;
  };
  draw();
  if (!document.fonts.check(font, '1')) void document.fonts.load(font, '1').then(draw, () => undefined);
  return map;
}

// Always about as large on the screen as the seconds in the HUD.
const LETTER = 0.1;
class Seconds {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(scene: THREE.Object3D, h: Hill, at: { y: number; low: number; hangs: boolean; most: number }) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
uniform vec3 foot;
uniform float low, most, cell;
varying vec2 at;
const float TOP = ${at.hangs ? '0.84' : '0.72'}; // of the picture; over that is the clock
void main() {
  vec3 p = foot;
  vec4 a = projectionMatrix * viewMatrix * vec4(foot, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(0.0, 1.0, 0.0, 0.0);
  float over = a.y - TOP * a.w, each = b.y - TOP * b.w;
  if (a.w > 0.0 && over > 0.0 && each > 0.0) p.y = max(p.y - over / each, low);
  vec4 v = viewMatrix * vec4(p, 1.0);
  float tall = min(-v.z * ${LETTER}, most);
  v.xy += vec2(position.x * ${(CELL[0] / CELL[1]).toFixed(4)}, position.y${at.hangs ? ' - 1.0' : ''}) * tall;
  at = vec2((position.x + 0.5 + cell) / 10.0, position.y);
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D map;
varying vec2 at;
void main() {
  gl_FragColor = texture2D(map, at);
  #include <colorspace_fragment>
}`,
      uniforms: { foot: { value: new THREE.Vector3(h.x, at.y, h.z) }, low: { value: at.low + (at.hangs ? Math.min(1, at.most) : 0) }, most: { value: at.most }, cell: { value: 9 }, map: { value: numbers() } },
      toneMapped: false, transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false; // it turns to whoever looks
    scene.add(this.mesh);
  }

  set(n: number): void {
    this.mesh.material.uniforms.cell.value = Math.max(1, Math.min(10, n)) - 1;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export type HillLook = {
  hill: Hill;
  next: Hill | null;
  seconds: number; // until that
  a: string; // the color of either half: the same unless it is fought over
  b: string;
};

export class HillMarker {
  private map: ArenaMap | null = null;
  private now: { hill: Hill; edge: Drawn; column: Drawn } | null = null;
  private then: { hill: Hill; edge: Drawn; column: Drawn; seconds: Seconds } | null = null;

  constructor(private readonly scene: THREE.Object3D) {}

  // Whenever something about it changed, or every frame: it does nothing then.
  set(map: ArenaMap, s: HillLook | null): void {
    if (map !== this.map) this.clear();
    this.map = map;
    if (!s) return this.clear();
    if (this.now?.hill.id !== s.hill.id) {
      this.drop(this.now);
      this.now = {
        hill: s.hill,
        edge: new Drawn(this.scene, s.hill, 'edge', edge(map, s.hill, false), 1),
        column: new Drawn(this.scene, s.hill, 'column', column(s.hill, free(map, s.hill)), 0.62),
      };
    }
    if (this.then && this.then.hill.id !== s.next?.id) {
      this.drop(this.then);
      this.then = null;
    }
    if (s.next && !this.then) {
      const parts = dashed(s.next, free(map, s.next));
      this.then = {
        hill: s.next,
        edge: new Drawn(this.scene, s.next, 'edge', edge(map, s.next, true), 1),
        column: new Drawn(this.scene, s.next, 'dashes', column(s.next, parts), 0.85),
        seconds: new Seconds(this.scene, s.next, above(map, s.next, parts)),
      };
      for (const d of [this.then.edge, this.then.column]) d.paint({ a: NEXT, b: NEXT });
    }
    this.then?.seconds.set(s.seconds);
    const look = { a: s.a, b: s.b };
    this.now.edge.paint(look);
    this.now.column.paint(look);
    this.now.column.mesh.material.uniforms.rim.value = behindBeams.light;
  }

  set visible(on: boolean) {
    for (const p of [this.now, this.then]) if (p) p.edge.mesh.visible = p.column.mesh.visible = on;
    if (this.then) this.then.seconds.mesh.visible = on;
  }

  private drop(p: { edge: Drawn; column: Drawn; seconds?: Seconds } | null): void {
    p?.edge.dispose();
    p?.column.dispose();
    p?.seconds?.dispose();
  }

  clear(): void {
    this.drop(this.now);
    this.drop(this.then);
    this.now = this.then = null;
    digits?.dispose();
    digits = null;
  }
}
