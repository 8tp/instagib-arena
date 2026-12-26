// The Double Feature: the curtain, the two films' horizons, and Big Rust, a giant put
// together from what lies around on a car lot.
import * as THREE from 'three';
import { reseed, rnd } from './oven';
import { mat, mesh, Model, off, paint } from './parts';

const RUST = '#b1512b', PAINT = '#6d9f98', DEEP = '#47706f', CHROME = '#cfd6d8', DARK = '#1d1a2c', TYRE = '#26222f', LAMP = '#f2ff9a';
const metal = (c: string, by = 0.06) => mat(off(c, by), { rough: 0.55, metal: 0.25 });
const chrome = () => mat(CHROME, { metal: 0.7, rough: 0.3, env: 1.6 });

// Where the paint has come off, on the front of something.
function rusty(m: Model, x: number, y: number, w: number, h: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    const [pw, ph] = [12 + rnd() * w * 0.24, 8 + rnd() * h * 0.2];
    const b = m.box(x + rnd() * (w - pw), y + rnd() * (h - ph), pw, ph, z - 2, 3 + rnd() * 2, mat(off(RUST, 0.3), { rough: 0.95 }), 2);
    b.rotation.z = (rnd() - 0.5) * 0.5;
  }
}
function rivets(m: Model, x0: number, y0: number, x1: number, y1: number, z: number, n: number, r = 5) {
  for (let i = 0; i < n; i++) m.ball(x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1), z, r, metal(DEEP), 1).scale.z = 0.6;
}
function headlight(m: Model, x: number, y: number, z: number, r: number, glow = 1.6) {
  m.rod(x, y, z, r * 1.2, r * 0.9, chrome(), 'z', r * 1.12, 40);
  const g = m.ball(x, y, z + r * 0.42, r, mat('#d9ec6a', { rough: 0.2, glow: glow * 0.36 }));
  g.scale.set(1, 1, 0.4);
  m.ring(x, y, z + r * 0.66, r * 0.72, r * 0.05, mat('#9db33e', { glow: 0.2 }));
  m.ball(x, y, z + r * 0.66, r * 0.46, mat(LAMP, { glow })).scale.set(1, 1, 0.5);
}

// Measured from the neck: the head stands above it.
export function rustHead(): Model {
  reseed(41);
  const m = new Model(true);
  m.box(-150, -214, 300, 142, -110, 210, metal(PAINT), 30);
  m.box(-112, -246, 224, 60, -90, 170, metal(DEEP), 24);
  m.box(-20, -262, 40, 90, -80, 178, metal('#d6b34a'), 8);
  rusty(m, -140, -205, 280, 60, 100, 9);
  rivets(m, -132, -200, 132, -200, 101, 9);
  for (const s of [-1, 1]) {
    // Ears: the speakers one hangs in the car window.
    m.rod(s * 160, -140, -10, 16, 40, metal(DARK), 'x');
    m.box(s * 186 - 22, -190, 44, 98, -50, 84, metal('#a9a4b4'), 9);
    for (let i = 0; i < 5; i++) m.box(s * 186 - 15, -178 + i * 16, 30, 6, 33, 4, mat(DARK), 1);
    headlight(m, s * 68, -132, 104, 44);
    const lid = m.box(s * 68 - 62, -196, 124, 34, 96, 58, metal(DEEP), 8);
    lid.rotation.z = s * 0.3;
    const a = m.rod(s * 118, -264, -20, 4, 106, chrome(), 'y', 3, 12);
    a.rotation.z = -s * 0.95;
    m.ball(s * 160, -294, -20, 12, mat('#ff4a2a', { glow: 1.4 }));
  }
  // The upper half of the mouth: a radiator.
  m.box(-112, -92, 224, 34, 70, 48, chrome(), 9);
  for (let i = 0; i < 9; i++) m.box(-96 + i * 22, -86, 14, 26, 114, 9, metal(DARK), 2);
  m.box(-96, -76, 192, 76, -80, 100, mat('#120d18', { rough: 1 }), 6);
  m.box(-34, -108, 68, 20, 96, 22, metal('#d6b34a'), 6);
  return m;
}
export function rustJaw(): Model {
  reseed(43);
  const m = new Model(true);
  m.box(-124, -46, 248, 58, -60, 176, metal(PAINT), 18);
  m.box(-132, -10, 264, 22, -40, 176, chrome(), 9);
  for (let i = 0; i < 7; i++) m.box(-99 + i * 29, -68 - (i % 2) * 6, 22, 34 + (i % 2) * 6, 84, 20, mat(off('#efe6cf', 0.08), { rough: 0.4 }), 5);
  rusty(m, -112, -40, 224, 40, 115, 6);
  return m;
}
// Hangs from the neck.
export function rustBody(): Model {
  reseed(47);
  const m = new Model(true);
  for (let i = 0; i < 4; i++) m.rod(0, -14 + i * 16, 0, 66 + i * 5, 12, metal(i % 2 ? DARK : '#8a8494'), 'y', 66 + i * 5);
  m.box(-196, 42, 392, 340, -130, 250, metal(PAINT), 46);
  rusty(m, -180, 60, 360, 300, 119, 16);
  rivets(m, -176, 66, 176, 66, 119, 11, 6);
  rivets(m, -176, 356, 176, 356, 119, 11, 6);
  // A car's door with its handle, and a gauge that is always in the red.
  m.box(-164, 96, 150, 190, 116, 12, metal('#c8553a'), 16);
  m.box(-152, 106, 126, 66, 126, 5, mat('#2a3150', { rough: 0.2, env: 2.4 }), 9);
  m.box(-62, 192, 36, 10, 126, 10, chrome(), 4);
  m.rod(88, 178, 122, 72, 26, chrome(), 'z');
  m.rod(88, 178, 134, 60, 10, mat('#fbf0dc', { glow: 0.5 }), 'z');
  for (let i = 0; i < 9; i++) { const a = Math.PI * (0.86 + (i / 8) * 1.28); m.box(88 + Math.cos(a) * 48 - 3, 178 + Math.sin(a) * 48 - 3, 6, 6, 138, 3, mat(i > 5 ? '#e5402c' : DARK), 1); }
  const needle = m.box(86, 150, 5, 50, 139, 4, mat('#e5402c'), 1);
  needle.rotation.z = -0.8;
  m.box(34, 280, 112, 46, 118, 7, mat('#fbf0dc'), 4);
  m.sheet(34, 280, 112, 46, 126, paint(112, 46, (g) => { g.fillStyle = '#c0341f'; g.font = "800 38px 'Sofia Sans Condensed'"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '3px'; g.fillText('RUST', 57, 25); }, 4));
  // Shoulders are hoods.
  for (const s of [-1, 1]) {
    const h = m.box(s * 262 - 116, 14, 232, 96, -130, 270, metal(s < 0 ? '#c8553a' : '#5877b8'), 34);
    h.rotation.z = -s * 0.16;
    headlight(m, s * 312, 62, 134, 27, 1.2);
    m.box(s * 250 - 104, 100, 208, 18, 120, 26, chrome(), 7).rotation.z = -s * 0.16;
  }
  for (let i = 0; i < 2; i++) { const t = m.ring(0, 398 + i * 40, 0, 128 - i * 8, 26, mat(TYRE, { rough: 0.95 })); t.rotation.x = Math.PI / 2; }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) m.rod(s * 92, 470 + i * 26, 0, i % 2 ? 58 : 50, 26, metal(i % 2 ? '#8a8494' : DEEP), 'y');
    m.box(s * 100 - 84, 672, 168, 74, -90, 230, metal(RUST), 20);
  }
  return m;
}
// Hangs from the shoulder; the other one is the same turned over.
export function rustArm(): Model {
  reseed(53);
  const m = new Model(true);
  m.ball(0, 0, 0, 62, metal(DEEP));
  for (let i = 0; i < 7; i++) m.rod(0, 50 + i * 22, 0, i % 2 ? 42 : 36, 22, metal(i % 2 ? '#8a8494' : DARK), 'y');
  const t = m.ring(0, 206, 10, 40, 24, mat(TYRE, { rough: 0.95 }));
  t.rotation.y = 0.5;
  m.box(-58, 226, 116, 178, -60, 124, metal(PAINT), 22);
  rusty(m, -50, 236, 100, 160, 62, 8);
  rivets(m, -44, 240, 44, 240, 63, 4);
  m.box(-64, 392, 128, 24, -66, 136, chrome(), 8);
  for (const k of [-1, 0, 1]) { const f = m.box(k * 40 - 16, 412, 32, 78, -24, 50, metal(DEEP), 9); f.rotation.z = -k * 0.16; const n = m.box(k * 46 - 14, 474, 28, 46, -6, 40, metal('#d6b34a'), 8); n.rotation.z = k * 0.22; }
  return m;
}
// Fingers over an edge at y = 0, seen from the front.
export function rustGrip(): Model {
  reseed(59);
  const m = new Model(true);
  m.box(-102, -46, 204, 50, -90, 100, metal(PAINT), 18);
  for (let i = 0; i < 4; i++) {
    const x = -100 + i * 52;
    const long = i === 1 || i === 2 ? 14 : 0;
    m.rod(x + 22, -14, 22, 27, 44, metal('#8a8494'), 'x');
    m.box(x, -12, 44, 60 + long, 14, 40, metal(i % 2 ? PAINT : DEEP), 12);
    m.box(x + 4, 38 + long, 36, 36, 18, 38, metal('#d6b34a'), 11);
    m.ball(x + 22, 16, 54, 6, chrome());
  }
  rusty(m, -90, -8, 180, 44, 54, 5);
  return m;
}

// One half of the curtain, closed: folds of velvet with a gold hem. The hem is at y = 0.
export function curtain(): Model {
  reseed(61);
  const m = new Model(true);
  const [w, h] = [492, 392];
  const geo = new THREE.PlaneGeometry(w, h, 420, 24);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    const down = 0.72 + 0.28 * (0.5 - y / h);
    const a = ((x + w / 2) / w) * Math.PI * 2 * 11;
    p.setZ(i, (Math.sin(a + Math.sin(a * 0.31) * 0.9) * 15 + Math.sin(a * 0.5 + 1.2) * 5) * down);
  }
  geo.computeVertexNormals();
  const cloth = mesh(geo, new THREE.MeshStandardMaterial({ color: '#b01f33', roughness: 0.78, side: THREE.DoubleSide, envMapIntensity: 0.7 }));
  cloth.position.y = h / 2;
  m.add(cloth);
  for (let i = 0; i < 82; i++) {
    const a = (i / 82) * Math.PI * 2 * 11;
    const z = Math.sin(a + Math.sin(a * 0.31) * 0.9) * 15 + Math.sin(a * 0.5 + 1.2) * 5;
    m.rod(-w / 2 + ((i + 0.5) * w) / 82, -2, z + 2, 3.1, 24, mat(off('#f0b429', 0.12), { rough: 0.5 }), 'y', 2.4, 10);
    m.box(-w / 2 + (i * w) / 82, -20, w / 82 + 1, 7, z, 6, mat('#ffcf4a', { rough: 0.4 }), 1);
  }
  return m;
}
// Its upper edge: a row of deep scallops.
export function valance(): Model {
  reseed(67);
  const m = new Model(true);
  const n = 7;
  const w = 960 / n;
  for (let i = 0; i < n; i++) {
    const x = -480 + i * w;
    for (let r = 0; r < 5; r++) {
      const s = new THREE.Shape();
      const [d, e] = [30 + r * 10, r * 4];
      s.moveTo(x + 1, 0); s.lineTo(x + w - 1, 0); s.lineTo(x + w - 1 - r * 3, -8); s.quadraticCurveTo(x + w / 2, -d * 1.72, x + 1 + r * 3, -8); s.closePath();
      m.cut(s, 22 - r * 5 + e * 0, 9, mat(off(r % 2 ? '#a01b2e' : '#c62a3c', 0.04), { rough: 0.75 }), 3);
    }
    m.ball(x, 16, 26, 8, mat('#ffcf4a', { rough: 0.4 }));
    m.rod(x, 34, 26, 4, 26, mat('#f0b429', { rough: 0.5 }), 'y', 7, 14);
  }
  return m;
}

// ── Horizons, 1440 wide, their ground at y = 0 ───────────────────────────────
export function mesas(): Model {
  reseed(71);
  const m = new Model(true);
  const butte = (x: number, w: number, h: number, z: number, c: string) => {
    let [l, r] = [x - w / 2, x + w / 2];
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const [y0, y1] = [(-h * i) / steps, (-h * (i + 1)) / steps];
      m.box(l, y1, r - l, y0 - y1 + 1, z, 90 - i * 6, mat(off(i % 2 ? c : '#c9653c', 0.1), { rough: 0.95 }), 4);
      l += w * (0.03 + rnd() * 0.04) * (i < 2 ? 2 : 0.6);
      r -= w * (0.03 + rnd() * 0.04) * (i < 2 ? 2 : 0.6);
    }
  };
  butte(-560, 300, 150, -240, '#a84a34'); butte(-330, 170, 96, -160, '#b5573a'); butte(330, 200, 112, -200, '#a84a34'); butte(560, 340, 168, -240, '#b05038'); butte(60, 120, 58, -260, '#b9613f');
  for (let i = 0; i < 18; i++) m.box(-740 + i * 82, -10 - rnd() * 12, 96, 40, -60 + rnd() * 30, 60, mat(off('#d98a50', 0.08), { rough: 1 }), 12);
  const cactus = (x: number, s: number) => {
    const g = mat(off('#4f7a4a', 0.1), { rough: 0.9 });
    m.rod(x, -38 * s, 30, 9 * s, 82 * s, g, 'y', 8 * s, 14); m.ball(x, -79 * s, 30, 8 * s, g);
    for (const k of [-1, 1]) { const y = k < 0 ? -34 : -46; m.rod(x + k * 13 * s, y * s, 30, 6 * s, 22 * s, g, 'x', 6 * s, 12); m.rod(x + k * 23 * s, (y - 12) * s, 30, 6 * s, 26 * s, g, 'y', 5.4 * s, 12); m.ball(x + k * 23 * s, (y - 25) * s, 30, 5.4 * s, g); }
  };
  cactus(-452, 1.1); cactus(-214, 0.7); cactus(196, 0.8); cactus(440, 1.2); cactus(668, 0.8); cactus(-664, 0.85);
  return m;
}
export function city(): Model {
  reseed(73);
  const m = new Model(true);
  const house = (x: number, w: number, h: number, z: number) => {
    const c = off(['#34406e', '#2d3a5e', '#41406f', '#2b4a63'][Math.floor(rnd() * 4)], 0.12);
    m.box(x, -h, w, h + 10, z, 70, mat(c, { rough: 0.9 }), 2);
    m.box(x - 3, -h - 6, w + 6, 9, z - 3, 76, mat(off('#4d5486', 0.1)), 2);
    const [cols, rows] = [Math.max(2, Math.floor(w / 17)), Math.floor(h / 22)];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const on = rnd() < 0.4;
      m.box(x + 6 + (i * (w - 10)) / cols, -h + 9 + j * 22, (w - 10) / cols - 5, 11, z + 69, 2.5, mat(on ? '#ffd36e' : '#1c2647', { glow: on ? 1.1 : 0, rough: 0.5 }), 0.6);
    }
    if (rnd() < 0.4) { m.rod(x + w / 2, -h - 24, z + 34, 1.8, 42, mat('#8a94c0'), 'y', 1.4, 8); m.ball(x + w / 2, -h - 46, z + 34, 4, mat('#ff4a2a', { glow: 1.6 })); }
    else if (rnd() < 0.5) { m.rod(x + w * 0.4, -h - 20, z + 34, 13, 24, mat('#6d4a5e'), 'y', 13, 18); m.rod(x + w * 0.4, -h - 36, z + 34, 14, 9, mat('#523649'), 'y', 1, 18); }
  };
  let x = -740;
  while (x < 730) { const w = 54 + rnd() * 60; const far = Math.abs(x + w / 2) / 720; house(x, w, 44 + rnd() * 60 + far * 66, -180); x += w + 3 + rnd() * 10; }
  x = -730;
  while (x < 730) { const w = 60 + rnd() * 70; const far = Math.abs(x + w / 2) / 720; if (rnd() < 0.72) house(x, w, 20 + rnd() * 30 + far * 40, -60); x += w + 12 + rnd() * 30; }
  return m;
}
export function tumbleweed(): Model {
  reseed(79);
  const m = new Model(true);
  for (let i = 0; i < 150; i++) {
    const [a, b] = [rnd() * 6.28, Math.acos(2 * rnd() - 1)];
    const r = 30 + rnd() * 8;
    const t = m.rod(Math.sin(b) * Math.cos(a) * r * 0.86, Math.cos(b) * r * 0.86, Math.sin(b) * Math.sin(a) * r * 0.86, 1.5, 34 + rnd() * 22, mat(off('#b98545', 0.25), { rough: 1 }), 'y', 0.8, 6);
    t.rotation.set(rnd() * 3.1, rnd() * 3.1, rnd() * 3.1);
  }
  return m;
}
// The star that is nailed on a Wild that stays.
export function star(): Model {
  const m = new Model(true);
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 13 : 27; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const gold = mat('#ffc71f', { metal: 0.45, rough: 0.32, env: 1.5 });
  m.cut(pts, 0, 9, gold, 2.6);
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 5; m.ball(Math.cos(a) * 27, Math.sin(a) * 27, 5, 5.4, gold); }
  m.rod(0, 0, 9, 9, 5, mat('#e5402c', { rough: 0.4 }), 'z', 8);
  return m;
}
