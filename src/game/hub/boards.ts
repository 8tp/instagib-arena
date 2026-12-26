// The signs over the parked cars, the price tags on their tails and, from farther away, pictures of
// what stands in them. All on one large picture, one draw; a spot is painted anew when it changes.
import * as THREE from 'three';
import { instLook } from '../../economy/display';
import { lookKey } from '../../economy/look';
import { GLYPHS } from '../../ui/card/glyphs';
import { nameFace, nameFit, onNameFace } from '../../ui/name-font';
import { TIER_META } from '../items/types';
import { placeOf, type Booth } from './booth';
import { SHOW } from './car-bodies';

const [W, H, BOARD, TAG] = [512, 426, 157, 99]; // px of a spot: the board, three tags below it, three pictures below those
const ACROSS = 4;
const INK = '#241630', CREAM = '#fbf0dc', YELLOW = '#ffc71f', TOMATO = '#ff4d2e';
const PLAIN = "'Sofia Sans Condensed', 'Arial Narrow', sans-serif";
const QUADS = 8; // of a spot: the board from both sides, tags, pictures

const pictures = new Map<string, HTMLImageElement | null>(); // null: on its way, or it never came
function picture(url: string, then: () => void): HTMLImageElement | null {
  const have = pictures.get(url);
  if (have !== undefined) return have;
  pictures.set(url, null);
  const img = new Image();
  img.src = url;
  img.decode().then(() => { pictures.set(url, img); then(); }, () => {});
  return null;
}
const glyph = (id: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="128" height="128" color="${INK}" fill="${INK}" style="--cut:${CREAM}">${GLYPHS[id]}</svg>`)}`;

export class Boards {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly atlas: THREE.DataTexture;
  private readonly cell: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly at: THREE.BufferAttribute;
  private readonly booths: (Booth | null)[];
  private readonly thumbs = new Map<string, string | null>(); // null: asked for
  private readonly dirty = new Set<number>();
  private readonly unwatch: () => void;
  private readonly to = new THREE.Vector2();
  private readonly px: number;
  private ready = false;
  private gone = false;

  constructor(spots: number, low: boolean) {
    this.px = low ? 0.5 : 1;
    this.booths = Array.from({ length: spots }, () => null);
    const down = Math.ceil(spots / ACROSS);
    const [w, h] = [W * this.px, H * this.px];
    [this.canvas.width, this.canvas.height] = [w, h];
    this.cell = new THREE.CanvasTexture(this.canvas);
    this.atlas = new THREE.DataTexture(null, ACROSS * w, down * h);
    for (const t of [this.cell, this.atlas]) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; }
    this.cell.generateMipmaps = false;
    this.cell.minFilter = THREE.LinearFilter;
    this.atlas.source.dataReady = false; // room for it, nothing in it yet
    this.atlas.needsUpdate = true;
    this.atlas.generateMipmaps = true;
    this.atlas.minFilter = THREE.LinearMipmapLinearFilter;
    this.atlas.magFilter = THREE.LinearFilter;
    this.atlas.anisotropy = low ? 2 : 8;
    const uv: number[] = [];
    const [all, tall] = [ACROSS * W, down * H];
    for (let i = 0; i < spots; i++) {
      const [x, y] = [(i % ACROSS) * W, Math.floor(i / ACROSS) * H];
      const cell = (u0: number, v0: number, u1: number, v1: number) => {
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) uv.push((x + (a ? u1 - 1 : u0 + 1)) / all, (y + (b ? v0 + 1 : v1 - 1)) / tall);
      };
      cell(0, 0, W, BOARD);
      cell(0, 0, W, BOARD);
      for (const [v0, v1] of [[BOARD, BOARD + TAG], [BOARD + TAG, H]]) for (let k = 0; k < 3; k++) cell((k * W) / 3, v0, ((k + 1) * W) / 3, v1);
    }
    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(spots * QUADS * 18), 3);
    g.setAttribute('position', this.at);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.atlas, alphaTest: 0.35, color: new THREE.Color().setScalar(0.86) }));
    this.mesh.name = 'plaza:boards';
    this.mesh.frustumCulled = false;
    this.unwatch = onNameFace(() => this.again());
    void document.fonts?.load(`800 100px ${PLAIN}`).then(() => this.again(), () => {});
  }
  private again(): void {
    for (const [i, b] of this.booths.entries()) if (b) this.dirty.add(i);
  }

  set(i: number, booth: Booth): void {
    this.booths[i] = booth;
    this.dirty.add(i);
  }
  // `at`: where the car is; `sign`: z of the board on it; `flat`: which of the three places show a picture.
  place(i: number, at: THREE.Matrix4, sign: number, flat: (place: number) => boolean): void {
    const booth = this.booths[i], { tag, x, z, sign: s } = SHOW, p = new THREE.Vector3();
    let n = i * QUADS * 6;
    const quad = (on: boolean, cx: number, cy: number, w: number, h: number, q: number, k = 1) => {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        p.set(cx + (k * a * w) / 2, cy + (b * h) / 2, q).applyMatrix4(at);
        this.at.setXYZ(n++, on ? p.x : 0, on ? p.y : 0, on ? p.z : 0);
      }
    };
    const has = new Set((booth?.show ?? []).map((_, j, all) => placeOf(j, all.length)));
    quad(!!booth, 0, s.y, s.w, s.h, sign + 0.045);
    quad(!!booth, 0, s.y, s.w, s.h, sign - 0.045, -1);
    for (let k = 0; k < 3; k++) quad(has.has(k), x[k], tag.y, tag.w, tag.h, tag.z);
    for (let k = 0; k < 3; k++) quad(has.has(k) && flat(k), x[k], SHOW.y + 0.48, 0.84, 0.84, z);
    this.at.needsUpdate = true;
  }
  // One spot a frame: the picture of it goes to the graphics card alone.
  update(renderer: THREE.WebGLRenderer): void {
    const [i] = this.dirty;
    if (i === undefined) return;
    this.dirty.delete(i);
    const booth = this.booths[i];
    const g = this.canvas.getContext('2d');
    if (!g || !booth) return;
    if (!this.ready) { renderer.initTexture(this.atlas); this.ready = true; }
    this.paint(g, booth, () => { if (!this.gone && this.booths[i] === booth) this.dirty.add(i); });
    this.cell.needsUpdate = true;
    this.to.set((i % ACROSS) * W * this.px, Math.floor(i / ACROSS) * H * this.px);
    renderer.copyTextureToTexture(this.cell, this.atlas, null, this.to);
  }

  private paint(g: CanvasRenderingContext2D, { name, looks, sale, show }: Booth, again: () => void): void {
    g.setTransform(this.px, 0, 0, this.px, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = CREAM;
    g.fillRect(0, 0, W, BOARD);
    g.fillStyle = TOMATO;
    g.fillRect(0, 0, W, 8);
    g.fillRect(0, BOARD - 8, W, 8);
    // emblem at one end, how many at the other, the name between
    const emblem = looks.emblem?.d.replace('emblem.', '') ?? '';
    const has = emblem in GLYPHS;
    const [left, right] = [has ? 126 : 22, sale ? W - 107 : W - 22];
    const art = has && picture(glyph(emblem), again);
    if (art) g.drawImage(art, 20, 30, 97, 97);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    if (sale) {
      g.fillStyle = YELLOW;
      g.beginPath();
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, r = i % 2 ? 37 : 45; g.lineTo(W - 59 + Math.cos(a) * r, BOARD / 2 + Math.sin(a) * r); }
      g.fill();
      g.fillStyle = INK;
      g.font = `800 ${sale > 99 ? 42 : sale > 9 ? 54 : 64}px ${PLAIN}`;
      g.fillText(String(sale), W - 59, BOARD / 2 + 4);
    }
    const face = nameFace(looks.nameFont?.d);
    let size = 95 * (face ? nameFit(face, name, 800, PLAIN) : 1);
    const set = () => (g.font = `${face ? 400 : 800} ${size}px ${face ? `"${face.family}", ` : ''}${PLAIN}`);
    set();
    size *= Math.min(1, (right - left) / g.measureText(name).width);
    set();
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    const m = g.measureText(name);
    g.fillText(name, (left + right) / 2, BOARD / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    for (const [i, t] of show.entries()) {
      const x = (placeOf(i, show.length) * W) / 3;
      this.tag(g, x, t.price, TIER_META[t.tier].color, again);
      const url = this.thumb(lookKey(instLook(t.item)), again), img = url && picture(url, again);
      if (img) g.drawImage(img, x + 1, BOARD + TAG, W / 3 - 2, H - BOARD - TAG);
    }
  }
  private thumb(key: string, again: () => void): string | null {
    const have = this.thumbs.get(key);
    if (have !== undefined) return have;
    this.thumbs.set(key, null);
    void import('../thumbs').then((m) => m.getThumbnail(key)).then((url) => { if (url) { this.thumbs.set(key, url); again(); } }, () => {});
    return null;
  }
  // A tag of card, its lower edge in the color of how rare the thing is.
  private tag(g: CanvasRenderingContext2D, x: number, price: number, color: string, again: () => void): void {
    const [w, h] = [W / 3, TAG], p = 3, c = 17;
    g.save();
    g.translate(x, BOARD);
    g.beginPath();
    for (const [a, b] of [[p + c, p], [w - p - c, p], [w - p, p + c], [w - p, h - p], [p, h - p], [p, p + c]]) g.lineTo(a, b);
    g.closePath();
    g.clip();
    g.fillStyle = CREAM;
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.fillRect(0, h - 21, w, 21);
    const text = price.toLocaleString('en-US'), coin = 37;
    g.font = `800 64px ${PLAIN}`;
    g.font = `800 ${64 * Math.min(1, (w - 2 * p - 15 - coin) / g.measureText(text).width)}px ${PLAIN}`;
    const at = (w - g.measureText(text).width - coin - 4) / 2;
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, at + coin + 4, 41);
    const img = picture('/ui/coin.svg', again);
    if (img) g.drawImage(img, at, 39 - coin / 2, coin, coin);
    g.restore();
  }
  dispose(): void {
    this.gone = true;
    this.unwatch();
    this.cell.dispose();
    this.atlas.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
