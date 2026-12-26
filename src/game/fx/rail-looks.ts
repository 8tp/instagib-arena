import type { RailCut } from '../cosmetics';

// The look of a rail: the shaders of its core and of what unwinds from it. rail-beam.ts
// places them, times them and gives them the shared pieces (uniforms, colors, how a rail
// fades near the camera).
//
// The core is a flat bar with hard edges, white inside the rail's color. It doesn't fade: it
// gets thinner and tears. What unwinds is paper: light on one side and dark on the other,
// and it breaks into curls that turn over and shrink away.
//
// Every skin may be cut its own way (cosmetics.ts `mode`). A cut is a shape and a set of
// colors; all of them are as wide, as bright and as long as the free one.
type Parts = { common: string; hue: string; near: string };
export type RailShaders = { coreVert: string; coreFrag: string; spiralVert: string; spiralFrag: string };

const CUTS: RailCut[] = ['spectrum', 'gilded', 'twotone', 'twin', 'drip', 'flame', 'slash', 'foil', 'zigzag', 'tape', 'stitch'];
export const cutNumber = (cut: RailCut | undefined): number => (cut ? CUTS.indexOf(cut) + 1 : 0);

const HASH = /* glsl */ `
${CUTS.map((c, i) => `#define ${c.toUpperCase()} (abs(uMode - ${i + 1}.0) < 0.5)`).join('\n')}
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float bumps(float s) { float i = floor(s); float f = fract(s); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
float tri(float s) { return abs(fract(s) * 4.0 - 2.0) - 1.0; }
`;

export const railShaders = (p: Parts): RailShaders => ({
  coreVert: /* glsl */ `
${p.common}
uniform float uWidth;
uniform float uWide;
varying float vX;
varying float vS;
varying float vDim;
varying float vLen;
void main() {
  vec3 d = uEnd - uStart;
  float len = length(d);
  vec3 axis = len > 1e-5 ? d / len : vec3(0.0, 0.0, -1.0);
  float s = position.x * len;
  vec3 P = uStart + axis * s;
  vec3 side = cross(axis, cameraPosition - P);
  float sl = length(side);
  side = sl > 1e-6 ? side / sl : vec3(0.0, 1.0, 0.0);
  float px = pixelSize(-(viewMatrix * vec4(P, 1.0)).z);
  float blink = exp(-max(0.0, uAge - 0.035));
  float most = mix(6.0, 11.0 * uWide, uBold); // half pixels
  // As wide as it is in the world, within what the screen allows; thin at the muzzle.
  float hw = uWidth * mix(1.0, 1.9, blink) * mix(0.3, 1.0, smoothstep(0.0, 1.6, s));
  float hwc = clamp(hw, px * most * 0.6, px * most);
  vDim = mix(1.0, min(1.0, hw / hwc), 0.35) * camFade(P);
  vX = position.y * (1.0 + 0.6 * uRim); // (past 1: the dark line)
  vS = s;
  vLen = len;
  gl_Position = projectionMatrix * viewMatrix * vec4(P + side * hwc * vX, 1.0);
}
`,
  coreFrag: /* glsl */ `
uniform vec3 uCore;
uniform vec3 uGlow;
uniform float uAge;
uniform float uLife;
uniform float uOwn;
uniform float uMode;
uniform float uSeed;
uniform float uCalm;
uniform float uGain;
uniform float uRim;
${p.near}
${p.hue}
${HASH}
varying float vX;
varying float vS;
varying float vDim;
varying float vLen;
void main() {
  float t = uAge;
  float x = abs(vX);
  float gone = max(0.0, (t - 0.034) / (uLife * 0.17));
  float n = bumps(vS * 1.3 + uSeed * 7.0) * 0.6 + bumps(vS * 4.1 + uSeed) * 0.4;
  float opened = smoothstep(0.03, 0.12, t);
  float w = 0.92 * (1.0 - gone * (0.55 + 0.9 * n));
  float whole = 1.0;
  float e = max(fwidth(vX), 0.02);
  vec3 full = railSat(uGlow);
  vec3 col = full;

  if (SPECTRUM) col = railHue(floor(vS * 1.1) * 0.13 + uSeed);
  else if (GILDED) col = x > w * 0.58 ? full : vec3(1.0, 0.93, 0.72);
  else if (TWOTONE) col = vX > 0.0 ? full : railSat(uCore);
  else if (TWIN) { x = abs(x - 0.56 * opened); w *= mix(1.0, 0.46, opened); }
  else if (DRIP) w *= 0.78 + 0.22 * sin(vS * 5.0 + 2.0 * sin(vS * 1.7 + uSeed) + t * 14.0);
  else if (FLAME) {
    w *= 0.72 + 0.28 * bumps(vS * 3.4 - t * 40.0);
    col = x < w * 0.45 ? vec3(1.0, 0.56, 0.03) : x < w * 0.75 ? full : vec3(0.72, 0.03, 0.01);
  } else if (SLASH) {
    // Cut across into slices, that get shorter.
    w = 0.92 - 0.3 * gone;
    float slice = fract(vS * 1.4 + vX * 0.42 + uSeed);
    whole = step(gone * (0.7 + 0.5 * hash(floor(vS * 1.4 + vX * 0.42 + uSeed))), slice);
    col = mix(full, vec3(0.012, 0.004, 0.05), step(0.5, fract(slice * 2.0 + 0.25)) * opened);
  } else if (FOIL) {
    // Folded: every other face catches the light, and one gleam runs along it.
    float fold = step(0.5, fract(vS * 0.8 + abs(vX) * 0.5));
    col = mix(full * vec3(0.72, 0.6, 0.4), full, fold);
    col = mix(col, vec3(1.0, 0.86, 0.5), step(abs(vS - t * 130.0), 2.2));
  } else if (ZIGZAG) { x = abs(vX * 1.45 - 0.45 * tri(vS * 0.9 + uSeed)); }
  else if (TAPE) {
    // Out at once, and back into the gun with the hook on its end.
    w = 0.9;
    float back = vLen * (1.0 - smoothstep(0.14, 0.34, t));
    whole = step(vS, back);
    float fine = 1.0 - smoothstep(0.015, 0.05, fwidth(vS));
    float tick = step(0.0, vX) * step(mix(0.5, 0.1, step(0.5, fract(vS * 5.0))), vX) * step(abs(fract(vS * 10.0) - 0.5), 0.16) * fine;
    float block = step(abs(fract(vS * 0.8) - 0.5), 0.055);
    col = mix(full, vec3(0.03, 0.02, 0.015), max(tick, step(-0.62, vX) * block));
    col = mix(col, vec3(0.82, 0.05, 0.03), step(vX, -0.35) * step(abs(fract(vS * 0.8 + 0.5) - 0.5), 0.09));
    col = mix(col, vec3(0.62, 0.66, 0.72), step(back - 0.35, vS) * opened);
  } else if (STITCH) {
    // Over, under, over: what lies under is thin and dark. The needle runs ahead.
    float cell = fract(vS / 0.7 + uSeed);
    float blunt = sqrt(max(0.0, 1.0 - pow(abs(cell - 0.34) / 0.34, 6.0)));
    float over = step(cell, 0.68);
    w = mix(0.24, 0.82 * blunt + 0.1, over) * (1.0 - 0.5 * gone * n);
    float ply = step(0.5, fract(vS * 7.0 + vX * 0.8));
    col = mix(full * 0.28, full * mix(0.62, 1.0, ply), over);
    float ahead = t * 330.0 - vS;
    float steel = step(-3.2, ahead) * step(ahead, 0.0);
    w = mix(w, 0.95 * smoothstep(0.0, 2.6, -ahead) * step(-ahead, 3.2), steel);
    col = mix(col, vX > 0.0 ? vec3(0.9, 0.93, 1.0) : vec3(0.42, 0.47, 0.56), steel);
    whole = max(steel, step(0.0, ahead));
  }

  float bar = 1.0 - smoothstep(w - e, w + e, x);
  float heart = w * mix(0.62, 0.0, smoothstep(0.03, 0.1, t)) * (1.0 - 0.5 * uCalm);
  if (ZIGZAG) heart = max(heart, w * 0.34); // a neon tube
  if (TAPE || STITCH) heart *= step(t, 0.045); // cloth and steel don't glow
  float inner = 1.0 - smoothstep(heart - e, heart + e, x);
  vec3 c = mix(col * 1.12, vec3(1.45), inner);
  float edge = w * (1.0 + 0.6 * uRim);
  float line = max(bar, 1.0 - smoothstep(edge - e, edge + e, x));
  float show = whole * step(0.0, w) * smoothstep(0.0, 0.2, vS) * nearFade(vS, t) * vDim * mix(1.0, uGain, uBold);
  gl_FragColor = vec4((c * bar + vec3(0.018, 0.008, 0.03) * (line - bar)) * show, line * show * mix(0.7, 0.97, uBold));
  #include <colorspace_fragment>
}
`,
  spiralVert: /* glsl */ `
${p.common}
${p.hue}
uniform float uMode;
uniform vec3 uColor;
uniform vec3 uU;
uniform vec3 uV;
uniform float uS0;
uniform float uStep;
uniform float uPhase;
varying float vX;
varying float vS;
varying float vFade;
varying float vHeat;
varying vec3 vCol;
${HASH}
const float TAU = 6.2831853;
// Round at one end (g = 0), a point at the other.
float drop(float g) { float a = (0.3 - g) / 0.3; return g < 0.3 ? sqrt(max(0.0, 1.0 - a * a)) : (1.0 - g) / 0.7; }
void main() {
  vec3 d = uEnd - uStart;
  float len = length(d);
  vec3 axis = d / max(len, 1e-5);
  float t = uAge;
  float k = clamp(t / uLife, 0.0, 1.0);

  // The strip is cut into pieces, each a cell long. A piece may reach past its cell and
  // wind on another side than the next: then there are several strands.
  float cell = 0.95, over = 1.0, strands = 1.0, wound = 1.0;
  if (SPECTRUM) { over = 3.2; strands = 3.0; cell = 0.62; }
  else if (FOIL) { over = 2.2; strands = 2.0; cell = 0.7; }
  else if (GILDED) cell = 1.15;
  else if (TWIN) { cell = 0.5; wound = 3.2; }
  else if (DRIP) cell = 0.42;
  else if (FLAME) cell = 0.36;
  else if (SLASH) cell = 0.6;
  else if (ZIGZAG) cell = 1.1;
  else if (TAPE) cell = 0.8;
  else if (STITCH) { cell = 0.7; over = 1.35; }
  // (Whole steps, so that every piece ends in a point and nothing joins it to the next.)
  float n = max(5.0, floor(cell / uStep + 0.5));
  cell = n * uStep;
  float id = floor(position.x / n);
  float f = (position.x - id * n) / (n - 1.0) * 2.0 - 1.0;
  float sc = uS0 + (id + 0.5) * cell;
  float s = clamp(sc + f * 0.5 * over * cell, uS0, len);
  float key = id + uPhase * 13.0;
  float h1 = hash(key), h2 = hash(key + 3.1), h3 = hash(key + 7.7);

  float loose = smoothstep(0.08, 0.8, k);
  float left = 1.0 - smoothstep(0.12 + 0.25 * h3, 0.42 + 0.35 * h3, k) * 1.02;
  bool straight = DRIP || FLAME || SLASH;
  float at = straight || GILDED ? min(sc, len) : s;
  float r = (0.05 + 0.22 * (1.0 - exp(-t * 8.0)) + 0.1 * loose * h2) * smoothstep(0.0, 3.0, len - at);
  float turns = 8.0 * wound;
  float th = turns * log(1.0 + at / 2.4) + uPhase + (h1 - 0.5) * 1.2 * loose + mod(id, strands) * TAU / strands;
  if (straight) th = h2 * TAU;
  if (GILDED) th = f * 0.5 * TAU + h1 * TAU;
  vec3 radial = cos(th) * uU + sin(th) * uV;
  vec3 sweep = -sin(th) * uU + cos(th) * uV;
  vec3 C = uStart + axis * at;
  C += (uU * (h1 - 0.5) + uV * (h2 - 0.5)) * 0.5 * loose;
  vec3 eye = normalize(cameraPosition - C);
  float px = pixelSize(-(viewMatrix * vec4(C, 1.0)).z);
  vec3 wide, face;
  // Pointed at both ends, shorter and thinner until it is gone.
  float shape = smoothstep(1.0, 0.6, abs(f) / max(left, 1e-3)) * step(abs(f), left) * mix(1.0, left, 0.6);

  if (straight) {
    vec3 along;
    float size = 0.34;
    float g = f * 0.5 + 0.5;
    if (DRIP) {
      along = normalize(mix(axis + sweep, vec3(0.0, 1.0, 0.0), smoothstep(0.0, 0.25, k)) + vec3(1e-3));
      C += radial * r * 0.8 - vec3(0.0, (2.0 + 6.0 * h1) * t * t, 0.0);
      shape = drop(g) * 1.35;
    } else if (FLAME) {
      along = normalize(mix(axis + radial * 0.5, vec3(0.0, 1.0, 0.0) + radial * 0.35, smoothstep(0.0, 0.3, k)));
      C += radial * r * 0.7 + vec3(0.0, (0.5 + 0.9 * h1) * t, 0.0);
      size = 0.34 + 0.3 * h2;
      shape = drop(g) * 1.35;
    } else {
      along = normalize(axis + radial * 0.9);
      C += along * (1.0 - exp(-t * 7.0)) * 0.35 * (h1 < 0.5 ? -1.0 : 1.0) + radial * r * 0.4;
      size = 0.4 + 0.35 * h2;
      shape = (1.0 - f * f) * 1.2;
    }
    float big = max(0.0, left) * smoothstep(0.0, 0.03, t);
    shape *= big;
    C += along * f * 0.5 * min(size, px * mix(18.0, 30.0, uBold)) * mix(0.4, 1.0, big);
    wide = normalize(cross(along, eye));
    face = h3 < 0.5 ? eye : -eye;
  } else if (GILDED) {
    // Rings, that tip over.
    C += radial * r * 1.15 + axis * cos(th - h2 * TAU) * r * 1.3 * loose * (h1 - 0.5);
    wide = normalize(axis + radial * 0.35 * sin(t * 9.0 + h1 * TAU));
    face = cross(sweep, wide);
    shape = smoothstep(1.0, 0.97, abs(f)) * mix(0.35, 1.0, left) * step(0.02, left) * (mod(id, 2.0) < 0.5 ? 1.25 : 0.7);
  } else if (ZIGZAG) {
    // One flat bolt that is bent, not wound.
    vec3 way = cos(uPhase + s * 0.12) * uU + sin(uPhase + s * 0.12) * uV;
    C += way * tri(s / 1.1 + 0.25) * r * 1.35;
    vec3 along = normalize(axis + way * (fract(s / 1.1 + 0.25) < 0.5 ? -1.0 : 1.0) * r * 4.0);
    wide = normalize(cross(along, eye));
    face = mod(id, 2.0) < 0.5 ? eye : -eye;
    shape = step(abs(f), left) * mix(0.55, 0.55 * left, 0.5);
  } else if (STITCH) {
    // The thread, drawn through and going slack.
    vec3 way = cos(uPhase + s * 0.05) * uU + sin(uPhase + s * 0.05) * uV;
    float q = s * TAU / 1.4 + uPhase;
    C += way * sin(q) * r * 1.35 + cross(axis, way) * cos(q * 0.5) * r * 0.5 * loose;
    vec3 along = normalize(axis + way * cos(q) * r * 6.0);
    wide = normalize(cross(along, eye));
    face = mod(id, 2.0) < 0.5 ? eye : -eye;
    shape = smoothstep(1.0, 0.8, abs(f) / max(left, 1e-3)) * step(abs(f), left) * 0.62;
  } else {
    C += radial * r;
    vec3 tangent = normalize(axis + sweep * (r * turns / (2.4 + s)));
    // Its width lies in the world and turns over as it comes loose.
    float turn = 0.5 * sin(s * 2.1 + uPhase) + (h3 - 0.5) * 7.0 * loose;
    wide = normalize(cross(tangent, radial) * cos(turn) + radial * sin(turn));
    face = normalize(cross(tangent, wide));
    if (strands > 1.5) shape *= 0.8;
  }
  C.y -= 0.3 * loose * loose;

  float hw = clamp(mix(0.03, 0.048, uBold), px * 1.1, px * mix(4.0, 7.5, uBold)) * shape;
  float near = smoothstep(1.2, 3.0, length(cameraPosition - C)) * smoothstep(0.7, 2.6, len - at) * (1.0 - smoothstep(mix(12.0, 28.0, uBold), mix(22.0, 48.0, uBold), r / px));
  vX = position.y;
  vS = at;
  vFade = near * step(0.5, position.x);
  vHeat = dot(face, eye);

  vec3 own = railSat(uColor);
  vCol = own;
  if (SPECTRUM) vCol = railHue(mod(id, 3.0) / 3.0 + floor(id / 6.0) * 0.11 + uPhase);
  else if (GILDED) vCol = mod(id, 2.0) < 0.5 ? own : vec3(1.0, 0.9, 0.66);
  else if (DRIP) vCol = h2 < 0.3 ? mix(own, vec3(1.0), 0.5) : own;
  else if (FLAME) vCol = h1 < 0.35 ? vec3(1.0, 0.56, 0.03) : h1 < 0.75 ? own : vec3(0.72, 0.03, 0.01);
  else if (SLASH) vCol = h2 < 0.35 ? vec3(0.02, 0.006, 0.08) : h2 < 0.6 ? mix(own, vec3(1.0), 0.5) : own;
  else if (TAPE) vCol = h2 < 0.22 ? vec3(0.62, 0.66, 0.72) : own;
  else if (STITCH) vCol = h2 < 0.3 ? mix(own, vec3(1.0), 0.35) : own;
  else if (ZIGZAG && mod(id, 3.0) < 0.5) vCol = mix(own, vec3(1.0), 0.75);
  gl_Position = projectionMatrix * viewMatrix * vec4(C + wide * hw * position.y, 1.0);
}
`,
  spiralFrag: /* glsl */ `
uniform float uAge;
uniform float uLife;
uniform float uOwn;
uniform float uMode;
uniform float uSeed;
uniform float uCalm;
uniform float uGain;
${p.near}
varying float vX;
varying float vS;
varying float vFade;
varying float vHeat;
varying vec3 vCol;
${HASH}
void main() {
  vec3 c = mix(vCol * 0.42, mix(vCol, vec3(1.0), 0.12) * 1.1, step(0.0, vHeat));
  if (FOIL) c = mix(c, vec3(1.0, 0.87, 0.55), step(0.86, abs(vHeat)));
  if (TAPE) c *= 1.0 - 0.94 * step(abs(fract(vS * 5.0) - 0.5), 0.13) * step(mod(floor(vS * 5.0), 4.0) < 0.5 ? -0.9 : 0.05, vX);
  float show = vFade * smoothstep(0.3, 0.8, vS) * nearFade(vS, uAge) * mix(1.0, uGain, uBold);
  gl_FragColor = vec4(c * show, show * mix(0.7, 0.97, uBold));
  #include <colorspace_fragment>
}
`,
});
