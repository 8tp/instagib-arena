// Two things drawn over the whole view, both faint and short:
//   • light shafts, while the camera is under the surface (not on the lowest
//     graphics level: they add a little haze, never cover anything);
//   • drops running off the lens for a moment after coming up. The middle of
//     the screen stays clear, whatever happens.

import * as THREE from 'three';
import { POOL_GLSL, poolDefines, type PoolShade } from './shade';
import { SHORE_DIST } from './shore';

const QUAD = /* glsl */ `
varying vec2 vS;
varying vec3 vRay;
uniform mat4 uInvView;
uniform vec2 uTan;
void main() {
	vS = position.xy;
	vRay = ( uInvView * vec4( position.xy * uTan, -1.0, 0.0 ) ).xyz;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const SHAFTS = /* glsl */ `
varying vec2 vS;
varying vec3 vRay;
uniform float uOn;
${POOL_GLSL}
void main() {
	vec3 d = normalize( vRay );
	float sum = 0.0;
	float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); // even grain, no speckle
	for ( int i = 0; i < 12; i ++ ) {
		float t = 0.8 + ( float( i ) + j ) * 1.0;
		vec3 p = cameraPosition + d * t;
		if ( p.y > uPoolLevel ) break;
		vec2 q = p.xz + uPoolSunK * 0.72 * ( uPoolLevel - p.y );
		vec2 uv = ( p.xz - uPoolBox.xy ) / ( uPoolBox.zw - uPoolBox.xy );
		float open_ = step( 0.02, textureLod( uPoolShore, uv, 0.0 ).r * ${SHORE_DIST.toFixed(1)} );
		float net = poolNet( q * 0.55, vec2( 0.2, 0.0 ), vec2( 0.0, 0.2 ) ); // broad and soft: a sharp net would crawl with grain
		sum += max( net - 0.72, 0.0 ) * open_ * poolRoof( vec3( q.x, uPoolLevel, q.y ) ) * exp( -0.12 * t );
	}
	float a = min( sum * 0.02, 0.085 ) * uOn;
	gl_FragColor = vec4( vec3( 0.55, 1.0, 0.95 ) * a, 0.0 );
}
`;

const DROPS = /* glsl */ `
varying vec2 vS;
varying vec3 vRay;
uniform vec4 uDrops[ 26 ]; // xy, radius, alpha
uniform float uAspect;
void main() {
	float a = 0.0;
	vec3 c = vec3( 0.0 );
	vec2 s = vec2( vS.x * uAspect, vS.y );
	for ( int i = 0; i < 26; i ++ ) {
		vec4 k = uDrops[ i ];
		if ( k.w <= 0.0 ) continue;
		vec2 q = ( s - k.xy ) / k.z;
		q.y *= q.y > 0.0 ? 0.7 : 1.0; // a tail above
		q += 0.13 * sin( q.yx * 2.7 + k.xy * 23.0 ) + 0.04 * sin( q.yx * 6.1 + k.yx * 41.0 ); // no two alike
		float r = dot( q, q );
		if ( r >= 1.0 ) continue;
		// A drop shows the room upside down: bright below, dark above.
		float rim = smoothstep( 0.3, 1.0, r );
		float top = smoothstep( -0.5, 0.7, q.y );
		vec3 col = mix( vec3( 0.95, 1.0, 1.0 ), vec3( 0.1, 0.26, 0.3 ), top );
		float f = k.w * mix( 0.08 + 0.62 * rim * ( 1.0 - top ), 0.1 + 0.42 * rim, top ) * smoothstep( 1.0, 0.78, r );
		c = mix( c, col, f );
		a = a + ( 1.0 - a ) * f;
	}
	if ( a < 0.004 ) discard;
	// Clear round the crosshair.
	float keep = smoothstep( 0.24, 0.42, length( s ) );
	gl_FragColor = vec4( c * keep, a * keep );
}
`;

type Drop = { x: number; y: number; r: number; v: number; t: number; life: number };

export class Lens {
  readonly group = new THREE.Group();
  reduced = false;
  bare = false; // no graphics chip: a drop costs a whole screen
  private readonly shafts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
  private readonly drops: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly list: Drop[] = [];
  private readonly slots = Array.from({ length: 26 }, () => new THREE.Vector4());
  private on = 0;

  constructor(shade: PoolShade, low: boolean) {
    const make = (name: string, frag: string, extra: Record<string, THREE.IUniform>, order: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          name, vertexShader: QUAD, fragmentShader: frag, defines: poolDefines(shade),
          uniforms: { uInvView: { value: new THREE.Matrix4() }, uTan: { value: new THREE.Vector2(1, 1) }, ...extra },
          transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        }),
      );
      m.name = name;
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      m.userData.map = true;
      m.userData.surface = 'trim';
      m.userData.noShadow = true;
      this.group.add(m);
      return m;
    };
    this.shafts = low ? null : make('water-shafts', SHAFTS, { ...(shade as unknown as Record<string, THREE.IUniform>), uOn: { value: 0 } }, -4);
    this.drops = make('water-drops', DROPS, { uDrops: { value: this.slots }, uAspect: { value: 1 } }, 999);
  }

  // The camera just came up.
  surfaced() {
    if (this.reduced || this.bare) return;
    this.list.length = 0;
    for (let i = 0; i < 26; i++) {
      const life = 0.35 + Math.random() * 0.65;
      this.list.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 0.8, r: 0.008 + Math.random() ** 3 * 0.05, v: 0.15 + Math.random() * 0.9, t: 0, life });
    }
  }

  // `level` 0..1: how much of the light net reaches this deep.
  frame(camera: THREE.Camera, under: boolean, dt: number) {
    const e = camera.projectionMatrix.elements;
    const tanX = 1 / e[0];
    const tanY = 1 / e[5];
    this.on += ((under && !this.reduced ? 1 : 0) - this.on) * (1 - Math.exp(-6 * dt));
    if (this.shafts) {
      this.shafts.visible = under && this.on > 0.02;
      const u = this.shafts.material.uniforms;
      u.uOn.value = this.on;
      u.uTan.value.set(tanX, tanY);
      (u.uInvView.value as THREE.Matrix4).copy(camera.matrixWorld);
    }
    if (under) this.list.length = 0;
    const aspect = tanX / tanY;
    let live = false;
    for (let i = 0; i < 26; i++) {
      const d = this.list[i];
      const s = this.slots[i];
      if (!d || d.t >= d.life) {
        s.w = 0;
        continue;
      }
      d.t += dt;
      d.y -= d.v * dt * (0.3 + d.t * 2);
      const k = Math.min(1, (d.life - d.t) / (d.life * 0.6));
      s.set(d.x * aspect, d.y, d.r, Math.max(0, k) * 0.8);
      live = true;
    }
    this.drops.visible = live;
    this.drops.material.uniforms.uAspect.value = aspect;
  }

  dispose() {
    for (const m of [this.shafts, this.drops]) {
      m?.geometry.dispose();
      m?.material.dispose();
    }
  }
}
