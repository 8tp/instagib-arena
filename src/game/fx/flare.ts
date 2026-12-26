// The flare on a gun's muzzle while it fires: a flat, uneven star with a white heart. It
// stays by the muzzle: nothing of it reaches the crosshair.
import * as THREE from 'three';
import { fxFlags } from './fx-settings';

type FlareMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

let shape: THREE.BufferGeometry | null = null;

export function flareMesh(accentHot: number): FlareMesh {
  shape ??= star();
  const mesh = new THREE.Mesh(
    shape,
    new THREE.MeshBasicMaterial({
      color: flareTint(accentHot),
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
      depthTest: false, // drawn over the shroud: it lives 100 ms
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  // Paper doesn't bloom: the heart is white, not a lamp.
  mesh.material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.4));');
  };
  mesh.name = 'railgun-flare';
  mesh.position.set(0, 0, -0.01);
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

export const flareTint = (accentHot: number) => new THREE.Color(accentHot);

// `m`: 1 when the shot leaves, down to 0 in a tenth of a second.
export function poseFlare(mesh: FlareMesh, m: number): void {
  if (m > 0.97) mesh.rotation.z = Math.random() * 6.28;
  // Out in one frame, then it folds up. It never turns see-through.
  mesh.material.opacity = m > 0.06 ? 1 : 0;
  // Reduced effects: a smaller star without its white heart.
  const calm = fxFlags.reduced;
  const k = (m > 0.6 ? 1 : m / 0.6) * (calm ? 0.6 : 1);
  mesh.scale.set(k, k, 1);
  mesh.geometry.setDrawRange(0, calm ? ARMS.length * 6 : Infinity);
}

const ARMS = [0.17, 0.09, 0.14, 0.11, 0.18, 0.08, 0.13];
function star(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const layer = (scale: number, z: number, v: number) => {
    const n = ARMS.length;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, w = Math.PI / n;
      const p = (r: number, t: number) => pos.push(Math.cos(t) * r * scale, Math.sin(t) * r * scale, z);
      p(0, 0); p(0.055, a - w); p(ARMS[i], a);
      p(0, 0); p(ARMS[i], a); p(0.055, a + w);
      for (let k = 0; k < 6; k++) col.push(v, v, v);
    }
  };
  layer(1, 0, 1.15);
  layer(0.55, 0.002, 9); // (clips to white in any color)
  // Two flat darts down the bore.
  for (const [sx, sy] of [[1, 0], [0, 1]]) {
    const w = 0.022;
    pos.push(sx * w, sy * w, -0.06, -sx * w, -sy * w, -0.06, 0, 0, -0.42, sx * w, sy * w, -0.06, -sx * w, -sy * w, -0.06, 0, 0, 0);
    for (let k = 0; k < 6; k++) col.push(1.15, 1.15, 1.15);
  }
  return done(pos, col);
}

function done(pos: number[], col: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.userData.shared = true;
  return g;
}
