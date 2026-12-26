// The top of the water: a gently moving sheet that reflects the hall (its roof
// glass, lamps and windows, worked out from the building rather than rendered
// a second time), carries foam and ripples, and seen from below shows the
// bright edge of the window overhead.
//
// How much it can cover is capped, and the cap is the same at every graphics
// level: whoever is on the other side of it stays in plain view.

import * as THREE from 'three';
import { HALL_GLSL, MIRROR, POOL_GLSL, poolDefines, SURFACE_COVER, type PoolShade } from './shade';
import type { WaterSpec } from './pool';
import { SHORE_DIST, SHORE_TOP } from './shore';

export const FOAM_COVER = 0.5; // the thickest foam, from above
export const FOAM_COVER_UNDER = 0.2; // and from below, where nothing else covers

const VERT = /* glsl */ `
varying vec3 vP;
${POOL_GLSL}
void main() {
	vec3 p = vec3( position.x, uPoolLevel, position.z );
	vec3 s = poolSurface( p.xz, vec2( 0.4, 0.0 ), vec2( 0.0, 0.4 ) );
	p.y += s.z;
	vP = p;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}
`;

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

const FRAG = /* glsl */ `
varying vec3 vP;
uniform vec3 uSunDir;
uniform float uRush; // how hard the level is moving
${POOL_GLSL}

${HALL_GLSL}

void main() {
	vec2 gx = dFdx( vP.xz );
	vec2 gy = dFdy( vP.xz );
	vec2 uv = ( vP.xz - uPoolBox.xy ) / ( uPoolBox.zw - uPoolBox.xy );
	float foamMap = textureLod( uPoolRipple, uv, 0.0 ).a;
	// From below only the foam is drawn here: the window overhead and the
	// mirror round it belong to the room (shade.ts), so this sheet never comes
	// between two players.
	bool above = uPoolUnder < 0.5;
	if ( ! above && foamMap < 0.02 ) discard;
	gl_FragColor = vec4( 0.0 );
	POOL_IF( above || foamMap >= 0.02 ) {
	vec3 s = above ? poolSurface( vP.xz, gx, gy ) : vec3( 0.0 );
	vec4 shore = textureLod( uPoolShore, uv, 0.0 );
	float wall = shore.r * ${f(SHORE_DIST)};
	float deep = uPoolLevel - shore.g * ${f(SHORE_TOP)};
	float sun = poolRoof( vP );

	// Lace: the caustic net at a small scale, eaten away as the foam thins.
	#ifdef POOL_RICH
		float churn = poolNet( vP.zx * 0.9 + 3.1, gy * 0.9, gx * 0.9 );
	#else
		float churn = 1.0 + s.x * 2.0;
	#endif
	float edge = smoothstep( 0.22 + 0.4 * uRush + 0.14 * churn, 0.0, wall ) * ( 0.4 + 0.5 * uRush );
	float lap = smoothstep( 0.34, 0.02, deep ) * 0.5;
	float amount = clamp( foamMap * 1.15 + edge + lap, 0.0, 1.0 );
	float foam = 0.0;
	POOL_IF( amount > 0.004 ) {
		float net = poolNet( vP.xz * 2.6 + s.xy * 0.5, gx * 2.6, gy * 2.6 );
		foam = smoothstep( 1.0 - amount, 1.35 - amount * 0.75, net * 0.42 + amount * 0.35 ) * smoothstep( 0.0, 0.06, amount );
	}

	vec3 col = vec3( 0.0 );
	float a = 0.0;
	POOL_IF( above ) {
		vec3 V = normalize( cameraPosition - vP );
		vec3 N = normalize( vec3( -s.x, 1.0, -s.y ) );
		float nv = clamp( dot( N, V ), 0.0, 1.0 );
		float F = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 );
		F *= smoothstep( 0.0, 0.05, deep );
		vec3 R = reflect( -V, N );
		R.y = abs( R.y ) + 0.02;
		vec3 room = poolHall( vP, R );
		F = min( F, 1.0 );
		a = F * ${f(SURFACE_COVER)};
		#ifdef POOL_RICH
			col = room * a; // the rest is painted onto the pool bed (shade.ts)
		#else
			col = room * F * ${f(MIRROR)};
		#endif
		#ifndef POOL_ROOMS
		float g = max( dot( normalize( R ), uSunDir ), 0.0 );
		col += vec3( 1.0, 0.93, 0.8 ) * ( pow( g, 1400.0 ) * 10.0 + pow( g, 120.0 ) * 0.16 ) * sun;
		#endif
	}
	vec3 white = vec3( 0.86, 0.95, 0.97 ) * ( 0.42 + 0.55 * sun );
	float fa = foam * ( above ? ${f(FOAM_COVER)} : ${f(FOAM_COVER_UNDER)} );
	col = mix( col, white, fa );
	a = a * ( 1.0 - fa ) + fa;

	#ifdef TONE_MAPPING
	{
		// Straight to the canvas the blend happens in display values: solve for
		// the pair that gives the same picture as blending in light. The picture
		// behind isn't known here; a grey guess keeps pale tiles from tinting.
		vec3 back = vec3( 0.26 );
		#ifdef POOL_PLAIN
		// The same curve for a grey, one channel instead of three.
		float g = 0.26 * toneMappingExposure / 0.6;
		g = ( g * ( g + 0.0245786 ) - 0.000090537 ) / ( g * ( 0.983729 * g + 0.4329510 ) + 0.238081 );
		vec3 under = vec3( 1.055 * pow( g, 0.41666 ) - 0.055 );
		#else
		vec3 under = linearToOutputTexel( vec4( toneMapping( back ), 1.0 ) ).rgb;
		#endif
		vec3 over = linearToOutputTexel( vec4( toneMapping( col + back * ( 1.0 - a ) ), 1.0 ) ).rgb;
		a = 1.0 - pow( 1.0 - a, 0.6 );
		col = max( over - under * ( 1.0 - a ), 0.0 );
	}
	#endif
	gl_FragColor = vec4( col, a );
	}
}
`;

export class Surface {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(s: WaterSpec, shade: PoolShade, sunDir: readonly number[], hall: { x: number; z: number; y: number; line: number }, low: boolean) {
    shade.uHall.value.set(hall.x, hall.z, hall.y, hall.line);
    const step = low ? 1 : 0.5;
    const g = new THREE.PlaneGeometry(s.x1 - s.x0, s.z1 - s.z0, Math.round((s.x1 - s.x0) / step), Math.round((s.z1 - s.z0) / step));
    g.rotateX(-Math.PI / 2);
    g.translate((s.x0 + s.x1) / 2, 0, (s.z0 + s.z1) / 2);
    const mat = new THREE.ShaderMaterial({
      name: 'water-surface',
      uniforms: {
        ...(shade as unknown as Record<string, THREE.IUniform>),
        uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
        uRush: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    Object.assign(mat.defines, poolDefines(shade), low ? {} : { POOL_RICH: '' });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'water';
    this.mesh.frustumCulled = false;
    // Under every other see-through thing: beams, sparks and name plates draw
    // over it, exactly as bright as in air.
    this.mesh.renderOrder = -10;
    this.mesh.userData.map = true;
    this.mesh.userData.surface = 'trim'; // not something a shot can mark
    this.mesh.userData.noShadow = true;
  }

  set rush(v: number) {
    this.mesh.material.uniforms.uRush.value = v;
  }
}
