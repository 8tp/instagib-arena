// A plain office clock with no numbers. It shows the player's own time, mirrored:
// the second hand ticks backwards, and it is right twice a day.
import * as THREE from 'three';
import type { WorldTheme } from './theme-kit';

const SIZE = 128;

function draw(c: CanvasRenderingContext2D, seconds: number) {
  const m = SIZE / 2;
  const disc = (r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(m, m, r, 0, Math.PI * 2);
    c.fill();
  };
  const hand = (turn: number, from: number, to: number, width: number, stroke: string) => {
    const a = -turn * Math.PI * 2;
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(m + Math.sin(a) * from, m - Math.cos(a) * from);
    c.lineTo(m + Math.sin(a) * to, m - Math.cos(a) * to);
    c.stroke();
  };
  disc(m, '#5b5342');
  disc(m - 6, '#ddd6bd');
  for (let i = 0; i < 12; i++) hand(i / 12, i % 3 ? 47 : 42, 52, i % 3 ? 2.5 : 4.5, '#3a3428');
  hand(seconds / 43200, -7, 28, 6, '#2c271d');
  hand(seconds / 3600, -8, 42, 4.5, '#2c271d');
  hand(seconds / 60, -11, 47, 1.8, '#a3301c');
  disc(4, '#2c271d');
}

export function wrongClock(owner: THREE.Object3D, o: NonNullable<WorldTheme['clock']>): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  c.lineCap = 'round';
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(o.r, 40), new THREE.MeshBasicMaterial({ map, color: 0xd8cfae }));
  const n = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1], '+y': [0, 0], '-y': [0, 0] }[o.face];
  mesh.position.set(o.at[0] + n[0] * 0.06, o.at[1], o.at[2] + n[1] * 0.06);
  mesh.rotation.y = Math.atan2(n[0], n[1]);
  mesh.name = 'map:clock';
  Object.assign(mesh.userData, { map: true, surface: 'trim', noShadow: true });
  let shown = -1;
  const tick = () => {
    const d = new Date();
    const s = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    if (s === shown) return;
    shown = s;
    draw(c, s % 43200);
    map.needsUpdate = true;
  };
  tick();
  mesh.onBeforeRender = tick;
  owner.addEventListener('removed', () => map.dispose());
  return mesh;
}
