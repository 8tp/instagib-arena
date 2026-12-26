// What the water does to the building itself, drawn inside the arena material
// (world/map-material.ts) on maps with a pool: tiles bend under the ripples,
// sunlight dances on the floor and walls, depth turns turquoise, walls stay wet
// where the water has just been. No extra pass and no second look at the
// scene, so the cheapest graphics level draws exactly the same water.
//
// Players are NOT touched by any of this: they are drawn where they are (no
// bending) and in their own colours, so a shot goes where you see it go.
//
// The uniforms are one shared object: water/view.ts moves the level and the
// clock, every material and the surface mesh read the same values.

import * as THREE from 'three';
import { CAUSTIC_RANGE, CAUSTIC_TILE, SLOPE_RANGE, WAVE_HEIGHT, WAVE_TILE } from './loops';
import type { WaterSpec } from './pool';
import { RIPPLE_HEIGHT, RIPPLE_SLOPE } from './ripples';
import { createRoomShade, ROOMS_GLSL, ROOMS_HALL_GLSL, type RoomShade } from './rooms';
import type { RoomsLook } from '../world/theme-kit';
import { SHORE_DIST } from './shore';

// The glass in the pool hall's roof: three bays running the long way. The sun
// only reaches the hall through them.
export const ROOF = { y: 26, bays: [-8.4, 0, 8.4], half: 2.7, x: 22, pane: 2.75 };
// The reflection seen from above. The surface itself, the only part that can lie
// over a player in the water, covers a quarter at the very most; what a mirror
// this strong still needs is painted onto the pool bed behind them.
export const SURFACE_COVER = 0.25;
export const MIRROR = 0.68;
const FLOOR = 2.4; // the pool bed mirrored in the underside
const DRY = -99;

export type PoolShade = {
  uPoolBox: { value: THREE.Vector4 };
  uPoolLevel: { value: number };
  uPoolSec: { value: number };
  uPoolPhase: { value: THREE.Vector4 }; // wave frame, caustic frame, frame counts
  uPoolUnder: { value: number }; // 1 = the camera is under the surface
  uPoolWarn: { value: number }; // 0..1 the pumps' amber light
  uPoolSunK: { value: THREE.Vector2 }; // sun's lean: metres sideways per metre down
  uPoolWave: { value: THREE.Texture | null };
  uPoolCaustic: { value: THREE.Texture | null };
  uPoolRipple: { value: THREE.Texture | null };
  uPoolShore: { value: THREE.Texture | null };
  uPoolWet: { value: THREE.Texture | null }; // seconds since each height was under water
  uPoolWetY: { value: THREE.Vector2 };
  uPoolHaze: { value: THREE.Color }; // what far water looks like
  uHall: { value: THREE.Vector4 }; // half width, half depth, ceiling, tile line
  uFlat?: { value: THREE.Color[] }; // a map in flat colors (world/flat.ts): walls, floor, ceiling, …
} & Partial<RoomShade>;

export function createPoolShade(s: WaterSpec, sunDir: readonly number[], rooms?: RoomsLook): PoolShade {
  return {
    ...(rooms && createRoomShade(rooms)),
    uPoolBox: { value: new THREE.Vector4(s.x0, s.z0, s.x1, s.z1) },
    uPoolLevel: { value: DRY },
    uPoolSec: { value: 0 },
    uPoolPhase: { value: new THREE.Vector4(0, 0, 1, 1) },
    uPoolUnder: { value: 0 },
    uPoolWarn: { value: 0 },
    uPoolSunK: { value: new THREE.Vector2(sunDir[0] / sunDir[1], sunDir[2] / sunDir[1]) },
    uPoolWave: { value: null },
    uPoolCaustic: { value: null },
    uPoolRipple: { value: null },
    uPoolShore: { value: null },
    uPoolWet: { value: null },
    uPoolWetY: { value: new THREE.Vector2(0, 1) },
    uPoolHaze: { value: new THREE.Color().setRGB(0.03, 0.25, 0.3, THREE.LinearSRGBColorSpace) },
    uHall: { value: new THREE.Vector4(1, 1, 1, 0) },
  };
}

// A computer without a graphics chip draws every pixel on its processor. Set
// before a map is built (map.ts); see PLAIN_WATER.
let plain = false;
export function setPlainWater(on: boolean): void {
  plain = on;
}

// Which building the water is in: every material that draws water carries it.
export const poolDefines = (s: PoolShade): Record<string, string> => ({ ...(s.uRoomPit && { POOL_ROOMS: '' }), ...(plain && { POOL_PLAIN: '' }), ...(s.uFlat && { POOL_FLAT: '' }) });

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

// Without a graphics chip both sides of an "if" are worked out for every pixel
// and one is thrown away; only a loop really stops early. So there the parts a
// pixel may not need stand in a loop that runs once or never.
const IF = /* glsl */ `
#ifdef POOL_PLAIN
#define POOL_IF( c ) for ( bool poolGo = ( c ); poolGo; poolGo = false )
#define POOL_FADE( x ) ( 1.0 / ( 1.0 + ( x ) * ( 1.0 + ( x ) * ( 0.5 + ( x ) * 0.17 ) ) ) )
#else
#define POOL_IF( c ) if ( c )
#define POOL_FADE( x ) exp( -( x ) )
#endif
`;

// …and a read of the wave loops costs as much as a whole dry wall. Four crossing
// swells and two drifting copies of one light net stand in for them: the same
// size, the same pace, a little less alive. The rings players make are the same
// picture as everywhere: they show where somebody is.
const PLAIN_WATER = /* glsl */ `
vec3 poolSwell( vec2 p ) {
	const vec4 kx = vec4( 1.7, -1.1, 3.6, -5.2 );
	const vec4 kz = vec4( 1.0, 2.6, -3.1, -4.4 );
	const vec4 a = vec4( 0.016, 0.012, 0.007, 0.004 );
	vec4 q = p.x * kx + p.y * kz + uPoolSec * vec4( 2.6, 3.9, 5.2, 7.9 );
	vec4 c = cos( q ) * a;
	return vec3( dot( c, kx ), dot( c, kz ), dot( sin( q ), a ) );
}
vec3 poolSurface( vec2 p, vec2 gx, vec2 gy ) {
	vec4 rp = textureLod( uPoolRipple, ( p - uPoolBox.xy ) / ( uPoolBox.zw - uPoolBox.xy ), 0.0 );
	return poolSwell( p ) + vec3( ( rp.rg * 2.0 - 1.0 ) * ${f(RIPPLE_SLOPE)}, ( rp.b * 2.0 - 1.0 ) * ${f(RIPPLE_HEIGHT)} );
}
float poolNet( vec2 p, vec2 gx, vec2 gy ) {
	vec2 q = p / ${f(CAUSTIC_TILE)};
	float lod = log2( max( length( gx ), length( gy ) ) * ${f(128 / CAUSTIC_TILE)} + 0.001 );
	float a = textureLod( uPoolCaustic, vec3( q + uPoolSec * vec2( 0.021, 0.013 ), 0.0 ), lod ).r;
	float b = textureLod( uPoolCaustic, vec3( q.yx * 0.83 - uPoolSec * vec2( 0.017, 0.023 ), 0.0 ), lod ).r;
	float c = min( a, b );
	return c * c * ${f(CAUSTIC_RANGE * 1.35)};
}
`;

// Shared by the arena material and the surface.
export const POOL_GLSL = /* glsl */ `
${IF}
uniform vec4 uPoolBox;
uniform float uPoolLevel;
uniform float uPoolSec;
uniform vec4 uPoolPhase;
uniform float uPoolUnder;
uniform float uPoolWarn;
uniform vec2 uPoolSunK;
uniform sampler2DArray uPoolWave;
uniform sampler2DArray uPoolCaustic;
uniform sampler2D uPoolRipple;
uniform sampler2D uPoolShore;
uniform vec3 uPoolHaze;

#ifdef POOL_PLAIN
${PLAIN_WATER}
#else
// Slope (xy) and height (z) of the surface at p, ripples included.
vec3 poolSurface( vec2 p, vec2 gx, vec2 gy ) {
	float a = floor( uPoolPhase.x );
	float b = mod( a + 1.0, uPoolPhase.z );
	float k = uPoolPhase.x - a;
	vec2 q = p / ${f(WAVE_TILE)};
	vec2 qx = gx / ${f(WAVE_TILE)};
	vec2 qy = gy / ${f(WAVE_TILE)};
	vec3 w = mix( textureGrad( uPoolWave, vec3( q, a ), qx, qy ).rgb, textureGrad( uPoolWave, vec3( q, b ), qx, qy ).rgb, k ) * 2.0 - 1.0;
	#ifdef POOL_RICH
	{
		// The same loop again, turned and at another size: no visible repeat.
		mat2 r = mat2( 0.8, 0.6, -0.6, 0.8 ) * 2.3;
		vec3 w2 = mix( textureGrad( uPoolWave, vec3( r * q + uPoolSec * 0.021, b ), r * qx, r * qy ).rgb, textureGrad( uPoolWave, vec3( r * q + uPoolSec * 0.021, mod( b + 1.0, uPoolPhase.z ) ), r * qx, r * qy ).rgb, k ) * 2.0 - 1.0;
		w.xy = w.xy * 0.8 + ( transpose( mat2( 0.8, 0.6, -0.6, 0.8 ) ) * w2.xy ) * 0.55;
	}
	#endif
	vec4 rp = textureLod( uPoolRipple, ( p - uPoolBox.xy ) / ( uPoolBox.zw - uPoolBox.xy ), 0.0 );
	return vec3( w.xy * ${f(SLOPE_RANGE)} + ( rp.rg * 2.0 - 1.0 ) * ${f(RIPPLE_SLOPE)}, w.z * ${f(WAVE_HEIGHT)} + ( rp.b * 2.0 - 1.0 ) * ${f(RIPPLE_HEIGHT)} );
}

// Sunlight focused by the surface: mean 1, bright lines up to ~4.
float poolNet( vec2 p, vec2 gx, vec2 gy ) {
	float a = floor( uPoolPhase.y );
	float b = mod( a + 1.0, uPoolPhase.w );
	float k = uPoolPhase.y - a;
	vec2 q = p / ${f(CAUSTIC_TILE)};
	vec2 qx = gx / ${f(CAUSTIC_TILE)};
	vec2 qy = gy / ${f(CAUSTIC_TILE)};
	float c = mix( textureGrad( uPoolCaustic, vec3( q, a ), qx, qy ).r, textureGrad( uPoolCaustic, vec3( q, b ), qx, qy ).r, k );
	#ifdef POOL_RICH
	{
		mat2 r = mat2( 0.7431, 0.6691, -0.6691, 0.7431 ) * 0.71;
		vec2 o = vec2( 0.37, 0.11 ) + uPoolSec * vec2( 0.007, -0.011 );
		float c2 = mix( textureGrad( uPoolCaustic, vec3( r * q + o, b ), r * qx, r * qy ).r, textureGrad( uPoolCaustic, vec3( r * q + o, mod( b + 1.0, uPoolPhase.w ) ), r * qx, r * qy ).r, k );
		c = c * 0.62 + c2 * 0.38;
	}
	#endif
	return c * c * ${f(CAUSTIC_RANGE)};
}
#endif

#ifdef POOL_ROOMS
${ROOMS_GLSL}
#elif defined( POOL_FLAT )
// No glass drawn, no bars of sun: what comes through on average.
float poolRoof( vec3 P ) { return 0.4; }
#else
// Share of the sun coming through the roof glass at P (0..1, hard bars).
float poolRoof( vec3 P ) {
	float up = ${f(ROOF.y)} - P.y;
	vec2 q = P.xz + uPoolSunK * up;
	float soft = 0.03 + up * 0.007;
	float z = abs( abs( q.y ) - ${f(ROOF.bays[2])} );
	z = min( z, abs( q.y ) );
	float bay = smoothstep( soft, -soft, z - ${f(ROOF.half)} );
	float bar = abs( fract( q.x / ${f(ROOF.pane)} ) - 0.5 ) * ${f(ROOF.pane)};
	bay *= smoothstep( -soft, soft, ${f(ROOF.pane / 2)} - bar - 0.13 );
	return bay * smoothstep( soft, -soft, abs( q.x ) - ${f(ROOF.x)} );
}
#endif

// Looking up through the surface at something dry at P: a bright, wobbling
// round window straight overhead, and past its edge only a mirror of the pool
// floor. Drawn into what lies behind, never as a sheet in between, so a player
// standing up there is as plain to see as in air.
vec3 poolOverhead( vec3 P, vec3 seen ) {
	vec3 to = P - cameraPosition;
	float dist = length( to );
	float up = uPoolLevel - cameraPosition.y;
	float t = clamp( up / max( to.y, 0.01 ), 0.0, 1.0 );
	vec2 x = cameraPosition.xz + to.xz * t;
	float run = dist * t;
	float g = 0.004 + 0.0022 * run * run / max( up, 0.3 );
	vec3 s = poolSurface( x, vec2( g, 0.0 ), vec2( 0.0, g ) );
	float c = ( to.y + dot( s.xy, to.xz ) * 1.5 ) / dist;
	float open_ = smoothstep( 0.55, 0.68, c );
	vec3 col = seen * vec3( 0.85, 1.0, 1.0 );
	POOL_IF( open_ < 1.0 ) {
		vec2 k = to.xz / max( to.y, 0.12 * dist ) + s.xy * 3.4;
		float h = uPoolLevel - ${f(FLOOR)};
		vec2 m = x + k * h;
		float len = h * sqrt( 1.0 + dot( k, k ) );
		float gm = g * 2.0 + 0.004 * len;
		float net = poolNet( m + uPoolSunK * 0.72 * h, vec2( gm, 0.0 ), vec2( 0.0, gm ) );
		float lit = poolRoof( vec3( m.x, ${f(FLOOR)}, m.y ) );
		vec3 bed = vec3( 0.2, 0.52, 0.52 ) * ( 0.3 + 0.3 * net * ( 0.3 + 0.7 * lit ) );
		#if ! defined( POOL_ROOMS ) && ! defined( POOL_FLAT )
		float l = abs( abs( abs( m.y ) - 3.2 ) - 1.6 );
		if ( abs( m.y ) < 7.9 ) bed *= mix( vec3( 1.0 ), vec3( 0.12, 0.34, 0.45 ), smoothstep( 0.16 + gm, 0.1, l ) );
		#endif
		vec3 glass = mix( uPoolHaze, bed, 0.9 * exp( -0.075 * len ) ) * clamp( 1.0 + s.x * 1.1 + s.y * 0.8, 0.55, 1.6 );
		col = mix( glass, col, open_ );
	}
	// The window's edge, where the light gathers.
	col += vec3( 0.5, 0.95, 1.0 ) * smoothstep( 0.5, 0.6, c ) * smoothstep( 0.74, 0.62, c ) * 0.16;
	return col * POOL_FADE( vec3( 0.2, 0.055, 0.045 ) * run ) + uPoolHaze * ( 1.0 - POOL_FADE( 0.07 * run ) );
}
`;

export const HALL_GLSL = /* glsl */ `
uniform vec4 uHall;
#ifdef POOL_FLAT
uniform vec3 uFlat[ 5 ];
vec3 poolHall( vec3 P, vec3 R ) {
	#ifdef POOL_ROOMS
	float top = uRoomY.x;
	#else
	float top = uHall.z;
	#endif
	vec2 t = ( sign( R.xz ) * uHall.xy - P.xz ) / R.xz;
	return ( top - P.y ) / R.y < min( t.x, t.y ) ? uFlat[ 2 ] : uFlat[ 0 ];
}
#elif defined( POOL_ROOMS )
${ROOMS_HALL_GLSL}
#else
// What a ray leaving the water at P meets: the pool hall, from its plan.
vec3 poolHall( vec3 P, vec3 R ) {
	vec3 hi = vec3( uHall.x, uHall.z, uHall.y );
	vec3 t = ( sign( R ) * hi - P ) / R;
	t.y = ( uHall.z - P.y ) / R.y;
	float d = min( t.x, min( t.y, t.z ) );
	vec3 H = P + R * d;
	if ( d == t.y ) {
		float z = min( abs( abs( H.z ) - ${f(ROOF.bays[2])} ), abs( H.z ) );
		float glass = smoothstep( 0.06, -0.06, z - ${f(ROOF.half)} ) * step( abs( H.x ), ${f(ROOF.x)} );
		float bar = abs( fract( H.x / ${f(ROOF.pane)} ) - 0.5 ) * ${f(ROOF.pane)};
		glass *= smoothstep( -0.05, 0.05, ${f(ROOF.pane / 2)} - bar - 0.13 );
		vec3 wood = vec3( 0.17, 0.085, 0.04 ) * ( 0.7 + 0.3 * step( 0.5, fract( H.z * 1.3 ) ) );
		return mix( wood, vec3( 1.5, 1.9, 2.15 ), glass );
	}
	float side = d == t.z ? H.x : H.z;
	vec3 c = mix( vec3( 0.5, 0.44, 0.36 ), vec3( 0.3, 0.27, 0.23 ), clamp( ( H.y - 8.0 ) / 17.0, 0.0, 1.0 ) );
	if ( H.y < uHall.w ) c = vec3( 0.03, 0.17, 0.2 );
	if ( H.y < 6.4 ) c = vec3( 0.3, 0.29, 0.26 );
	if ( d == t.z ) {
		float w = abs( fract( side / 9.0 + 0.5 ) - 0.5 ) * 9.0;
		if ( w < 2.6 && H.y > 11.0 && H.y < 20.0 && abs( side ) < 22.6 ) c = vec3( 0.85, 1.12, 1.3 );
	}
	return c;
}
#endif
`;

const DECLS = /* glsl */ `
varying vec3 vPoolW;
varying vec3 vPoolN;
uniform float uPoolTile;
uniform vec4 uPoolWall;
uniform sampler2D uPoolWet;
uniform vec2 uPoolWetY;
${POOL_GLSL}
#ifdef POOL_RICH
${HALL_GLSL}
#endif
float poolHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float poolNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 u = fract( p );
	u = u * u * ( 3.0 - 2.0 * u );
	return mix( mix( poolHash( i ), poolHash( i + vec2( 1, 0 ) ), u.x ), mix( poolHash( i + vec2( 0, 1 ) ), poolHash( i + vec2( 1, 1 ) ), u.x ), u.y );
}
`;

// Before anything is sampled: where this spot is against the water.
const PRELUDE = /* glsl */ `
#include <clipping_planes_fragment>
vec3 poolP = vPoolW;
vec3 poolSun = vec3( poolRoof( poolP ) );
vec3 poolAmb = mix( vec3( 1.0 ), vec3( 1.16, 0.66, 0.3 ), uPoolWarn );
vec3 poolGlow = vec3( 0.0 );
float poolDep = -1.0;
float poolWetK = 0.0;
float poolRim = 0.0;
vec2 poolShift = vec2( 0.0 );
#ifdef POOL_ROOMS
poolAmb = vec3( roomLamps( poolP ) );
#define POOL_NET 0.42
#else
#define POOL_NET 0.22
#endif
bool poolIn = all( greaterThan( poolP.xz, uPoolBox.xy - 0.03 ) ) && all( lessThan( poolP.xz, uPoolBox.zw + 0.03 ) );
#ifdef POOL_ROOMS
poolIn = poolIn && poolP.y < uRoomY.x + 0.02; // the floor above is dry
#endif
vec2 poolQ = poolP.xz + uPoolSunK * ( uPoolLevel > poolP.y ? 0.72 : 1.0 ) * abs( uPoolLevel - poolP.y );
vec2 poolQx = dFdx( poolQ );
vec2 poolQy = dFdy( poolQ );
vec2 poolPx = dFdx( poolP.xz );
vec2 poolPy = dFdy( poolP.xz );
float poolPix = fwidth( poolP.y );
POOL_IF( poolIn ) {
	#if defined( POOL_PLAIN )
	vec3 s = vec3( 0.0 );
	POOL_IF( abs( uPoolLevel - poolP.y ) < 0.29 ) s = poolSurface( poolP.xz, poolPx, poolPy );
	#elif defined( POOL_ROOMS ) && ! defined( POOL_RICH )
	vec3 s = abs( uPoolLevel - poolP.y ) < 0.29 ? poolSurface( poolP.xz, poolPx, poolPy ) : vec3( 0.0 ); // waves only count near the waterline
	#else
	vec3 s = poolSurface( poolP.xz, poolPx, poolPy );
	#endif
	poolDep = uPoolLevel + s.z - poolP.y;
	float edge = 0.012 + poolPix;
	POOL_IF( poolDep > 0.0 ) {
		// The sun through the surface, dimmed by the water it crossed.
		float net = poolNet( poolQ, poolQx, poolQy );
		float focus = smoothstep( 0.0, 0.9, poolDep ) * ( 1.0 - 0.45 * smoothstep( 3.0, 6.5, poolDep ) );
		poolSun *= max( 0.0, 1.0 + ( net - 1.0 ) * focus * 1.25 ) * POOL_FADE( vec3( 0.26, 0.035, 0.03 ) * poolDep );
		poolAmb *= ( 1.0 + ( net - 1.0 ) * focus * POOL_NET ) * POOL_FADE( vec3( 0.26, 0.085, 0.05 ) * poolDep );
		POOL_IF( uPoolUnder < 0.5 ) {
			// Seen from above, the floor sways with the slope of the surface
			// where the view crosses it.
			vec2 x = poolP.xz + ( cameraPosition.xz - poolP.xz ) * clamp( poolDep / max( cameraPosition.y - poolP.y, 0.05 ), 0.0, 1.0 );
			#ifdef POOL_PLAIN
			vec3 c = poolSwell( x );
			#else
			vec3 c = poolSurface( x, poolPx, poolPy );
			#endif
			poolShift = c.xy * min( poolDep, 3.2 ) * 0.42;
		}
	}
	POOL_IF( poolDep <= 0.0 && poolP.y < uPoolWetY.x + 1.0 / uPoolWetY.y + 0.3 ) { // above that no tide has ever been
		// Wet where the water has been: a band just over the surface, and
		// whatever the falling tide has uncovered, drying from the top.
		float up = -poolDep;
		float since = texture2D( uPoolWet, vec2( ( poolP.y - uPoolWetY.x ) * uPoolWetY.y, 0.5 ) ).r * 60.0;
		bool flat_ = vPoolN.y > 0.5;
		vec2 dq = flat_ ? poolP.xz * 0.9 : vec2( ( poolP.x + poolP.z ) * 3.1, poolP.y * 0.35 );
		#ifdef POOL_RICH
			float n = poolNoise( dq ) * 0.6 + poolNoise( dq * 2.7 ) * 0.4;
		#else
			float n = textureLod( uPoolWave, vec3( dq * 0.14, 0.0 ), 0.0 ).b;
		#endif
		float dry = since / ( flat_ ? 26.0 : 13.0 );
		poolWetK = smoothstep( 0.0, 0.35, ( 1.0 - dry ) * 1.25 - n * 0.75 );
		poolWetK = max( poolWetK, smoothstep( 0.16 + n * 0.12, 0.04, up ) );
	}
	poolRim = smoothstep( edge + 0.018, 0.0, abs( poolDep - 0.004 ) );
}
#ifdef POOL_ROOMS
POOL_IF( poolP.y > uRoomY.x + 0.05 ) {
	// The wet corner: carpet that squelches, darker and shining.
	float d = distance( poolP.xz, uRoomDamp.xy ) / uRoomDamp.z;
	POOL_IF( vPoolN.y > 0.5 && d < 1.0 && poolP.y < uRoomY.y + 0.1 ) {
		#ifdef POOL_RICH
			float n = poolNoise( poolP.xz * 0.55 ) * 0.65 + poolNoise( poolP.xz * 1.9 ) * 0.35;
		#else
			float n = textureLod( uPoolWave, vec3( poolP.xz * 0.05, 0.0 ), 0.0 ).b;
		#endif
		poolWetK = smoothstep( 0.0, 0.3, 1.0 - d * d - n * 0.85 );
	}
	#ifdef POOL_RICH
	// The pool's light on the ceiling over the pit, faint and slow.
	if ( vPoolN.y < -0.5 && poolP.y > uRoomY.z - 0.1 ) {
		float k = smoothstep( 3.0, -3.5, roomPit( poolP.xz ) );
		if ( k > 0.0 ) poolGlow = vec3( 0.7, 0.95, 0.75 ) * k * 0.17 * pow( poolNet( poolP.xz * 0.6, poolPx * 0.6, poolPy * 0.6 ), 1.15 );
	}
	#endif
}
#endif
#ifdef POOL_RICH
if ( poolP.y > uPoolLevel && vPoolN.y < 0.5
	#ifdef POOL_ROOMS
	&& poolP.y < uRoomY.x + 0.02
	#endif
) {
	// Light thrown back up off the surface: the net again, soft and slow, on
	// the walls and on the undersides of the decks and boards.
	float up = poolP.y - uPoolLevel;
	vec2 uv = ( poolQ - uPoolBox.xy ) / ( uPoolBox.zw - uPoolBox.xy );
	if ( up < 14.0 && all( greaterThan( uv, vec2( 0.0 ) ) ) && all( lessThan( uv, vec2( 1.0 ) ) ) ) {
		float open_ = smoothstep( 0.0, 0.2, textureLod( uPoolShore, uv, 0.0 ).r );
		float net = poolNet( poolQ * 0.8, poolQx, poolQy );
		float lit = poolRoof( vec3( poolQ.x, uPoolLevel, poolQ.y ) );
		poolGlow = vec3( 0.75, 1.0, 1.0 ) * pow( net, 1.3 ) * open_ * ( 0.25 + 0.75 * lit ) * ( vPoolN.y < -0.5 ? 0.95 * exp( -up * 0.16 ) : 0.55 * exp( -up * 0.42 ) );
	}
}
#endif
#ifdef USE_MAP
poolUv = poolRawUv();
if ( poolDep > 0.0 ) {
	poolUv += ( abs( vPoolN.y ) > 0.5 ? poolShift : abs( vPoolN.x ) > 0.5 ? poolShift.yx * vec2( 1.0, 0.5 ) : poolShift * vec2( 1.0, 0.5 ) ) * uPoolTile;
}
#endif
`;

const COLOR = /* glsl */ `
#include <color_fragment>
#ifndef POOL_FLAT
if ( uPoolWall.w > 0.0 ) {
	// Glazed tile to shoulder height, plaster above.
	float t = smoothstep( 0.012 + poolPix, 0.0, poolP.y - uPoolWall.w );
	float cap = smoothstep( 0.012 + poolPix, 0.0, abs( poolP.y - uPoolWall.w + 0.11 ) - 0.11 );
	diffuseColor.rgb *= mix( mix( vec3( 1.0 ), uPoolWall.rgb, t ), uPoolWall.rgb * 0.45, cap );
}
#ifndef POOL_ROOMS
if ( poolIn && vPoolN.y > 0.5 && poolP.y < 5.0 ) {
	// Lane lines, painted here rather than on top so they bend with the tiles.
	vec2 p = poolP.xz + poolShift;
	float a = max( fwidth( poolP.z ), 0.004 );
	if ( abs( p.y ) < 7.9 ) {
		float l = abs( abs( abs( p.y ) - 3.2 ) - 1.6 );
		float line = smoothstep( 0.13 + a, 0.13 - a, l );
		line *= step( -13.6, p.x ) * step( p.x, 13.6 );
		diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.03, 0.16, 0.26 ), line );
	}
}
#endif
diffuseColor.rgb *= 1.0 - 0.38 * poolWetK;
#endif
`;

const ROUGH = /* glsl */ `
#ifdef POOL_RICH
#include <roughnessmap_fragment>
#else
float roughnessFactor = roughness;
#endif
roughnessFactor = mix( roughnessFactor, 0.12, poolWetK * 0.85 );
if ( poolDep > 0.0 ) roughnessFactor = 1.0;
`;

// After the world grade: the water between the eye and this spot.
const VEIL = /* glsl */ `
{
	vec3 poolTo = poolP - cameraPosition;
	float poolDist = length( poolTo );
	POOL_IF( uPoolUnder < 0.5 ) {
		POOL_IF( poolDep > 0.0 ) {
			float down = -poolTo.y / poolDist;
			float path = poolDep / sqrt( 1.0 - ( 1.0 - down * down ) / 1.77 );
			vec3 far = mix( uPoolHaze, uPoolHaze * vec3( 0.35, 0.62, 0.95 ), 1.0 - POOL_FADE( 0.16 * path ) );
			outgoingLight = outgoingLight * POOL_FADE( vec3( 0.36, 0.062, 0.04 ) * path ) + far * ( 1.0 - POOL_FADE( 0.24 * path ) );
			#ifdef POOL_RICH
			{
				vec3 dir = poolTo / poolDist;
				vec2 x = poolP.xz - dir.xz * ( poolDep / max( down, 0.02 ) );
				vec3 s = poolSurface( x, poolPx, poolPy );
				vec3 N = normalize( vec3( -s.x, 1.0, -s.y ) );
				float F = min( 0.02 + 0.98 * pow( 1.0 - clamp( dot( N, -dir ), 0.0, 1.0 ), 5.0 ), 1.0 );
				vec3 R = reflect( dir, N );
				R.y = abs( R.y ) + 0.02;
				float top = F * ${f(SURFACE_COVER)};
				outgoingLight = ( outgoingLight * ( 1.0 - F * 0.42 ) + poolHall( vec3( x.x, uPoolLevel, x.y ), R ) * F * ${f(MIRROR - SURFACE_COVER)} ) / ( 1.0 - top );
			}
			#endif
		}
		outgoingLight += vec3( 0.55, 0.62, 0.6 ) * poolRim * 0.55 * ( 0.35 + 0.65 * poolSun.g );
	}
	POOL_IF( uPoolUnder >= 0.5 ) {
		bool above = poolDep <= 0.0 && poolP.y > uPoolLevel;
		POOL_IF( above ) outgoingLight = poolOverhead( poolP, outgoingLight );
		POOL_IF( ! above ) outgoingLight = outgoingLight * POOL_FADE( vec3( 0.2, 0.055, 0.045 ) * poolDist ) + uPoolHaze * ( 1.0 - POOL_FADE( 0.07 * poolDist ) );
	}
}
`;

// The lamps and windows are plain unlit shapes: the same look from below.
export function patchPoolLamps(mat: THREE.Material, shade: PoolShade): void {
  mat.defines = { ...mat.defines, ...poolDefines(shade) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shade);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPoolW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPoolW;\n${POOL_GLSL}`)
      .replace('#include <opaque_fragment>', '#ifdef POOL_ROOMS\n{ float k = roomLamps( vPoolW ); k *= k; k *= k; outgoingLight *= k * k; }\n#endif\nbool poolUp = uPoolUnder > 0.5 && vPoolW.y > uPoolLevel;\nPOOL_IF( poolUp ) outgoingLight = poolOverhead( vPoolW, min( outgoingLight, vec3( 1.1 ) ) );\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', '#ifdef USE_FOG\nif ( ! poolUp ) {\n#include <fog_fragment>\n}\n#endif');
  };
  mat.customProgramCacheKey = () => 'pool-lamps';
}

// An indoor map fills the screen with walls, so the material itself has to be
// cheap. These read what is already in hand: the glow map is the colour map
// again, and the shade map is the red of the roughness map. On the lowest
// graphics only the colour and the baked light are read: no relief, no
// highlights, and the light of the room is one value.
const EMISSIVE = '#ifdef USE_EMISSIVEMAP\ntotalEmissiveRadiance *= sampledDiffuseColor.rgb;\n#endif';
const AO = THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r', 'texelRoughness.r');
const ROOM_LIGHT = 'vec3( 1.7 )';
const PLAIN = /* glsl */ `
#include <lights_physical_pars_fragment>
#ifndef POOL_RICH
	void poolDirect( const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) {
		r.directDiffuse += saturate( dot( n, l.direction ) ) * l.color * BRDF_Lambert( m.diffuseContribution );
	}
	void poolRoom( const in vec3 radiance, const in vec3 light, const in vec3 c, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) {
		r.indirectDiffuse += light * BRDF_Lambert( m.diffuseContribution ) + radiance * 0.04;
	}
	#undef RE_Direct
	#define RE_Direct poolDirect
	#undef RE_IndirectSpecular
	#define RE_IndirectSpecular poolRoom
#endif
`;

// Patch an arena material that already has the lightmap shading. Called from
// inside its onBeforeCompile.
export function patchPoolShader(shader: THREE.WebGLProgramParametersWithUniforms, own: Record<string, THREE.IUniform>): void {
  Object.assign(shader.uniforms, own);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPoolW;\nvarying vec3 vPoolN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvPoolN = normal;');
  // Every texture lookup reads the bent coordinate instead of the varying.
  const uvs = ['vMapUv', 'vNormalMapUv', 'vRoughnessMapUv', 'vMetalnessMapUv', 'vAoMapUv', 'vEmissiveMapUv'];
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${DECLS}`)
    .replace(
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>\n#ifdef USE_MAP\nvec2 poolRawUv() { return vMapUv; }\nvec2 poolUv;\n${uvs.map((u) => `#define ${u} poolUv`).join('\n')}\n#endif`,
    )
    .replace('#include <clipping_planes_fragment>', PRELUDE)
    .replace('#include <color_fragment>', COLOR)
    .replace('#include <roughnessmap_fragment>', ROUGH)
    .replace('directLight.color *= uSunScale * arenaSunVis;', 'directLight.color *= uSunScale * arenaSunVis * poolSun;')
    .replace('clamp( arenaShadow, 0.0, 1.0 ), uShadowLift );', 'clamp( arenaShadow, 0.0, 1.0 ), uShadowLift ) * poolAmb + poolGlow;')
    .replace('#include <normal_fragment_maps>', '#ifdef POOL_RICH\n#include <normal_fragment_maps>\n#endif')
    .replace('#include <emissivemap_fragment>', EMISSIVE)
    .replace('#include <aomap_fragment>', `#ifdef POOL_RICH\n${AO}\n#endif`)
    .replace('#include <lights_physical_pars_fragment>', PLAIN)
    .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', `#ifdef POOL_RICH\niblIrradiance += getIBLIrradiance( geometryNormal );\n#else\niblIrradiance += ${ROOM_LIGHT} * envMapIntensity;\n#endif`)
    .replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `#ifdef POOL_RICH\nradiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );\n#else\nradiance += ${ROOM_LIGHT} * envMapIntensity;\n#endif`)
    .replace('#include <opaque_fragment>', `${VEIL}\n#include <opaque_fragment>`)
    .replace('#include <fog_fragment>', '#ifdef USE_FOG\nif ( uPoolUnder < 0.5 ) {\n#include <fog_fragment>\n}\n#endif');
}

// The same water on the low tier's plain material (world/low-material.ts), for
// the wet part of a building whose dry part is a dry map.
export function patchPoolLow(shader: THREE.WebGLProgramParametersWithUniforms, own: Record<string, THREE.IUniform>): void {
  Object.assign(shader.uniforms, own);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPoolW;\nvarying vec3 vPoolN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolW = position;\nvPoolN = normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${DECLS}`)
    .replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\n#ifdef USE_MAP\nvec2 poolRawUv() { return vMapUv; }\nvec2 poolUv;\n#define vMapUv poolUv\n#endif')
    .replace('#include <clipping_planes_fragment>', PRELUDE)
    .replace('#include <color_fragment>', COLOR)
    .replace('float lowLit =', 'lowBake *= poolAmb;\nfloat lowLit =')
    .replace('uLowSun * (', 'uLowSun * poolSun * (')
    .replace('#include <opaque_fragment>', `${VEIL}\n#include <opaque_fragment>`)
    .replace('#include <fog_fragment>', '#ifdef USE_FOG\nif ( uPoolUnder < 0.5 ) {\n#include <fog_fragment>\n}\n#endif');
}

// The water a material's floor sits in, metres → texture repeats, plus the
// two-tone wall (rgb tint, height).
export function poolUniforms(shade: PoolShade, tile: number, wall?: { color: number; y: number }): Record<string, THREE.IUniform> {
  const c = new THREE.Color(wall?.color ?? 0xffffff);
  return {
    ...(shade as unknown as Record<string, THREE.IUniform>),
    uPoolTile: { value: 1 / tile },
    uPoolWall: { value: new THREE.Vector4(c.r, c.g, c.b, wall?.y ?? 0) },
  };
}

export const POOL_FOAM_REACH = SHORE_DIST;
