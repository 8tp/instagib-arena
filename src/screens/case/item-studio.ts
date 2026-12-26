// Pictures of the things themselves (a hat, not a head in a hat), drawn by the
// stage's own renderer into small textures. No second WebGL context, no
// encoding, and the light and film curve are the street's own.
import * as THREE from 'three';
import { wearLook, WornGearCtor, type GearLike, type GearSlot } from '../../economy/gear';
import { CharacterAnimator } from '../../game/character-anim';
import { Character } from '../../game/character/character';
import { attachRailgun, disposeRailgun } from '../../game/character/gun';
import { railgunFinishById } from '../../game/cosmetics';
import type { ItemSlot, Look } from '../../game/items/types';
import { lightOnly } from '../../game/light-only';
import { compiledFor } from '../../game/warm';

const TURN: Record<GearSlot, number> = { hat: Math.PI - 0.42, face: Math.PI - 0.34, back: -0.55 };
const isGear = (s: ItemSlot): s is GearSlot => s === 'hat' || s === 'face' || s === 'back';

const breath = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export class ItemStudio {
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  private readonly holder = new THREE.Group();
  private readonly box = new THREE.Box3();
  gone = false; // the page has been left: nothing more is drawn
  private body: { ch: Character; anim: CharacterAnimator; gear: GearLike } | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    env: THREE.Texture | null,
    private readonly size: number,
    private readonly color: string, // some hats take the player's own
  ) {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.5;
    this.scene.add(new THREE.HemisphereLight(0xffe9d6, 0x3a2a48, 1.2));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.3);
    key.position.set(2.5, 5, 4);
    const rim = new THREE.DirectionalLight(0xd9b8ff, 1.3);
    rim.position.set(-3, 4, -4);
    this.scene.add(key, rim, this.holder);
  }

  static can(slot: ItemSlot | undefined): boolean {
    return slot === 'finish' || (!!slot && isGear(slot) && !!WornGearCtor);
  }

  // Each part in its own task, so a slow machine keeps its frames.
  async draw(slot: ItemSlot, look: Look): Promise<THREE.Texture | null> {
    if (!this.body) {
      this.stand();
      await breath();
    }
    const undo = this.pose(slot, look);
    try {
      await breath();
      const rt = new THREE.WebGLRenderTarget(this.size, this.size, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      await compiledFor(this.renderer, rt, this.scene, this.cam, () => !this.gone);
      await breath();
      if (!this.gone) return this.shoot(rt);
      rt.dispose();
      return null;
    } finally {
      undo();
    }
  }

  private pose(slot: ItemSlot, look: Look): () => void {
    this.box.makeEmpty();
    if (slot === 'finish') {
      const b = this.stand();
      const gun = attachRailgun(b.ch, railgunFinishById(look.d).data);
      gun.setKillstreak(look.s ?? null, look.k ?? null);
      gun.setFestive(!!look.f);
      gun.setCharge(1);
      lightOnly(gun);
      this.holder.rotation.set(0, 0, 0);
      this.holder.add(gun);
      gun.position.set(0, 0, 0);
      gun.rotation.set(0.12, Math.PI / 2 - 0.35, 0);
      this.holder.updateMatrixWorld(true);
      this.box.setFromObject(gun);
      return () => disposeRailgun(gun);
    }
    const b = this.stand();
    this.holder.add(b.ch.root);
    this.holder.rotation.y = TURN[slot as GearSlot];
    wearLook(b.gear, slot as GearSlot, { ...look, e: undefined });
    for (let i = 0; i < 24; i++) b.gear.update(1 / 30);
    this.holder.updateMatrixWorld(true);
    b.ch.root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m !== b.ch.mesh) this.box.expandByObject(m, true);
    });
    return () => {
      wearLook(b.gear, slot as GearSlot, null);
      b.ch.root.removeFromParent();
    };
  }

  private stand(): { ch: Character; anim: CharacterAnimator; gear: GearLike } {
    if (this.body) return this.body;
    const ch = new Character({ colorHex: this.color, castShadow: false });
    const anim = new CharacterAnimator(ch, { driveYaw: false, holdGun: false });
    anim.updateStatic(0);
    ch.mesh.visible = false;
    return (this.body = { ch, anim, gear: new WornGearCtor!(ch, { close: true }) });
  }

  private shoot(rt: THREE.WebGLRenderTarget): THREE.Texture {
    const c = this.box.getCenter(new THREE.Vector3());
    const s = this.box.getSize(new THREE.Vector3());
    const r = Math.max(0.05, s.x, s.y, s.z * 0.8) * 0.54;
    const d = r / Math.tan((this.cam.fov * Math.PI) / 360) + s.z * 0.5;
    this.cam.position.set(c.x, c.y + d * 0.16, c.z + d);
    this.cam.lookAt(c);
    this.cam.updateMatrixWorld();
    const g = this.renderer;
    const before = { rt: g.getRenderTarget(), auto: g.autoClear, alpha: g.getClearAlpha(), color: g.getClearColor(new THREE.Color()) };
    g.setRenderTarget(rt);
    g.setClearColor(0x000000, 0);
    g.autoClear = true;
    g.render(this.scene, this.cam);
    g.setRenderTarget(before.rt);
    g.autoClear = before.auto;
    g.setClearColor(before.color, before.alpha);
    const tex = rt.texture;
    tex.userData.target = rt; // freed with the texture
    return tex;
  }

  dispose(): void {
    this.body?.gear.dispose();
    this.body?.anim.dispose();
    this.body?.ch.dispose();
    this.body = null;
    this.scene.environment = null;
  }
}
