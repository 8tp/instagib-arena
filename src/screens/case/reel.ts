// The reel: a ring of cards that turns around somebody, in the scene and in its light.
// Each card is a board in the color of the case with the picture of a thing on it, and at
// its foot a strip in the color of that thing's tier. The card in front is the one at the
// mark. Where the ring stands comes from spin.ts; this only shows it. One for a case opened
// alone, one round each of the two in a battle.
//
// The card that was won is one of them: until it has stopped, nothing marks it out.
//
// One mesh for all of them. What moves fast is smeared along the ring over the way it
// goes in one picture, in the shader (the shutter of a camera, not copies of the card).
import * as THREE from 'three';
import { itemDef } from '../../game/items/catalog';
import { parseLookKey } from '../../economy/look';
import { TIER_META, type Tier } from '../../game/items/types';
import { ease, clamp01, Spring } from '../../juice/spring';
import { giveWay } from './deck';

export type ReelCard = { key: string; tier: Tier; tex: THREE.Texture | null };
export type ReelOptions = {
  at: THREE.Vector3; // the middle of the ring
  sheet: Sheet; // where its pictures are
  radius?: number;
  count?: number; // cards on it
  low?: boolean;
};

const SIDE = 0.87; // of a card, as part of its place on the ring
const ROUND = 0.12;
const THICK = 0.06; // of a card
const SHUTTER = 0.9; // of a picture's time: nearly all of it, so that nothing flickers
const FACE = 0.86; // the picture, of the card …
const RISE = 0.045; // … and so far over its middle: the strip is under it
// How much closer some pictures are taken: a gun is long and lies in the middle of its own.
const ZOOM: Partial<Record<string, number>> = { finish: 1.65 };
const zoomOf = ({ key, tex }: ReelCard): number => (tex?.userData.target ? (ZOOM[itemDef(parseLookKey(key).d)?.slot ?? ''] ?? 1) : 1);
const LIFT = 0.066; // of the radius: so far the card at the mark comes out of the ring

// A card: front, back and edge, in columns, so that it can follow the ring. 1 × 1.
function cardGeometry(): THREE.BufferGeometry {
  const cols: [number, number][] = [];
  const ROUNDS = 5;
  for (let i = 0; i <= ROUNDS; i++) {
    const a = (i / ROUNDS) * (Math.PI / 2);
    cols.push([-0.5 + ROUND * (1 - Math.cos(a)), 0.5 - ROUND * (1 - Math.sin(a))]);
  }
  for (let i = 1; i < 9; i++) cols.push([-0.5 + ROUND + (i / 9) * (1 - 2 * ROUND), 0.5]);
  for (let i = ROUNDS; i >= 0; i--) cols.push([-cols[i][0], cols[i][1]]);
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], p: number) => {
    for (const v of [a, b, c, a, c, d]) {
      pos.push(...v);
      nor.push(...n);
      part.push(p);
    }
  };
  const z = 0.5; // times THICK × its size
  for (let i = 0; i + 1 < cols.length; i++) {
    const [x0, h0] = cols[i];
    const [x1, h1] = cols[i + 1];
    quad([x0, -h0, z], [x1, -h1, z], [x1, h1, z], [x0, h0, z], [0, 0, 1], 0);
    quad([x1, -h1, -z], [x0, -h0, -z], [x0, h0, -z], [x1, h1, -z], [0, 0, -1], 2);
    const l = Math.hypot(x1 - x0, h1 - h0) || 1;
    const n = [(h0 - h1) / l, (x1 - x0) / l, 0];
    quad([x0, h0, z], [x1, h1, z], [x1, h1, -z], [x0, h0, -z], n, 1);
    quad([x1, -h1, z], [x0, -h0, z], [x0, -h0, -z], [x1, -h1, -z], [n[0], -n[1], 0], 1);
  }
  for (const s of [-1, 1]) {
    const x = 0.5 * s;
    const h = cols[0][1];
    quad([x, -h, z * s], [x, -h, -z * s], [x, h, -z * s], [x, h, z * s], [s, 0, 0], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

const f = (x: number) => x.toFixed(5);

// The pictures on one sheet, so that all cards are one mesh. They go on it before anything
// turns, any of them at any time.
type Stamp = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
export class Sheet {
  readonly target: THREE.WebGLRenderTarget;
  private readonly desk = new THREE.Scene();
  private readonly eye: THREE.OrthographicCamera;
  private readonly stamps: Stamp[] = [];
  private readonly wipes: Stamp[] = [];
  private blank = true;

  // `grid`: pictures across and down; `px`: of one.
  constructor(private readonly renderer: THREE.WebGLRenderer, readonly grid: number, px: number, low = false) {
    this.eye = new THREE.OrthographicCamera(0, grid, grid, 0, -1, 1);
    this.target = new THREE.WebGLRenderTarget(px * grid, px * grid, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: low ? 1 : 4 });
  }
  place(cell: number): [number, number] {
    return [cell % this.grid, Math.floor(cell / this.grid)];
  }
  private stamp(order: number, opacity: number): Stamp {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity, blending: THREE.NoBlending, premultipliedAlpha: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = order;
    this.desk.add(m);
    return m;
  }
  put(cards: readonly (readonly [cell: number, card: ReelCard])[]): void {
    while (this.stamps.length < cards.length) {
      this.wipes.push(this.stamp(0, 0));
      this.stamps.push(this.stamp(1, 1));
    }
    this.stamps.forEach((m, i) => {
      const [cell, card] = cards[i] ?? [];
      const tex = card?.tex ?? null;
      this.wipes[i].visible = card !== undefined;
      m.visible = !!tex;
      if (!card) return;
      const [x, y] = this.place(cell!);
      this.wipes[i].position.set(x + 0.5, y + 0.5, 0);
      if (!tex) return;
      const wide = (tex.userData.wide as number | undefined) ?? 1;
      m.position.set(x + 0.5, y + 0.5, 0);
      m.scale.set(0.96 * Math.min(1, wide), 0.96 / Math.max(1, wide), 1);
      const uv = m.geometry.attributes.uv;
      const half = 0.5 / zoomOf(card);
      for (let n = 0; n < 4; n++) uv.setXY(n, 0.5 + (n % 2 ? half : -half), 0.5 + (n < 2 ? half : -half));
      uv.needsUpdate = true;
      if (!m.material.map) m.material.needsUpdate = true;
      m.material.map = tex;
      const cut = !!tex.userData.target; // its colors carry their share already
      if (m.material.premultipliedAlpha === cut) m.material.needsUpdate = true;
      m.material.premultipliedAlpha = !cut;
      m.material.color.setScalar(cut ? 1 : 1.12);
    });
    const g = this.renderer;
    const before = { rt: g.getRenderTarget(), auto: g.autoClear, alpha: g.getClearAlpha(), color: g.getClearColor(new THREE.Color()) };
    g.setRenderTarget(this.target);
    g.setClearColor(0x000000, 0);
    g.autoClear = this.blank;
    this.blank = false;
    g.render(this.desk, this.eye);
    g.setRenderTarget(before.rt);
    g.autoClear = before.auto;
    g.setClearColor(before.color, before.alpha);
  }
  dispose(): void {
    this.target.dispose();
    for (const m of [...this.stamps, ...this.wipes]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
// How high a picture is on the card at the mark, one that is 1 wide.
const onCard = (card: ReelCard): number => {
  const wide = (card.tex?.userData.wide as number | undefined) ?? 1;
  return (1.1 * FACE * 0.96 * zoomOf(card)) / Math.max(1, wide);
};

type Loose = { v: THREE.Vector3; spin: THREE.Vector3 };
type Slot = { pos: THREE.Vector3; turn: THREE.Euler; size: number; index: number; cell: number; deep: number; shade: number; tint: number; strip: THREE.Color; loose: Loose | null };
// A card that is somebody's: `at` places from where it lands, its picture at `cell` of the
// sheet. `card`: null while it is still on its way.
export type Win = { at: number; card: ReelCard | null; cell: number };
type Won = Win & { slot: number; bare: number; tint: Spring; color: THREE.Color }; // bare: s since the thing has left it

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const C = new THREE.Color();
const HSL = { h: 0, s: 0, l: 0 };
const TIER_COLOR = Object.fromEntries(Object.entries(TIER_META).map(([t, m]) => [t, new THREE.Color(m.color)])) as Record<Tier, THREE.Color>;

export class Reel {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly at: THREE.Vector3;
  yaw = 0; // which way the mark is: 0 = towards +z
  readonly count: number;
  private readonly step: number; // rad from one card to the next
  private readonly wide = { value: 1 }; // m, a card …
  private readonly bend = { value: 1 }; // … and 1 / the radius
  private readonly blur = { value: 0 };
  private readonly frame = { value: new THREE.Color() };
  private readonly sheet: Sheet;
  private readonly slots: Slot[] = [];
  private readonly order: number[] = [];
  private readonly cell: THREE.InstancedBufferAttribute;
  private readonly tone: THREE.InstancedBufferAttribute; // the board's color, and how lit it is
  private readonly strip: THREE.InstancedBufferAttribute; // the tier of what is on it
  private readonly board = new THREE.Color();
  private deck: readonly ReelCard[] = [];
  private wins: Won[] = [];
  private from = 0; // the place in the deck of card 0
  private readonly gives = new Map<number, number>(); // the ones beside it that give way: which card shows which
  private land = 0;
  private free = -1; // s since the others were blown away

  constructor(private readonly scene: THREE.Object3D, o: ReelOptions) {
    this.at = o.at.clone();
    this.sheet = o.sheet;
    this.count = o.count ?? 16;
    this.step = (Math.PI * 2) / this.count;
    this.resize(o.radius ?? 2.42);
    this.paint('#5d3f74');
    const g = cardGeometry();
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(this.count * 3), 3);
    this.tone = new THREE.InstancedBufferAttribute(new Float32Array(this.count * 4), 4);
    this.strip = new THREE.InstancedBufferAttribute(new Float32Array(this.count * 3), 3);
    for (const [name, a] of [['cell', this.cell], ['tone', this.tone], ['strip', this.strip]] as const) g.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(g, this.material(o.low ? 7 : 12), this.count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    for (let i = 0; i < this.count; i++) {
      this.slots.push({ pos: new THREE.Vector3(), turn: new THREE.Euler(0, 0, 0, 'YXZ'), size: 1, index: i, cell: 0, deep: 0, shade: 1, tint: 0, strip: new THREE.Color(), loose: null });
      this.order.push(i);
    }
    scene.add(this.mesh);
  }

  get radius(): number {
    return 1 / this.bend.value;
  }
  get size(): number { // m, of a card
    return this.wide.value;
  }
  resize(radius: number): void {
    this.bend.value = 1 / radius;
    this.wide.value = radius * this.step * SIDE;
  }

  private material(taps: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8, transparent: true, depthWrite: true, fog: false });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { sheet: { value: this.sheet.target.texture }, grid: { value: this.sheet.grid }, blur: this.blur, wide: this.wide, bend: this.bend, frame: this.frame });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float part; attribute vec3 cell; attribute vec4 tone; attribute vec3 strip; uniform float blur; uniform float bend; uniform float wide;
          varying vec2 vAt; varying float vPart; varying vec3 vCell; varying vec4 vTone; varying vec3 vStrip;`)
        .replace('#include <beginnormal_vertex>', `
          float along = position.x * (wide + blur);
          float turned = along * bend;
          vec3 objectNormal = vec3(normal.x * cos(turned) + normal.z * sin(turned), normal.y, normal.z * cos(turned) - normal.x * sin(turned));`)
        .replace('#include <begin_vertex>', `
          float round = 1.0 / bend + position.z * ${f(THICK)} * wide;
          vec3 transformed = vec3(sin(turned) * round, position.y * wide, cos(turned) * round - 1.0 / bend);
          vAt = vec2(along / wide, position.y); vPart = part; vCell = cell; vTone = tone; vStrip = strip;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D sheet; uniform float grid; uniform float blur; uniform float wide; uniform vec3 frame;
          varying vec2 vAt; varying float vPart; varying vec3 vCell; varying vec4 vTone; varying vec3 vStrip;`)
        .replace('#include <map_fragment>', `
          float lit = vTone.w;
          vec2 cellAt = vAt / ${f(FACE)} + 0.5;
          vec2 gx = dFdx(cellAt) / grid, gy = dFdy(cellAt) / grid;
          vec4 pic = vec4(0.0); float cover = 0.0, rim = 0.0, line = 0.0;
          float smear = blur / wide;
          bool still = smear < 0.01;
          // Each pixel looks at moments of its own, or the smear falls into stripes.
          float when = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          // (Written out and not a loop: on Apple's graphics chips a loop kept only the first look
          // at the sheet, and the things were a twelfth of themselves.)
          ${Array.from({ length: taps }, (_, i) => `{
            float x = still ? vAt.x : vAt.x + ((${i}.0 + when) / ${taps}.0 - 0.5) * smear;
            vec2 q = abs(vec2(x, vAt.y)) - 0.5 + ${f(ROUND)};
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${f(ROUND)};
            float in1 = still ? 1.0 : 1.0 - smoothstep(-0.004, 0.004, d);
            cover += in1;
            rim += in1 * smoothstep(-0.034, -0.026, d);
            line += in1 * (1.0 - smoothstep(0.0, 0.012, abs(abs(vAt.y) - 0.165)));
            vec2 c = vec2(x, vAt.y - ${f(RISE)}) / ${f(FACE)} + 0.5;
            if (vPart < 0.5 && c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0) pic += in1 * textureGrad(sheet, (vCell.xy + c) / grid, gx, gy);
          }`).join('')}
          if (cover < 0.01) discard;
          pic *= vCell.z / cover; rim /= cover; line /= cover;
          // At full speed the ring is one band: the gaps between the cards would flicker past.
          float share = still ? 1.0 : min(1.0, cover / ${taps}.0 * (1.0 + 3.0 * smoothstep(0.08, 0.4, smear)));
          vec3 wood = vTone.rgb;
          float foot = 0.0;
          if (vPart > 0.5 && vPart < 1.5) { wood = frame; share = 1.0 - smoothstep(0.02, 0.2, smear); pic = vec4(0.0); }
          else if (vPart > 1.5) wood = mix(frame * (0.8 - 0.3 * line), frame, rim);
          else {
            wood *= mix(1.07, 0.86, smoothstep(0.1, 0.62, length(vec2(vAt.x * (1.0 - smoothstep(0.05, 0.4, smear)), vAt.y - ${f(RISE)}))));
            wood = mix(wood, frame, rim);
            foot = (1.0 - rim) * (1.0 - smoothstep(-0.392, -0.384, vAt.y));
          }
          float bare = (1.0 - pic.a) * (1.0 - foot) * lit;
          diffuseColor.rgb = wood * bare * 0.55;
          diffuseColor.a = share;`)
        // The pictures and the strips have their own light, and so has some of the board:
        // on a dark street, too, one sees what is on them.
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += pic.rgb * lit + vStrip * foot * lit + wood * bare * 0.5;`)
        .replace('#include <opaque_fragment>', `outgoingLight -= totalSpecular;
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `reel ${taps}`;
    return m;
  }

  // What is on the cards: the deck, whose pictures are on the sheet in the same order, from
  // its place `from` on; and what was won.
  hand(deck: readonly ReelCard[], wins: readonly Win[], from = 0): void {
    [this.deck, this.from] = [deck, from];
    this.wins = wins.map((w) => ({ ...w, slot: -1, bare: -1, tint: new Spring(0, 3.2, 0.9), color: new THREE.Color() }));
    this.giveWays();
  }
  // It has arrived.
  tell(at: number, card: ReelCard): void {
    for (const w of this.wins) if (w.at === at) w.card = card;
    this.giveWays();
  }
  private placeOf(i: number): number {
    const n = this.deck.length;
    return (((i + this.from) % n) + n) % n;
  }
  private giveWays(): void {
    this.gives.clear();
    for (const { at, card } of this.wins) if (card) for (const s of [-1, 1]) {
      const i = this.land + at + s;
      this.gives.set(i, giveWay(this.deck, card.key, this.gives.get(i) ?? this.placeOf(i), this.placeOf(i + s)));
    }
  }

  // `land`: the card of the spin that is the one that was won.
  begin(land: number): void {
    this.land = land;
    for (const w of this.wins) w.slot = -1;
    this.giveWays();
    this.free = -1;
    for (const s of this.slots) s.loose = null;
    this.mesh.visible = true;
  }
  hide(): void {
    this.mesh.visible = false;
  }
  // The boards have the color of the case, light and calm: whatever is on them can be read
  // while it goes past. Their frame is a darker one of the same.
  paint(body: string): void {
    C.set(body).getHSL(HSL);
    this.board.setHSL(HSL.h, Math.min(0.3, HSL.s * 0.8), 0.46);
    this.frame.value.setHSL(HSL.h, Math.min(0.42, HSL.s), 0.29);
  }
  // How large a CardMesh has to be to show the same picture as large as on the card at the
  // mark. (It draws one that is wider than high only `wide` as high.)
  pictureSize(card: ReelCard, wide = 0.8): number {
    return (this.size * onCard(card)) / (((card.tex?.userData.wide as number | undefined) ?? 1) > 1 ? wide : 1);
  }

  // … and how high it is there.
  pictureHeight(tex: THREE.Texture | null): number {
    return this.size * onCard({ key: '', tier: 'common', tex });
  }

  private ahead(far: number, out: THREE.Vector3, turned = 0): THREE.Vector3 {
    return out.set(Math.sin(this.yaw + turned) * far, 0, Math.cos(this.yaw + turned) * far).add(this.at);
  }
  // The front of the card at the mark, or `at` places from it, where its picture is.
  mark(out = new THREE.Vector3(), at = 0): THREE.Vector3 {
    this.ahead(this.radius * (at ? 1 : 1 + LIFT) + THICK * this.size, out, at * this.step).y += RISE * 1.1 * this.size;
    return out;
  }
  // The middle of the card that is nearest to the mark: what one looks at.
  nearest(out = new THREE.Vector3()): THREE.Vector3 {
    let best = this.slots[0];
    for (const s of this.slots) if (s.deep > best.deep) best = s;
    return out.copy(best.pos);
  }

  // `t`: s since it began; `p`: where it stands now, in cards; `went`: what it went since the
  // last picture; `from`: where the cards come from; `focus`: how much the others step back
  // for the one at the mark.
  turn(t: number, dt: number, p: number, went: number, from: THREE.Vector3, focus: number): void {
    const { count, step, radius } = this;
    this.blur.value = Math.min(count * 0.15, Math.abs(went) * SHUTTER) * radius * step;
    const calm = 1 / (1 + (dt > 0 ? Math.abs(went) / dt : 0) / 2.5);
    this.slots.forEach((s, j) => {
      const i = j + count * Math.round((p - j) / count);
      const a = (i - p) * step;
      const near = Math.exp(-(((i - p) / 0.62) ** 2));
      const r = radius * (1 + LIFT * near * calm);
      const k = ease.out3(clamp01((t - 0.13 * (0.5 - Math.sin(a) * 0.5)) / 0.5));
      s.index = i;
      this.show(s, i);
      s.deep = Math.cos(a) * r;
      s.pos.set(Math.sin(a + this.yaw) * r, Math.sin(k * Math.PI) * 0.35, Math.cos(a + this.yaw) * r).add(this.at);
      s.pos.lerpVectors(from, s.pos, k);
      s.turn.set((1 - k) * 2.4, a + this.yaw, (1 - k) * -3.4);
      s.size = (0.25 + 0.75 * k) * (1 + 0.1 * near * calm);
      s.shade = 1 - focus * 0.5 * (1 - near);
      s.tint = 0;
    });
    this.write();
  }
  // Card `i` of the spin: its picture and its strip.
  private show(s: Slot, i: number): void {
    const won = this.wins.find((w) => this.land + w.at === i);
    if (won && !won.card) {
      s.cell = -1;
      s.strip.copy(this.board);
      return;
    }
    const at = this.gives.get(i) ?? this.placeOf(i);
    s.cell = won ? won.cell : at;
    s.strip.copy(TIER_COLOR[won?.card ? won.card.tier : this.deck[at].tier]);
  }

  // It has landed: everything but what was won is blown away.
  blow(p: number, power = 1): void {
    this.free = 0;
    for (const w of this.wins) w.slot = this.slots.findIndex((s) => s.index === this.land + w.at);
    this.slots.forEach((s, j) => {
      if (this.wins.some((w) => w.slot === j)) return;
      const a = (s.index - p) * this.step + this.yaw;
      const near = Math.cos(a - this.yaw); // away to the sides, and not at whoever looks on
      const out = (2.6 + Math.random() * 2.2) * power;
      s.loose = {
        v: new THREE.Vector3(Math.sin(a) * out * 1.5, (1.2 + Math.random() * 2.6) * power, Math.cos(a) * out * 1.5).addScaledVector(V.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), -near * out * 0.8),
        spin: new THREE.Vector3((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 11),
      };
    });
  }
  // What was won comes out of its card, which takes on the color of the tier and is gone.
  release(at = 0): void {
    for (const w of this.wins) {
      if (w.at !== at || !w.card) continue;
      w.bare = 0;
      w.color.copy(TIER_COLOR[w.card.tier]);
      w.tint.to = 1;
    }
  }
  // From the landing on. `world`: dt of what flies.
  after(dt: number, world: number): void {
    if (this.free < 0) return;
    this.free += world;
    this.blur.value = 0;
    this.slots.forEach((s, j) => {
      const won = this.wins.find((w) => w.slot === j);
      if (won) {
        won.tint.step(dt);
        if (won.bare >= 0) won.bare += dt;
        // To its place, whatever is left of its way.
        const k = 1 - Math.exp(-14 * dt);
        const turned = won.at * this.step;
        s.pos.lerp(this.ahead(this.radius * (won.at ? 1 : 1 + LIFT), W, turned), k);
        s.turn.y += (this.yaw + turned - s.turn.y) * k;
        s.deep = this.radius * Math.cos(turned);
        s.shade += (1 - s.shade) * k;
        s.tint = won.tint.x;
        s.size = (won.at ? 1 : 1.1) * (1 + 0.16 * Math.exp(-9 * this.free) * Math.sin(this.free * 26)) * (1 - ease.in(clamp01((won.bare - 0.26) / 0.26)));
        return;
      }
      if (!s.loose) return;
      s.loose.v.y -= 9 * world;
      s.pos.addScaledVector(s.loose.v, world);
      s.deep = (s.pos.x - this.at.x) * Math.sin(this.yaw) + (s.pos.z - this.at.z) * Math.cos(this.yaw);
      s.turn.x += s.loose.spin.x * world;
      s.turn.y += s.loose.spin.y * world;
      s.turn.z += s.loose.spin.z * world;
      s.size = 1 - ease.in(clamp01((this.free - 0.35) / 0.45));
    });
    this.write();
  }

  private write(): void {
    // From the back to the front: they are drawn over each other.
    this.order.sort((a, b) => this.slots[a].deep - this.slots[b].deep);
    this.order.forEach((j, n) => {
      const s = this.slots[j];
      M.compose(s.pos, Q.setFromEuler(s.turn), V.setScalar(Math.max(0.0001, s.size)));
      this.mesh.setMatrixAt(n, M);
      const won = this.wins.find((w) => w.slot === j);
      const [x, y] = this.sheet.place(Math.max(0, s.cell));
      this.cell.setXYZ(n, x, y, s.cell < 0 || (won && won.bare >= 0) ? 0 : 1);
      C.copy(this.board);
      if (won) C.lerp(won.color, s.tint);
      this.tone.setXYZW(n, C.r, C.g, C.b, s.shade);
      this.strip.setXYZ(n, s.strip.r, s.strip.g, s.strip.b);
    });
    this.mesh.instanceMatrix.needsUpdate = this.cell.needsUpdate = this.tone.needsUpdate = this.strip.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

// The pointer: the sight of a rail, from the gun to the mark and up over the card there.
export class Sight {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pos = new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3);
  private readonly on = new Spring(0, 3, 0.95);
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Object3D) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 1;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 64, 0);
    for (const [k, a] of [[0, 0], [0.32, 0.1], [0.43, 0.35], [0.47, 1], [0.53, 1], [0.57, 0.35], [0.68, 0.1], [1, 0]]) g.addColorStop(k, `rgba(255,255,255,${a})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1], 2));
    geo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show(color: THREE.ColorRepresentation): void {
    this.color.set(color);
    this.on.to = 1;
  }
  hide(now = false): void {
    this.on.to = 0;
    if (!now) return;
    this.on.snap(0);
    this.mesh.visible = false;
  }
  // From `from` to the foot of the card at `mark`, then up over a card `size` high.
  update(dt: number, from: THREE.Vector3, mark: THREE.Vector3, size: number, cam: THREE.Camera): void {
    const k = this.on.step(dt);
    this.mesh.visible = k > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.material.color.copy(this.color).multiplyScalar(1.1 * k);
    const foot = W.copy(mark).setY(mark.y - size * 0.6);
    this.strip(0, from, foot, 0.045, cam);
    this.strip(4, foot, V.copy(mark).setY(mark.y + size * (0.6 * 2 * clamp01(k) - 0.6)), 0.034, cam);
    this.pos.needsUpdate = true;
  }
  private readonly side = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private strip(n: number, a: THREE.Vector3, b: THREE.Vector3, w: number, cam: THREE.Camera): void {
    this.eye.copy(cam.position).sub(a);
    this.side.copy(b).sub(a).cross(this.eye).normalize().multiplyScalar(w);
    [a, a, b, b].forEach((p, i) => {
      const s = i % 2 ? 1 : -1;
      this.pos.setXYZ(n + i, p.x + this.side.x * s, p.y + this.side.y * s, p.z + this.side.z * s);
    });
  }
  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
