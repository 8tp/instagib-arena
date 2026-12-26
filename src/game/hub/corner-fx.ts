// What changes in the games hall, for everybody around: the machines' pictures and lights, the
// jackpots' numbers, balls on the large board, coins for a win, the fountain on the roof for a
// jackpot, the shutters. It follows HubCornerNow (corner.ts) and never says more than that:
// nobody sees what somebody lost, and the ball on the board is only a ball.
// Two materials for all of it, so nothing has to be compiled when the first one wins.
import * as THREE from 'three';
import { BoardFace } from './board';
import type { CornerNow } from './corner';
import { cornerSheet, glyph, picture, type Cut } from './corner-sheet';
import type { Casino, HubPlaces, HubSeat, Sign } from './places';
import type { HubBoard, HubShown } from './protocol';

const COLORS: Record<string, number> = { popcorn: 0xffc23a, double: 0xff6a4e, overcharge: 0x58c8ff, poker: 0x7d9bff, mines: 0x9be04a, blackjack: 0x4ee6a4, drop: 0xff86d2 };
const GLAD: Record<HubShown, { sec: number; coins: number }> = { win: { sec: 1, coins: 5 }, good: { sec: 2, coins: 14 }, big: { sec: 4, coins: 44 }, jackpot: { sec: 8, coins: 60 } };
const FOUNTAIN = { sec: 6.5, each: 1 / 26, up: 9.5, size: 2.7 };
const COINS = { default: 220, low: 90 };
const GRAVITY = -9.8;
const DIGITS = 8;
const TALL = 1.3; // a digit's cell on a jackpot sign, in heights of the sign: the digit itself is 0.57 of it
const SHUT_SEC = 1.4;
const SLAT = 0.25;
const ROWS = 12;
const PEG_SEC = 0.13; // from pin to pin
const MOST = 'most'; // the largest of all pots, on the roof

const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color();
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const thousands = (n: number) => Math.round(n).toLocaleString('en-US');

// Quads out of the sheet, all in one mesh. Each has its place, its cut and how bright it is.
class Quads {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly tint: THREE.BufferAttribute;

  constructor(n: number, material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    const attr = (size: number) => new THREE.BufferAttribute(new Float32Array(n * 4 * size), size).setUsage(THREE.DynamicDrawUsage);
    [this.pos, this.uv, this.tint] = [attr(3), attr(2), attr(3)];
    g.setAttribute('position', this.pos).setAttribute('uv', this.uv).setAttribute('color', this.tint);
    g.setIndex(Array.from({ length: n }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat());
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  // `x`: along the sign from its middle; `out`: before it.
  place(i: number, s: Sign, x: number, y: number, w: number, h: number, out = 0.012): void {
    const [nx, nz] = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
    for (const [k, a, b] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]]) {
      const u = x + (a * w) / 2;
      this.pos.setXYZ(i * 4 + k, s.x + nz * u + nx * out, s.y + y + (b * h) / 2, s.z - nx * u + nz * out);
    }
    this.pos.needsUpdate = true;
  }
  cut(i: number, [u0, v0, u1, v1]: Cut): void {
    this.uv.setXY(i * 4, u0, v0).setXY(i * 4 + 1, u1, v0).setXY(i * 4 + 2, u1, v1).setXY(i * 4 + 3, u0, v1);
    this.uv.needsUpdate = true;
  }
  paint(i: number, color: number, bright: number): void {
    C.set(color).multiplyScalar(bright);
    for (let k = 0; k < 4; k++) this.tint.setXYZ(i * 4 + k, C.r, C.g, C.b);
    this.tint.needsUpdate = true;
  }
  // A number in `DIGITS` quads from `first` on, in the middle of the sign.
  write(first: number, s: Sign, text: string, tall: number): void {
    const wide = (c: string) => tall * (c === ',' ? 0.22 : c === '+' ? 0.48 : 0.42);
    let x = -[...text].reduce((sum, c) => sum + wide(c), 0) / 2;
    for (let i = 0; i < DIGITS; i++) {
      const c = text[i];
      if (!c) {
        this.place(first + i, s, 0, 0, 0, 0);
        continue;
      }
      this.place(first + i, s, x + wide(c) / 2, 0, tall * (104 / 128), tall);
      this.cut(first + i, glyph(c));
      x += wide(c);
    }
  }
}

// Light from above, painted on: the same on every graphics setting.
export function shaded(g: THREE.BufferGeometry, side = 0.62): THREE.BufferGeometry {
  const n = g.getAttribute('normal');
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) c.fill(side + (1 - side) * Math.max(0, n.getY(i)) + 0.18 * Math.max(0, n.getZ(i)), i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

type Coin = { p: THREE.Vector3; v: THREE.Vector3; left: number; life: number; size: number; floor: number; turn: number };
type Pot = { sign: Sign & { game: string }; shown: number; text: string; bright: number };
type Fall = { row: number; at: number; t: number; side: number; seat: number }; // a ball: before which row, how far right

export class CornerFx {
  readonly group = new THREE.Group();
  private readonly sheet = cornerSheet();
  private readonly flat = new THREE.MeshBasicMaterial({ map: this.sheet, vertexColors: true, transparent: true, alphaTest: 0.4 });
  private readonly solid = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly quads: Quads;
  private readonly lamps: THREE.InstancedMesh;
  private readonly coins: THREE.InstancedMesh;
  private readonly pegs: THREE.InstancedMesh;
  private readonly balls: THREE.InstancedMesh;
  private readonly slats: THREE.InstancedMesh;
  private readonly board: BoardFace; // at the gate
  private readonly seats: readonly HubSeat[];
  private readonly screens: number[] = []; // the seats that have one, in the order of the quads
  private readonly pots: Pot[];
  private readonly glad = new Map<number, { what: HubShown; left: number }>(); // by seat
  private readonly live: Coin[] = [];
  private readonly falls: Fall[] = [];
  private readonly said: { text: string; game: string; at: THREE.Vector3; left: number }[] = [];
  private pour = 0; // s the fountain still runs
  private next = 0;
  private time = 0;
  private shut: number | null = null; // 0 open, 1 down; null: not looked yet

  constructor(hub: HubPlaces, private readonly casino: Casino, low: boolean) {
    const seats = (this.seats = hub.seats ?? []);
    this.board = new BoardFace(hub.board, low);
    this.group.add(this.board.mesh);
    for (const [n, s] of seats.entries()) if (s.screen) this.screens.push(n);
    this.pots = [...casino.pots, ...(casino.most ? [{ ...casino.most, game: MOST }] : [])].map((sign) => ({ sign, shown: 0, text: '', bright: 0 }));
    this.quads = new Quads(this.screens.length + (this.pots.length + 2) * DIGITS, this.flat); // (and two numbers over people)
    for (const [i, n] of this.screens.entries()) {
      const s = seats[n].screen!;
      this.quads.place(i, s, 0, 0, s.w, s.h);
    }
    const many = (g: THREE.BufferGeometry, n: number, cull = true) => {
      const m = new THREE.InstancedMesh(g, this.solid, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < n; i++) m.setColorAt(i, C.set(0xffffff));
      m.frustumCulled = cull;
      this.group.add(m);
      return m;
    };
    this.lamps = many(shaded(new THREE.CylinderGeometry(0.07, 0.1, 0.18, 10).translate(0, 0.09, 0), 0.8), seats.length, false);
    for (const [n, s] of seats.entries()) {
      const size = s.game === 'blackjack' ? 0.5 : 1; // on a table a large one looks like a cup
      this.lamps.setMatrixAt(n, s.lamp ? M.makeScale(size, size, size).setPosition(s.lamp.x, s.lamp.y, s.lamp.z) : NONE);
    }
    this.coins = many(shaded(new THREE.CylinderGeometry(0.075, 0.075, 0.024, 10), 0.6), low ? COINS.low : COINS.default, false);
    this.coins.count = 0;
    this.coins.visible = false;
    for (let i = 0; i < this.coins.instanceMatrix.count; i++) this.coins.setColorAt(i, C.set(0xffc02e).multiplyScalar(1.25));
    this.pegs = many(shaded(new THREE.IcosahedronGeometry(0.045, 1)), ((ROWS + 5) * ROWS) / 2 + 13);
    this.layPegs();
    this.balls = many(shaded(new THREE.IcosahedronGeometry(0.1, 2)), 3);
    this.balls.count = 0;
    this.balls.visible = false;
    this.slats = many(shaded(new THREE.BoxGeometry(1, SLAT, 1), 0.72), casino.shutters.reduce((n, b) => n + Math.ceil((b.max.y - b.min.y) / SLAT), 0));
    for (let i = 0; i < this.slats.count; i++) this.slats.setColorAt(i, C.set(i % 2 ? 0x8d8490 : 0x7b727e));
    this.slats.userData.map = true; // shots leave their paint on it as on any wall
    this.slats.userData.surface = 'platform';
    this.group.add(this.quads.mesh);
  }

  // Somebody won. `calm`: less motion, then the light and the number say it.
  won(n: number, what: HubShown, coins: number | undefined, calm: boolean): void {
    const seat = this.seats[n];
    if (!seat || this.shut !== 0) return;
    this.glad.set(n, { what, left: GLAD[what].sec });
    if (coins && this.said.length > 1) this.said.shift();
    if (coins) this.said.push({ text: `+${thousands(coins)}`, game: seat.game, at: new THREE.Vector3(seat.x, seat.y + (seat.stand ? 2.6 : 2.35), seat.z), left: 4 });
    if (calm) return;
    const [x, z] = [-Math.sin(seat.yaw), -Math.cos(seat.yaw)]; // to the machine
    for (let i = 0; i < GLAD[what].coins; i++) {
      const side = (Math.random() - 0.5) * 0.6;
      this.throw({ x: seat.x + x * 0.7 - z * side, y: seat.y + 1, z: seat.z + z * 0.7 + x * side }, { x: -x * (0.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.6, y: 2 + Math.random() * (what === 'win' ? 1 : 2.6), z: -z * (0.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.6 }, 1.1 + Math.random() * 0.7, 1, seat.y);
    }
    if (what === 'jackpot') this.pour = FOUNTAIN.sec;
  }

  // Once a frame. `eye`: the camera, for the numbers over people.
  update(dt: number, now: CornerNow, open: boolean, eye: THREE.Vector3, calm: boolean, about: HubBoard | null): void {
    this.time += dt;
    this.board.show(open ? now.last : null, about);
    this.roll(dt, open, calm);
    const inside = this.shut !== 1;
    for (const o of [this.quads.mesh, this.lamps, this.pegs]) o.visible = inside;
    if (inside) {
      this.light(dt, now, calm);
      this.count(dt, now);
      this.speak(dt, eye);
      this.drop(dt, now, calm);
    }
    this.fly(dt, calm);
  }

  // ── Lights and pictures ──
  private light(dt: number, now: CornerNow, calm: boolean): void {
    const beat = Math.floor(this.time * 6);
    for (const [n, seat] of this.seats.entries()) {
      const g = this.glad.get(n);
      if (g && (g.left -= dt) <= 0) this.glad.delete(n);
      const on = now.seats.get(n)?.on === true;
      const flash = g ? (calm ? 1.9 : beat % 2 ? 2.6 : 0.8) : on ? (calm ? 1.5 : 1.45 + 0.35 * Math.sin(this.time * 7 + n)) : 0.3;
      this.lamps.setColorAt(n, C.set(g ? 0xffe9a8 : COLORS[seat.game] ?? 0xffffff).multiplyScalar(flash));
    }
    this.lamps.instanceColor!.needsUpdate = true;
    for (const [i, n] of this.screens.entries()) {
      const on = now.seats.get(n)?.on === true;
      const g = this.glad.get(n);
      const quick = this.seats[n].game === 'poker' || this.seats[n].game === 'mines' ? 1.6 : 7;
      this.quads.cut(i, picture(this.seats[n].game, on && !calm ? Math.floor(this.time * quick + n * 0.3) % 2 : 0) ?? glyph(','));
      this.quads.paint(i, 0xffffff, g ? (calm || beat % 2 ? 1.5 : 0.9) : on ? 1.15 : 0.55);
    }
  }

  // ── The jackpots ──
  private count(dt: number, now: CornerNow): void {
    for (const [i, pot] of this.pots.entries()) {
      const to = pot.sign.game === MOST ? Math.max(0, ...Object.values(now.pots)) : now.pots[pot.sign.game] ?? 0;
      if (pot.shown === 0 || to === 0) pot.shown = to;
      const d = to - pot.shown;
      const step = d * (1 - Math.exp(-(d < 0 ? 4 : 1.6) * dt)) + Math.sign(d) * dt * 2;
      pot.shown = Math.abs(step) >= Math.abs(d) ? to : pot.shown + step;
      const first = this.screens.length + i * DIGITS;
      const bright = this.said.some((s) => s.game === pot.sign.game) ? 0.3 : 1.7; // the other number stands right before it
      if (bright !== pot.bright) for (let k = 0; k < DIGITS; k++) this.quads.paint(first + k, 0xffc94a, bright);
      pot.bright = bright;
      const text = pot.shown > 0 ? thousands(Math.floor(pot.shown)) : '';
      if (text === pot.text) continue;
      pot.text = text;
      this.quads.write(first, pot.sign, text, pot.sign.h * TALL);
    }
  }

  // ── What somebody won, over their head ──
  private speak(dt: number, eye: THREE.Vector3): void {
    for (const k of [0, 1]) {
      const s = this.said[k];
      const first = this.screens.length + (this.pots.length + k) * DIGITS;
      if (!s || (s.left -= dt) <= 0) {
        if (s) this.said.splice(k, 1);
        this.quads.write(first, HERE, '', 0);
        continue;
      }
      const up = 1 - Math.exp(-(4 - s.left) * 5);
      const small = Math.min(1, s.left * 4) * up;
      this.quads.write(first, { x: s.at.x, y: s.at.y + up * 0.35, z: s.at.z, yaw: Math.atan2(-(eye.x - s.at.x), -(eye.z - s.at.z)), w: 0, h: 0 }, s.text, 0.8 * small);
      for (let i = 0; i < DIGITS; i++) this.quads.paint(first + i, 0xfff3dc, 1.5);
    }
  }

  // ── Coins ──
  private throw(p: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, life: number, size: number, floor: number): void {
    if (this.live.length < this.coins.instanceMatrix.count) this.live.push({ p: new THREE.Vector3(p.x, p.y, p.z), v: new THREE.Vector3(v.x, v.y, v.z), left: life, life, size, floor, turn: Math.random() * 6 });
  }
  private fly(dt: number, calm: boolean): void {
    if (calm) this.pour = 0;
    if (this.pour > 0) {
      const { fountain: f } = this.casino;
      this.pour -= dt;
      for (this.next -= dt; this.next <= 0; this.next += FOUNTAIN.each) {
        const a = Math.random() * Math.PI * 2, out = 0.4 + Math.random() * 2.2;
        this.throw({ x: f.x, y: f.y, z: f.z }, { x: Math.cos(a) * out, y: FOUNTAIN.up * (0.8 + Math.random() * 0.25), z: Math.sin(a) * out }, 2.4, FOUNTAIN.size, 0);
      }
    }
    this.coins.visible = this.live.length > 0;
    if (!this.coins.visible) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.left -= dt;
      if (c.left <= 0) {
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        continue;
      }
      c.v.y += GRAVITY * dt;
      c.p.addScaledVector(c.v, dt);
      if (c.p.y < c.floor + 0.02 && c.v.y < 0) {
        c.p.y = c.floor + 0.02;
        c.v.set(c.v.x * 0.6, c.v.y * -0.35, c.v.z * 0.6);
      }
    }
    for (const [i, c] of this.live.entries()) {
      const flat = c.p.y < c.floor + 0.05;
      Q.setFromEuler(E.set(flat ? 0 : c.turn + this.time * 9, c.turn, flat ? 0 : this.time * 5));
      this.coins.setMatrixAt(i, M.compose(c.p, Q, S.setScalar(c.size * Math.min(1, c.left * 4))));
    }
    this.coins.count = this.live.length;
    this.coins.instanceMatrix.needsUpdate = true;
  }

  // ── The large board: pins, and a ball for everybody who plays there ──
  // `x`, `y`: metres from its middle; `out`: before it.
  private onBoard(x: number, y: number, out: number): THREE.Vector3 {
    const { board: b } = this.casino;
    const [nx, nz] = [-Math.sin(b.yaw), -Math.cos(b.yaw)];
    return P.set(b.x + nz * x + nx * out, b.y + y, b.z - nx * x + nz * out);
  }
  private get gap(): { x: number; y: number } {
    const { board: b } = this.casino;
    return { x: b.w / (ROWS + 2.4), y: (b.h - 0.75) / ROWS };
  }
  private layPegs(): void {
    const { x: gx, y: gy } = this.gap;
    const top = this.casino.board.h / 2 - 0.4;
    let i = 0;
    Q.identity();
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < r + 3; k++) {
      this.pegs.setColorAt(i, C.set(0xffe9c8));
      this.pegs.setMatrixAt(i++, M.compose(this.onBoard((k - (r + 2) / 2) * gx, top - r * gy, 0.08), Q, S.setScalar(1)));
    }
    for (let k = 0; k < 13; k++) { // where they end, brighter to the sides
      const far = Math.abs(k - 6) / 6;
      this.pegs.setColorAt(i, C.set(0x5b3f86).lerp(new THREE.Color(0xff5a3c), far));
      this.pegs.setMatrixAt(i++, M.compose(this.onBoard((k - 6) * gx, top - ROWS * gy + 0.02, 0.06), Q, S.set(gx * 9.6, 1.8, 1)));
    }
  }
  private drop(dt: number, now: CornerNow, calm: boolean): void {
    for (const [n, s] of this.seats.entries()) {
      if (s.game !== 'drop' || calm || !now.seats.get(n)?.on || this.falls.some((f) => f.seat === n)) continue;
      this.falls.push({ row: 0, at: 0, t: -Math.random() * 0.4, side: Math.random() < 0.5 ? -1 : 1, seat: n });
    }
    const { x: gx, y: gy } = this.gap;
    const top = this.casino.board.h / 2 - 0.4;
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      f.t += dt / PEG_SEC;
      while (f.t >= 1) {
        f.t -= 1;
        f.at += f.side / 2;
        f.row++;
        f.side = Math.random() < 0.5 ? -1 : 1;
      }
      if (f.row >= ROWS) this.falls.splice(i, 1);
    }
    this.balls.count = Math.min(3, this.falls.length);
    this.balls.visible = this.balls.count > 0;
    Q.identity();
    for (let i = 0; i < this.balls.count; i++) {
      const f = this.falls[i], t = Math.max(0, f.t);
      this.balls.setMatrixAt(i, M.compose(this.onBoard((f.at + (f.side / 2) * t) * gx, top + 0.14 - (f.row + t * t) * gy + 0.07 * Math.sin(t * Math.PI), 0.1), Q, S.setScalar(1)));
      this.balls.setColorAt(i, C.set([0xffc23a, 0x58c8ff, 0xff86d2][f.seat % 3]).multiplyScalar(1.3));
    }
    if (!this.balls.visible) return;
    this.balls.instanceMatrix.needsUpdate = true;
    this.balls.instanceColor!.needsUpdate = true;
  }

  // ── The shutters: down from the top, slat by slat ──
  private roll(dt: number, open: boolean, calm: boolean): void {
    const to = open ? 0 : 1;
    if (this.shut === to) return;
    this.shut = this.shut === null || calm ? to : Math.max(0, Math.min(1, this.shut + Math.sign(to - this.shut) * (dt / SHUT_SEC)));
    if (to === 1) { // nothing goes on in there
      this.glad.clear();
      this.said.length = this.falls.length = this.live.length = 0;
      this.pour = 0;
      this.balls.visible = false;
    }
    this.slats.visible = this.shut > 0;
    let i = 0;
    Q.identity();
    for (const b of this.casino.shutters) {
      const tall = b.max.y - b.min.y, n = Math.ceil(tall / SLAT), wide = b.max.x - b.min.x > b.max.z - b.min.z;
      for (let k = 0; k < n; k++) {
        const thin = k % 2 ? 1 : 0.8; // every second one lies back a little
        const y = b.min.y + (k + 0.5) * SLAT + (1 - this.shut) * tall;
        this.slats.setMatrixAt(i++, y > b.max.y ? NONE : M.compose(P.set((b.min.x + b.max.x) / 2, y, (b.min.z + b.max.z) / 2), Q, S.set((b.max.x - b.min.x) * (wide ? 1 : thin), 1, (b.max.z - b.min.z) * (wide ? thin : 1))));
      }
    }
    this.slats.instanceMatrix.needsUpdate = true;
    this.slats.computeBoundingSphere();
  }

  dispose(): void {
    this.group.removeFromParent();
    this.board.dispose();
    for (const m of [this.lamps, this.coins, this.pegs, this.balls, this.slats]) {
      m.geometry.dispose();
      m.dispose();
    }
    this.quads.mesh.geometry.dispose();
    this.flat.dispose();
    this.solid.dispose();
    this.sheet.dispose();
  }
}
const HERE: Sign = { x: 0, y: 0, z: 0, yaw: 0, w: 0, h: 0 };
