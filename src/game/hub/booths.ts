// The twelve spots of the market (booth.ts), drawn: all cars at once, all signs at once, the
// light under them at once. Only at the nearest one the things are there themselves.
import * as THREE from 'three';
import { tickDyeClock } from '../character/body';
import { railColorById } from '../cosmetics';
import { dyeById } from '../dyes';
import { SPOTS } from '../maps/plaza';
import { boothsOf, type Booth } from './booth';
import { Boards } from './boards';
import { BoothThings } from './booth-things';
import { CAR_KINDS } from './car-bodies';
import { HUB_CARS } from './protocol';
import { carPaint, carShape, Paints } from './car-paint';

const NEAR = { from: 6, to: 8 }; // m: the things themselves, and until when
const CLOSE = { from: 13, to: 15 }; // m: a car with all its parts
const MOST = { full: 1, low: 0 }; // booths with their things at a time (lowest graphics: pictures)
const BEHIND = 6; // m: how much farther away counts what one doesn't look at
const SLACK = 1.5; // m: that much nearer a booth has to be to take another's place
const REST = 0.4; // s between two of them
const LOOK = 0.1; // s between looks at which are near
const SEC = { in: HUB_CARS.inMs / 1000, off: HUB_CARS.offMs / 1000, pop: 0.3 };
const ROLL = 5; // m: from where it rolls in, and how far one sees it drive

type Shown = Booth & { key: string };
const M = new THREE.Matrix4(), G = new THREE.Matrix4(), V = new THREE.Vector3(), C = new THREE.Color();

// All of the market, with room to roll in.
const ALL = new THREE.Box3().setFromPoints(SPOTS.map(({ x, z }) => new THREE.Vector3(x, 1, z))).expandByScalar(ROLL + 4).getBoundingSphere(new THREE.Sphere());

// Light on the ground under a car, brightest under the sills.
function underglow(spots: number): THREE.InstancedMesh {
  const g = new THREE.BufferGeometry(), at: number[] = [], tint: number[] = [], n = 20;
  const rings = ([[0.5, 1.7, 0.4, 0.25], [1, 2.25, 0.4, 0.9], [1.3, 2.6, 0.55, 0.28], [1.85, 3.2, 0.8, 0]] as const).map(([w, l, soft, k]) => ({
    k, p: Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, [c, s] = [Math.cos(a), Math.sin(a)]; return [Math.sign(c) * Math.abs(c) ** soft * w, Math.sign(s) * Math.abs(s) ** soft * l]; }),
  }));
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (const [q, m] of [[r, i], [r + 1, j], [r, j], [r, i], [r + 1, i], [r + 1, j]]) {
      at.push(rings[q].p[m][0], 0, rings[q].p[m][1]);
      tint.push(rings[q].k, rings[q].k, rings[q].k);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), spots);
  m.name = 'plaza:underglow';
  m.renderOrder = 3;
  m.boundingSphere = ALL.clone();
  return m;
}

export class Booths {
  readonly group = new THREE.Group();
  readonly eye = new THREE.Vector3(0, -1e3, 0); // where one looks from
  private readonly ahead = new THREE.Vector3(0, 0, -1);
  private rest = 0;
  private look = 0;
  private readonly at = SPOTS.map(({ x, z, nose }) => new THREE.Matrix4().makeRotationY(nose === 1 ? Math.PI : 0).setPosition(x, 0, z));
  private readonly paints = new Paints(SPOTS.length);
  private readonly cars: THREE.BatchedMesh;
  private readonly shapes = new Map<string, { near: number; far: number; sign: number }>();
  private readonly boards: Boards;
  private readonly glow = underglow(SPOTS.length);
  private readonly now: (Shown | null)[] = SPOTS.map(() => null);
  private readonly after = new Map<number, Shown>(); // what a spot shows once its car has gone
  private readonly moves = new Map<number, { how: keyof typeof SEC; sec: number }>();
  private readonly close: boolean[] = SPOTS.map(() => false);
  private readonly things = new Map<number, BoothThings>();

  constructor(private readonly low: boolean) {
    // Room for every kind, near and far; a kind's shape is made when the first of it is parked.
    this.cars = new THREE.BatchedMesh(SPOTS.length, CAR_KINDS.length * 14_000, 0, carPaint(this.paints, low));
    this.cars.name = 'plaza:cars';
    // They stand still: seen all together or not at all, their list is made only when one changes.
    this.cars.sortObjects = false;
    this.cars.perObjectFrustumCulled = false;
    this.cars.boundingSphere = ALL.clone();
    // three asks for this by a name it doesn't have there, and would look its program up again every frame.
    Object.assign(this.cars, { colorTexture: null });
    this.cars.receiveShadow = true;
    this.cars.userData.surface = 'cover';
    this.boards = new Boards(SPOTS.length, low);
    this.boards.mesh.onBeforeRender = (_r, _s, camera) => {
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      this.ahead.setFromMatrixColumn(camera.matrixWorld, 2).negate();
      tickDyeClock();
    };
    this.group.add(this.cars, this.glow, this.boards.mesh);
    for (const [i, m] of this.at.entries()) {
      this.cars.addInstance(this.shape('car.hatchback').far);
      this.cars.setMatrixAt(i, m);
    }
    this.set(boothsOf(SPOTS.length, [], [], () => null));
  }
  private shape(kind: string): { near: number; far: number; sign: number } {
    let s = this.shapes.get(kind);
    if (!s) {
      const [near, far] = [true, false].map((fine) => carShape(kind, fine));
      s = { near: this.cars.addGeometry(this.low ? far.shape : near.shape), far: this.cars.addGeometry(far.shape), sign: near.sign };
      near.shape.dispose();
      far.shape.dispose();
      this.shapes.set(kind, s);
    }
    return s;
  }

  // All twelve, every time; only what changed is drawn anew. `clock`: the server's, ms. Whoever
  // parked just now rolls in, whoever goes drives off, and only then the spot shows what is next.
  set(all: readonly Booth[], clock = Infinity): void {
    for (const b of all) {
      const i = b.place, was = this.now[i];
      if (!this.at[i]) continue;
      const next: Shown = { ...b, car: CAR_KINDS.includes(b.car) ? b.car : CAR_KINDS[0], key: JSON.stringify([b.who, b.car, b.name, b.plain, b.looks, b.sale, b.show.map((t) => [t.item.uid, t.price])]) };
      if (this.moves.get(i)?.how === 'off') this.after.set(i, next);
      else if (was?.key === next.key) continue;
      else if (was?.who && was.who !== next.who) {
        this.after.set(i, next);
        this.clear(i);
        this.moves.set(i, { how: 'off', sec: 0 });
      } else this.show(i, next, clock);
    }
  }
  private show(i: number, b: Shown, clock: number): void {
    const was = this.now[i], sec = (clock - (b.at ?? -Infinity)) / 1000;
    this.now[i] = b;
    this.clear(i);
    this.paints.set(i, dyeById(b.looks.dye?.d), b.plain);
    this.boards.set(i, b);
    this.glow.setColorAt(i, b.looks.beam ? C.set(railColorById(b.looks.beam.d).data.helix) : C.setScalar(0));
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
    if (b.who && was?.who !== b.who && sec < SEC.in) this.moves.set(i, { how: 'in', sec: Math.max(0, sec) });
    this.park(i);
  }
  private clear(i: number): void {
    this.things.get(i)?.dispose();
    this.things.delete(i);
  }
  // Puts everything of a spot where its car is.
  private park(i: number): void {
    const b = this.now[i];
    if (!b) return;
    const shape = this.shape(b.car), real = this.things.get(i)?.real, m = this.moves.get(i);
    const u = m ? Math.min(1, m.sec / SEC[m.how]) : 1;
    const [away, size] = !m ? [0, 1] : m.how === 'off' ? [u * u, Math.min(1, (1 - u) * 6)] : [m.how === 'in' ? (1 - u) ** 3 : 0, Math.min(1, u * (m.how === 'in' ? 6 : 1))];
    M.makeTranslation(0, 0, -ROLL * away).scale(V.setScalar(Math.max(0.001, size))).premultiply(this.at[i]);
    this.cars.setGeometryIdAt(i, this.close[i] ? shape.near : shape.far);
    this.cars.setMatrixAt(i, M);
    this.boards.place(i, M, shape.sign, (n) => !real?.has(n));
    this.glow.setMatrixAt(i, G.makeTranslation(0, b.looks.beam ? 0.05 : -5, 0).premultiply(M));
    this.glow.instanceMatrix.needsUpdate = true;
  }
  private roll(dt: number): void {
    for (const [i, m] of this.moves) {
      m.sec += dt;
      const over = m.sec >= SEC[m.how], next = this.after.get(i);
      if (over) this.moves.delete(i);
      if (over && next) {
        this.after.delete(i);
        this.now[i] = null;
        this.moves.set(i, { how: next.who ? 'in' : 'pop', sec: 0 });
        this.show(i, next, Infinity);
      } else this.park(i);
    }
  }

  update(dt: number, renderer: THREE.WebGLRenderer): void {
    this.rest -= dt;
    if (this.moves.size) this.roll(dt);
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      this.near();
    }
    for (const t of this.things.values()) t.update(dt);
    this.boards.update(renderer);
  }
  // Which cars have all their parts, and which booths their things.
  private near(): void {
    const away = SPOTS.map(({ x, z, nose }, i) => {
      const [dx, dy, dz] = [x - this.eye.x, 1.4 - this.eye.y, z - nose * 1.7 - this.eye.z], d = Math.hypot(dx, dy, dz);
      return { i, d, by: d + (dx * this.ahead.x + dy * this.ahead.y + dz * this.ahead.z < d * 0.4 ? BEHIND : 0) };
    }).sort((a, b) => a.by - b.by);
    const most = this.low ? MOST.low : MOST.full;
    for (const { i, d } of away) {
      const close = d < (this.close[i] ? CLOSE.to : CLOSE.from);
      if (close !== this.close[i]) {
        this.close[i] = close;
        this.park(i);
      }
      if (d > NEAR.to && this.things.has(i)) this.empty(i);
    }
    // The next one gets its things. No room: the last one gives way, if it is clearly farther.
    const next = away.slice(0, most).find(({ i, d }) => d < NEAR.from && !this.things.has(i) && !this.moves.has(i) && this.now[i]?.show.length);
    if (next && this.rest <= 0) {
      const last = away.filter(({ i }) => this.things.has(i)).at(-1);
      if (this.things.size >= most && last && last.by > next.by + SLACK) this.empty(last.i);
      if (this.things.size < most) this.fill(next.i);
    }
  }
  private fill(i: number): void {
    const made = new BoothThings(this.now[i]!, this.at[i], () => this.park(i));
    this.things.set(i, made);
    this.group.add(made.group);
    this.rest = REST;
  }
  private empty(i: number): void {
    this.clear(i);
    this.park(i);
  }
  dispose(): void {
    for (const t of this.things.values()) t.dispose();
    this.cars.dispose();
    (this.cars.material as THREE.Material).dispose();
    this.paints.dispose();
    this.boards.dispose();
    this.glow.geometry.dispose();
    (this.glow.material as THREE.Material).dispose();
    this.glow.dispose();
    this.group.removeFromParent();
  }
}
