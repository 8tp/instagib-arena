// Items as pictures that stand in the 3D scene: the same rendered picture the
// Locker shows, always turned to the camera. Pictures are made and uploaded
// before anything moves.
import * as THREE from 'three';
import { nameColorById } from '../../game/cosmetics';
import { FILM, filmOf, filmSec } from '../../game/intros/still';
import { getThumbnail } from '../../game/thumbs';
import type { ItemSlot } from '../../game/items/types';
import { itemDef } from '../../game/items/catalog';
import { parseLookKey } from '../../economy/look';
import { ItemStudio } from './item-studio';
import { kitFont } from '../../juice/kit-font';

// What has no 3D picture (a name colour, a title): the words themselves.
function wordPicture(slot: ItemSlot | undefined, id: string, name: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const text = slot === 'nameColor' ? name : (itemDef(id)?.name ?? '');
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let size = 74;
  const font = kitFont();
  do x.font = `700 ${size}px ${font}`;
  while (x.measureText(text).width > 236 && (size -= 4) > 20);
  x.lineJoin = 'round';
  x.lineWidth = 14;
  x.strokeStyle = '#241630';
  x.strokeText(text, 128, 140);
  x.fillStyle = slot === 'nameColor' ? nameColorById(id).color : '#fbf0dc';
  x.fillText(text, 128, 140);
  return c;
}

function free(t: THREE.Texture): void {
  (t.userData.target as THREE.WebGLRenderTarget | undefined)?.dispose();
  t.dispose();
}

export class Pictures {
  private readonly made = new Map<string, THREE.Texture>();
  private readonly wait = new Map<string, Promise<void>>();
  private gone = false;
  private readonly studio: ItemStudio;
  private line: Promise<void> = Promise.resolve();
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly name: string,
    env: THREE.Texture | null,
    low: boolean,
    color: string,
  ) {
    this.studio = new ItemStudio(renderer, env, low ? 160 : 256, color);
  }

  has(key: string): boolean {
    return this.made.has(key);
  }
  get(key: string): THREE.Texture | null {
    return this.made.get(key) ?? null;
  }

  load(key: string): Promise<void> {
    let p = this.wait.get(key);
    if (!p) {
      p = this.make(key).catch(() => undefined);
      this.wait.set(key, p);
    }
    return p;
  }
  loadAll(keys: readonly string[]): Promise<void> {
    return Promise.all([...new Set(keys)].map((k) => this.load(k))).then(() => undefined);
  }

  // The picture of an intro or a Parting Shot begins to move, wherever it is shown.
  async film(key: string): Promise<void> {
    const { d } = parseLookKey(key);
    const url = filmOf(d);
    if (!url) return;
    await this.load(key);
    const img = new Image();
    img.src = url;
    await img.decode();
    const tex = this.made.get(key);
    if (this.gone || !tex) return;
    tex.dispose();
    tex.image = img;
    tex.generateMipmaps = false; // (a small one would mix neighbours)
    tex.minFilter = THREE.LinearFilter;
    tex.repeat.setScalar(1 / FILM.grid);
    tex.userData.film = { from: performance.now(), sec: filmSec(d) };
    turn(tex);
    tex.needsUpdate = true;
    this.renderer.initTexture(tex);
  }

  // Everything asked for so far has arrived (or can't).
  settled(): Promise<void> {
    return Promise.all(this.wait.values()).then(() => undefined);
  }

  private async make(key: string): Promise<void> {
    const look = parseLookKey(key);
    const id = look.d;
    const slot = itemDef(id)?.slot;
    if (slot && ItemStudio.can(slot)) {
      // One at a time, each in its own task: opening the screen never hitches.
      const mine = this.line.then(async () => {
        await new Promise((r) => setTimeout(r, 0));
        if (this.gone) return;
        const t = await this.studio.draw(slot, look);
        if (!t) return;
        if (this.gone) return free(t);
        this.made.set(key, t);
      });
      this.line = mine.catch(() => undefined);
      return mine;
    }
    const url = await getThumbnail(key);
    let tex: THREE.Texture;
    if (url) {
      const img = new Image();
      img.src = url;
      await img.decode();
      tex = new THREE.Texture(img);
      tex.userData.wide = img.naturalWidth / img.naturalHeight;
      tex.needsUpdate = true;
    } else tex = new THREE.CanvasTexture(wordPicture(slot, id, this.name));
    if (this.gone) return tex.dispose();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 2;
    this.renderer.initTexture(tex);
    this.made.set(key, tex);
  }

  dispose(): void {
    this.gone = this.studio.gone = true;
    for (const t of this.made.values()) free(t);
    this.made.clear();
    void this.line.then(() => this.studio.dispose());
  }
}

// The moment of a film that is on now.
function turn(tex: THREE.Texture): void {
  const { grid, stay } = FILM;
  const { from, sec } = tex.userData.film as { from: number; sec: number };
  const t = ((performance.now() - from) / 1000) % (sec + stay);
  const i = Math.min(grid * grid - 1, Math.floor((t / sec) * grid * grid));
  tex.offset.set((i % grid) / grid, 1 - (Math.floor(i / grid) + 1) / grid);
}

const PLANE = new THREE.PlaneGeometry(1, 1);
PLANE.userData.shared = true;

// One item in the air.
export class CardMesh {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  key = '';
  roll = 0;
  size = 0.8;
  wide = 0.8; // of a picture that is wider than high: how high it is, of `size`
  constructor(private readonly scene: THREE.Object3D) {
    this.mesh = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, alphaTest: 0.02, fog: false }));
    this.mesh.material.color.setScalar(1.12); // the picture is already lit; the scene's film curve takes a little off
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show(key: string, tex: THREE.Texture | null): void {
    if (this.key !== key || this.mesh.material.map !== tex) {
      this.key = key;
      const had = !!this.mesh.material.map;
      this.mesh.material.map = tex;
      if (had !== !!tex) this.mesh.material.needsUpdate = true;
    }
    if (tex) {
      // Drawn by the studio: its edges already carry their share of the colour.
      const cut = !!tex.userData.target;
      const m = this.mesh.material;
      m.blending = cut ? THREE.CustomBlending : THREE.NormalBlending;
      m.blendSrc = cut ? THREE.OneFactor : THREE.SrcAlphaFactor;
      m.color.setScalar(cut ? 1 : 1.12);
    }
    this.mesh.visible = !!tex;
  }
  hide(): void {
    this.mesh.visible = false;
  }
  face(cam: THREE.Camera, scale = 1): void {
    this.mesh.quaternion.copy(cam.quaternion);
    if (this.roll) this.mesh.rotateZ(this.roll);
    const map = this.mesh.material.map;
    if (map?.userData.film) turn(map);
    const across = (map?.userData.wide as number | undefined) ?? 1;
    const s = Math.max(0.0001, this.size * scale) * (across > 1 ? this.wide : 1);
    this.mesh.scale.set(s * across, s, s);
  }
  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.material.dispose();
  }
}
