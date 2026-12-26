// The name over players and bots, in one place: size, place, when it gives way.
// How it is drawn: src/screens/match/name-tag.ts.
import * as THREE from 'three';
import { drawNameTag, TAG_FONT, TAG_HEIGHT, TAG_LETTER, TAG_TIP, TEAM_WORDS } from '../screens/match/name-tag';
import { nameFace, nameFit, onNameFace } from '../ui/name-font';
import { nameFontById } from './card-parts';
import { botShortName } from './bot-name';
import { OUTLINE_PEAK, toneMapInput } from './character/outline';
import { BOT_HEIGHT } from './constants';

const PX = 0.22 / TAG_LETTER; // metres: letters of 22 cm
// Close by it stops growing: letters 19 px high in a window 810 px high. So it
// never covers what stands in front of you.
const MOST = (19 / 810) * (TAG_HEIGHT / TAG_LETTER);
const ABOVE = 0.24; // the pointer's tip, over the head

// The picture is drawn in colors that come out right behind the camera's curve
// (at EXPOSURE), as parts of the brightest one that doesn't glow.
const EXPOSURE = 1.15;
const EDGE = { soft: 0.5, firm: 1, wide: 7 };
const solved = new THREE.Color();
const ink = (color: string): string => `#${toneMapInput(solved.set(color), EXPOSURE, solved).multiplyScalar(1 / OUTLINE_PEAK).getHexString()}`;

// Read nearly a step sharper than the graphics card would: small letters.
const sharp = (s: { fragmentShader: string }): void => {
  s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D( map, vMapUv, -0.8 );');
};

export type NameLook = {
  name: string;
  color?: string; // the name's own; none: cream
  font?: string; // name font id
  pointer: string; // the robot's color
  // A team match: the color of their team, and whether that is yours. It takes
  // the place of the name's own color and of the pointer's.
  side?: NameSide | null;
  pad?: boolean; // aims with a controller
};
export type NameSide = { team: 0 | 1; ours: boolean };

export class NameTag {
  readonly sprite: THREE.Sprite;
  private look: NameLook;
  private k = 1;
  private gone = false;
  private asked = ''; // the name whose letters were sent for
  private unwatch: (() => void) | null = null;

  constructor(look: NameLook) {
    this.look = look;
    // Depth-tested, so walls hide it.
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: true, depthWrite: false, transparent: true, fog: false }));
    this.sprite.material.onBeforeCompile = sharp;
    this.sprite.center.set(0.5, TAG_TIP / TAG_HEIGHT);
    this.sprite.position.y = BOT_HEIGHT + ABOVE;
    this.sprite.onBeforeRender = (renderer, _s, camera) => {
      this.sprite.material.color.setScalar((OUTLINE_PEAK * EXPOSURE) / Math.max(0.05, renderer.toneMappingExposure));
      const { x, y } = this.sprite.scale;
      const f = Math.min(1, (MOST * viewHeight(this.sprite, camera)) / y);
      const e = this.sprite.matrixWorld.elements;
      // Only their lengths count for a sprite: width and height.
      e[0] = x * f;
      e[5] = y * f;
      e[1] = e[2] = e[4] = e[6] = 0;
    };
    this.draw();
  }

  set(change: Partial<NameLook>): void {
    const was = this.look;
    const now = { ...was, ...change };
    if (was.name === now.name && was.color === now.color && was.font === now.font && was.pointer === now.pointer && was.pad === now.pad && was.side?.team === now.side?.team && was.side?.ours === now.side?.ours) return;
    this.look = now;
    this.draw();
  }

  // Replays show it smaller.
  setScale(k: number): void {
    this.k = k;
    this.size();
  }

  private draw(): void {
    const { name: full, color, font, pointer, side, pad } = this.look;
    const short = botShortName(full);
    const name = short ?? full;
    const face = nameFace(font);
    // A font that is still on its way: once more when it is here.
    this.unwatch?.();
    this.unwatch = !face && nameFontById(font).face ? onNameFace(() => { if (nameFace(font)) this.draw(); }) : null;
    const kit = `800 ${TAG_LETTER}px ${TAG_FONT}`;
    if (this.asked !== name && !document.fonts.check(kit, name)) {
      this.asked = name;
      void document.fonts.load(kit, name).then((got) => { if (got.length && !this.gone && this.look.name === full) this.draw(); }, () => undefined);
    }
    const picture = drawNameTag(name, {
      ...(face && { font: `"${face.family}", ${TAG_FONT}`, fit: nameFit(face, name, 800, TAG_FONT) }),
      color: side ? TEAM_WORDS[side.team] : color,
      pointer: side ? TEAM_WORDS[side.team] : pointer,
      ours: side?.ours,
      bot: short !== null,
      pad,
      ink,
      edge: EDGE,
    });
    const mat = this.sprite.material;
    mat.map?.dispose();
    mat.map = new THREE.CanvasTexture(picture);
    mat.map.colorSpace = THREE.SRGBColorSpace;
    this.size();
  }

  private size(): void {
    const c = this.sprite.material.map?.image as { width: number; height: number };
    const h = TAG_HEIGHT * PX * this.k;
    this.sprite.scale.set((h * c.width) / c.height, h, 1);
  }

  dispose(): void {
    this.gone = true;
    this.unwatch?.();
    this.sprite.removeFromParent();
    this.sprite.material.map?.dispose();
    this.sprite.material.dispose();
  }
}

// How many metres the picture is high where the sprite is.
const at = new THREE.Vector3();
function viewHeight(s: THREE.Object3D, camera: THREE.Camera): number {
  const c = camera as THREE.PerspectiveCamera;
  if (!c.isPerspectiveCamera) return Infinity;
  const depth = -at.setFromMatrixPosition(s.matrixWorld).applyMatrix4(c.matrixWorldInverse).z;
  return (2 * depth * Math.tan((c.fov * Math.PI) / 360)) / c.zoom;
}

// Of two names over each other on the screen only the nearer one shows. `names`
// are those you can see; a player behind a wall must not be told by it. Gives the
// ones to leave out.
type Box = { s: THREE.Sprite; x: number; y: number; w: number; h: number; depth: number };
const boxes: Box[] = [];
export function coveredNames(names: readonly THREE.Sprite[], camera: THREE.PerspectiveCamera, out: THREE.Sprite[] = []): THREE.Sprite[] {
  boxes.length = 0;
  for (const s of names) {
    s.getWorldPosition(at).applyMatrix4(camera.matrixWorldInverse);
    const depth = -at.z;
    if (depth <= 0.1) continue;
    const high = (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
    const h = Math.min(MOST, s.scale.y / high);
    boxes.push({ s, x: at.x / high, y: at.y / high + h * 0.6, w: (h * s.scale.x) / s.scale.y, h: h * 0.62, depth }); // the letters, without the pointer
  }
  boxes.sort((a, b) => a.depth - b.depth);
  let kept = 0;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    let free = true;
    for (let j = 0; free && j < kept; j++) {
      const o = boxes[j];
      free = Math.abs(o.x - b.x) * 2 >= o.w + b.w || Math.abs(o.y - b.y) * 2 >= o.h + b.h;
    }
    if (free) boxes[kept++] = b;
    else out.push(b.s);
  }
  return out;
}
