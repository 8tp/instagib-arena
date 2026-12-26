// Drops and spray: a fixed pool of streaks that fly, fall and are gone. One
// draw call, no allocation after the start.

import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec4 aPos; // xyz, size
attribute vec4 aVel; // xyz, 1 = mist
attribute float aLife; // 1 → 0
varying vec2 vQ;
varying float vA;
varying float vMist;
void main() {
	vec4 c = viewMatrix * vec4( aPos.xyz, 1.0 );
	vec3 v = ( viewMatrix * vec4( aVel.xyz, 0.0 ) ).xyz;
	float mist = aVel.w;
	vec2 d = v.xy;
	float l = length( d );
	vec2 along = l > 1e-3 ? d / l : vec2( 0.0, 1.0 );
	vec2 side = vec2( along.y, -along.x );
	float r = aPos.w * ( mist > 0.5 ? 2.2 - 1.2 * aLife : 1.0 );
	float stretch = mist > 0.5 ? 1.0 : 1.0 + min( l * 0.22, 3.5 );
	c.xy += side * position.x * r + along * position.y * r * stretch;
	vQ = position.xy;
	vMist = mist;
	vA = mist > 0.5 ? aLife * aLife * 0.42 : smoothstep( 0.0, 0.25, aLife ) * 0.92;
	gl_Position = aLife <= 0.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * c;
}
`;
const FRAG = /* glsl */ `
varying vec2 vQ;
varying float vA;
varying float vMist;
void main() {
	float r = dot( vQ, vQ );
	if ( r > 1.0 ) discard;
	float a = vMist > 0.5 ? ( 1.0 - r ) * ( 1.0 - r ) : 1.0 - r * r;
	// A drop: dark rim, bright cap.
	vec3 c = vMist > 0.5 ? vec3( 0.75, 0.88, 0.9 ) : mix( vec3( 0.35, 0.62, 0.68 ), vec3( 1.25 ), smoothstep( 0.7, 0.0, length( vQ - vec2( -0.25, 0.3 ) ) ) );
	gl_FragColor = vec4( c, a * vA );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

export class Splashes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly fade: Float32Array;
  private next = 0;
  private alive = 0;

  constructor(readonly max: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(max * 4);
    this.vel = new Float32Array(max * 4);
    this.life = new Float32Array(max);
    this.fade = new Float32Array(max);
    const attr = (a: Float32Array, n: number) => new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', attr(this.pos, 4));
    g.setAttribute('aVel', attr(this.vel, 4));
    g.setAttribute('aLife', attr(this.life, 1));
    g.instanceCount = max;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'water-splash', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    this.mesh.name = 'water:splash';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5; // over the water, under the beams
    this.mesh.visible = false;
    this.mesh.userData.map = true;
    this.mesh.userData.surface = 'trim';
    this.mesh.userData.noShadow = true;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, sec: number, mist = false) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.pos.set([x, y, z, size], i * 4);
    this.vel.set([vx, vy, vz, mist ? 1 : 0], i * 4);
    this.life[i] = 1;
    this.fade[i] = 1 / sec;
    this.alive = Math.max(this.alive, sec);
  }

  // A burst of drops thrown up and out of the surface at (x, y, z).
  burst(x: number, y: number, z: number, n: number, up: number, out: number, spread: number, dx = 0, dz = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      const k = 0.35 + Math.random() * 0.65;
      this.add(
        x + Math.cos(a) * r * spread, y + 0.04, z + Math.sin(a) * r * spread,
        Math.cos(a) * out * (0.3 + r) + dx * k, up * k, Math.sin(a) * out * (0.3 + r) + dz * k,
        0.022 + Math.random() * Math.random() * 0.075, 0.5 + up * 0.13 * k + Math.random() * 0.2,
      );
    }
  }

  // `drip(x, z)` = a drop came back down on the water.
  step(dt: number, level: number, drip: (x: number, z: number) => void) {
    if (this.alive <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.alive -= dt;
    this.mesh.visible = true;
    const { pos, vel, life, fade } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      const o = i * 4;
      const mist = vel[o + 3] > 0.5;
      life[i] -= dt * fade[i];
      const drag = Math.exp(-(mist ? 2.6 : 0.5) * dt);
      vel[o] *= drag;
      vel[o + 2] *= drag;
      vel[o + 1] = vel[o + 1] * drag - (mist ? 1.6 : 15) * dt;
      pos[o] += vel[o] * dt;
      pos[o + 1] += vel[o + 1] * dt;
      pos[o + 2] += vel[o + 2] * dt;
      if (!mist && vel[o + 1] < 0 && pos[o + 1] < level) {
        life[i] = 0;
        if (pos[o + 3] > 0.05) drip(pos[o], pos[o + 2]);
      }
    }
    for (const k of ['aPos', 'aVel', 'aLife']) this.mesh.geometry.attributes[k].needsUpdate = true;
  }
}
