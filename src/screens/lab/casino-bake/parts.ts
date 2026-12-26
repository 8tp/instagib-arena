// What the models are made of. Positions are those of the window: x, y from its left top
// corner (1440x810), z towards you.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { kitFont } from '../../../juice/kit-font';
import { rnd } from './oven';

export type MatOpts = { rough?: number; metal?: number; glow?: number; env?: number; map?: THREE.Texture; clear?: boolean };
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = o.map ? '' : color + JSON.stringify(o);
  const had = key && mats.get(key);
  if (had) return had;
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.72, metalness: o.metal ?? 0, map: o.map ?? null, envMapIntensity: o.env ?? 1 });
  if (o.glow) { m.emissive.set(color); m.emissiveIntensity = o.glow; }
  if (key) mats.set(key, m);
  return m;
}
// The same color, a little off: no two planks are alike.
export function off(color: string, by = 0.05): string {
  const c = new THREE.Color(color);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  return `#${c.setHSL(h.h + (rnd() - 0.5) * by * 0.25, h.s * (1 + (rnd() - 0.5) * by), h.l * (1 + (rnd() - 0.5) * by * 2)).getHexString()}`;
}

const solid = (m: THREE.Mesh) => { m.castShadow = m.receiveShadow = true; return m; };
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => solid(new THREE.Mesh(g, m));

export class Model extends THREE.Group {
  // Centered at 0,0 of the window instead of the corner (props).
  constructor(readonly loose = false) { super(); }
  private put<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
    o.position.set(this.loose ? x : x - 720, this.loose ? -y : 405 - y, z);
    this.add(o);
    return o;
  }
  // left, top, width, height; z of its back; depth.
  box(x: number, y: number, w: number, h: number, z: number, d: number, m: THREE.Material, r = 3) {
    const R = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
    return this.put(mesh(R > 0.2 ? new RoundedBoxGeometry(w, h, d, 3, R) : new THREE.BoxGeometry(w, h, d), m), x + w / 2, y + h / 2, z + d / 2);
  }
  ball(x: number, y: number, z: number, r: number, m: THREE.Material, sy = 1) {
    const b = this.put(mesh(new THREE.SphereGeometry(r, 24, 16), m), x, y, z);
    b.scale.y = sy;
    return b;
  }
  // Upright by default; axis 'z' faces you, 'x' lies across.
  rod(x: number, y: number, z: number, r: number, len: number, m: THREE.Material, axis: 'x' | 'y' | 'z' = 'y', r2 = r, sides = 32) {
    const c = this.put(mesh(new THREE.CylinderGeometry(r2, r, len, sides), m), x, y, z);
    if (axis === 'x') c.rotation.z = Math.PI / 2;
    if (axis === 'z') c.rotation.x = Math.PI / 2;
    return c;
  }
  ring(x: number, y: number, z: number, r: number, t: number, m: THREE.Material) {
    return this.put(mesh(new THREE.TorusGeometry(r, t, 12, 48), m), x, y, z);
  }
  // A flat shape in window coordinates, pulled towards you.
  cut(points: readonly (readonly [number, number])[] | THREE.Shape, z: number, d: number, m: THREE.Material, bevel = 2) {
    const s = points instanceof THREE.Shape ? points : shape(points, this.loose);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.1, d - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 40 });
    const e = mesh(g, m);
    e.position.z = z + bevel;
    this.add(e);
    return e;
  }
  // A picture on the front of something.
  sheet(x: number, y: number, w: number, h: number, z: number, map: THREE.Texture, o: MatOpts = {}) {
    const m = mat('#ffffff', { ...o, map });
    m.transparent = true;
    m.alphaTest = 0.02;
    const p = this.put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), m), x + w / 2, y + h / 2, z);
    p.receiveShadow = true;
    return p;
  }
  // Letters with a body: many thin sheets one behind the other.
  letters(text: string, x: number, y: number, size: number, z: number, d: number, front: string, side: string, o: { font?: 'big' | 'text'; align?: 'left' | 'center'; track?: number; glow?: number } = {}) {
    const t = words(text, size, '#ffffff', { font: o.font ?? 'big', track: o.track });
    const left = o.align === 'left' ? x : x - t.w / 2;
    const layers = Math.max(2, Math.ceil(d));
    for (let i = 0; i <= layers; i++) {
      const last = i === layers;
      const m = new THREE.MeshStandardMaterial({ color: last ? front : side, map: t.map, alphaTest: 0.5, roughness: 0.6, side: THREE.DoubleSide });
      if (last && o.glow) { m.emissive.set(front); m.emissiveMap = t.map; m.emissiveIntensity = o.glow; }
      const p = this.put(new THREE.Mesh(new THREE.PlaneGeometry(t.w, t.h), m), left + t.w / 2, y, z + (d * i) / layers);
      p.castShadow = p.receiveShadow = true;
    }
    return t.w;
  }
}

export function shape(points: readonly (readonly [number, number])[], loose = false): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => { const [a, b] = loose ? [x, -y] : [x - 720, 405 - y]; if (i) s.lineTo(a, b); else s.moveTo(a, b); });
  s.closePath();
  return s;
}

export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, k = 3): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.ceil(w * k), Math.ceil(h * k)];
  const g = c.getContext('2d')!;
  g.scale(k, k);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function words(text: string, size: number, color: string, o: { font?: 'big' | 'text'; track?: number } = {}) {
  const font = `${o.font === 'text' ? 800 : 700} ${size}px ${kitFont(o.font ?? 'big')}`;
  const g = document.createElement('canvas').getContext('2d')!;
  g.font = font;
  g.letterSpacing = `${(o.track ?? 0.03) * size}px`;
  const w = g.measureText(text).width + size * 0.2;
  const h = size * 1.3;
  return { w, h, map: paint(w, h, (c) => {
    c.font = font;
    c.letterSpacing = `${(o.track ?? 0.03) * size}px`;
    c.fillStyle = color;
    c.textBaseline = 'middle';
    c.fillText(text, size * 0.1, h / 2);
  }, 4) };
}
