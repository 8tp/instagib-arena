// The lowest graphics draw a far robot with some thirty pixels, and plates in
// shade turn exactly the grey of the wall behind them. With the enemy outline
// off (it draws its own line), a robot in a match gets a thin rim out there: as
// much as it takes to be seen like anybody else, and no more. Its own hue at
// full strength or darkened comes first; white or black only where the hue is
// the wall's. How much is worked out here, from the wall behind it
// (world/wall-tone.ts) and what it wears, by one rule for every dye.
// The other graphics levels show enough of a robot, except of the see-through
// and glowing dyes in front of something pale: only those wear it there.

import * as THREE from 'three';
import type { Vec3 } from '../types';
import { seen, type Lab, type WallTone } from '../world/wall-tone';

const FROM = 6; // m: nothing nearer than this
const FULL = 10;
const LOOK_MS = 150; // how often each robot's background is looked up…
const HOLD_MS = 500; // …and how long a rim stays after a change: past a row of pillars nobody flickers

// What somebody wears, as the material has it (body.ts).
export type Worn = Record<'uPlayer' | 'uDyeA' | 'uDyeB' | 'uDyeC' | 'uRim', { value: THREE.Color }> & { uDyeP: { value: THREE.Vector4 } };
const glows = (mode: number) => mode > 5.5 && mode < 13.5 && !(mode > 7.5 && mode < 8.5); // black or see-through plates that live by their glow
const MAGMA = 6;
const HORIZON = 13; // a ring of light that wanders over black
const black = (mode: number) => mode === 9 || mode === 11; // Mainframe, Ink Outline: thin lines on black
const nebula = (mode: number) => mode > 11.5 && mode < 12.5;

export type Rim = { much: number; dark: boolean; on: number }; // much: 0 none, 1 all of the own hue, 2 all white or black

// The contrast of a far robot against a wall, in Lab: a share for its plates in
// shade, in light and its dark parts, less what the rim covers, plus the rim.
// The shares are fitted to 47,000 measured robots (48 colours, all maps).
const SHARE = { paint: [0.16, 0.29, 0.15], glow: [0.28, 0.35, 0.08], black: [0.38, 0.25, 0.08], ring: [0.28, 0.3, 0.08] } as const;
const RIM = { paint: { light: [0.51, 0.35], dark: [0.32, 0.25] }, glow: { light: [0.45, 0.31], dark: [0.55, 0.42] } } as const; // [covers, adds]
// The formula can be 6 off, so to stay over 20 a rim in the dye's own hue aims at
// 32 (where most dyes are without any), and white or black only as far as this:
const LIKE_MOST = 32;
const enough = (dark: boolean) => (dark ? 29 : 27);
const short = (on: number, stop: number) => Math.max(0, LIKE_MOST - on) + Math.max(0, stop - on);
const FINE = 4; // how much more of a robot shows on the other graphics levels
const SUIT = seen(0.006, 0.006, 0.006, 1);
const HUES = [new THREE.Color('#ff5a5a'), new THREE.Color('#5aff5a'), new THREE.Color('#5a5aff')];

const apart = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// The same three lines as FAR_EDGE_INK.
export function farInk(own: THREE.Color, dark: boolean, z: number): [number, number, number] {
  const most = Math.max(own.r, own.g, own.b, 0.001);
  return [own.r, own.g, own.b].map((c, i) => (dark ? (c / most) * 0.09 * (1 - z) + BLACK[i] * z : (c / most) * (1 - WHITE * z) + WHITE * z)) as [number, number, number];
}
const WHITE = 0.85;
const BLACK = [0.012, 0.014, 0.022];

// What its plates look like, or (`ink`) what its rim is made of.
function colours(w: Worn, ink: boolean): THREE.Color[] {
  const mode = Math.round(w.uDyeP.value.x);
  if (mode === MAGMA && !ink) return [w.uDyeA.value.clone().lerp(w.uDyeB.value, 0.5).multiplyScalar(0.36).addScalar(0.05)];
  if (glows(mode)) return [w.uRim.value.clone().setRGB(Math.min(1, w.uRim.value.r), Math.min(1, w.uRim.value.g), Math.min(1, w.uRim.value.b))];
  const [one, two, three] = [w.uDyeA.value, w.uDyeB.value, w.uDyeC.value];
  if (mode === 2) return [one, two]; // stripes
  if (mode === 1) return [one, one.clone().lerp(two, 0.5), two]; // from the boots up
  if (mode === 8) return [one, one.clone().lerp(two, 0.5), one.clone().lerp(two, 0.5).lerp(three, 0.5)]; // curtains
  if (mode === 5) return HUES;
  return [mode === 0 ? w.uPlayer.value : w.uDyeA.value];
}

// The least rim that shows somebody in `worn` in front of `wall`. `team`: a
// colour that says whose side they are on, so it goes a quarter of the way to
// white or black at most, three eighths in front of a wall of that very colour. `away`: metres; further out the pixels blur into the wall.
// `was`: which way it is now; turning over has to be worth it. `fine`: not the
// lowest graphics; more of a robot shows there, and only a dark rim shows at all.
export function rimFor(worn: Worn, wall: Lab, team: boolean, away = 16, was: Rim | null = null, fine = false): Rim {
  const ways = fine ? [true] : [false, true];
  const kind = glows(worn.uDyeP.value.x) ? 'glow' : 'paint';
  const own = colours(worn, false);
  const ink = colours(worn, true);
  const mode = worn.uDyeP.value.x;
  const [a, b, c] = SHARE[black(mode) ? 'black' : mode === HORIZON ? 'ring' : kind];
  const shade = mode === MAGMA ? 1 : 0.15; // lava is as bright in the shade
  const bare = own.reduce((sum, o) => sum + a * apart(seen(o.r * shade, o.g * shade, o.b * shade, 1), wall) + b * apart(seen(o.r, o.g, o.b, 1), wall), 0) / own.length + c * apart(SUIT, wall);
  let best = { much: 0, dark: was?.dark ?? ways[0], on: bare };
  const blur = Math.min(5, Math.max(0, away - 16) * 0.2) - (fine ? FINE : 0);
  let least = short(bare - blur, enough(false));
  if (least <= 0) return best;
  for (const dark of ways) {
    // In front of a wall between light and dark a light rim shows better; and a dark one
    // takes the glow away from the dyes that glow at their edge (Hologram, Spectre and up).
    const loss = !dark || fine ? 0 : kind === 'paint' ? (wall[0] < 56 ? 2 : 0) : mode > 9.5 || (mode > 6.5 && mode < 7.5) ? 3 : 0;
    const [covers, adds] = RIM[mode === MAGMA ? 'paint' : kind][dark ? 'dark' : 'light']; // lava shines through its rim
    let hue = 0; // what the own hue alone comes to
    for (let step = 1; step <= (team ? 11 : 16); step++) {
      const much = step / 8;
      const x = Math.min(1, much);
      const rim = ink.reduce((sum, o) => sum + apart(seen(...farInk(o, dark, Math.max(0, much - 1)), 1), wall), 0) / ink.length;
      const on = bare * (1 - covers * x) + adds * x * rim;
      if (much <= 1) hue = on;
      const cost = x + 2 * (much - x) + short(Math.min(on - blur, Math.max(hue - blur, enough(dark))), enough(dark)) + loss + (was && was.much > 0 && was.dark !== dark ? 2 : 0);
      if (cost < least) {
        least = cost;
        best = { much, dark, on };
      }
      if (team && step === 10 && on > 23) break;
    }
  }
  return best;
}

let everyone = false; // the lowest graphics
let on = false;
let walls: WallTone | null = null;
export function setFarEdge(lowSpec: boolean, outlined: boolean): void {
  everyone = lowSpec;
  on = !outlined;
}
export function setFarWalls(tone: WallTone | null): void {
  walls = tone;
}

// One per robot in a match. The podium, the Locker and your own hands have none.
export class FarEdge {
  readonly uniform = { value: new THREE.Vector3(0, 0, 0) }; // x = how strong, y = 1 for a dark rim, z = how far on to white or black
  worn: Worn | null = null;
  team = false;
  private rim: Rim = { much: 0, dark: false, on: 0 };
  private looked = -Infinity;
  private last = 0;
  private wait = LOOK_MS;

  // As the robot is about to be drawn.
  frame(eye: Vec3, feet: Vec3, now: number): void {
    const v = this.uniform.value;
    const mode = this.worn?.uDyeP.value.x ?? 0;
    if (!on || !walls || !this.worn || (!everyone && (!glows(mode) || nebula(mode)))) {
      v.x = 0;
      this.looked = -Infinity;
      return;
    }
    let fresh = false;
    const away = Math.hypot(feet.x - eye.x, feet.y - eye.y, feet.z - eye.z);
    if (Math.abs(now - this.looked) >= this.wait && away > FROM - 2) {
      fresh = Math.abs(now - this.looked) > 1000;
      this.looked = now;
      const rim = rimFor(this.worn, walls.behind(eye, feet), this.team, away, fresh ? null : this.rim, !everyone);
      this.wait = rim.dark === this.rim.dark && Math.abs(rim.much - this.rim.much) < 0.3 ? LOOK_MS : HOLD_MS;
      this.rim = rim;
    }
    const k = fresh ? 1 : 1 - Math.exp(-0.012 * Math.max(0, now - this.last));
    this.last = now;
    v.x += (Math.min(1, this.rim.much) - v.x) * k;
    v.y += ((this.rim.dark ? 1 : 0) - v.y) * k;
    v.z += (Math.max(0, this.rim.much - 1) - v.z) * k;
  }
}
export const NO_FAR_EDGE = { value: new THREE.Vector3(0, 0, 0) };

export const FAR_EDGE_SIZE = [
  'bool igGlows = uDyeP.x > 5.5 && !(uDyeP.x > 7.5 && uDyeP.x < 8.5);', // black or see-through plates that live by their glow
  'float igFar = 0.0;',
  'if (uFarEdge.x > 0.0 && uFxTime <= 0.0) {',
  `  igFar = uFarEdge.x * smoothstep(${FROM.toFixed(1)}, ${FULL.toFixed(1)}, length(vViewPosition));`, // by distance: the same at every resolution
  '  igEdgeRaw *= 1.0 - igFar;',
  '}',
];

export const FAR_EDGE_INK = [
  'if (igFar > 0.0) {',
  // The dye's own hue at full strength (a striped robot keeps its stripes)…
  '  vec3 igOwn = igGlows ? uRim : igTint;',
  '  igOwn /= max(max(igOwn.r, igOwn.g), max(igOwn.b, 0.001));',
  // …and only as far as z says on to white, or to black.
  `  vec3 igPale = mix(igOwn, vec3(1.0), ${WHITE} * uFarEdge.z);`,
  `  vec3 igDeep = mix(igOwn * 0.09, vec3(${BLACK.join(', ')}), uFarEdge.z);`,
  '  float igWide = igFres + (igGlows ? 0.15 : 0.1 + 0.06 * uFarEdge.y * uFarEdge.z);',
  '  if (igDM > 9.5 && igDM < 12.5) igWide = mix(igFres * 2.0 + 0.15, igWide, uFarEdge.y);', // Spectre, Ink Outline, Nebula: a wider light line
  // Painted plates in shade come partway back to their own colour.
  '  if (!igGlows) outgoingLight = mix(outgoingLight, igTint * (1.0 + uFarEdge.z), 0.5 * igFar * (1.0 - uFarEdge.y) * igDyeW);',
  '  outgoingLight = mix(outgoingLight, mix(igPale, igDeep, uFarEdge.y), igFar * smoothstep(0.2, 0.5, igWide) * (1.0 - igIsVisor));',
  '}',
  '#include <opaque_fragment>',
];
