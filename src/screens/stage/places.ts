// Where the camera stands and what is there. All of it is inside the one map
// that is already loaded, so going to the locker costs a camera move.

import * as THREE from 'three';

export type PlaceId = 'street' | 'room';
export const MAP_ID = 'nuketown';

export type Place = {
  pos: readonly [number, number, number];
  look: readonly [number, number, number];
  fov: number;
  bloom: number;
  exposure: number; // times the map's own
  light: { pos: readonly [number, number, number]; look: readonly [number, number, number]; power: number; angle: number; color: string };
  ground: number; // height the robot stands on
  yaw: number; // how the robot stands
  pitch: number;
  deep: number; // metres to the first wall
  shadowBox?: number; // metres the sun's shadow covers, where it isn't the map's own
  shadowSoft?: number;
};

export const PLACES: Record<PlaceId, Place> = {
  street: {
    // The road's middle line has a gap where the bottom of the window is, so no
    // yellow shows under the buttons.
    pos: [0.6, 1.2, 23.1], look: [0.4, 1.22, -5.5], fov: 42, bloom: 0.14, exposure: 1.06,
    light: { pos: [4, 6, 27.5], look: [0, 1, 17.5], power: 24, angle: 0.5, color: '#ffe2bd' },
    ground: 0, yaw: Math.PI - 0.45, pitch: -0.1, deep: 12,
  },
  // A plain wall and floor in the evening sun.
  room: {
    pos: [0, 2.5, 20], look: [0, 2.42, 0], fov: 36, bloom: 0.1, exposure: 0.86,
    light: { pos: [-4, 5.5, 23], look: [-1, 2, 12], power: 22, angle: 0.6, color: '#ffc98c' },
    ground: 1.2, yaw: Math.PI - 0.3, pitch: -0.05, deep: 5,
    shadowBox: 20, shadowSoft: 5,
  },
};

// The baked pictures cover a window up to this wide; wider windows see less
// above and below instead of more at the sides.
export const WIDEST = 2.2;

export function aim(cam: THREE.PerspectiveCamera, place: Place, aspect: number) {
  const half = Math.tan(THREE.MathUtils.degToRad(place.fov / 2));
  cam.fov = aspect > WIDEST ? THREE.MathUtils.radToDeg(2 * Math.atan((half * WIDEST) / aspect)) : place.fov;
  cam.aspect = aspect;
  cam.position.set(...place.pos);
  cam.lookAt(...place.look);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}

const dir = new THREE.Vector3();
const fwd = new THREE.Vector3();

function ray(cam: THREE.PerspectiveCamera, u: number, v: number) {
  return dir.set(u * 2 - 1, 1 - v * 2, 0.5).unproject(cam).sub(cam.position).normalize();
}

// The point at height `y` seen at (u, v) of the window (0..1 from the top left).
export function onGround(cam: THREE.PerspectiveCamera, u: number, v: number, y: number, out: THREE.Vector3) {
  const d = ray(cam, u, v);
  const k = Math.min(30, Math.max(1.5, (y - cam.position.y) / Math.min(-0.02, d.y)));
  return out.copy(cam.position).addScaledVector(d, k).setY(y);
}

// The point `dist` metres ahead seen at (u, v).
export function ahead(cam: THREE.PerspectiveCamera, u: number, v: number, dist: number, out: THREE.Vector3) {
  const d = ray(cam, u, v);
  return out.copy(cam.position).addScaledVector(d, dist / d.dot(cam.getWorldDirection(fwd)));
}

// Wall and floor of the room. Dithered: the light falls off so slowly that the
// steps between two shades show as stripes.
export function buildRoom(): THREE.Group {
  const g = new THREE.Group();
  const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, dithering: true }));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    g.add(m);
  };
  box('#7d5674', 16, 9, 0.2, 0, 3.5, 11.6);
  box('#6d5272', 16, 0.2, 9, 0, 1.1, 15.5);
  return g;
}

// A soft round shadow, for a robot that is drawn without the ground it stands on.
export function softShadow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(30,14,42,.62)');
    r.addColorStop(0.5, 'rgba(30,14,42,.34)');
    r.addColorStop(1, 'rgba(30,14,42,0)');
    x.fillStyle = r;
    x.fillRect(0, 0, 64, 64);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = -1;
  return m;
}
