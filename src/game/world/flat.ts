// A map in flat colors: no textures, no patterns, no lamps, one color for what you
// stand on, one for walls, one for what is over you, one for edges. What stays of the
// painted map is its baked light, in grey, so corners, stairs and distances still
// read; "Light" says how much of it. Everything you can climb has an edge.
//
// The same walls as ever (the faces come from the same bake), so nothing is seen
// through and nobody hides or shows who wouldn't on the painted map. What matters for
// play is drawn elsewhere or stays: water, doors, the hill, exit sign, marks on the
// training ground.
//
// A download of its own, only for who plays with it. Changing a color or the light
// writes uniforms, nothing is built.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapSkin, SkinInput } from '../map';
import type { WorldAtmosphere } from '../renderer';
import { patchPoolLamps, patchPoolLow, poolDefines, poolUniforms } from '../water/shade';
import { buildDressing } from './dressing';
import { isShaped } from '../maps/kit';
import { sidesOf } from './flat-mix';
import type { FlatLook } from './flat-sets';
import { faceUv, type LmFace, type Lightmap, type V3 } from './lightmap';
import { lowLighting, ROOMS_PARS } from './low-material';
import { displayToScene } from './sky';
import type { WorldTheme } from './theme-kit';
import { labOf, WallTone, type Lab } from './wall-tone';

const WALLS = 0;
const FLOOR = 1;
const CEILING = 2;
const DETAILS = 3;
const SIDES = 4; // of what you can climb: the walls' color, lighter or darker as its edge is

const LIP = 0.1; // metres: the edge of what you can climb
const TURN = 0.88; // walls facing x against walls facing z, so a corner reads without light too
const DARK = 0.42; // the light left in the darkest corner, against the map's average…
const BRIGHT = 1.05; // …and most of all: lamps aren't drawn, so their cones on the wall mustn't be either
const LUMA = [0.2126, 0.7152, 0.0722] as const;
const luma = (c: readonly number[]) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

type FlatUniforms = {
  uFlat: { value: THREE.Color[] }; // by role, in scene light: tone mapping turns them into the picked color
  uFlatGain: { value: number }; // 1 / the map's average light
  uFlatLight: { value: number };
};

const VERT_PARS = /* glsl */ `
attribute float aFlat; // which color
uniform vec3 uFlat[ 5 ];
uniform vec3 uLowSunDir;
uniform vec3 uLowSky;
uniform vec3 uLowGround;
varying vec4 vLowLight; // as on the painted map (low-material.ts)
varying vec3 vFlatColor;
`;
const VERT = /* glsl */ `
#include <begin_vertex>
vLowLight = vec4( mix( uLowGround, uLowSky, normal.y * 0.5 + 0.5 ), max( dot( normal, uLowSunDir ), 0.0 ) );
vFlatColor = uFlat[ int( aFlat + 0.5 ) ] * ( abs( normal.x ) > 0.5 ? ${TURN} : 1.0 );
`;
const FRAG_PARS = /* glsl */ `
uniform vec3 uLowSun;
uniform float uLowStudio;
uniform float uIblRef;
uniform float uFlatGain;
uniform float uFlatLight;
varying vec4 vLowLight;
varying vec3 vFlatColor;
`;
// The light the cheap painted wall gets (low-material.ts), as one grey number.
const light = (shadow: boolean) => /* glsl */ `
vec4 flatLm = texture2D( lightMap, vLightMapUv );
vec3 lowBake = flatLm.rgb * flatLm.rgb * lightMapIntensity;
float flatSun = flatLm.a;
${shadow ? /* glsl */ `
#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
if ( vLowLight.a > 0.05 ) {
  // In reach of the shadow map it draws the sun's edges, as on the painted map
  // (map-material.ts), and with them the shadows of players.
  vec3 sc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
  vec2 e = min( sc.xy, 1.0 - sc.xy );
  float near = smoothstep( 0.0, 0.08, min( e.x, e.y ) ) * step( sc.z, 1.0 ) * float( receiveShadow );
  float mask = getShadowMask();
  flatSun = mix( flatSun, 1.0, near ) * mask;
  lowBake *= mix( 1.0, mask, uShadowLift );
}
#endif` : ''}
float lowLit = clamp( dot( lowBake, vec3( 0.2126, 0.7152, 0.0722 ) ) / uIblRef, 0.0, 1.0 );
vec3 flatSum = lowBake * RECIPROCAL_PI + uLowStudio * mix( 0.05, 1.0, lowLit ) + uLowSun * ( vLowLight.a * flatSun ) + vLowLight.rgb;
float flatK = clamp( sqrt( dot( flatSum, vec3( 0.2126, 0.7152, 0.0722 ) ) * uFlatGain ), ${DARK}, ${BRIGHT} );
vec3 outgoingLight = vFlatColor * mix( 1.0, flatK, uFlatLight );
`;

const BASIC_LIGHT = /reflectedLight\.indirectDiffuse \+= lightMapTexel[^;]+;/;

function flatMaterial(input: SkinInput, lighting: ReturnType<typeof lowLighting>, u: FlatUniforms, water: 'none' | 'wet' | 'dry', marks: boolean): THREE.Material {
  const { world: { lm }, shading, shade, low } = input;
  const params = {
    lightMap: lm.texture,
    lightMapIntensity: lm.scale,
    ...(marks && { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  // Only the Lambert program knows the shadow map; the low tier has none.
  const m = low ? new THREE.MeshBasicMaterial(params) : new THREE.MeshLambertMaterial(params);
  if (water !== 'none') m.defines = { ...m.defines, ...poolDefines(shade!), ...(water === 'wet' && !low && { POOL_RICH: '' }) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lighting, u, { uIblRef: shading.uIblRef, uShadowLift: shading.uShadowLift });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`);
    if (low) {
      f = f
        .replace('vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );', '')
        .replace(BASIC_LIGHT, '')
        .replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', light(false));
    } else {
      f = f
        .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nuniform float uShadowLift;')
        .replace('#include <lights_lambert_fragment>', '')
        .replace('#include <lights_fragment_begin>', '')
        .replace('#include <lights_fragment_maps>', '')
        .replace('#include <lights_fragment_end>', '')
        .replace(/vec3 outgoingLight = reflectedLight[^;]+;/, light(true))
        .replace('#include <envmap_fragment>', '');
    }
    sh.fragmentShader = f;
    if (water === 'wet') patchPoolLow(sh, poolUniforms(shade!, 1));
    else if (water === 'dry') {
      // Over the water, never in it: its lamps go out, and from under the surface it
      // is seen through it.
      Object.assign(sh.uniforms, shade);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPoolW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolW = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${ROOMS_PARS}`)
        .replace('float lowLit =', 'lowBake *= roomLamps( vPoolW );\nfloat lowLit =')
        .replace('#include <opaque_fragment>', 'POOL_IF( uPoolUnder > 0.5 ) outgoingLight = poolOverhead( vPoolW, outgoingLight );\n#include <opaque_fragment>')
        .replace('#include <fog_fragment>', '#ifdef USE_FOG\nif ( uPoolUnder < 0.5 ) {\n#include <fog_fragment>\n}\n#endif');
    }
  };
  m.customProgramCacheKey = () => `arena-flat-${low ? 'low' : 'full'}-${water}`;
  return m;
}

// One quad per face, or two where a face ends in an edge you can climb.
function facesGeometry(faces: readonly LmFace[], lm: Lightmap, role: (f: LmFace) => number, lip: (f: LmFace) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv1: number[] = [];
  const flat: number[] = [];
  const index: number[] = [];
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  const quad = (f: LmFace, v0: number, v1: number, color: number) => {
    const b = pos.length / 3;
    n[0] = n[1] = n[2] = 0;
    n[f.axis] = f.sign;
    p[f.axis] = f.plane;
    for (const [u, v] of [[f.u0, v0], [f.u1, v0], [f.u1, v1], [f.u0, v1]]) {
      p[f.ua] = u;
      p[f.va] = v;
      pos.push(...p);
      nrm.push(...n);
      uv1.push(...faceUv(lm, f, p));
      flat.push(color);
    }
    const flip = (f.axis === 2 ? 1 : -1) * f.sign < 0;
    index.push(...(flip ? [b, b + 2, b + 1, b, b + 3, b + 2] : [b, b + 1, b + 2, b, b + 2, b + 3]));
  };
  for (const f of faces) {
    const h = lip(f);
    if (h) quad(f, f.v1 - h, f.v1, DETAILS);
    quad(f, f.v0, f.v1 - h, role(f));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setAttribute('aFlat', new THREE.Float32BufferAttribute(flat, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// The cheap wall's light at a spot (light() above), as one number.
function greyAt(lm: Lightmap, l: ReturnType<typeof lowLighting>, iblRef: number, axis: number, sign: number, i: number): number {
  const { data } = lm.texture.image as { data: ArrayLike<number> };
  const up = axis === 1 ? sign * 0.5 + 0.5 : 0.5;
  const bake = luma([0, 1, 2].map((k) => (data[i + k] / 255) ** 2 * lm.scale));
  const sun = Math.max(0, sign * l.uLowSunDir.value.getComponent(axis)) * (data[i + 3] / 255);
  const lum = (c: THREE.Color) => luma([c.r, c.g, c.b]);
  return bake / Math.PI + l.uLowStudio.value * (0.05 + 0.95 * Math.min(1, bake / iblRef)) + sun * lum(l.uLowSun.value) + lum(l.uLowGround.value) * (1 - up) + lum(l.uLowSky.value) * up;
}
const texel = (lm: Lightmap, f: LmFace, p: V3): number => {
  const [u, v] = faceUv(lm, f, p);
  return (Math.floor(v * lm.height) * lm.width + Math.floor(u * lm.width)) * 4;
};
// The map's average, by area, without its ceiling: that is mostly far and dark.
function averageLight(lm: Lightmap, l: ReturnType<typeof lowLighting>, iblRef: number): number {
  let sum = 0;
  let area = 0;
  const p: V3 = [0, 0, 0];
  for (const f of lm.faces) {
    if (f.box === 1 || (f.axis === 1 && f.sign < 0)) continue;
    const a = ((f.u1 - f.u0) * (f.v1 - f.v0)) / 9;
    p[f.axis] = f.plane;
    for (let i = 0; i < 9; i++) {
      p[f.ua] = f.u0 + (f.u1 - f.u0) * (((i % 3) + 0.5) / 3);
      p[f.va] = f.v0 + (f.v1 - f.v0) * ((Math.floor(i / 3) + 0.5) / 3);
      sum += Math.sqrt(greyAt(lm, l, iblRef, f.axis, f.sign, texel(lm, f, p))) * a;
      area += a;
    }
  }
  return (sum / Math.max(area, 1e-6)) ** 2;
}

// What far-edge.ts asks: how light it is behind somebody.
class FlatTone extends WallTone {
  constructor(input: SkinInput, lighting: ReturnType<typeof lowLighting>, private readonly u: FlatUniforms, private readonly role: (f: LmFace) => number, sky: Lab) {
    const { world: { boxes, drawn, lm }, theme, map, shade, shading } = input;
    super(boxes, drawn, lm, () => new THREE.Color(), lighting, shading, sky, theme.exposure, map, shade);
  }

  protected override painted(f: LmFace, p: V3): number[] {
    const c = this.u.uFlat.value[this.role(f)].clone();
    const grey = greyAt(this.lm, this.light, this.shading.uIblRef.value, f.axis, f.sign, texel(this.lm, f, p));
    const k = Math.min(BRIGHT, Math.max(DARK, Math.sqrt(grey * this.u.uFlatGain.value)));
    c.multiplyScalar((1 + (k - 1) * this.u.uFlatLight.value) * (f.axis === 0 ? TURN : 1));
    return [c.r, c.g, c.b];
  }
}

const hexOf = (c: string) => parseInt(c.slice(1), 16) || 0;
// Everything about a built flat map that a choice in the settings can change.
type Repaint = (look: FlatLook) => WorldAtmosphere;
export const repaintOf = (group: { userData: Record<string, unknown> }): Repaint | null => (group.userData.repaint as Repaint | undefined) ?? null;

// The theme with nothing hung on it but what says something about play: signs that
// glow, and the marks a map asks to keep.
const bare = (theme: WorldTheme): WorldTheme => ({
  ...theme,
  dress: { slot: theme.dress.slot, tint: 0xffffff },
  lights: [],
  skyline: undefined,
  inlays: theme.marks?.inlays,
  decor: [...(theme.decor ?? []).filter((d) => d.glow), ...(theme.marks?.decor ?? [])],
});

export function flatSkin(look: FlatLook): MapSkin {
  return (input, group) => {
    const { map, theme, world, shading, shade, low } = input;
    const { lm, boxes, slots, perimeter, drawn } = world;
    const lighting = lowLighting(theme, shading);
    const u: FlatUniforms = {
      uFlat: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color()) },
      uFlatGain: { value: 1 / averageLight(lm, lighting, shading.uIblRef.value) },
      uFlatLight: { value: look.light },
    };
    if (shade) shade.uFlat = u.uFlat;

    // What can be climbed: anything with a top you could stand on.
    const topped = new Set(lm.faces.filter((f) => f.axis === 1 && f.sign > 0 && f.box > 1).map((f) => f.box));
    const thing = (f: LmFace) => !perimeter[f.box] && f.box > 1 && topped.has(f.box);
    const role = (f: LmFace) => (f.axis === 1 ? (f.sign > 0 ? FLOOR : CEILING) : thing(f) && slots[f.box] !== 'wall' ? SIDES : WALLS);
    const lip = (f: LmFace) => {
      const h = boxes[f.box].max.y - boxes[f.box].min.y;
      return f.axis !== 1 && thing(f) && Math.abs(f.v1 - boxes[f.box].max.y) < 1e-3 ? Math.min(LIP, h * 0.4, (f.v1 - f.v0) * 0.5) : 0;
    };

    // As on the painted map: floor, ceiling and the outer walls cast no shadow, and in
    // rooms over water what the tide never wets is drawn as a dry map.
    const dryFrom = map.water && theme.rooms ? map.water.tide.high + 0.35 : Infinity;
    const buckets = new Map<string, LmFace[]>();
    for (const f of lm.faces) {
      if (isShaped(boxes[f.box])) continue; // hub/rides.ts and hub/lot.ts draw these
      const slot = slots[f.box];
      const casts = slot !== 'floor' && slot !== 'ceiling' && !(theme.bake.sunIgnorePerimeter && perimeter[f.box]) && theme.faceLook?.(boxes[f.box], f)?.cast !== false;
      const low_ = f.axis === 1 ? f.plane : f.ua === 1 ? f.u0 : f.v0;
      const key = `${casts ? 'cover' : 'floor'}|${shade ? (low_ > dryFrom ? 'dry' : 'wet') : 'none'}`;
      const list = buckets.get(key);
      if (list) list.push(f);
      else buckets.set(key, [f]);
    }
    const wet: THREE.Material[] = [];
    const materials = new Map<string, THREE.Material>();
    const material = (water: 'none' | 'wet' | 'dry', marks = false) => {
      const key = `${water}${marks}`;
      let m = materials.get(key);
      if (!m) {
        materials.set(key, (m = flatMaterial(input, lighting, u, water, marks)));
        if (water === 'wet') wet.push(m);
      }
      return m;
    };
    const display = new THREE.Color(); // the sky as the canvas shows it…
    const scenic = new THREE.Color(); // …and as light: fog on the way to the canvas skips the tone mapping
    const hang = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, surface: string) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `map:${name}`;
      mesh.userData.map = true;
      mesh.userData.surface = surface;
      if (surface === 'trim') mesh.userData.noShadow = true;
      mesh.onBeforeRender = (renderer, scene) => {
        if (scene.fog && !(shade && shade.uPoolUnder.value > 0.5)) scene.fog.color.copy(renderer.getRenderTarget() ? scenic : display);
      };
      group.add(mesh);
      return mesh;
    };
    for (const [key, faces] of buckets) {
      const [surface, water] = key.split('|') as [string, 'none' | 'wet' | 'dry'];
      const mesh = hang(facesGeometry(faces, lm, role, lip), material(water), `flat-${surface}`, surface);
      if (water === 'wet' && theme.rooms) mesh.renderOrder = 1; // most of it is behind the dry parts
    }
    const keep = buildDressing({ boxes, bounds: map.bounds, drawn, slots, perimeter, lm, theme: bare(theme), tile: 1, low });
    const marks = [keep.metal, keep.paint, keep.hazard].filter((g) => g !== null);
    if (marks.length) {
      const geo = mergeGeometries(marks, false);
      marks.forEach((g) => g.dispose());
      const n = geo.getAttribute('position').count;
      geo.setAttribute('aFlat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(DETAILS), 1));
      hang(geo, material(shade ? 'wet' : 'none', true), 'marks', 'trim');
    }
    if (keep.fixtures) {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
      if (shade) patchPoolLamps(mat, shade);
      hang(keep.fixtures, mat, 'fixtures', 'trim');
    }

    const sky: Lab = [0, 0, 0];
    const atmosphere: WorldAtmosphere = {
      id: `${theme.id}-flat`,
      exposure: theme.exposure,
      background: 0,
      fog: { ...theme.fog },
      sky: { mode: 'interior', top: 0, horizon: 0 },
      sun: { dir: theme.sun.dir, color: theme.sun.color, intensity: theme.sun.intensity },
      hemi: { sky: theme.hemi.sky, ground: theme.hemi.ground, intensity: theme.hemi.intensity },
      fill: { dir: theme.fill.dir, color: theme.fill.color, intensity: theme.fill.intensity },
      envIntensity: theme.env.intensity,
      shadowBox: theme.shadowBox,
    };
    const repaint: Repaint = (l) => {
      const sides = sidesOf(l);
      [hexOf(l.walls), hexOf(l.floor), hexOf(l.ceiling), hexOf(l.details), sides].forEach((c, i) => displayToScene(c, theme.exposure, u.uFlat.value[i]));
      u.uFlatLight.value = l.light;
      const top = hexOf(l.ceiling);
      display.setHex(top);
      displayToScene(top, theme.exposure, scenic);
      [sky[0], sky[1], sky[2]] = labOf(display.r, display.g, display.b);
      atmosphere.background = atmosphere.fog.color = atmosphere.sky.top = atmosphere.sky.horizon = top;
      return atmosphere;
    };
    repaint(look);
    group.userData.repaint = repaint;
    return { tone: new FlatTone(input, lighting, u, role, sky), atmosphere, textures: [], wet };
  };
}
