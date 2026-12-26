import * as THREE from 'three';
import type { Character } from './character/character';
import { clipTime, ease, evalProp, type Clip, type ClipProp, type PropKind } from './character/clip';
import { SIDE_L, SIDE_R } from './character/pose';
import { B } from './character/rig';
import { fxFlags } from './fx/fx-settings';
import { POSES, SPREAD, type HandPose } from './gun/hands/poses';
import { GOLD, Kit, STEEL, cbox, extrude, hardLight, hull, revolve, surf, sweep, type V3 } from './wearables/kit';
import { createWearMaterial, type WearUniforms } from './wearables/material';

// ── Emote props ──────────────────────────────────────────────────────────────
//
// Small things an emote clip can conjure (clip.ts `props`): the "L" on the
// forehead, a GG picket sign, a mic to drop, a cup of tea on its saucer. Built in
// code like everything worn (wearables/kit.ts), in the same material: solid, with
// a dark part and an edge, and hard light where they glow. One draw call each.
//
// CharacterAnimator owns one EmoteProps per combatant (created on the first
// clip that has props), so every surface that plays emotes — taunts, bots,
// the Locker, the menu hero, thumbnails, replays — gets them for free. Each
// prop rides a bone (the bones are flat children of the character root, so a
// child object inherits the bone's model transform) and is shown only inside
// its clip window while the emote's blend weight is above ½. Hands with fingers
// (character/close-hands.ts) close round what they hold.
//
// Cost: geometry and material are module-level caches shared by every combatant
// (tagged userData.shared so Game.disposeScene() skips them); a combatant only
// owns a few Mesh wrappers. Purely visual.

const PI = Math.PI;
const RUBBER = surf(0x22252c, 0.75, 0.1);
const CHINA = surf(0xf6f1e6, 0.16, 0.02, { e: 0.1 });
const CYAN = 0x8fe6ff;
const LIME = 0x9dff3a;

// A flat outline with cut corners.
const outline = (pts: readonly (readonly [number, number])[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

// Origin = the grip / attachment point; the clip keys place it on the bone. They
// face −Z, the character's forward, so words read from the front.
const BUILD: Record<PropKind, (k: Kit) => void> = {
  // Drawn 1 unit tall (the clip scales it): a dark back, lime sides, a white-hot core.
  glyphL(k) {
    const ell = (w: number, c: number) => {
      const [x0, x1, y0, y1] = [0.2 + w, -0.27 - w * 0.6, -0.3 - w, 0.36 + w * 0.6];
      return outline([[x0, y0 + c], [x0, y1 - c], [x0 - c, y1], [0.2 - w + c, y1], [0.2 - w, y1 - c], [0.2 - w, -0.3 + w], [x1 + c, -0.3 + w], [x1, -0.3 + w - c], [x1, y0 + c], [x1 + c, y0], [x0 - c, y0]]);
    };
    k.add(extrude(ell(0.125, 0.045), 0.05, 0.01).translate(0, 0, 0.02), RUBBER);
    k.add(extrude(ell(0.098, 0.035), 0.09, 0.012).translate(0, 0, -0.045), hardLight(LIME, 1.15));
    k.add(extrude(ell(0.042, 0.014), 0.13, 0.008).translate(0, 0, -0.07), hardLight(0xf6ffdc, 2));
  },
  ggSign(k) {
    // The pole: dark, with a line of light up both sides.
    k.add(cbox(0, 0.17, 0, 0.026, 0.56, 0.026, 0.008), RUBBER);
    for (const z of [1, -1]) k.add(cbox(0, 0.27, z * 0.0125, 0.007, 0.28, 0.003, 0.001), hardLight(CYAN, 1.6));
    k.add(cbox(0, -0.108, 0, 0.034, 0.02, 0.034, 0.007), STEEL);
    k.add(cbox(0, 0.425, 0, 0.09, 0.045, 0.036, 0.01), STEEL);
    // The board: deep blue, a bright frame, GG on both faces.
    k.add(cbox(0, 0.62, 0, 0.58, 0.355, 0.022, 0.009), surf(0x174a6e, 0.35, 0.2, { e: 0.35 }));
    const frame = hardLight(CYAN, 1.35);
    for (const s of [1, -1]) {
      k.add(cbox(s * 0.293, 0.62, 0, 0.014, 0.34, 0.034, 0.005), frame);
      k.add(cbox(0, 0.62 + s * 0.1805, 0, 0.57, 0.014, 0.034, 0.005), frame);
      for (const t of [1, -1]) k.add(cbox(s * 0.291, 0.62 + t * 0.1785, 0, 0.034, 0.034, 0.042, 0.008), STEEL);
    }
    const [w, h, b, c] = [0.082, 0.112, 0.045, 0.026];
    const G = outline([[w, h - b], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c], [-w + c, -h], [w - c, -h], [w, -h + c], [w, 0.018], [0.004, 0.018], [0.004, -0.022], [w - b, -0.022], [w - b, -h + b], [-w + b, -h + b], [-w + b, h - b]]);
    for (const x of [-0.108, 0.108]) for (const turn of [0, PI]) k.add(extrude(G, 0.008, 0.002).translate(x, 0, 0.0095).rotateY(turn).translate(0, 0.62, 0), hardLight(0xffffff, 1.6));
  },
  mic(k) {
    k.add(revolve([[0, -0.052], [0.013, -0.052], [0.0155, -0.048], [0.0162, -0.03]], 14), STEEL);
    k.add(revolve([[0.0162, -0.03], [0.0172, -0.028], [0.0196, 0.045], [0.0178, 0.048], [0.0198, 0.051], [0.0212, 0.09], [0.0226, 0.112]], 14), RUBBER);
    k.add(cbox(0, 0.072, -0.0205, 0.009, 0.02, 0.005, 0.0015), STEEL);
    k.add(revolve([[0.0226, 0.112], [0.0268, 0.115], [0.0268, 0.1215], [0.0226, 0.124]], 14), hardLight(0x58c8ff, 1.7));
    k.add(revolve([[0.0226, 0.124], [0.031, 0.133], [0.0325, 0.139], [0.031, 0.143]], 16), STEEL);
    // The basket: woven wire round a dark core, with a band round its middle.
    const N = 9;
    const [cy, r] = [0.171, 0.0425];
    const ball = Array.from({ length: N + 1 }, (_, i) => [r * Math.sin(PI * (0.76 - (0.76 * i) / N)), cy + r * Math.cos(PI * (0.76 - (0.76 * i) / N))] as const);
    k.add(revolve(ball, 20, { rmul: (phi, t) => ((Math.round((phi / PI) * 10) + Math.round(t * N)) % 2 ? 1.035 : 0.945) }), surf(0xc3cbd6, 0.34, 0.75, { e: 0.12 }));
    k.add(revolve([[r - 0.001, cy - 0.006], [r + 0.0032, cy - 0.0045], [r + 0.0032, cy + 0.0045], [r - 0.001, cy + 0.006]], 20), surf(0x565e6b, 0.35, 0.8));
  },
  teacup(k) {
    const S = 22;
    k.add(revolve([[0, 0.001], [0.03, 0], [0.032, 0.004], [0.028, 0.009], [0.039, 0.019], [0.0495, 0.045], [0.055, 0.074], [0.0565, 0.084]], S), CHINA);
    k.add(revolve([[0.0525, 0.084], [0.05, 0.072], [0.044, 0.045]], S), CHINA);
    k.add(revolve([[0.0565, 0.084], [0.0568, 0.0868], [0.0548, 0.0884], [0.0525, 0.0868], [0.0525, 0.084]], S), GOLD);
    k.add(revolve([[0.0508, 0.05], [0.052, 0.051], [0.0543, 0.0625], [0.0533, 0.064]], S), surf(0x2c6f9e, 0.25, 0.1, { e: 0.15 }));
    k.add(revolve([[0.0496, 0.071], [0.03, 0.0716], [0, 0.0716]], S), surf(0x8a3f10, 0.06, 0, { e: 0.35 }));
    // The handle grows out of the wall and goes back into it.
    const ear: V3[] = [[0.051, 0.072, 0], [0.072, 0.0765, 0], [0.0865, 0.064, 0], [0.083, 0.044, 0], [0.066, 0.031, 0], [0.041, 0.027, 0]];
    k.add(sweep(ear, 0.0058, 8, { smooth: 3, sy: 0.8, up: [0, 0, 1] }), CHINA);
    k.add(sweep([[0.076, 0.0795, 0], [0.0885, 0.0755, 0]], (t) => 0.004 * (1 - t * 0.6), 6), GOLD);
  },
  saucer(k) {
    const S = 26;
    k.add(revolve([[0, -0.006], [0.04, -0.007], [0.043, -0.009], [0.047, -0.007], [0.076, -0.001], [0.098, 0.008]], S), CHINA);
    k.add(revolve([[0.098, 0.0105], [0.078, 0.0025], [0.052, -0.0015], [0.036, -0.0015], [0.034, -0.003], [0, -0.003]], S), CHINA);
    k.add(revolve([[0.098, 0.008], [0.1012, 0.0087], [0.1008, 0.0112], [0.098, 0.0105]], S), GOLD);
    k.add(revolve([[0.0865, 0.0062], [0.0855, 0.0066], [0.08, 0.0043], [0.0795, 0.0032]], S), surf(0x2c6f9e, 0.25, 0.1, { e: 0.15 }));
  },
  // The Plaza's (hub/residents.ts). Origin = the middle of the bristles on the floor, +Y up the stick.
  broom(k) {
    const straw = [surf(0xd9a441, 0.85, 0), surf(0xc48f33, 0.85, 0)];
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.037;
      k.add(hull([-1, 1].flatMap((a) => [-1, 1].flatMap((b): V3[] => [[x * 1.12 + a * 0.02, 0, b * 0.036], [x + a * 0.0175, 0.12, b * 0.024]]))), straw[i % 2]);
    }
    k.add(cbox(0, 0.14, 0, 0.35, 0.05, 0.066, 0.012), surf(0x2c6f9e, 0.5, 0.1));
    k.add(cbox(0, 0.178, 0, 0.056, 0.045, 0.05, 0.01), STEEL);
    k.add(revolve([[0, 0.17], [0.0145, 0.17], [0.0145, 1.42], [0, 1.42]], 10), surf(0xb98a55, 0.65, 0));
    k.add(revolve([[0, 1.42], [0.0175, 1.42], [0.0175, 1.5], [0.011, 1.512], [0, 1.512]], 10), RUBBER);
  },
};

const geometry = new Map<PropKind, THREE.BufferGeometry>();
let look: { material: THREE.MeshStandardMaterial; uniforms: WearUniforms } | null = null;
const TIME0 = typeof performance !== 'undefined' ? performance.now() : 0;

// A fresh (cheap) instance of a prop: a wrapper round the shared parts.
export function buildProp(kind: PropKind): THREE.Object3D {
  let g = geometry.get(kind);
  if (!g) {
    const k = new Kit(2);
    BUILD[kind](k);
    geometry.set(kind, (g = k.build()));
  }
  look ??= createWearMaterial();
  const { uniforms } = look;
  const m = new THREE.Mesh(g, look.material);
  m.name = `prop.${kind}`;
  m.castShadow = false;
  m.receiveShadow = false;
  m.userData.shared = true; // geometry + material belong to the module cache
  m.onBeforeRender = () => {
    uniforms.uTime.value = (performance.now() - TIME0) / 1000;
    uniforms.uCalm.value = fxFlags.reduced ? 1 : 0;
  };
  return m;
}

// ── In a hand with fingers ──
const like = (from: HandPose, to: Partial<Record<number, number>>): HandPose => from.map((v, i) => to[i] ?? v);
// Round a pole, tighter round a thinner one.
const round = (tight: number): HandPose => Float32Array.from([1.0 * tight, 1.2 * tight, 0.75, 1.03 * tight, 1.22 * tight, 0.75, 1.08 * tight, 1.25 * tight, 0.78, 0.02, 0.95, -0.05, 0, 0.45]);
// `out`: from the palm to the prop's own middle, `on`: further towards the fingertips (m).
type Held = { hand: HandPose; out?: number; on?: number };
const HELD: Partial<Record<PropKind, Held>> = {
  mic: { hand: round(0.98), out: 0.019 },
  ggSign: { hand: round(1.12), out: 0.0145 },
  teacup: { hand: like(POSES.pinch, { [SPREAD]: 0.02 }), out: 0.084 },
  saucer: { hand: POSES.flat, out: 0.0095, on: 0.016 },
  // The hand that throws the L makes one.
  glyphL: { hand: like(POSES.point, { [SPREAD + 1]: -0.35, [SPREAD + 2]: 0.75, [SPREAD + 4]: -0.05 }) },
};

const _p = [0, 0, 0];
const _r = [0, 0, 0];

export class EmoteProps {
  private clip: Clip | null = null;
  private objs: THREE.Object3D[] = [];
  // Instances are kept per clip-prop so replaying an emote allocates nothing.
  private readonly cache = new Map<ClipProp, THREE.Object3D>();
  // What each hand's fingers do about it, and how far they are (close-hands.ts).
  readonly fingers: [HandPose | null, HandPose | null] = [null, null];
  readonly closed: [number, number] = [0, 0];

  constructor(private readonly character: Character) {}

  // Pose + show the current clip's props. `t` = emote time (s), `w` = blend
  // weight. A null clip (or a hidden body) detaches everything.
  update(clip: Clip | null, t: number, w: number): void {
    if (clip !== this.clip) this.setClip(clip);
    this.closed[0] = this.closed[1] = 0;
    if (!clip || this.objs.length === 0) return;
    if (w <= 0.5) {
      for (const o of this.objs) o.visible = false;
      return;
    }
    // Materialise with the blend: 0.5 → 0.8 weight pops the prop in.
    const wk = ease('outBack', Math.min(1, (w - 0.5) / 0.3));
    const tt = clipTime(clip, t);
    for (let i = 0; i < this.objs.length; i++) {
      const o = this.objs[i];
      const s = evalProp(clip, clip.props[i], tt, _p, _r) * wk;
      o.visible = s > 0.002;
      const { kind, bone } = clip.props[i];
      const held = HELD[kind];
      const side = bone === B.handL ? SIDE_L : bone === B.handR || kind === 'glyphL' ? SIDE_R : null;
      const k = Math.min(1, Math.max(0, s, kind === 'glyphL' ? wk : 0));
      if (side !== null && held && k >= this.closed[side]) {
        this.closed[side] = k;
        this.fingers[side] = held.hand;
      }
      if (!o.visible) continue;
      o.position.set(_p[0], _p[1], _p[2]);
      // Plain hands are a block round it; with fingers it lies against the palm.
      const hands = this.character.fingers;
      if (side !== null && held?.out && hands?.on) {
        o.position.x = (side === SIDE_R ? -1 : 1) * (hands.palm + held.out);
        o.position.y -= held.on ?? 0;
      }
      o.rotation.set(_r[0], _r[1], _r[2], 'YXZ');
      o.scale.setScalar(s);
    }
  }

  hide(): void {
    for (const o of this.objs) o.visible = false;
  }

  private setClip(clip: Clip | null): void {
    for (const o of this.objs) o.removeFromParent();
    this.objs = [];
    this.clip = clip;
    if (!clip) return;
    const bones = this.character.rig.bones;
    for (const p of clip.props) {
      let o = this.cache.get(p);
      if (!o) {
        o = buildProp(p.kind);
        this.cache.set(p, o);
      }
      o.visible = false;
      bones[p.bone].add(o);
      this.objs.push(o);
    }
  }

  // Detach every instance (the shared parts stay cached for the next body).
  dispose(): void {
    this.setClip(null);
    this.cache.clear();
  }
}
