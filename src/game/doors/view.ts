// A noclip door as you see it: a flat black sheet a hand's breadth into the
// wall, as if the room had simply not been finished. It ripples like a pond
// when somebody goes through, on both sides at once, in the colour of the light
// on the other side; and for the last moment before somebody comes out, it
// shivers. So nobody steps out of one unannounced.
//
// Only looks: worked out from where everybody is seen to be, the same on every
// graphics level and with reduced effects. The rule itself is doors.ts.

import * as THREE from 'three';
import { carried, DOOR, doorWays, outOf, outward, transit, type DoorPair, type DoorWay } from './doors';
import { doorSound } from './sfx';

const HITS = 8; // ripples at once, over all the doors
const RIPPLE = 1.1; // seconds one lasts
const WARN_SEC = 0.4;
const WARN_M = 6;

const VERT = /* glsl */ `
attribute vec3 aDoor; // metres from the middle, metres up, which door
varying vec3 vD;
void main() {
	vD = aDoor;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;
const FRAG = /* glsl */ `
varying vec3 vD;
uniform float uT;
uniform vec4 uHit[ ${HITS} ]; // across, up, seconds since, door
uniform vec3 uGlow[ DOORS ];
uniform float uStir[ DOORS ];
void main() {
	int d = int( vD.z + 0.5 );
	float k = 0.0;
	for ( int i = 0; i < ${HITS}; i ++ ) {
		vec4 h = uHit[ i ];
		if ( abs( h.w - vD.z ) > 0.5 ) continue;
		vec2 q = vD.xy - h.xy;
		float turn = atan( q.y, q.x );
		// Not a perfect circle: the sheet is loose, and hangs from the top.
		float r = length( q ) * ( 1.0 + 0.1 * sin( turn * 3.0 + h.x * 9.0 + h.z * 5.0 ) + 0.05 * sin( turn * 7.0 - h.z * 8.0 ) );
		float age = h.z / ${RIPPLE.toFixed(1)};
		float front = h.z * 4.6;
		float back = front - r;
		float wave = 0.5 + 0.5 * cos( back * ( 7.0 + 3.0 * back / ( 0.4 + front ) ) );
		k += pow( wave, 4.0 ) * smoothstep( -0.1, 0.15, back ) * exp( -back * 0.55 ) * ( 1.0 - age ) * ( 1.0 - age ) * 1.15;
	}
	float s = uStir[ d ];
	float edge = min( ${DOOR.half.toFixed(1)} - abs( vD.x ), min( vD.y, ${DOOR.height.toFixed(1)} - vD.y ) );
	vec2 w = vD.xy + 0.16 * vec2( sin( vD.y * 3.1 + uT * 7.0 ), sin( vD.x * 4.3 - uT * 6.0 ) );
	float lace = abs( sin( w.x * 3.6 + sin( w.y * 2.3 + uT * 4.0 ) * 1.3 ) * sin( w.y * 2.9 - uT * 5.0 + sin( w.x * 3.0 ) ) );
	k += s * ( 0.1 + 0.5 * pow( 1.0 - lace, 6.0 ) ) * ( 0.25 + 0.75 * smoothstep( 1.2, 0.0, edge ) );
	gl_FragColor = vec4( vec3( 0.0022, 0.002, 0.0016 ) + uGlow[ d ] * min( k, 1.0 ), 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

type Body = { x: number; y: number; z: number; t: number };

export class DoorsView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly ways: readonly DoorWay[];
  private readonly bodies = new Map<string, Body>();
  private readonly hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 9, -9));
  private readonly stir: number[];
  private readonly want: number[];
  private readonly warned: boolean[];
  private next = 0;
  private last = -1;

  constructor(private readonly map: { doors?: readonly DoorPair[] }, glow: (x: number, y: number, z: number) => number) {
    // ways[i].from runs over every door once.
    this.ways = doorWays(map);
    const n = this.ways.length;
    this.stir = new Array<number>(n).fill(0);
    this.want = new Array<number>(n).fill(0);
    this.warned = new Array<boolean>(n).fill(false);
    const pos: number[] = [];
    const own: number[] = [];
    this.ways.forEach(({ from: d }, i) => {
      const o = outward(d);
      // The sheet's across axis: to the right, seen from the room.
      const [rx, rz] = [o.z, -o.x];
      const [cx, cz] = [d.x - o.x * DOOR.black, d.z - o.z * DOOR.black];
      const at = (u: number, v: number) => {
        pos.push(cx + rx * u, d.y + v, cz + rz * u);
        own.push(u, v, i);
      };
      const h = DOOR.half;
      for (const [u, v] of [[-h, 0], [h, 0], [h, DOOR.height], [-h, 0], [h, DOOR.height], [-h, DOOR.height]]) at(u, v);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDoor', new THREE.Float32BufferAttribute(own, 3));
    const mat = new THREE.ShaderMaterial({
      name: 'noclip-doors',
      defines: { DOORS: n },
      uniforms: {
        uT: { value: 0 },
        uHit: { value: this.hits },
        uStir: { value: this.stir },
        // the light of the room it leads to
        uGlow: { value: this.ways.map(({ to }) => new THREE.Color(glow(to.x, to.y, to.z))) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'map:doors';
    this.mesh.frustumCulled = false;
    this.mesh.userData.map = true;
    this.mesh.userData.surface = 'trim';
    this.mesh.userData.noShadow = true;
    this.mesh.onBeforeRender = () => this.frame();
  }

  // Where somebody is seen to be, every frame.
  body(id: string, x: number, y: number, z: number, alive: boolean) {
    if (!alive) return void this.bodies.delete(id);
    const now = performance.now() / 1000;
    const p = this.bodies.get(id);
    this.bodies.set(id, { x, y, z, t: now });
    if (!p || now - p.t > 0.5 || now <= p.t) return;
    const gone = transit(this.map, p, { x, y, z }, 0.4);
    if (gone) {
      this.ripple(gone.way, gone.at);
      this.ripple(this.ways[this.ways.indexOf(gone.way) ^ 1], gone.out);
      return;
    }
    const dt = now - p.t;
    const vx = (x - p.x) / dt;
    const vz = (z - p.z) / dt;
    for (let i = 0; i < this.ways.length; i++) {
      const w = this.ways[i];
      const out = outOf(w.from, { x, z });
      if (out < -0.2 || out > WARN_M || Math.abs(y - w.from.y) > DOOR.height) continue;
      const o = outward(w.from);
      const speed = -(vx * o.x + vz * o.z);
      if (speed < 3) continue;
      const eta = out / speed;
      if (eta > WARN_SEC) continue;
      // Will it be in the frame by then?
      const side = Math.abs((x + vx * eta - w.from.x) * o.z - (z + vz * eta - w.from.z) * o.x);
      if (side > DOOR.half + 0.3) continue;
      const far = i ^ 1;
      this.want[far] = Math.max(this.want[far], 1 - 0.6 * (eta / WARN_SEC));
      if (!this.warned[far]) {
        this.warned[far] = true;
        const e = carried(w, { x: w.from.x, y: w.from.y + 1.4, z: w.from.z });
        doorSound.sink.stir(e.x, e.y, e.z, 0.6);
      }
    }
  }

  private ripple(w: DoorWay, p: { x: number; y: number; z: number }) {
    const d = w.from;
    const o = outward(d);
    const u = (p.x - d.x) * o.z - (p.z - d.z) * o.x;
    this.hits[this.next].set(u, p.y - d.y + 1, 0, this.ways.indexOf(w));
    this.next = (this.next + 1) % HITS;
    doorSound.sink.through(d.x, d.y + 1.4, d.z, 1);
  }

  private frame() {
    const now = performance.now() / 1000;
    const dt = this.last < 0 ? 0 : Math.min(0.1, now - this.last);
    this.last = now;
    this.mesh.material.uniforms.uT.value = now % 1000;
    for (const h of this.hits) h.z = h.z > RIPPLE ? 9 : h.z + dt;
    for (const h of this.hits) if (h.z > RIPPLE) h.w = -9;
    for (let i = 0; i < this.stir.length; i++) {
      this.stir[i] += (this.want[i] - this.stir[i]) * (1 - Math.exp(-(this.want[i] > this.stir[i] ? 22 : 6) * dt));
      if (this.want[i] === 0 && this.stir[i] < 0.05) this.warned[i] = false;
      this.want[i] = 0;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
