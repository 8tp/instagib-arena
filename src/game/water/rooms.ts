// The water's other building: tiled rooms with no windows under a floor that
// has holes in it (Backrooms). The light down there comes from nowhere, and
// what a ray leaving the water meets is a low tiled ceiling, or, through the big
// hole, the lamps of the floor above. Compiled in place of the pool hall
// wherever a material carries POOL_ROOMS; everything else about the water is
// shared (shade.ts).
//
// The same switch carries the lamps of the upper floor: which block of them is
// out at the moment, and the one that buzzes. Only the building gets darker.
// Players, guns and beams are lit by the match's own lights and stay as they
// were.

import * as THREE from 'three';
import type { RoomsLook } from '../world/theme-kit';

export type RoomShade = {
  uRoomY: { value: THREE.Vector3 }; // lower ceiling, carpet, upper ceiling
  uRoomPit: { value: THREE.Vector4 };
  uRoomDamp: { value: THREE.Vector3 }; // x, z, reach
  uRoomOut: { value: THREE.Vector4 }; // the block of lamps going out: centre, half sizes
  uRoomBuzz: { value: THREE.Vector3 }; // the buzzing lamp: x, z, reach
  uRoomDim: { value: THREE.Vector2 }; // how bright each of the two is (1 = as built)
};

export const createRoomShade = (r: RoomsLook): RoomShade => ({
  uRoomY: { value: new THREE.Vector3(...r.y) },
  uRoomPit: { value: new THREE.Vector4(...r.pit) },
  uRoomDamp: { value: new THREE.Vector3(...r.damp) },
  uRoomOut: { value: new THREE.Vector4(0, 0, 0, 0) },
  uRoomBuzz: { value: new THREE.Vector3(...r.buzz) },
  uRoomDim: { value: new THREE.Vector2(1, 1) },
});

export const ROOMS_GLSL = /* glsl */ `
uniform vec3 uRoomY;
uniform vec4 uRoomPit;
uniform vec3 uRoomDamp;
uniform vec4 uRoomOut;
uniform vec3 uRoomBuzz;
uniform vec2 uRoomDim;

// How far outside the big hole (< 0 = in it).
float roomPit( vec2 p ) {
	vec2 o = max( uRoomPit.xy - p, p - uRoomPit.zw );
	return max( o.x, o.y );
}
// Share of the upper floor's lamps burning at P.
float roomLamps( vec3 P ) {
	if ( uRoomDim.x + uRoomDim.y > 1.999 || P.y < uRoomY.x + 0.05 || P.y > uRoomY.z + 0.1 ) return 1.0;
	vec2 d = abs( P.xz - uRoomOut.xy ) - uRoomOut.zw;
	float k = smoothstep( 3.0, -1.5, max( d.x, d.y ) );
	float b = smoothstep( uRoomBuzz.z, 0.0, distance( P.xz, uRoomBuzz.xy ) );
	return mix( 1.0, uRoomDim.x, k ) * mix( 1.0, uRoomDim.y, b );
}
// No sun and no windows: the same soft light everywhere.
float poolRoof( vec3 P ) { return 0.34; }
`;

export const ROOMS_HALL_GLSL = /* glsl */ `
vec3 poolHall( vec3 P, vec3 R ) {
	float up = max( R.y, 0.02 );
	float t = ( uRoomY.x - P.y ) / up;
	vec3 H = P + R * t;
	vec3 c = mix( vec3( 0.5, 0.58, 0.57 ), vec3( 0.3, 0.42, 0.43 ), smoothstep( 4.0, 20.0, t ) );
	float o = roomPit( H.xz );
	if ( o < 0.6 ) {
		// Through the hole: yellow, and the lamps in rows.
		vec3 T = P + R * ( ( uRoomY.z - P.y ) / up );
		float far = max( abs( T.x ) - 24.0, abs( T.z ) - 19.0 );
		vec2 g = abs( fract( T.xz / vec2( 7.2, 4.8 ) + vec2( 0.5, 0.0 ) ) - 0.5 ) * vec2( 7.2, 4.8 );
		float lamp = smoothstep( 0.1, -0.1, max( g.x - 1.2, g.y - 0.6 ) );
		vec3 room = mix( vec3( 0.4, 0.33, 0.17 ), vec3( 0.34, 0.25, 0.09 ), smoothstep( -0.2, 0.2, far ) );
		room = mix( room, vec3( 1.7, 1.55, 1.1 ), lamp * step( far, 0.0 ) );
		c = mix( room, c, smoothstep( 0.0, 0.6, o ) );
	}
	return c;
}
`;
