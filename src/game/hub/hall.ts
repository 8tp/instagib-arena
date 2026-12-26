// The games hall: every machine in the shape and the colors its window has (screens/casino), so
// that somebody who sits down knows it again. What moves in here (pictures, lamps, numbers,
// balls, coins, shutters) is corner-fx.ts; the words are words.ts.
//
// A machine is drawn round the middle of its box: x along its front, y up, z towards whoever
// plays. Its front is at z 0.5, the picture 0.84 x 0.62 round y 1.3.
import { BILLBOARD, HALL, HALL_ROOF, HALL_THINGS, HALL_WALLS, NAMES, PLAZA_PLACES, TABLE } from '../maps/plaza';
import { corn, hotCorn } from './lot';
import type { Glows, P3, Shapes } from './shapes';

const CREAM = 0xe9dcc0, INK = 0x2a2434, RED = 0xb42c20, RUST = 0x9c4632, YELLOW = 0xf0b228, TEAL = 0x2f8f86, PLUM = 0x54406e, WINE = 0x6c2a36, CHROME = 0xb4b2ba, WOOD = 0x9a5a38, GREEN = 0x5c8a44;
const AMBER = 0xffa648, MINT = 0x46d8c4, BULB = 0xffcf7c;
const FRONT = 0.5;

const { PI, sin, cos } = Math;
const rect = (x: number, y: number, z: number, w: number, h: number): P3[] => [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]];
const BACK: P3 = [0, 1.2, -1];

// ── The cabinets ────────────────────────────────────────────────────────────
// What they have in common: the desk with its yellow button, and a frame round the picture.
function desk(s: Shapes, color: number, w = 0.56): void {
  const side = (x: number): P3[] => [[x, 0.6, FRONT - 0.02], [x, 0.6, 0.66], [x, 0.8, 0.72], [x, 0.8, FRONT - 0.02]];
  s.loft([side(-w), side(w)], color).block(-w - 0.03, 0.8, FRONT - 0.02, w + 0.03, 0.86, 0.76, CREAM);
  s.round('y', [0.32, 0.88, 0.64], 0.075, 0.02, 8, YELLOW).round('y', [-0.34, 0.875, 0.64], 0.05, 0.015, 8, INK);
}
function frame(s: Shapes, tint: number, out = 0.05, wide = 0.06): void {
  const [w, y0, y1] = [0.43, 0.98, 1.62];
  s.block(-w - wide, y0 - wide, FRONT, w + wide, y0, FRONT + out, tint).block(-w - wide, y1, FRONT, w + wide, y1 + wide, FRONT + out, tint);
  for (const k of [-1, 1]) s.block(Math.min(k * w, k * (w + wide)), y0, FRONT, Math.max(k * w, k * (w + wide)), y1, FRONT + out, tint);
}
// A lamp seen from the front only, for the many small ones.
const dot = (g: Glows, x: number, y: number, z: number, r: number, hex = BULB, level = 2.2) => g.disc('z', [x, y, z], r, hex, level, 6);

function popcorn(s: Shapes, g: Glows): void {
  const ring = (y: number, w: number, d: number): P3[] => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]];
  s.stripes(ring(0.24, 0.5, 0.46), ring(0.8, 0.55, FRONT), 5, [RED, CREAM], [0, 0.5, 0]).block(-0.55, 0.8, -0.5, 0.55, 1.68, FRONT, RED);
  for (const k of [-1, 1]) { // a cart: its wheels
    s.round('x', [k * 0.6, 0.36, 0.06], 0.36, 0.035, 14, YELLOW).round('x', [k * 0.615, 0.36, 0.06], 0.27, 0.035, 14, RED).round('x', [k * 0.63, 0.36, 0.06], 0.08, 0.035, 8, CREAM);
    for (let i = 0; i < 3; i++) s.rod([k * 0.655, 0.36 + sin((i * PI) / 3) * 0.3, 0.06 + cos((i * PI) / 3) * 0.3], [k * 0.655, 0.36 - sin((i * PI) / 3) * 0.3, 0.06 - cos((i * PI) / 3) * 0.3], 0.045, YELLOW);
  }
  desk(s, RED);
  frame(s, YELLOW);
  // the glass box on top, half full
  g.flat(rect(0, 1.86, -0.44, 1, 0.34), 0xffc070, 1.1);
  for (const x of [-0.52, 0.52]) for (const z of [-0.47, 0.47]) s.block(x - 0.03, 1.68, z - 0.03, x + 0.03, 2.04, z + 0.03, YELLOW);
  for (let i = 0; i < 9; i++) hotCorn(g, -0.4 + (i % 5) * 0.2 + (i > 4 ? 0.1 : 0), i > 4 ? 1.86 : 1.76, i > 4 ? 0.12 : 0.3 - (i % 2) * 0.12, 0.13, i);
  s.block(-0.6, 2.03, -0.52, 0.6, 2.1, 0.56, RED);
  for (let i = 0; i < 6; i++) s.block(-0.6 + i * 0.2, 1.95, 0.52, -0.5 + i * 0.2, 2.04, 0.57, CREAM);
}

// The drive-in screen with its marquee: The Late Show.
function lateShow(s: Shapes, g: Glows): void {
  s.block(-0.52, 0, -0.5, 0.52, 0.8, FRONT, PLUM).block(-0.5, 0.8, -0.48, 0.5, 1.8, FRONT, CREAM);
  for (const k of [-1, 1]) s.block(k * 0.55 - 0.05, 0, 0.36, k * 0.55 + 0.05, 1.82, 0.52, RUST).block(k * 0.55 - 0.05, 0, -0.5, k * 0.55 + 0.05, 1.82, -0.4, RUST);
  desk(s, PLUM);
  for (const y of [0.92, 1.68]) for (let i = 0; i < 8; i++) s.flat(rect(-0.4375 + i * 0.125, y, FRONT + 0.004, 0.008, 0.11), 0xa8987c, BACK); // the joints of its tiles
  // film down both sides
  for (const k of [-1, 1]) {
    const x = k * 0.504;
    const patch = (z: number, y: number, w: number, h: number, out: number, tint: number) => s.flat([[x + k * out, y - h / 2, z - w / 2], [x + k * out, y - h / 2, z + w / 2], [x + k * out, y + h / 2, z + w / 2], [x + k * out, y + h / 2, z - w / 2]], tint, [0, 1.2, 0]);
    patch(0, 1.3, 0.56, 1, 0.003, INK);
    for (let i = 0; i < 3; i++) patch(0, 0.98 + i * 0.32, 0.34, 0.26, 0.006, [0x4f8fd0, 0xe07040, 0x7a58b8][i]);
    for (let i = 0; i < 7; i++) for (const j of [-1, 1]) patch(j * 0.225, 0.88 + i * 0.14, 0.05, 0.06, 0.006, CREAM);
  }
  const hood = (z: number): P3[] => [[-0.64, 1.8, z], [0.64, 1.8, z], [0.54, 2.06, z], [-0.54, 2.06, z]];
  s.loft([hood(-0.3), hood(0.62)], PLUM).block(-0.58, 2.06, -0.32, 0.58, 2.1, 0.64, RED);
  for (let i = 0; i < 8; i++) dot(g, -0.49 + i * 0.14, 1.86, 0.625, 0.03);
  for (let i = 0; i < 7; i++) dot(g, -0.42 + i * 0.14, 2.0, 0.625, 0.03);
}

// Too much current: cooling ribs, a gauge in the red, and what jumps between its ends.
function overcharge(s: Shapes, g: Glows): void {
  const STEEL = 0x3c3a68, RIB = 0x5c5a92, HOT = 0x86d4ff;
  s.block(-0.5, 0, -0.46, 0.5, 2.1, FRONT, STEEL);
  for (const k of [-1, 1]) for (let i = 0; i < 6; i++) s.block(Math.min(k * 0.5, k * 0.6), 0.16, -0.42 + i * 0.15, Math.max(k * 0.5, k * 0.6), 1.9, -0.37 + i * 0.15, RIB);
  s.block(-0.5, 0.06, FRONT, 0.5, 0.56, FRONT + 0.02, YELLOW);
  for (let i = 0; i < 5; i++) s.flat([[-0.48 + i * 0.2, 0.06, FRONT + 0.024], [-0.38 + i * 0.2, 0.06, FRONT + 0.024], [-0.24 + i * 0.2 > 0.5 ? 0.5 : -0.24 + i * 0.2, 0.56, FRONT + 0.024], [Math.min(0.5, -0.34 + i * 0.2), 0.56, FRONT + 0.024]], INK, BACK);
  desk(s, 0x34325c);
  frame(s, YELLOW);
  s.round('z', [0, 1.88, FRONT + 0.03], 0.15, 0.04, 12, CHROME).round('z', [0, 1.88, FRONT + 0.075], 0.12, 0.006, 12, CREAM).rod([-0.02, 1.86, FRONT + 0.09], [0.075, 1.94, FRONT + 0.09], 0.018, RED);
  const spark: P3[] = [];
  for (const k of [-1, 1]) {
    for (let i = 0; i < 3; i++) s.round('y', [k * 0.36, 2.13 + i * 0.075, 0], 0.13, 0.02, 9, CREAM).round('y', [k * 0.36, 2.168 + i * 0.075, 0], 0.07, 0.018, 7, RUST);
  }
  for (let i = 0; i <= 8; i++) spark.push([-0.36 + i * 0.09, 2.4 + (i % 2 ? 0.05 : -0.04) * (i > 0 && i < 8 ? 1 : 0), 0.06]);
  g.tube(spark, 0.022, HOT, 2.6);
  for (const k of [-1, 1]) g.bulb([k * 0.36, 2.4, 0], 0.08, HOT, 2);
  for (const k of [-1, 1]) g.flat([[k * 0.3 + 0.03, 1.98, 0.505], [k * 0.3 - 0.07, 1.86, 0.505], [k * 0.3 - 0.005, 1.86, 0.505], [k * 0.3 - 0.03, 1.76, 0.505], [k * 0.3 + 0.07, 1.89, 0.505], [k * 0.3 + 0.005, 1.89, 0.505]], HOT, 1.7);
}

// The jukebox: a bow of two tubes over a dark red body, its grille below.
function jukebox(s: Shapes, g: Glows): void {
  const [R, Y] = [0.62, 1.65];
  const bow = (r: number, z: number, y0: number, n = 12): P3[] => [[-r, y0, z], ...Array.from({ length: n + 1 }, (_, i): P3 => [-cos((i / n) * PI) * r, Y + sin((i / n) * PI) * r, z]), [r, y0, z]];
  s.loft([bow(R, -0.5, 0.1), bow(R, FRONT, 0.1)], (i) => (i < 0 ? WINE : 0x7e3440)).block(-0.6, 0, -0.48, 0.6, 0.1, 0.48, INK);
  g.tube(bow(0.575, FRONT + 0.01, 0.12), 0.04, AMBER, 1.5).tube(bow(0.49, FRONT + 0.01, 0.12), 0.034, MINT, 1.3);
  frame(s, CHROME, 0.03, 0.022);
  for (const x of [-0.17, 0.17]) for (const y of [1.74, 1.86]) { // what it plays
    s.flat(rect(x * (y > 1.8 ? 0.86 : 1), y, FRONT + 0.008, 0.29, 0.09), CREAM, BACK).flat(rect(x * (y > 1.8 ? 0.86 : 1), y - 0.012, FRONT + 0.011, 0.23, 0.012), RED, BACK);
  }
  g.flat(rect(0, 0.36, FRONT + 0.012, 0.88, 0.42), [0xff9a3c, 0xff9a3c, 0xd8541e, 0xd8541e], 0.8);
  for (let i = 0; i < 9; i++) s.block(-0.42 + i * 0.105 - 0.013, 0.14, FRONT + 0.012, -0.42 + i * 0.105 + 0.013, 0.58, FRONT + 0.035, i === 4 ? RED : 0x8c5238);
  desk(s, 0x8a4a3c, 0.6);
}

// The lawn: a hedge behind white pickets, a wooden frame, two houses down the road.
function lawn(s: Shapes): void {
  s.block(-0.55, 0, -0.5, 0.55, 1.72, FRONT, 0x45703a).block(-0.6, 1.72, -0.54, 0.6, 1.8, 0.55, GREEN);
  const picket = (x: number, z: number, across: boolean) => {
    const at = (a: number, y: number, o: number): P3 => (across ? [x + o, y, z + a] : [x + a, y, z + o]);
    const ring = (o: number): P3[] => [at(-0.05, 0.03, o), at(0.05, 0.03, o), at(0.05, 0.52, o), at(0, 0.6, o), at(-0.05, 0.52, o)];
    s.loft([ring(-0.012), ring(0.012)], 0xf2ead8);
  };
  for (let i = 0; i < 8; i++) picket(-0.525 + i * 0.15, FRONT + 0.05, false);
  for (const k of [-1, 1]) for (let i = 0; i < 6; i++) picket(k * 0.6, -0.42 + i * 0.16, true);
  s.block(-0.58, 0.36, FRONT + 0.01, 0.58, 0.42, FRONT + 0.04, 0xd8ccb4);
  desk(s, WOOD);
  frame(s, WOOD, 0.06, 0.09);
  for (const [x, wall, roof] of [[-0.34, TEAL, 0xd06a40], [0.34, 0xe0a04a, 0x6e4a86]] as const) {
    s.block(x - 0.15, 1.8, -0.3, x + 0.15, 2.04, 0, wall);
    const end = (z: number): P3[] => [[x - 0.2, 2.03, z], [x + 0.2, 2.03, z], [x, 2.24, z]];
    s.loft([end(-0.34), end(0.04)], roof).flat(rect(x, 1.92, 0.004, 0.09, 0.1), 0xffe0a0, [x, 1.92, -1]);
  }
  for (const [x, z] of [[-0.1, 0.36], [0.14, 0.3], [0.46, 0.4], [-0.5, 0.3]]) s.round('y', [x, 1.82, z], 0.035, 0.012, 6, CREAM);
}

const DRAW: Record<string, (s: Shapes, g: Glows) => void> = { popcorn, double: lateShow, overcharge, poker: jukebox, mines: lawn };

function cabinets(s: Shapes, g: Glows): void {
  for (const seat of PLAZA_PLACES.seats ?? []) {
    if (!seat.screen) continue;
    const box = HALL_THINGS[`${seat.game} ${seat.z}`];
    const [x, z] = [(box[0].min.x + box[0].max.x) / 2, seat.z];
    s.on(box).at(x, 0, z, seat.screen.yaw + PI);
    g.at(x, 0, z, seat.screen.yaw + PI);
    DRAW[seat.game](s, g);
  }
}

// ── The names over them ─────────────────────────────────────────────────────
// The number stands on the dark plate in the lower half (places.ts, `pots`).
const EDGE: Record<string, number> = { popcorn: RED, double: PLUM, overcharge: 0x34325c, poker: 0x7e3440, mines: 0x4a7a4a };
function names(s: Shapes, g: Glows): void {
  for (const n of NAMES) {
    s.on(HALL_THINGS[n.game]).at(n.x, n.y, n.z, n.yaw + PI);
    g.at(n.x, n.y, n.z, n.yaw + PI);
    const [w, h] = [n.w / 2, n.h / 2], tall = n.h > 1;
    const slant = n.game === 'double' ? 0.14 : 0; // the marquee
    const end = (z: number, e = 0): P3[] => [[-w - slant + e, -h + e, z], [w + slant - e, -h + e, z], [w - slant - e, h - e, z], [-w + slant + e, h - e, z]];
    s.loft([end(-0.1), end(0.1)], EDGE[n.game]);
    if (tall) {
      s.block(-1.42, -0.56, 0.1, 1.42, 0.06, 0.108, n.game === 'double' ? RED : YELLOW);
      s.flat([[-1.38, -0.525, 0.11], [1.38, -0.525, 0.11], [1.38, 0.025, 0.11], [-1.38, 0.025, 0.11]], 0x1c1428, [0, 0, -1]);
    }
    // lamps all round
    const across = Math.round(n.w / 0.25), up = tall ? 4 : 2;
    for (let i = 0; i <= across; i++) for (const k of tall ? [1] : [-1, 1]) dot(g, (-w + 0.07 + ((n.w - 0.14) * i) / across) * (1 - (slant * k) / w), k * (h - 0.065), 0.112, 0.036, BULB, 2);
    for (let i = 0; i < up; i++) for (const k of [-1, 1]) if (tall && i < up) dot(g, k * (w - 0.045 + slant * (1 - (i * 2) / up)), -h + 0.08 + (i * (n.h - 0.3)) / up, 0.112, 0.03, BULB, 2);
    if (n.game === 'popcorn') for (let i = 0; i < 9; i++) corn(s, -1.2 + i * 0.3, h + 0.03 + (i % 3) * 0.03, 0, 0.17, i);
    if (n.game === 'overcharge') for (const k of [-1, 1]) g.flat([[k * 1.3 + 0.05, 0.5, 0.113], [k * 1.3 - 0.11, 0.3, 0.113], [k * 1.3 - 0.01, 0.3, 0.113], [k * 1.3 - 0.05, 0.13, 0.113], [k * 1.3 + 0.11, 0.35, 0.113], [k * 1.3 + 0.01, 0.35, 0.113]], 0x86d4ff, 1.9);
    if (n.game === 'double') s.at(n.x, n.y, n.z, n.yaw + PI).block(-w + 0.1, h, -0.14, w - 0.1, h + 0.06, 0.14, RED);
  }
}

// ── The board where they drop ───────────────────────────────────────────────
// A house without its front, an evening in it. The strings of lamps are corner-fx.ts's.
const PICKUPS = [YELLOW, 0xd8402c, 0xe07028, 0xc85a8c, 0x8a58c0, 0x4a70c8, 0x2f9a8c]; // from the sides in
function drop(s: Shapes, g: Glows): void {
  const board = PLAZA_PLACES.casino!.board;
  s.on(HALL_THINGS.drop).at(board.x, 0, board.z);
  g.at(board.x, 0, board.z);
  const [E, T, W] = [2.42, 3.93, 3.1]; // the eaves, the ridge, half its width there
  const roofAt = (x: number) => T - ((T - E) * Math.abs(x)) / W;
  const half = (y: number) => Math.min(2.8, ((T - y) * W) / (T - E));
  // the sky, darker the higher
  const SKY: [number, number][] = [[0.4, 0xe88a86], [0.95, 0xc8689a], [1.7, 0x7e4a9c], [2.5, 0x53378a], [3.2, 0x3c2a72], [T, 0x33245f]];
  for (let i = 0; i + 1 < SKY.length; i++) {
    const [[a, p], [b, q]] = [SKY[i], SKY[i + 1]];
    g.flat([[-half(a), a, -0.045], [half(a), a, -0.045], [half(b), b, -0.045], [-half(b), b, -0.045]], [p, p, q, q], 0.62);
  }
  g.flat([[-2.8, 0.4, -0.04], [2.8, 0.4, -0.04], [2.8, 0.9, -0.04], [1.9, 1.12, -0.04], [0.7, 0.94, -0.04], [-0.6, 1.1, -0.04], [-1.9, 0.92, -0.04], [-2.8, 1.06, -0.04]], 0x5a3c80, 0.5);
  g.disc('z', [2.05, 2.36, -0.035], 0.2, 0xfff0c8, 1.1, 14);
  // the water tower
  g.flat([[-2.6, 1.7, -0.03], [-2.24, 1.7, -0.03], [-2.24, 1.98, -0.03], [-2.42, 2.1, -0.03], [-2.6, 1.98, -0.03]], 0xd8603a, 0.7);
  for (const x of [-2.56, -2.42, -2.28]) g.flat(rect(x, 1.35, -0.032, 0.035, 0.75), 0x4a2c58, 0.6);
  const rows = 12, gx = board.w / (rows + 2.4), gy = (board.h - 0.75) / rows, top = board.y + board.h / 2 - 0.4; // as corner-fx.ts lays its pins
  for (let r = 0; r < rows; r++) g.flat(rect(0, top - r * gy + 0.05, 0.02, (r + 2.7) * gx, 0.014), 0x1a1230, 1);
  // the house
  for (const k of [-1, 1]) {
    s.block(k * 2.88 - 0.1, 0, -0.1, k * 2.88 + 0.1, roofAt(2.88), 0.42, TEAL);
    const slab = (z: number, d: number): P3[] => [[k * W, E, z], [0, T, z], [0, T - d, z], [k * W, E - d, z]];
    s.loft([slab(-0.1, 0.15), slab(0.44, 0.15)], RED).loft([slab(0.44, 0.17), slab(0.48, 0.17)], CREAM);
  }
  // who catches them
  for (let k = 0; k < 13; k++) {
    const x = (k - 6) * gx, c = PICKUPS[Math.min(k, 12 - k)];
    s.block(x - 0.145, 0.47, 0.06, x + 0.145, 0.6, 0.34, c).block(x - 0.115, 0.6, 0.06, x + 0.115, 0.71, 0.18, c);
    for (const j of [-1, 1]) s.block(x + j * 0.1 - 0.03, 0.4, 0.24, x + j * 0.1 + 0.03, 0.48, 0.345, INK);
    s.flat(rect(x, 0.535, 0.344, 0.13, 0.07), CREAM, [x, 0.5, 0]);
  }
  // its desk
  s.block(-2.98, 0, -0.04, 2.98, 0.34, 0.46, 0x2a7a72).block(-3.02, 0.34, -0.04, 3.02, 0.4, 0.5, CREAM);
  for (const x of [-2.8, -0.95, 0.95, 2.8]) s.round('z', [x, 0.17, 0.465], 0.035, 0.015, 6, CHROME);
}

// ── The card table ──────────────────────────────────────────────────────────
// The end of a diner's counter, its awning under the ceiling.
function counter(s: Shapes, g: Glows): void {
  const box = HALL_THINGS.blackjack;
  s.on(box).at(TABLE.x, 0, TABLE.z);
  g.at(TABLE.x, 0, TABLE.z);
  const [A, B, Z] = [1.56, 1.72, -0.5], n = 16;
  const top = (k: number, y: number): P3[] => Array.from({ length: n + 1 }, (_, i) => [-cos((i / n) * PI) * A * k, y, Z + sin((i / n) * PI) * B * k]);
  s.loft([top(0.8, 0.12), top(0.8, 0.82)], (i) => (i < 0 ? INK : i % 2 ? 0x843440 : 0x7a2e3a), { ends: false }).loft([top(0.82, 0), top(0.82, 0.12)], INK, { ends: false });
  s.loft([top(0.985, 0.82), top(1, 0.85), top(1, 0.91), top(0.985, 0.95)], (i, r) => (i < 0 ? 0x2f9a8e : r === 1 ? CHROME : 0xd8d2cc));
  for (let i = 0; i < 26; i++) { // its pattern
    const a = i * 2.39996, r = Math.sqrt((i + 0.6) / 27) * 0.86;
    const [x, z] = [cos(a) * r * A * 0.95, Z + 0.84 + sin(a) * r * 0.8], [c, d] = [cos(i * 1.7) * 0.055, sin(i * 1.7) * 0.055];
    s.flat([[x - c, 0.953, z - d], [x - c * 0.4 + d * 0.5, 0.953, z - d * 0.4 - c * 0.5], [x + c, 0.953, z + d], [x + c * 0.2 + d * 0.2, 0.953, z + d * 0.2 - c * 0.2]], [0x1f6a66, 0xf0c8a0, 0xe06a50][i % 3], [x, 0, z]);
  }
  // what stands on every counter
  const bottle = (x: number, z: number, c: number) => s.round('y', [x, 1.05, z], 0.042, 0.1, 8, c).round('y', [x, 1.19, z], 0.042, 0.04, 8, CREAM, 0.012);
  bottle(-1.2, -0.3, 0xd8382a);
  bottle(-1.07, -0.34, 0xf0b228);
  s.round('y', [-0.84, 1.06, -0.32], 0.042, 0.11, 8, 0xf08aa0, 0.068).round('y', [-0.84, 1.2, -0.32], 0.07, 0.04, 8, CREAM, 0.02).round('y', [-0.84, 1.26, -0.32], 0.024, 0.02, 6, RED);
  s.block(0.92, 0.96, -0.42, 1.26, 1.18, -0.2, CHROME).block(0.96, 1.0, -0.2, 1.22, 1.14, -0.19, RED).block(1.0, 1.18, -0.38, 1.2, 1.24, -0.34, 0xc89050);
  // cards: two before the dealer, two before everybody
  const card = (x: number, z: number, shut = false) => {
    s.flat([[x - 0.055, 0.957, z - 0.08], [x + 0.055, 0.957, z - 0.08], [x + 0.055, 0.957, z + 0.08], [x - 0.055, 0.957, z + 0.08]], shut ? 0xd8382a : 0xfff4e0, [x, 0, z]);
    s.flat([[x - 0.022, 0.96, z - 0.03], [x + 0.022, 0.96, z - 0.03], [x + 0.022, 0.96, z + 0.03], [x - 0.022, 0.96, z + 0.03]], shut ? CREAM : x * 97 % 1 > 0.5 ? INK : RED, [x, 0, z]);
  };
  card(-0.08, -0.24);
  card(0.07, -0.23, true);
  for (const seat of PLAZA_PLACES.seats ?? []) {
    if (seat.game !== 'blackjack') continue;
    s.at(seat.x, 0, seat.z, seat.yaw);
    card(-0.24, -1.06);
    card(-0.15, -1.09);
    for (let i = 0; i < 3; i++) s.round('y', [0.24, 0.967 + i * 0.022, -1.02], 0.045, 0.01, 8, i % 2 ? CREAM : YELLOW);
  }
  // the awning and its sign, high enough to see the board behind it
  s.on([HALL_ROOF]).at(TABLE.x, 0, TABLE.z);
  const m = 12, L = 1.8;
  for (let i = 0; i < m; i++) {
    const [a, b] = [-L + (i * 2 * L) / m, -L + ((i + 1) * 2 * L) / m], c = i % 2 ? CREAM : RED;
    s.flat([[a, 3.98, -0.5], [b, 3.98, -0.5], [b, 3.46, 0.62], [a, 3.46, 0.62]], c, [0, 3, -0.4]).flat([[a, 3.98, -0.5], [b, 3.98, -0.5], [b, 3.46, 0.62], [a, 3.46, 0.62]], c, [0, 5, 0]);
    const u = (a + b) / 2;
    for (const k of [-1, 1]) s.flat([[a, 3.46, 0.62], [b, 3.46, 0.62], [b, 3.37, 0.62], [u + 0.08, 3.31, 0.62], [u - 0.08, 3.31, 0.62], [a, 3.37, 0.62]], c, [u, 3.4, 0.62 - k]);
  }
  s.block(-1.4, 3.52, 0.5, 1.4, 3.96, 0.58, TEAL);
  for (const x of [-1.05, 1.05]) { // two lamps over it
    s.rod([x, 3.98, -0.1], [x, 2.72, -0.1], 0.02, INK).round('y', [x, 2.62, -0.1], 0.2, 0.1, 10, RED, 0.05);
    g.bulb([x, 2.51, -0.1], 0.07, BULB, 2.4);
  }
}

// Half a metre high, without anything to trip over. One walks through them.
function stools(s: Shapes): void {
  for (const { x, z, yaw, stand } of PLAZA_PLACES.seats ?? []) {
    if (stand) continue;
    s.on(null).at(x + Math.sin(yaw) * 0.15, 0, z + Math.cos(yaw) * 0.15); // its front edge is 0.1 m before the hips
    s.round('y', [0, 0.02, 0], 0.2, 0.02, 10, 0x86848e, 0.17).round('y', [0, 0.2, 0], 0.045, 0.18, 6, 0x86848e, 0.045, false);
    s.round('y', [0, 0.405, 0], 0.24, 0.025, 12, 0x86848e).round('y', [0, 0.465, 0], 0.25, 0.035, 12, 0xa82018, 0.2);
  }
}

// ── The house itself ────────────────────────────────────────────────────────
function curtain(s: Shapes, from: P3, to: P3, inside: P3): void { // hangs in folds
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]], l = Math.hypot(dx, dz), n = Math.round(l / 0.17);
  const [ox, oz] = [(inside[0] - from[0]) * (dx ? 0 : 1), (inside[2] - from[2]) * (dz ? 0 : 1)], o = Math.hypot(ox, oz) || 1;
  const p = (i: number, y: number): P3 => [from[0] + (dx * i) / n + (ox / o) * (0.03 + (i % 2) * 0.09), y, from[2] + (dz * i) / n + (oz / o) * (0.03 + (i % 2) * 0.09)];
  const away: P3 = [from[0] - ox, 1.8, from[2] - oz];
  for (let i = 0; i < n; i++) s.flat([p(i, 0.04), p(i + 1, 0.04), p(i + 1, 3.72), p(i, 3.72)], i % 2 ? 0x8a2f3c : 0x702533, away);
}
function house(s: Shapes, g: Glows): void {
  const { x0, x1, z0, z1, porch } = HALL, [west, north, east] = HALL_WALLS;
  const [w, nn, e] = [x0 + 0.3, z0 + 0.4, x1 - 0.3], mid: P3 = [TABLE.x, 1.8, TABLE.z];
  s.at();
  g.at();
  s.on([west]);
  curtain(s, [w, 0, nn], [w, 0, z1 - 0.2], mid);
  s.on([north]);
  curtain(s, [w, 0, nn], [TABLE.x - 2.9, 0, nn], mid);
  curtain(s, [TABLE.x + 2.9, 0, nn], [e, 0, nn], mid);
  s.on([east]);
  curtain(s, [e, 0, nn], [e, 0, -19.4], mid);
  // a golden rail over them
  s.on([west]).block(w, 3.7, nn, w + 0.16, 3.98, z1 - 0.2, 0xc88a30).on([east]).block(e - 0.16, 3.7, nn, e, 3.98, -19.4, 0xc88a30);
  s.on([north]).block(w, 3.7, nn, TABLE.x - 2.4, 3.98, nn + 0.16, 0xc88a30).block(TABLE.x + 2.4, 3.7, nn, e, 3.98, nn + 0.16, 0xc88a30);
  // lamps in rows under the ceiling, as before every old cinema
  s.on([HALL_ROOF]);
  for (const x of [-41.4, -39.3, -35.1, -33, -30]) {
    const from = x > x1 ? -18.6 : nn + 0.5;
    s.block(x - 0.05, 3.94, from - 0.3, x + 0.05, 3.99, z1 - 0.4, 0xc88a30);
    for (let z = from; z < z1 - 0.5; z += 1.25) g.bulb([x, 3.88, z], 0.07, BULB, 2);
  }
  // round its edge: a cream band between two tubes, orange and green as on the jukebox
  const [a, b] = [3.93, 4.66];
  s.block(x0, a, z1, porch + 0.1, b, z1 + 0.1, CREAM).block(porch, a, z0, porch + 0.1, b, z1, CREAM);
  for (const [y, c] of [[b + 0.03, RED], [a - 0.03, RED]] as const) s.block(x0 - 0.02, y - 0.05, z1 - 0.02, porch + 0.14, y + 0.05, z1 + 0.15, c).block(porch, y - 0.05, z0, porch + 0.15, y + 0.05, z1, c);
  for (const [y, hex] of [[4.54, AMBER], [4.05, MINT]] as const) {
    g.at().tube([[x0 + 0.1, y, z1 + 0.11], [TABLE.x - 1.75, y, z1 + 0.11]], 0.045, hex, 1.6).tube([[TABLE.x + 1.75, y, z1 + 0.11], [porch, y, z1 + 0.11]], 0.045, hex, 1.6);
    g.at(porch + 0.11, 0, (z0 + z1) / 2, PI / 2).tube([[-(z1 - z0) / 2, y, 0], [(z1 - z0) / 2, y, 0]], 0.045, hex, 1.6);
  }
  g.at();
  // its name, in lamps
  s.block(TABLE.x - 1.75, 3.86, z1 + 0.1, TABLE.x + 1.75, 4.74, z1 + 0.17, CREAM);
  for (let i = 0; i <= 14; i++) for (const y of [3.93, 4.67]) dot(g, TABLE.x - 1.68 + i * 0.24, y, z1 + 0.18, 0.045);
  for (let i = 1; i < 4; i++) for (const k of [-1, 1]) dot(g, TABLE.x + k * 1.68, 3.93 + i * 0.185, z1 + 0.18, 0.045);
}

// ── On the roof ─────────────────────────────────────────────────────────────
// The number (places.ts, `most`) is as tall as a car is long. All of it is only there while the hall is open.
function billboard(s: Shapes, g: Glows): void {
  const { min, max } = BILLBOARD, z = max.z, mid = (min.x + max.x) / 2;
  s.on([BILLBOARD]).at();
  g.at();
  const field = PLAZA_PLACES.casino!.most!;
  const edge = (e: number): P3[] => rect(field.x, field.y, 0, field.w + 0.3 + e * 2, field.h + 0.2 + e * 2);
  g.flat(edge(0.14).map(([x, y]): P3 => [x, y, z + 0.02]), RED, 0.9).flat(edge(0).map(([x, y]): P3 => [x, y, z + 0.035]), 0x241634, 0.7);
  for (let i = 0; i <= 18; i++) for (const y of [min.y + 0.24, max.y - 0.2]) g.disc('z', [min.x + 0.26 + ((max.x - min.x - 0.52) * i) / 18, y, z + 0.05], 0.11, BULB, 2.4, 7);
  for (let i = 1; i < 8; i++) for (const x of [min.x + 0.26, max.x - 0.26]) g.disc('z', [x, min.y + 0.24 + ((max.y - min.y - 0.44) * i) / 8, z + 0.05], 0.11, BULB, 2.4, 7);
  for (const k of [-1, 1]) { // a coin on either side of the word
    const c = mid + k * 5.5;
    g.disc('z', [c, 6.72, z + 0.03], 0.62, 0xc88a20, 1.1, 18).disc('z', [c, 6.72, z + 0.04], 0.52, 0xffc42e, 1.25, 18);
    g.flat([[c + 0.1, 7.1, z + 0.05], [c - 0.22, 6.66, z + 0.05], [c - 0.02, 6.66, z + 0.05], [c - 0.1, 6.34, z + 0.05], [c + 0.22, 6.8, z + 0.05], [c + 0.02, 6.8, z + 0.05]], 0xfff4d8, 1.3);
  }
}

// `glows` are the hall's own: switched off, they go out with it.
export function drawHall(s: Shapes, glows: Glows): void {
  house(s, glows);
  cabinets(s, glows);
  names(s, glows);
  drop(s, glows);
  counter(s, glows);
  stools(s);
  billboard(s, glows);
  s.on(null).at();
}
