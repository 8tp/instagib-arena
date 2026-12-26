// The air above a low boundary wall is solid up to the cap (26–28 m), but there
// is nothing to see there. Come within a couple of metres and a faint grid
// shows where it is; a rail that ends on it leaves a ring. Nothing is drawn
// (and nothing costs anything) the rest of the time.
//
// Only the nearest patch around YOU lights up, so it says nothing about where
// anybody else is; the rings show what the beam already showed.

import * as THREE from 'three';
import type { AABB, Vec3 } from '../types';

const REACH = 2.6; // m from the wall
const COLOR = 0xbfe6ff; // the same on every map, so it is learned once
const HITS = 6;
const HIT_SEC = 0.7;

const VERT = /* glsl */ `
varying vec3 vP;
void main() {
	vP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	gl_Position = projectionMatrix * viewMatrix * vec4( vP, 1.0 );
}
`;

const FRAG = /* glsl */ `
varying vec3 vP;
uniform vec3 uAt;
uniform float uNear;
uniform float uTime;
uniform vec3 uColor;
uniform vec4 uHits[ ${HITS} ];
void main() {
	vec2 q = vec2( abs( dFdx( vP.x ) ) + abs( dFdy( vP.x ) ) > abs( dFdx( vP.z ) ) + abs( dFdy( vP.z ) ) ? vP.x : vP.z, vP.y );
	vec2 w = fwidth( q );
	vec2 g = abs( fract( q ) - 0.5 );
	vec2 l = smoothstep( 0.5 - 0.02 - w, vec2( 0.5 ), g );
	float line = max( l.x, l.y );
	float r = distance( vP, uAt );
	float a = uNear * smoothstep( 5.2, 0.6, r ) * ( 0.05 + line * ( 0.4 + 0.14 * sin( q.y * 2.0 - uTime * 5.0 ) ) );
	for ( int i = 0; i < ${HITS}; i ++ ) {
		vec4 h = uHits[ i ];
		if ( h.w >= 1.0 ) continue;
		float d = distance( vP, h.xyz );
		float at = 0.25 + h.w * 2.4;
		float fade = ( 1.0 - h.w ) * ( 1.0 - h.w );
		a += fade * ( smoothstep( 0.16 + h.w * 0.2, 0.0, abs( d - at ) ) * 0.55 + line * smoothstep( at, at * 0.3, d ) * 0.5 + smoothstep( 0.2, 0.0, d ) );
	}
	if ( a < 0.004 ) discard;
	#ifdef TONE_MAPPING
		a *= 0.55; // straight to the canvas (low graphics) the same light adds up brighter
	#endif
	gl_FragColor = vec4( uColor * min( a, 1.0 ), 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

export class EdgeGrid {
  readonly group = new THREE.Group();
  private readonly hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, 1));
  private next = 0;
  private readonly walls: Array<{ axis: 'x' | 'z'; at: number; mesh: THREE.Mesh }> = [];
  private readonly mat: THREE.ShaderMaterial;

  // `room` = the inner faces of the boundary walls, `from` = where they stop
  // being drawn, `to` = where the solid part stops.
  constructor(private readonly room: AABB, private readonly from: number, to: number) {
    this.group.name = 'edge-grid';
    this.mat = new THREE.ShaderMaterial({
      name: 'edge-grid',
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uAt: { value: new THREE.Vector3() },
        uNear: { value: 0 },
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(COLOR) },
        uHits: { value: this.hits },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const h = to - from;
    const y = from + h / 2;
    for (const axis of ['x', 'z'] as const) {
      const u = axis === 'x' ? 'z' : 'x';
      for (const at of [room.min[axis] + 0.02, room.max[axis] - 0.02]) {
        const g = new THREE.PlaneGeometry(room.max[u] - room.min[u], h);
        if (axis === 'x') g.rotateY(Math.PI / 2);
        const mid = (room.min[u] + room.max[u]) / 2;
        g.translate(axis === 'x' ? at : mid, y, axis === 'x' ? mid : at);
        const mesh = new THREE.Mesh(g, this.mat);
        mesh.visible = false;
        mesh.renderOrder = -5;
        mesh.userData.map = true;
        mesh.userData.surface = 'trim';
        mesh.userData.noShadow = true;
        this.walls.push({ axis, at, mesh });
        this.group.add(mesh);
      }
    }
  }

  // A rail that stopped at `to`: a ring, if that is a spot with nothing drawn.
  shot(to: Vec3) {
    if (to.y <= this.from + 0.02) return;
    const wall = this.walls.find((w) => Math.abs(to[w.axis] - w.at) < 0.12);
    if (!wall) return;
    this.hits[this.next].set(to.x, to.y, to.z, 0);
    this.next = (this.next + 1) % HITS;
  }

  // Once per drawn frame. `at` = the player's eye (null: nobody to show it to).
  frame(at: Vec3 | null, dt: number) {
    let ringing = false;
    for (const h of this.hits) {
      if (h.w >= 1) continue;
      h.w = Math.min(1, h.w + dt / HIT_SEC);
      ringing ||= h.w < 1;
    }
    let best = REACH;
    let near: (typeof this.walls)[number] | null = null;
    if (at && at.y > this.from - 1.2) {
      for (const w of this.walls) {
        const d = Math.abs(at[w.axis] - w.at);
        if (d < best) {
          best = d;
          near = w;
        }
      }
    }
    const u = this.mat.uniforms;
    u.uNear.value = near ? 1 - Math.max(0, best - 0.6) / (REACH - 0.6) : 0;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    if (at && near) {
      const p = u.uAt.value as THREE.Vector3;
      p.set(at.x, Math.max(at.y, this.from), at.z);
      p[near.axis] = near.at;
    }
    for (const w of this.walls) w.mesh.visible = ringing || w === near;
  }
}
