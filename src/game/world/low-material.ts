// The arena on the low tier: one albedo and one lightmap read per pixel, no
// lights, reflections or normal map. The bake already holds the ambient, the
// coloured pools and the sun's shadows, so rooms look as bright as on the full
// tier and nobody sees more or less than anyone else; what goes is surface
// bumps and reflections.
//
// `color` (world tint) and `emissive` (full-bright) work as on the full tier's
// material: emissive shows the plain albedo, without the per-box vertex tint.

import * as THREE from 'three';
import type { Lightmap } from './lightmap';
import type { MapShading } from './map-material';
import type { WorldTheme } from './themes';
import { patchPoolLow, POOL_GLSL, poolDefines, type PoolShade } from '../water/shade';

export type LowArenaMaterial = THREE.MeshBasicMaterial & { emissive: THREE.Color; emissiveIntensity: number };

// The surfaces the world colour and brightness settings apply to.
export function isLowArenaMaterial(m: THREE.Material): m is LowArenaMaterial {
  return m.userData.arenaLow === true;
}

type LowUniforms = {
  uLowSunDir: { value: THREE.Vector3 };
  uLowSun: { value: THREE.Color };
  uLowSky: { value: THREE.Color };
  uLowGround: { value: THREE.Color };
  uLowStudio: { value: number };
};

// The live lights' share of the full tier, as constants per map.
export function lowLighting(theme: WorldTheme, shading: MapShading): LowUniforms {
  const k = 1 / Math.PI;
  const hemi = theme.hemi.intensity * shading.uHemiScale.value * k;
  const sky = new THREE.Color(theme.hemi.sky).multiplyScalar(hemi);
  const ground = new THREE.Color(theme.hemi.ground).multiplyScalar(hemi);
  const fill = new THREE.Color(theme.fill.color).multiplyScalar(theme.fill.intensity * shading.uFillScale.value * k * 0.25);
  sky.add(fill);
  ground.add(fill);
  return {
    uLowSunDir: { value: new THREE.Vector3(...theme.sun.dir).normalize() },
    uLowSun: { value: new THREE.Color(theme.sun.color).multiplyScalar(theme.sun.intensity * shading.uSunScale.value * k) },
    uLowSky: { value: sky },
    uLowGround: { value: ground },
    // The neutral studio reflection averages about this much on a matte wall.
    uLowStudio: { value: theme.env.intensity * shading.uIblScale.value * 0.45 },
  };
}

const VERT_PARS = /* glsl */ `
uniform vec3 uLowSunDir;
uniform vec3 uLowSky;
uniform vec3 uLowGround;
varying vec4 vLowLight; // rgb = sky and ground light, a = how far the face turns to the sun
`;
const VERT = /* glsl */ `
#include <begin_vertex>
vLowLight = vec4( mix( uLowGround, uLowSky, normal.y * 0.5 + 0.5 ), max( dot( normal, uLowSunDir ), 0.0 ) );
`;
const FRAG_PARS = /* glsl */ `
uniform vec3 uLowSun;
uniform float uLowStudio;
uniform float uIblRef;
uniform vec3 emissive;
uniform float uWorldSat;
uniform float uSatCap;
varying vec4 vLowLight;
`;
// The dry part of a building that stands over water (Backrooms): its lamps go
// out, one corner of its carpet is damp, and from under the surface it is seen
// through it. No water is drawn, so it costs what a dry map costs.
export const ROOMS_PARS = /* glsl */ `
varying vec3 vPoolW;
${POOL_GLSL}`;
const ROOMS_DAMP = /* glsl */ `
POOL_IF( vPoolW.y > uRoomY.y - 0.1 && vPoolW.y < uRoomY.y + 0.1 ) {
  float d = distance( vPoolW.xz, uRoomDamp.xy ) / uRoomDamp.z;
  POOL_IF( d < 1.0 ) diffuseColor.rgb *= 1.0 - 0.38 * smoothstep( 0.0, 0.3, 1.0 - d * d - textureLod( uPoolWave, vec3( vPoolW.xz * 0.05, 0.0 ), 0.0 ).b * 0.85 );
}`;
const LIGHT = 'reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;';
// The reflection fades out where the bake is dark, as it does on the full tier:
// a dark corner must not be easier to see into on this one.
const LIGHT_LOW = /* glsl */ `
vec3 lowBake = lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity;
float lowLit = clamp( dot( lowBake, vec3( 0.2126, 0.7152, 0.0722 ) ) / uIblRef, 0.0, 1.0 );
reflectedLight.indirectDiffuse += lowBake * RECIPROCAL_PI + uLowStudio * mix( 0.05, 1.0, lowLit )
  + uLowSun * ( vLowLight.a * lightMapTexel.a ) + vLowLight.rgb;`;
// The full tier's world grade (map-material.ts), so players stand out the same.
const GRADE = /* glsl */ `
outgoingLight += emissive * lowAlbedo;
outgoingLight = mix( vec3( dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) ) ), outgoingLight, uWorldSat );
float lowMx = max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) );
float lowSat = lowMx > 1e-5 ? ( lowMx - min( outgoingLight.r, min( outgoingLight.g, outgoingLight.b ) ) ) / lowMx : 0.0;
if ( lowSat > uSatCap ) outgoingLight = vec3( lowMx ) - ( vec3( lowMx ) - outgoingLight ) * ( uSatCap / lowSat );
#include <opaque_fragment>
`;

// Without a graphics chip a texture read is most of a wall: there it takes the
// nearest size of the picture instead of blending two.
let coarse = false;
export function setCoarseTextures(on: boolean): void {
  coarse = on;
}

// Surface textures are shared by both tiers for the session.
function setAnisotropy(map: THREE.Texture | null, limit: number): void {
  if (!map) return;
  const full: number = (map.userData.anisotropy ??= map.anisotropy);
  const want = coarse ? 1 : Math.min(full, limit);
  const filter = coarse ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
  if (map.anisotropy === want && (map.minFilter === filter || !map.generateMipmaps)) return;
  map.anisotropy = want;
  if (map.generateMipmaps) map.minFilter = filter;
  map.needsUpdate = true;
}

export function fullDetail(map: THREE.Texture | null): void {
  setAnisotropy(map, Infinity);
}

export function lowArenaMaterial(
  map: THREE.Texture | null,
  lm: Lightmap,
  lighting: LowUniforms,
  shading: MapShading,
  extra: THREE.MeshBasicMaterialParameters = {},
  rooms: PoolShade | null = null,
  wet: Record<string, THREE.IUniform> | null = null, // …and the water on it
): LowArenaMaterial {
  setAnisotropy(map, 2); // 16 reads per pixel on a grazing floor is most of its cost
  const m = new THREE.MeshBasicMaterial({
    map,
    lightMap: lm.texture,
    lightMapIntensity: lm.scale,
    vertexColors: true,
    ...extra,
  }) as LowArenaMaterial;
  m.emissive = new THREE.Color(0x000000);
  m.emissiveIntensity = 1;
  m.userData.arenaLow = !!map && !extra.polygonOffset; // floor paint and stripes keep their colours
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lighting, {
      emissive: { value: new THREE.Color(0) }, // three fills it in from the material's
      uIblRef: shading.uIblRef,
      uWorldSat: shading.uWorldSat,
      uSatCap: shading.uSatCap,
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 lowAlbedo = diffuseColor.rgb / max( diffuse, vec3( 1e-3 ) );')
      .replace(LIGHT, LIGHT_LOW)
      .replace('#include <opaque_fragment>', GRADE);
    if (!rooms) return;
    if (wet) return patchPoolLow(sh, wet);
    Object.assign(sh.uniforms, rooms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPoolW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolW = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROOMS_PARS}`)
      .replace('float lowLit =', 'lowBake *= roomLamps( vPoolW );\nfloat lowLit =')
      .replace('#include <alphamap_fragment>', `${ROOMS_DAMP}\n#include <alphamap_fragment>`)
      .replace('#include <opaque_fragment>', 'POOL_IF( uPoolUnder > 0.5 ) outgoingLight = poolOverhead( vPoolW, outgoingLight );\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', '#ifdef USE_FOG\nif ( uPoolUnder < 0.5 ) {\n#include <fog_fragment>\n}\n#endif');
  };
  if (rooms) m.defines = poolDefines(rooms);
  m.customProgramCacheKey = () => (wet ? 'arena-low-wet' : rooms ? 'arena-low-rooms' : 'arena-low-2');
  return m;
}
