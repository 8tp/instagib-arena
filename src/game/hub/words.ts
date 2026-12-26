// Every word in the Plaza that never changes, in one picture and one mesh: the name over the
// gate, the machines' names, what is on the hall's roof. Lit from within: it shows at night.
import * as THREE from 'three';
import { gameName } from '../casino/names';
import { BILLBOARD, GATE, HALL, NAMES, SNACKS, TABLE } from '../maps/plaza';
import { HUB_NAME } from './protocol';
import type { P3 } from './shapes';

const [W, H] = [1536, 800];
const RED = '#c23a26', DARK = '#5a1f1a', CREAM = '#fff0d4', INK = '#2a1630';
type Cell = readonly [x: number, y: number, w: number, h: number];
// `size`: of the font; `wide`: m its cell is on the sign.
type Word = { text: string; cell: Cell; size: number; gap?: number; color: string; shade: string; wide: number; at: P3; right: P3; up?: P3; arrow?: true; again?: true };
const UP: P3 = [0, 1, 0], EASTWARD: P3 = [1, 0, 0];

// Before a sign that looks along `yaw`, `up` over its middle.
const on = (n: (typeof NAMES)[number], up: number): Pick<Word, 'at' | 'right'> => {
  const [nx, nz] = [-Math.sin(n.yaw), -Math.cos(n.yaw)];
  return { at: [n.x + nx * 0.115, n.y + up, n.z + nz * 0.115], right: [nz, 0, -nx] };
};
const middle = (BILLBOARD.min.x + BILLBOARD.max.x) / 2;
const gate = (k: 1 | -1): Word => ({
  text: HUB_NAME.toUpperCase(), cell: [0, 0, 1536, 256], size: 212, gap: 40, color: RED, shade: DARK, wide: 12, ...(k < 0 && { again: true }),
  at: [(GATE.x0 + GATE.x1) / 2, (GATE.y0 + GATE.y1) / 2, GATE.z + k * 0.415], right: [k, 0, 0],
});
const SLOPE = 0.4896; // of the roof over the board where the balls drop (hall.ts), and its length to the metre
// In this order: a switched-off hall shows the first and leaves out what comes after the gate.
const SHUT: readonly Word[] = [{ text: 'SNACKS', cell: [0, 448, 1024, 192], size: 170, gap: 14, color: RED, shade: DARK, wide: 12.4, at: [middle, 8.4, BILLBOARD.max.z + 0.03], right: EASTWARD, arrow: true }];
const snacks = (k: 1 | -1): Word => ({ text: 'SNACKS', cell: [30, 448, 720, 192], size: 0, color: '', shade: '', wide: 2.5, at: [0, 2.87, (k > 0 ? SNACKS.z1 : SNACKS.z0) + k * 1.04], right: [k, 0, 0], again: true });
const ALWAYS: readonly Word[] = [gate(1), gate(-1), snacks(1), snacks(-1)];
const OPEN: readonly Word[] = [
  { text: 'JACKPOT', cell: [0, 256, 1024, 192], size: 186, gap: 26, color: RED, shade: DARK, wide: 9.4, at: [middle, 6.72, BILLBOARD.max.z + 0.03], right: EASTWARD },
  { text: 'GAMES', cell: [1024, 256, 512, 128], size: 112, gap: 22, color: RED, shade: DARK, wide: 2.9, at: [TABLE.x, 4.3, HALL.z1 + 0.19], right: EASTWARD },
  ...NAMES.map((n, i): Word => ({ text: gameName(n.game).toUpperCase(), cell: [(i % 3) * 512, i < 3 ? 640 : 720, 512, 80], size: 66, gap: 4, color: CREAM, shade: INK, wide: n.h > 1 ? 2.75 : 2.35, ...on(n, n.h > 1 ? 0.33 : 0) })),
  { text: 'BLACKJACK', cell: [1024, 384, 512, 96], size: 82, gap: 6, color: CREAM, shade: INK, wide: 2.6, at: [TABLE.x, 3.74, TABLE.z + 0.6], right: EASTWARD },
  { text: 'DROP', cell: [1024, 480, 512, 96], size: 92, gap: 26, color: CREAM, shade: INK, wide: 2.5, at: [TABLE.x - 1.92, 3.25, -25.34], right: [0.8981, SLOPE * 0.8981, 0], up: [-SLOPE * 0.8981, 0.8981, 0] },
];

export class Words {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private gone = false;

  constructor(private readonly low: boolean) {
    const k = low ? 0.5 : 1;
    [this.canvas.width, this.canvas.height] = [W * k, H * k];
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const pos: number[] = [], uv: number[] = [], index: number[] = [];
    for (const { cell: [x, y, w, h], wide, at, right, up = UP } of [...SHUT, ...ALWAYS, ...OPEN]) {
      const n = pos.length / 3, tall = (wide * h) / w;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        for (const i of [0, 1, 2]) pos.push(at[i] + right[i] * (u - 0.5) * wide + up[i] * (v - 0.5) * tall);
        uv.push((x + u * w) / W, 1 - (y + (1 - v) * h) / H);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
    this.mesh.name = 'plaza:words';
    this.setCasino(true);
    this.paint();
    void document.fonts?.load("100px 'Arena Big'").then(() => { if (!this.gone) this.paint(); }, () => {});
  }
  setCasino(open: boolean): void {
    const [a, b, c] = [SHUT, ALWAYS, OPEN].map((l) => l.length * 6);
    this.mesh.geometry.setDrawRange(open ? a : 0, open ? b + c : a + b);
  }
  private paint(): void {
    const g = this.canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.low) g.scale(0.5, 0.5);
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const { text, cell: [x, y, w, h], size, gap = 0, color, shade, arrow } of [...SHUT, ...ALWAYS, ...OPEN].filter((w) => !w.again)) {
      g.font = `${size}px 'Arena Big', sans-serif`;
      if ('letterSpacing' in g) g.letterSpacing = `${gap}px`;
      const m = g.measureText(text);
      const mid = x + w / 2 + gap / 2 - (arrow ? w * 0.12 : 0), base = y + h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      const deep = Math.max(2.5, size * 0.03);
      for (const [d, tint] of [[deep, shade], [0, color]] as const) {
        g.fillStyle = tint;
        g.fillText(text, mid + d, base + d);
        if (!arrow) continue;
        const tip = x + w * 0.97, my = y + h / 2;
        g.beginPath();
        for (const [a, b] of [[0, 0], [-0.1, -0.36], [-0.1, -0.14], [-0.2, -0.14], [-0.2, 0.14], [-0.1, 0.14], [-0.1, 0.36]]) g.lineTo(tip + a * w + d, my + b * h + d);
        g.fill();
      }
    }
    this.texture.needsUpdate = true;
  }
  dispose(): void {
    this.gone = true;
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
