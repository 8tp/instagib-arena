// The board at the gate: the last large wins in the games corner, or, without the corner, who
// plays where; and if there is nothing to say, the name of the place. A cinema's letter board:
// a title and five lines, always in the same places. Drawn again only when a line changes.
import * as THREE from 'three';
import { gameName } from '../casino/names';
import { MODES, type ModeId } from '../../screens/match/modes';
import { mapNameById } from '../../ui/match-info';
import type { Sign } from './places';
import { HUB_CORNER, HUB_NAME, type HubBoard, type HubLast } from './protocol';

type Line = readonly [left: string, middle: string, right: string, star?: boolean];
export type Face = { title: string; lines: readonly Line[] };
const ROWS = HUB_CORNER.lastRows;

const wins = (last: readonly HubLast[]): Face => ({
  title: 'BIG WINS', lines: last.slice(0, ROWS).map((w) => [w.name, gameName(w.game), Math.round(w.coins).toLocaleString('en-US'), w.jackpot]),
});
const people = (r: HubBoard['rooms'][number]) => r.players.length + r.more;
const playing = (now: HubBoard | null): Face => ({
  title: 'NOW PLAYING', lines: [...(now?.rooms ?? [])].sort((a, b) => people(b) - people(a)).slice(0, ROWS)
    .map((r) => [MODES[r.ranked ? 'ranked' : (r.mode as ModeId)]?.[1] ?? r.mode, mapNameById(r.mapId), `${people(r)}`]),
});

export function faceOf(last: readonly HubLast[] | null, now: HubBoard | null): Face {
  if (last?.length) return wins(last);
  return now?.rooms.length ? playing(now) : { title: HUB_NAME.toUpperCase(), lines: [] };
}

const W = 1024, TITLE = 128, SIDE = 40;
const GAME = 424; // where the second column begins
const RED = '#c23a26', DARK = '#5a1f1a', CREAM = '#ecd3a6', RAIL = '#c9ab7c', INK = '#2a1630';
const BIG = "'Arena Big', 'Arial Narrow', sans-serif", TEXT = "800 62px 'Sofia Sans Condensed', 'Arial Narrow', sans-serif";

export class BoardFace {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private readonly tall: number;
  private face: Face = { title: '', lines: [] };
  private of: unknown = this; // what the face was made of
  private said = '';
  private gone = false;

  constructor(s: Sign, private readonly low: boolean) {
    this.tall = Math.round((W * s.h) / s.w);
    [this.canvas.width, this.canvas.height] = low ? [W / 2, Math.round(this.tall / 2)] : [W, this.tall];
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ map: this.map }));
    this.mesh.name = 'plaza:board';
    this.mesh.position.set(s.x - Math.sin(s.yaw) * 0.012, s.y, s.z - Math.cos(s.yaw) * 0.012);
    this.mesh.rotation.y = s.yaw + Math.PI; // (a plane looks along +z, a sign along its yaw)
    void Promise.all(["100px 'Arena Big'", TEXT].map((f) => document.fonts.load(f))).then(() => { if (!this.gone) this.draw(); }, () => {});
  }
  // Once a frame. Both are the same objects until something in them is new.
  show(last: readonly HubLast[] | null, now: HubBoard | null): void {
    const of = last?.length ? last : now;
    if (of === this.of) return;
    this.of = of;
    const face = faceOf(last, now);
    const said = JSON.stringify(face);
    if (said === this.said) return;
    [this.face, this.said] = [face, said];
    this.draw();
  }

  private draw(): void {
    const g = this.canvas.getContext('2d')!;
    const k = this.canvas.width / W, H = this.tall, row = (H - TITLE - 14) / ROWS;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = CREAM;
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const alone = this.face.lines.length === 0;
    g.font = `${alone ? 190 : 96}px ${BIG}`;
    if ('letterSpacing' in g) g.letterSpacing = alone ? '26px' : '12px';
    for (const [d, color] of [[4, DARK], [0, RED]] as const) {
      g.fillStyle = color;
      g.fillText(this.face.title, W / 2 + (alone ? 13 : 6) + d, (alone ? H / 2 : TITLE / 2) + 8 + d);
    }
    this.map.needsUpdate = true;
    if (alone) return;
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.font = TEXT;
    for (let i = 0; i < ROWS; i++) {
      const y = TITLE + (i + 0.5) * row;
      g.fillStyle = RAIL;
      g.fillRect(SIDE - 16, y + row / 2 - 5, W - 2 * SIDE + 32, 4);
      const line = this.face.lines[i];
      if (!line) continue;
      const [left, middle, right, star] = line;
      g.fillStyle = INK;
      g.textAlign = 'left';
      g.fillText(left, SIDE, y, GAME - SIDE - 24); // (a long name is set narrower)
      g.fillText(middle, GAME, y, 330);
      g.fillStyle = RED;
      g.textAlign = 'right';
      g.fillText(right, W - SIDE, y, 160);
      if (!star) continue;
      const x = W - SIDE - Math.min(160, g.measureText(right).width) - 30;
      g.beginPath();
      for (let n = 0; n < 10; n++) g.lineTo(x + Math.sin((n * Math.PI) / 5) * (n % 2 ? 9 : 20), y - 4 - Math.cos((n * Math.PI) / 5) * (n % 2 ? 9 : 20));
      g.fill();
    }
  }
  dispose(): void {
    this.gone = true;
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.map.dispose();
  }
}
