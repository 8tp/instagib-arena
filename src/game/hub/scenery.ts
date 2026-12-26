// What boxes cannot do in the Plaza: slopes over steps, the slide, the big screen, and everything
// that is drawn round a box (rides.ts, lot.ts, hall.ts). What changes in the games hall is
// corner-fx.ts's. A download of its own; scenery-handle.ts is its door.
import * as THREE from 'three';
import type { Character } from '../character/character';
import { skinColorFor } from '../character/skin';
import { BANKS, HAUL, RIDES, SCREEN, SLIDE, SLIDE_TOPS, SPOTS } from '../maps/plaza';
import type { AABB } from '../types';
import { PLAZA_COLOR } from '../world/looks/plaza';
import { boothsOf } from './booth';
import { Booths } from './booths';
import type { HubCar, HubPerson, HubStall } from './protocol';
import { drawCars } from './rides';
import { FILM } from './film';
import { Ground } from './ground';
import { drawHall } from './hall';
import { drawLot } from './lot';
import { BigScreen, SCREEN_DEFAULT, SCREEN_LOW } from './screen';
import { Glows, Shapes, type Lit } from './shapes';
import { drawSnacks } from './snacks';
import { SunShadow } from './sun-shadow';
import { Words } from './words';

type P = readonly [x: number, y: number, z: number];

// Blocks with eight free corners, all in one mesh, in colors of their own.
class Blocks {
  private readonly at: number[] = [];
  private readonly tint: number[] = [];
  private readonly c = new THREE.Color();
  // Corners: the four of one end going round, then those of the other in the same order.
  add(color: number, a: readonly P[], b: readonly P[]): this {
    this.c.set(color);
    const quad = (p: P, q: P, r: P, s: P) => {
      for (const v of [p, q, r, p, r, s]) {
        this.at.push(...v);
        this.tint.push(this.c.r, this.c.g, this.c.b);
      }
    };
    quad(a[3], a[2], a[1], a[0]);
    quad(b[0], b[1], b[2], b[3]);
    for (let i = 0; i < 4; i++) quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]);
    return this;
  }
  // Along z from (z0, y0) to (z1, y1), `h` thick below that line.
  beam(color: number, x0: number, x1: number, z0: number, y0: number, z1: number, y1: number, h: number): this {
    const end = (z: number, y: number): P[] => [[x0, y - h, z], [x1, y - h, z], [x1, y, z], [x0, y, z]];
    return this.add(color, end(z0, y0), end(z1, y1));
  }
  // From the ground at `foot` up to `to` at `end`.
  wedge(color: number, x0: number, x1: number, foot: number, end: number, to: number): this {
    return this.add(color, [[x0, 0, foot], [x1, 0, foot], [x1, 0.02, foot], [x0, 0.02, foot]], [[x0, 0, end], [x1, 0, end], [x1, to, end], [x0, to, end]]);
  }
  box(color: number, b: AABB): this {
    const end = (z: number): P[] => [[b.min.x, b.min.y, z], [b.max.x, b.min.y, z], [b.max.x, b.max.y, z], [b.min.x, b.max.y, z]];
    return this.add(color, end(b.min.z), end(b.max.z));
  }
  mesh(low: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3));
    g.computeVertexNormals();
    const look = { vertexColors: true, side: THREE.DoubleSide };
    const m = new THREE.Mesh(g, low ? new THREE.MeshLambertMaterial(look) : new THREE.MeshStandardMaterial({ ...look, roughness: 0.6, metalness: 0.02 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

const YELLOW = 0xe0ab38, RUST = 0xb8402f, STEEL = 0x8a848c, INK = 0x3a3438, BANK = 0x5c7046;

function slopes(): Blocks {
  const s = new Blocks();
  s.wedge(STEEL, HAUL.x - HAUL.w / 2, HAUL.x + HAUL.w / 2, HAUL.foot, HAUL.top, HAUL.y);
  for (const k of [-1, 1]) {
    const x = HAUL.x + k * (HAUL.w / 2 + 0.05);
    s.beam(RUST, x - 0.05, x + 0.05, HAUL.foot, 0.3, HAUL.top, HAUL.y + 0.25, 0.3);
    for (const b of BANKS) s.wedge(BANK, b.x0, b.x1, b.z + k * 4.2, b.z + k * 3.2, 0.4);
  }
  return s;
}

function slide(s: Blocks): Blocks {
  const { x, w, z0, step } = SLIDE;
  const n = SLIDE_TOPS.length;
  const y = (i: number) => (i === 0 ? 24.4 : (SLIDE_TOPS[i - 1] + SLIDE_TOPS[Math.min(n - 1, i)]) / 2);
  const by = 3;
  for (let i = 0; i < n; i += by) {
    const j = Math.min(n, i + by);
    const [za, zb] = [z0 + i * step, z0 + j * step];
    s.beam(YELLOW, x - w / 2, x + w / 2, za, y(i), zb, y(j), 0.14);
    for (const k of [-1, 1]) {
      const [a, b] = [x + (k * w) / 2, x + k * (w / 2 + 0.16)];
      s.beam(RUST, Math.min(a, b), Math.max(a, b), za, y(i) + 0.42, zb, y(j) + 0.42, 0.7);
    }
  }
  for (const t of [0.2, 0.42, 0.62]) {
    const i = Math.round(t * n);
    const z = z0 + i * step;
    for (const k of [-1, 1]) s.box(INK, { min: { x: x + k * 1.1 - 0.12, y: 0, z: z - 0.12 }, max: { x: x + k * 1.1 + 0.12, y: y(i) - 0.2, z: z + 0.12 } });
  }
  return s;
}

export class PlazaScenery {
  readonly group = new THREE.Group();
  readonly screen: BigScreen;
  private readonly solid: THREE.Mesh[] = [];
  private readonly neon: THREE.Mesh;
  private readonly glows: THREE.Mesh;
  private readonly wires: THREE.LineSegments;
  private readonly words: Words;
  private readonly ground: Ground;
  readonly booths: Booths;
  private readonly shadows = new WeakMap<Character, SunShadow>();
  private readonly at = new THREE.Vector3();
  private parked: readonly unknown[] = [];

  constructor(private readonly low: boolean, lit: Lit) {
    this.screen = new BigScreen(SCREEN, FILM, low ? SCREEN_LOW : SCREEN_DEFAULT);
    const shapes = new Shapes(lit);
    const glows = new Glows();
    drawCars(shapes, glows, RIDES, PLAZA_COLOR);
    this.wires = drawLot(shapes, glows);
    drawSnacks(shapes, glows);
    this.glows = glows.mesh(!low);
    // The hall is a mesh of its own: from most places nobody looks at it.
    const hall = new Shapes(lit), neon = new Glows();
    drawHall(hall, neon);
    this.neon = neon.mesh(!low);
    this.words = new Words(low);
    this.ground = new Ground(low, this.screen.showing);
    this.solid.push(slide(slopes()).mesh(low), shapes.mesh(!low), hall.mesh(false)); // (its roof casts for all of it)
    for (const m of this.solid) { // shots leave their paint on these as on any wall
      m.userData.map = true;
      m.userData.surface = 'platform';
    }
    this.booths = new Booths(low);
    this.group.add(...this.solid, this.booths.group, this.neon, this.glows, this.wires, this.words.mesh, this.ground.group, this.screen.group);
    this.setCasino(true);
  }

  update(dt: number, people: Iterable<Character>, renderer: THREE.WebGLRenderer, self: Character | null): void {
    this.screen.update(dt, people, renderer, self);
    this.booths.update(dt, renderer);
    if (!this.low) for (const p of people) {
      let s = this.shadows.get(p);
      if (!s) this.shadows.set(p, (s = new SunShadow(p.root)));
      s.step(this.at.setFromMatrixPosition(p.root.matrixWorld).distanceTo(this.booths.eye), dt);
    }
  }
  park(cars: ReadonlyMap<number, HubCar>, stalls: readonly HubStall[], people: ReadonlyMap<string, HubPerson>, clock: number): void {
    const now = [cars, stalls, people];
    if (now.every((x, i) => x === this.parked[i])) return;
    this.parked = now;
    this.booths.set(boothsOf(SPOTS.length, cars.values(), stalls, (id) => {
      const p = people.get(id);
      return p && { name: p.name, looks: p.looks ?? {}, plain: skinColorFor(p.name) };
    }), clock);
  }
  setCalm(calm: boolean): void {
    const q = this.low ? SCREEN_LOW : SCREEN_DEFAULT;
    this.screen.setQuality({ ...q, film: q.film && !calm });
    this.ground.setFilm(q.film && !calm);
  }
  setCasino(on: boolean): void {
    this.neon.visible = on;
    this.words.setCasino(on);
    this.ground.setCasino(on);
  }
  dispose(): void {
    this.screen.dispose();
    this.ground.dispose();
    this.words.dispose();
    this.booths.dispose();
    for (const m of [...this.solid, this.neon, this.glows, this.wires]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}
