// The boards of the first minute: what to do and the player's own key for it, on
// the spot where it is done. A mouse button is drawn, any other key is a cap with
// its name. One board at a time, an arrow over the place it is about, and a ring
// on the floor to boost off.

import * as THREE from 'three';
import { padNow, type PadSign } from '../../pad/now';
import { keyName } from '../../screens/keys';
import type { KeybindAction } from '../constants';
import type { AABB } from '../types';
import { PLACE } from './colors';
import type { FirstMinute } from './first';
import type { FirstStep } from './hud';
import { FIRST } from './layout';
import { SYMBOLS } from './symbols';

export type Keys = Record<KeybindAction, string>;
type Cell = { key: string; pad: PadSign } | { path: string };

const PX = 192; // a cell
const INK = '#15171a';
const PAPER = '#f4f4f0';
const LEFT = 'M11 3v5.5h11v7H11V21L2 12z';
const UP = 'M12 1l9 9.5h-5.5V18h-7v-7.5H3zM3 20h18v3H3z';
const DASH = 'M12 3l10 9-10 9v-5.5h-3v-7h3zM5.5 8.500h2v7h-2zM2 8.500h2v7H2z';
const DOWN = 'M12 17l-7-7.5h4.500V2h5v7.5H19zM12 17.5c5.5 0 10 1.2 10 2.700S17.5 23 12 23 2 21.7 2 20.200s4.5-2.7 10-2.700z'; // at the floor
const PLAY = 'M5 2.5 21 12 5 21.500z';

const cells = (step: FirstStep, k: Keys): Cell[] => {
  const fire: Cell = { key: k.fire || k.fireAlt, pad: 'fire' };
  const go: Cell = { key: k.forward, pad: 'L' };
  switch (step) {
    case 'look': return [{ path: LEFT }, { key: 'Mouse', pad: 'R' }];
    case 'shoot': return [fire, { path: SYMBOLS.range }];
    case 'jump': return [go, { key: k.jump, pad: 'jump' }, { path: UP }];
    case 'boost': return [{ path: DOWN }, { key: k.boost || k.boostAlt, pad: 'boost' }, { path: UP }];
    case 'dash': return [go, { key: k.dash, pad: 'dash' }, { path: DASH }];
    case 'go': return [{ path: PLAY }];
  }
};

function draw(ctx: CanvasRenderingContext2D, list: Cell[]) {
  ctx.fillStyle = PLACE.warmup;
  ctx.fillRect(0, 0, PX * list.length, PX);
  list.forEach((c, i) => {
    ctx.save();
    ctx.translate(PX * i, 0);
    if ('path' in c) {
      ctx.translate(30, 30);
      ctx.scale((PX - 60) / 24, (PX - 60) / 24);
      ctx.fillStyle = INK;
      ctx.fill(new Path2D(c.path), 'evenodd');
    } else if (padNow.on && padNow.tools) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.roundRect(14, 14, PX - 28, PX - 28, 16);
      ctx.fill();
      ctx.translate(30, 30);
      padNow.tools.paint(ctx, c.pad, PX - 60);
    } else if (/^Mouse[012]?$/.test(c.key)) {
      // A mouse with the button that counts, or on the move.
      const lit = c.key === 'Mouse0' ? 0 : c.key === 'Mouse1' ? 1 : c.key === 'Mouse2' ? 2 : -1;
      ctx.translate(PX / 2, 22);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.roundRect(-46, 0, 92, 148, 44);
      ctx.fill();
      ctx.save();
      ctx.clip();
      [[-46, 42], [-10, 20], [4, 42]].forEach(([x, w], b) => {
        ctx.fillStyle = b === lit ? PAPER : b === 1 ? '#3a3d42' : INK;
        ctx.fillRect(b === 1 ? x : x + (b ? 2 : 4), b === 1 ? 16 : 6, b === 1 ? w : w - 6, b === 1 ? 42 : 62);
      });
      ctx.restore();
      if (lit < 0) {
        ctx.beginPath();
        for (const s of [-1, 1]) {
          ctx.moveTo(s * 56, 58);
          ctx.lineTo(s * 56, 100);
          ctx.lineTo(s * 82, 79);
        }
        ctx.fill();
      }
    } else {
      const text = keyName(c.key);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.roundRect(14, 34, PX - 28, PX - 68, 12);
      ctx.fill();
      ctx.fillStyle = PAPER;
      let size = 92;
      do ctx.font = `700 ${(size -= 4)}px "Sofia Sans Condensed", "Arial Narrow", system-ui, sans-serif`;
      while (size > 24 && ctx.measureText(text).width > PX - 52);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, PX / 2, PX / 2 + size * 0.06);
    }
    ctx.restore();
  });
}

export class FirstMarks {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private tex: THREE.CanvasTexture | null = null;
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly mat = new THREE.MeshBasicMaterial();
  private readonly board = new THREE.Mesh(this.plane, this.mat);
  private readonly cone = new THREE.ConeGeometry(0.4, 0.8, 4);
  private readonly disc = new THREE.RingGeometry(0.42, 0.72, 32);
  private readonly yellow = new THREE.MeshBasicMaterial({ color: PLACE.warmup });
  private readonly arrow = new THREE.Mesh(this.cone, this.yellow);
  private readonly ring = new THREE.Mesh(this.disc, this.yellow);
  private shown = '';
  private keys: Keys | null = null;
  private pad = 0; // which signs are drawn
  private time = 0;
  box: AABB | null = null; // the last board: shoot it to play

  constructor(private readonly scene: THREE.Scene) {
    this.cone.rotateX(Math.PI);
    this.disc.rotateX(-Math.PI / 2);
    this.ring.position.set(FIRST.ring.x, FIRST.ring.y, FIRST.ring.z);
    scene.add(this.board, this.arrow, this.ring);
  }

  update(dt: number, first: FirstMinute, keys: Keys) {
    this.time += dt;
    const id = `${first.step}${first.up}`;
    const pad = padNow.on ? padNow.rev : 0;
    if (id !== this.shown || keys !== this.keys || pad !== this.pad) this.paint(first.step, first.up, keys);
    this.shown = id;
    this.keys = keys;
    this.pad = pad;
    const g = first.goal;
    this.arrow.position.set(g.x, g.y + Math.sin(this.time * 4) * 0.15, g.z);
    this.arrow.rotation.y = this.time * 2;
    this.arrow.visible = first.step !== 'go';
    this.ring.visible = first.step === 'boost';
    this.ring.scale.setScalar(1 + Math.sin(this.time * 6) * 0.12);
  }

  private paint(step: FirstStep, robot: number, keys: Keys) {
    const list = cells(step, keys);
    this.canvas.width = PX * list.length;
    this.canvas.height = PX;
    draw(this.ctx, list);
    this.tex?.dispose(); // another size needs a new one
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mat.map = this.tex;
    this.mat.needsUpdate = true;
    const b = step === 'shoot' ? FIRST.boards.shoot[robot] : FIRST.boards[step];
    this.board.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.board.rotation.y = Math.atan2(b.from.x - b.pos.x, b.from.z - b.pos.z);
    this.board.scale.set(b.size * list.length, b.size, 1);
    const r = b.size / 2;
    this.box = step === 'go' ? { min: { x: b.pos.x - 0.15, y: b.pos.y - r, z: b.pos.z - r }, max: { x: b.pos.x + 0.15, y: b.pos.y + r, z: b.pos.z + r } } : null;
  }

  dispose() {
    this.scene.remove(this.board, this.arrow, this.ring);
    this.tex?.dispose();
    for (const x of [this.plane, this.cone, this.disc, this.mat, this.yellow]) x.dispose();
  }
}
