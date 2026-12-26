// What is painted in the range: the symbols on the gates and on the signs you
// shoot to start a drill. Flat pictures without collision, drawn on a canvas.

import * as THREE from 'three';
import { GATES } from '../maps/training';
import type { AABB, Vec3 } from '../types';
import { COLOR, PLACE } from './colors';
import type { DrillId } from './drills';
import { SECOND, SYMBOLS } from './symbols';
import type { Free } from './session';

export type SignId = DrillId | 'range' | 'robots' | 'moves' | 'shoot' | 'gun';
type Sign = { id: SignId; at: Vec3; yaw: number; size: number; box: AABB };

const PX = 256; // one picture
const CONTROLS = ['robots', 'moves', 'shoot', 'gun'] as const;
const WHITE = '#f4f4f0';
const INK = '#15171a';

function symbol(ctx: CanvasRenderingContext2D, d: string, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(d), 'evenodd');
  ctx.restore();
}

// Pictures side by side on one canvas, and the boards that show them as one mesh.
class Sheet {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly cells: readonly SignId[];
  private readonly across: number;

  constructor(signs: readonly Sign[]) {
    this.cells = [...new Set(signs.map((s) => s.id))];
    const n = (this.across = Math.ceil(Math.sqrt(this.cells.length)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PX * n;
    this.ctx = canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const { id, at, yaw, size } of signs) {
      const [x, y] = this.cell(id);
      const first = pos.length / 3;
      for (const [r, u] of [[-0.5, 1], [0.5, 1], [-0.5, 0], [0.5, 0]]) { // to its right, up
        pos.push(at.x + Math.cos(yaw) * r * size, at.y + (u - 0.5) * size, at.z - Math.sin(yaw) * r * size);
        // A little inside the picture, so that its neighbour never shows at the edge.
        uv.push((x + 0.5 + r * 0.97) / n, 1 - (y + 0.5 - (u - 0.5) * 0.97) / n);
      }
      index.push(first, first + 2, first + 1, first + 2, first + 3, first + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex }));
    this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.shared = true;
  }

  private cell(id: SignId): [number, number] {
    const i = this.cells.indexOf(id);
    return [i % this.across, Math.floor(i / this.across)];
  }

  paint(id: SignId, color: string, draw: (ctx: CanvasRenderingContext2D) => void) {
    const [x, y] = this.cell(id);
    const { ctx } = this;
    ctx.save();
    ctx.translate(x * PX, y * PX);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, PX, PX);
    draw(ctx);
    ctx.restore();
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}

export class Signs {
  private readonly gates: Sign[] = [];
  private readonly signs: Sign[] = [];
  private readonly painted: Sheet; // gates first, then the drills' signs
  private readonly set: Sheet; // the four of free practice: painted again when you change one
  private shown = true;

  constructor(scene: THREE.Scene, free: Free) {
    // The boards of the gates, read from the hub; painted on both sides where you pass under.
    const g = GATES;
    this.gate('warmup', g.warmup, '+x');
    for (const side of ['+x', '-x'] as const) this.gate('range', g.range, side);
    for (const side of ['+z', '-z'] as const) this.gate('duel', g.pit, side);
    for (const side of ['+x', '-x'] as const) this.gate('course', g.course, side);
    // Around the firing line, facing whoever stands on the mark.
    const around = (id: SignId, deg: number, r = 9.6) => {
      const a = (deg * Math.PI) / 180;
      this.add(this.signs, id, { x: -18 + Math.sin(a) * r, y: 6.7, z: 21 - Math.cos(a) * r }, -a, 1.9);
    };
    around('flick', -90);
    around('strafe', -76);
    around('air', -62);
    around('doors', 64);
    around('heads', 78);
    this.add(this.signs, 'duel', { x: 13.4, y: 6.8, z: 14.5 }, 0, 2);
    this.add(this.signs, 'behind', { x: 15.8, y: 6.8, z: 14.5 }, 0, 2);
    this.painted = new Sheet([...this.gates, ...this.signs]);
    for (const id of new Set([...this.gates, ...this.signs].map((s) => s.id as DrillId | 'range'))) {
      this.painted.paint(id, id === 'range' ? PLACE.range : COLOR[id], (ctx) => {
        symbol(ctx, SYMBOLS[id], 28, 28, 200, id === 'warmup' ? INK : WHITE);
        symbol(ctx, SECOND[id as DrillId] ?? '', 28, 28, 200, INK);
      });
    }
    // Free practice: how many, how they move, do they shoot, which gun.
    const four: Sign[] = [];
    CONTROLS.forEach((id, i) => this.add(four, id, { x: -28.6, y: 7.5 - Math.floor(i / 2) * 1.5, z: 23.65 + (i % 2 ? -0.75 : 0.75) }, Math.PI / 2, 1.35));
    this.set = new Sheet(four);
    this.signs.push(...four);
    this.controls(free);
    scene.add(this.painted.mesh, this.set.mesh);
  }

  private add(list: Sign[], id: SignId, at: Vec3, yaw: number, size: number) {
    const r = size * 0.5;
    const flat = { x: Math.max(0.12, Math.abs(Math.cos(yaw)) * r), z: Math.max(0.12, Math.abs(Math.sin(yaw)) * r) };
    list.push({ id, at, yaw, size, box: { min: { x: at.x - flat.x, y: at.y - r, z: at.z - flat.z }, max: { x: at.x + flat.x, y: at.y + r, z: at.z + flat.z } } });
  }

  private gate(id: SignId, b: AABB, side: '+x' | '-x' | '+z' | '-z') {
    const out = 0.03;
    const x = side === '+x' ? b.max.x + out : side === '-x' ? b.min.x - out : (b.min.x + b.max.x) / 2;
    const z = side === '+z' ? b.max.z + out : side === '-z' ? b.min.z - out : (b.min.z + b.max.z) / 2;
    const yaw = { '+x': Math.PI / 2, '-x': -Math.PI / 2, '+z': 0, '-z': Math.PI }[side];
    this.add(this.gates, id, { x, y: (b.min.y + b.max.y) / 2, z }, yaw, Math.min(b.max.y - b.min.y, Math.max(b.max.x - b.min.x, b.max.z - b.min.z)) - 0.5);
  }

  // The four signs of free practice, as it is set now.
  controls(free: Free) {
    const text = (t: string, size: number) => (ctx: CanvasRenderingContext2D) => {
      ctx.fillStyle = WHITE;
      ctx.font = `800 ${size}px "Sofia Sans Condensed", "Arial Narrow", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t, PX / 2, PX / 2 + size * 0.05);
    };
    this.set.paint('robots', INK, text(String(free.robots), 190));
    this.set.paint('moves', INK, (ctx) => symbol(ctx, free.moves === 'air' ? SYMBOLS.air : free.moves === 'strafe' ? SYMBOLS.strafe : free.moves === 'still' ? SYMBOLS.heads : SYMBOLS.strafe + SYMBOLS.air, 38, 38, 180, WHITE));
    this.set.paint('shoot', free.shoot ? PLACE.range : INK, (ctx) => {
      symbol(ctx, 'M2 9h13V6h4v3h3v4h-6l-2 3h-4l-1 4H4l1.5-7H2z', 28, 28, 200, WHITE);
      if (!free.shoot) this.strike(ctx);
    });
    this.set.paint('gun', free.fast ? PLACE.range : INK, (ctx) => {
      symbol(ctx, 'M12 3a9 9 0 1 0 9 9h-3.5A5.5 5.5 0 1 1 12 6.5V9l5.5-4.5L12 0z', 28, 30, 200, WHITE);
      if (free.fast) this.strike(ctx);
    });
  }

  private strike(ctx: CanvasRenderingContext2D) {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(36, 220);
    ctx.lineTo(220, 36);
    ctx.stroke();
  }

  // The gates stay; the signs go while a drill is on.
  show(signs: boolean) {
    this.shown = signs;
    this.set.mesh.visible = signs;
    this.painted.mesh.geometry.setDrawRange(0, signs ? Infinity : this.gates.length * 6);
  }

  // What you can shoot: a gate always, a sign while it is there.
  targets(): { id: SignId; box: AABB }[] {
    return this.shown ? [...this.gates, ...this.signs] : this.gates;
  }

  dispose() {
    this.painted.dispose();
    this.set.dispose();
  }
}
