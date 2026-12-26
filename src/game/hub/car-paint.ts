// Parked cars in the paint of their owners' robots: the robots' own material, so every dye,
// pattern and finish there is fits a car as well. All cars are one draw, whatever kind and
// however painted: the paints lie in a small texture, a row for each spot. Shapes: car-bodies.ts.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCharacterMaterial, DYE_MODE, hardEdges } from '../character/body';
import type { DyeDef } from '../dyes';
import type { V3 } from '../world/lightmap';
import { DEEP, drawCar, FINISH, PAINT, SHADE } from './car-bodies';
import { Glows, linear, normal, Solid, type P3, type Tint } from './shapes';

const PLAIN = [0.42, 0.08] as const, LACQUER = [0.34, 0.28] as const;
const SHADES: Record<number, number> = { [PAINT]: 1, [DEEP]: 0.36, [SHADE]: 0.13 };
const CREASE = 0.62; // bends below this are round

class Bodywork extends Solid {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly mat: number[] = [];

  flat(pts: readonly P3[], tint: Tint, from: P3): this {
    const p = pts.map((q) => this.put(q));
    const n = normal(p, this.put(from) as V3);
    if (!n) return this;
    for (let i = 1; i < p.length - 1; i++) for (const j of n.turn ? [0, i + 1, i] : [0, i, i + 1]) {
      const t = typeof tint === 'number' ? tint : tint[j];
      this.pos.push(...p[j]);
      const shade = SHADES[t];
      if (shade !== undefined) {
        this.col.push(shade, shade, shade);
        this.mat.push(1, ...LACQUER, 0);
      } else {
        const c = linear(t);
        this.col.push(c.r, c.g, c.b);
        this.mat.push(0, ...(FINISH.get(t) ?? PLAIN), 0);
      }
    }
    return this;
  }
  // Its lamps, turned outwards: along the car if they look that way at all.
  lamps({ pos, col }: Glows): this {
    for (let i = 0; i < pos.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k): V3 => [pos[i + k], pos[i + k + 1], pos[i + k + 2]]);
      const n = normal([a, b, c], [0, -1e6, 0]);
      if (!n) continue;
      const { nx, ny, nz } = n;
      const out = Math.abs(nz) > 0.2 ? nz * a[2] : nx * a[0] + ny * (a[1] - 1);
      const turn = n.turn !== out < 0;
      for (const k of turn ? [0, 6, 3] : [0, 3, 6]) {
        const level = Math.max(1, col[i + k], col[i + k + 1], col[i + k + 2]);
        this.pos.push(pos[i + k], pos[i + k + 1], pos[i + k + 2]);
        this.col.push(col[i + k] / level, col[i + k + 1] / level, col[i + k + 2] / level);
        this.mat.push(0, 0.6, 0, level);
      }
    }
    return this;
  }
  geometry(): THREE.BufferGeometry {
    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    flat.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    flat.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    const g = toCreasedNormals(flat, CREASE);
    const edge = new Float32Array(this.pos.length);
    hardEdges(g.getAttribute('position') as THREE.BufferAttribute, g.getAttribute('normal') as THREE.BufferAttribute, edge, 0, true);
    g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 3));
    return g;
  }
}
export function carShape(id: string, near: boolean, open = true): { shape: THREE.BufferGeometry; sign: number } {
  const body = new Bodywork(), lamps = new Glows();
  const sign = drawCar(id, body, lamps, open, near);
  return { shape: body.lamps(lamps).geometry(), sign };
}

// ── Paint ───────────────────────────────────────────────────────────────────
const ROW = 5; // texels: three colors, what kind of pattern, the light along its edge
const WHITE = new THREE.Color(1, 1, 1), C = new THREE.Color();
export class Paints {
  readonly texture: THREE.DataTexture;
  private readonly data: Float32Array;
  constructor(spots: number) {
    this.data = new Float32Array(ROW * spots * 4);
    this.texture = new THREE.DataTexture(this.data, ROW, spots, THREE.RGBAFormat, THREE.FloatType);
  }
  set(spot: number, dye: DyeDef | null, plain: string): void {
    const at = spot * ROW * 4, a = dye?.a ?? plain;
    // On something this large the same color looks paler: a little deeper, and it is theirs again.
    const deep = (hex: string) => C.set(hex).setRGB(C.r ** 1.45, C.g ** 1.45, C.b ** 1.45);
    deep(dye?.c ?? dye?.b ?? a).toArray(this.data, at + 8);
    deep(dye?.b ?? a).toArray(this.data, at + 4);
    deep(a).toArray(this.data, at);
    this.data[at + 3] = dye ? DYE_MODE[dye.pattern] : 0;
    this.data[at + 7] = dye?.speed ?? 1;
    this.data[at + 11] = dye?.scale ?? 1;
    const [rough, metal] = dye?.finish === 'matte' ? [0.8, 0.04] : dye?.finish === 'metal' ? [0.26, 0.92] : [-1, -1];
    this.data.set([rough, metal, 0, 0], at + 12);
    C.lerp(WHITE, 0.1).multiplyScalar(0.5).toArray(this.data, at + 16);
    this.texture.needsUpdate = true;
  }
  dispose(): void {
    this.texture.dispose();
  }
}

// What the robots' shader has as uniforms, for each car from its row.
const OWN = [['vec3', 'uPlayer', 'r0.rgb'], ['vec3', 'uDyeA', 'r0.rgb'], ['vec3', 'uDyeB', 'r1.rgb'], ['vec3', 'uDyeC', 'r2.rgb'], ['vec4', 'uDyeP', 'vec4(r0.a, r1.a, r2.a, 0.0)'], ['vec2', 'uDyeF', 'r3.rg'], ['vec3', 'uRim', 'r4.rgb']] as const;
const READ = `int spot = int(getIndirectIndex(gl_DrawID)); vec4 r0 = texelFetch(uPaints, ivec2(0, spot), 0), r1 = texelFetch(uPaints, ivec2(1, spot), 0), r2 = texelFetch(uPaints, ivec2(2, spot), 0), r3 = texelFetch(uPaints, ivec2(3, spot), 0), r4 = texelFetch(uPaints, ivec2(4, spot), 0);`;
// A pattern that climbs a robot from its boots to its helmet runs along a car from its tail to its nose.
const LONG = 'vec3(position.x * 0.8, clamp((2.4 - position.z) * 0.385, 0.0, 1.85), position.y * 0.8)';
const cut = (from: string, what: string | RegExp, to: string): string => {
  const out = from.replace(what, to);
  if (out === from) console.warn('[plaza] the paint of the cars no longer fits the robots\' shader:', String(what).slice(0, 60));
  return out;
};

function rich(paints: Paints): THREE.Material {
  const { material, uniforms } = createCharacterMaterial();
  uniforms.uRimStr.value = 0.5; // (a car needn't stand out as a player must)
  uniforms.uLift.value = 0.1;
  const robots = material.onBeforeCompile;
  material.onBeforeCompile = function (this: THREE.MeshPhysicalMaterial, shader, renderer) {
    robots.call(this, shader, renderer);
    shader.uniforms.uPaints = { value: paints.texture };
    let v = cut(shader.vertexShader, '#include <common>', `#include <common>\nuniform highp sampler2D uPaints;\n${OWN.map(([t, n]) => `flat varying ${t} ${n};`).join('\n')}`);
    v = cut(v, 'vRest = position;', `vRest = ${LONG};\n{ ${READ}\n${OWN.map(([, n, from]) => `${n} = ${from};`).join(' ')} }`);
    v = cut(cut(v, 'vBone = skinIndex.x;', 'vBone = 0.0;'), /if \(int\(skinIndex\.x\)[\s\S]*?\n\}/, '');
    let f = shader.fragmentShader;
    for (const [t, n] of OWN) f = cut(f, `uniform ${t} ${n};`, `flat varying ${t} ${n};`);
    // Its lamps shine in their own color.
    f = cut(f, 'totalEmissiveRadiance += (igIsVisor * igVisor + (1.0 - igIsVisor) * uVisorEdge * vMat.w * 0.8) * igAlive;', 'totalEmissiveRadiance += vColor.rgb * vMat.w;');
    // As large as these faces are, a low sun or a bright horizon in one of them would burn it out.
    f = cut(f, 'min(reflectedLight.directSpecular, vec3(0.9));', 'min(reflectedLight.directSpecular, vec3(0.2));\nreflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.3));');
    f = cut(f, 'min(clearcoatSpecularDirect, vec3(0.6));', 'min(clearcoatSpecularDirect, vec3(0.12));\nclearcoatSpecularIndirect = min(clearcoatSpecularIndirect, vec3(0.16));');
    [shader.vertexShader, shader.fragmentShader] = [v, f];
  };
  material.customProgramCacheKey = () => 'plaza-cars-1'; // (its patterns run by the robots' clock: booths.ts)
  return material;
}
// Lowest graphics: color and pattern, nothing that shines or moves.
function plain(paints: Paints): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPaints = { value: paints.texture };
    const vary = 'varying vec3 vRest;\nflat varying vec3 vA;\nflat varying vec3 vB;\nflat varying vec2 vKind;\nvarying vec2 vOn;';
    shader.vertexShader = cut(cut(shader.vertexShader, '#include <common>', `#include <common>\nattribute vec4 aMat;\nuniform highp sampler2D uPaints;\n${vary}`),
      '#include <begin_vertex>', `#include <begin_vertex>\nvRest = ${LONG}; vOn = aMat.xw;\n{ ${READ}\nvA = r0.rgb; vB = r1.rgb; vKind = vec2(r0.a, r2.a); if (vKind.x > 5.5 && vKind.x != 8.0) { vA = vA * 0.1 + 0.02; vB = vB * 0.5; } }`);
    shader.fragmentShader = cut(cut(cut(shader.fragmentShader, '#include <common>', `#include <common>\n${vary}`),
      '#include <color_fragment>', `#include <color_fragment>
{ vec3 c = vA; float y = clamp(vRest.y / 1.85, 0.0, 1.0);
  if (vKind.x == 1.0 || vKind.x > 5.5) c = mix(vA, vB, smoothstep(0.12, 0.92, y));
  else if (vKind.x == 2.0) c = mix(vA, vB, step(0.5, fract((vRest.y + vRest.x * 0.8 + vRest.z * 0.3) * vKind.y)));
  else if (vKind.x == 5.0) c = clamp(abs(mod(fract(y * 0.9 + vRest.x * 0.25) * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0), c, vOn.x); }`),
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vOn.y * 0.42;');
  };
  material.customProgramCacheKey = () => 'plaza-cars-low-1';
  return material;
}
export const carPaint = (paints: Paints, low: boolean): THREE.Material => (low ? plain(paints) : rich(paints));
