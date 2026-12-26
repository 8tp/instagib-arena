// Maths that comes out the same to the last bit in Chrome, Firefox, Safari and Node.
// JavaScript leaves sin, atan2, exp, hypot … to each engine, and they do differ in
// the last bit; a bot's decision can hang on that bit, and then a run replayed on the
// server ends differently. Only + - * / and sqrt are exact everywhere, so these are
// made of nothing else. Whatever moves a player, a bot or a training robot uses them:
//
//   import * as Math from './sim-math';
//
// Pictures and sound keep the built-in Math. Kept in check by tests/sim-math.test.ts.

export const { PI, abs, ceil, floor, imul, max, min, round, sign, sqrt, trunc } = Math;

// π/2 and ln 2 in two pieces, the first short enough that a multiple of it is exact.
const HALF_PI = PI / 2;
const HALF_PI_A = 1.5707963267341256;
const HALF_PI_B = 6.077100506506192e-11;
const LN2_A = 0.6931471804855391;
const LN2_B = 7.440617110012397e-11;

// The series for sin and cos, good to the last digit up to 45°.
const sinNear = (r: number): number => {
  const q = r * r;
  return r + r * q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 + q * (-1 / 39916800 + q * (1 / 6227020800 + q * (-1 / 1307674368000)))))));
};
const cosNear = (r: number): number => {
  const q = r * r;
  return 1 - (q * 0.5 - q * q * (1 / 24 + q * (-1 / 720 + q * (1 / 40320 + q * (-1 / 3628800 + q * (1 / 479001600 + q * (-1 / 87178291200 + q / 20922789888000)))))));
};

export function sin(x: number): number {
  const k = floor(x / HALF_PI + 0.5);
  const r = x - k * HALF_PI_A - k * HALF_PI_B;
  const quarter = k & 3;
  const v = quarter & 1 ? cosNear(r) : sinNear(r);
  return quarter & 2 ? -v : v;
}

export function cos(x: number): number {
  const k = floor(x / HALF_PI + 0.5);
  const r = x - k * HALF_PI_A - k * HALF_PI_B;
  const quarter = k & 3;
  const v = quarter & 1 ? sinNear(r) : cosNear(r);
  return quarter === 1 || quarter === 2 ? -v : v;
}

export const tan = (x: number): number => sin(x) / cos(x);

// atan of 0, 1/8 … 1: from the nearest of them the rest is a short series.
const ATAN = [
  0, 0.12435499454676144, 0.24497866312686414, 0.35877067027057225, 0.4636476090008061, 0.5585993153435624, 0.6435011087932844, 0.7188299996216245,
  0.7853981633974483,
];
const atanNear = (x: number): number => {
  const k = floor(x * 8 + 0.5); // x from 0 to 1
  const c = k / 8;
  const r = (x - c) / (1 + x * c);
  const q = r * r;
  return ATAN[k] + (r + r * q * (-1 / 3 + q * (1 / 5 + q * (-1 / 7 + q * (1 / 9 + q * (-1 / 11 + q / 13))))));
};

export function atan2(y: number, x: number): number {
  const w = abs(x);
  const h = abs(y);
  let a = h <= w ? (w === 0 ? 0 : atanNear(h / w)) : HALF_PI - atanNear(w / h);
  if (x < 0 || (x === 0 && 1 / x < 0)) a = PI - a;
  return y < 0 || (y === 0 && 1 / y < 0) ? -a : a;
}

export const atan = (x: number): number => atan2(x, 1);
export const asin = (x: number): number => atan2(x, sqrt((1 - x) * (1 + x)));
export const acos = (x: number): number => atan2(sqrt((1 - x) * (1 + x)), x);

// 2^-64 … 2^64
const POWER = new Float64Array(129);
POWER[64] = 1;
for (let i = 1; i <= 64; i++) {
  POWER[64 + i] = POWER[63 + i] * 2;
  POWER[64 - i] = POWER[65 - i] / 2;
}

// For decay over time: beyond e^±44 it stops at 0 and Infinity.
export function exp(x: number): number {
  if (x < -44) return 0;
  if (x > 44) return Infinity;
  const k = floor(x / 0.6931471805599453 + 0.5);
  const r = x - k * LN2_A - k * LN2_B;
  let v = 1;
  for (let n = 13; n > 0; n--) v = 1 + (v * r) / n;
  return v * POWER[64 + k];
}

export const hypot = (x: number, y: number, z = 0): number => sqrt(x * x + y * y + z * z);
