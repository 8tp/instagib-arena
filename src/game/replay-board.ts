// The killer's card as a real board on the map, behind them in the killcam: one
// box, one material, one texture. It hangs in the world's own scene, so walls and
// crates in front of it cover it as they would anything else.

import * as THREE from 'three';
import { ACES_INPUT_INV, ACES_OUTPUT_INV, INVERSE_ACES } from './world/sky';
import { BOARD, boardAt, type BoardSpot } from './replay-camera';
import type { CardLook } from './card-look';

const IN_FROM = 0.06; // it swings up from the floor, a bit too far, then back
const IN_PEAK = 0.27;
const IN_TO = 0.39;
const OVER = 0.09; // radians past upright
const OUT_SEC = 0.16;

const VERT = `
varying vec2 vP; varying float vFace;
void main() {
  vP = position.xy;
  vFace = normal.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = `
uniform sampler2D uMap; uniform float uHas; uniform vec3 uPlain; uniform vec3 uFrame;
uniform vec2 uHalf; uniform float uFoot; uniform vec2 uStand; uniform float uShade;
uniform float uInvTonemap; uniform float uExposure; uniform mat3 uInvIn; uniform mat3 uInvOut;
varying vec2 vP; varying float vFace;
${INVERSE_ACES}
void main() {
  vec2 q = vP - vec2(0.0, uHalf.y + uFoot);
  vec2 inFrame = abs(q) - uHalf;
  float up = clamp(vP.y / (uHalf.y * 2.0), 0.0, 1.0);
  vec3 col = uFrame * (0.86 + 0.2 * up);
  if (vFace > 0.5 && max(inFrame.x, inFrame.y) < 0.0) {
    vec2 uv = q / (uHalf * 2.0) + 0.5;
    vec3 plain = uPlain * (0.8 + 0.3 * smoothstep(1.5, 0.0, distance(q, vec2(0.0, uHalf.y))));
    col = mix(plain, texture2D(uMap, vec2(uv.x, 1.0 - uv.y)).rgb, uHas);
    col *= 0.9 + 0.1 * up;
    // Whoever stands in front takes some of the light: soft, a little to the right.
    vec2 s = vP - uStand;
    s.y -= clamp(s.y, 0.0, 0.95);
    col *= 1.0 - uShade * (1.0 - smoothstep(0.12, 0.5, length(s)));
  } else if (vFace < 0.5) col *= 0.72;
  col = clamp(col, 0.0, 0.9);
  if (uInvTonemap > 0.5) col = inverseAces(col, uInvIn, uInvOut, uExposure);
  gl_FragColor = vec4(col, 1.0);
}`;

export class CardBoard {
  private readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private readonly texture = new THREE.Texture();
  private readonly pivot = new THREE.Group();

  constructor(private readonly scene: THREE.Scene) {
    const { w, h, frame, thick } = BOARD;
    const geo = new THREE.BoxGeometry(w + frame * 2, h + frame * 2, thick);
    geo.translate(0, h / 2 + frame, 0);
    this.texture.flipY = false; // (an ImageBitmap comes the right way up)
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy = 2;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: this.texture },
          uHas: { value: 0 },
          uPlain: { value: new THREE.Color() },
          uFrame: { value: new THREE.Color() },
          uHalf: { value: new THREE.Vector2(w / 2, h / 2) },
          uFoot: { value: frame },
          uStand: { value: new THREE.Vector2(0.16 - BOARD.side, 0.45) },
          uShade: { value: 0.34 },
          uInvTonemap: { value: 0 },
          uExposure: { value: 1 },
          uInvIn: { value: ACES_INPUT_INV },
          uInvOut: { value: ACES_OUTPUT_INV },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        toneMapped: false,
      }),
    );
    this.mesh.name = 'card-board';
    this.pivot.add(this.mesh);
    this.pivot.visible = false;
    scene.add(this.pivot);
  }

  get pictured(): boolean {
    return this.mesh.material.uniforms.uHas.value === 1;
  }

  show(spot: BoardSpot, look: CardLook) {
    const u = this.mesh.material.uniforms;
    if (look.picture && this.texture.image !== look.picture) {
      if (this.texture.image && (this.texture.image as ImageBitmap).width !== look.picture.width) this.texture.dispose();
      this.texture.image = look.picture;
      this.texture.needsUpdate = true;
    }
    u.uHas.value = look.picture ? 1 : 0;
    // (Picture colours as they are on the page: no conversion.)
    (u.uPlain.value as THREE.Color).setStyle(look.plain, THREE.LinearSRGBColorSpace);
    (u.uFrame.value as THREE.Color).setStyle(look.frame, THREE.LinearSRGBColorSpace);
    const at = boardAt(spot.feet, spot.yaw, BOARD.side, 0, BOARD.back);
    this.pivot.position.set(at.x, at.y, at.z);
    this.pivot.rotation.set(0, spot.yaw, 0);
  }

  // `t`: seconds into the killcam; `left`: until it ends.
  update(t: number, left: number, composed: boolean, exposure: number, calm: boolean) {
    const u = this.mesh.material.uniforms;
    u.uInvTonemap.value = composed ? 1 : 0;
    u.uExposure.value = exposure;
    if (calm) {
      this.pivot.visible = true;
      this.mesh.rotation.x = 0;
      return;
    }
    let lean = 0; // 1 = flat on the floor, away from the lens
    if (left < OUT_SEC) lean = (1 - Math.max(0, left) / OUT_SEC) ** 2;
    else if (t < IN_PEAK) lean = 1 - (1 - (1 - Math.max(0, (t - IN_FROM) / (IN_PEAK - IN_FROM))) ** 2) * (1 + OVER / (Math.PI / 2));
    else if (t < IN_TO) lean = -(OVER / (Math.PI / 2)) * (1 - (t - IN_PEAK) / (IN_TO - IN_PEAK));
    this.pivot.visible = t > IN_FROM && lean < 0.995;
    this.mesh.rotation.x = (-lean * Math.PI) / 2;
  }

  hide() {
    this.pivot.visible = false;
  }

  dispose() {
    this.scene.remove(this.pivot);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
