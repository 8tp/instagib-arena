// From how far the right stick is pushed to how fast the view turns. The page and the
// server run the same lines, so that the server can check what a stick could have done:
// nothing is imported here, and nothing in here knows where anybody stands.

export type StickSettings = {
  dead: number; // of the stick's way: nothing inside of it
  full: number; // … from here on it is all the way
  curve: readonly [number, number]; // how much of the speed at 30 % and at 70 % of the way between the two
  turn: number; // °/s sideways, all the way
  tilt: number; // … up and down
  edge: number; // °/s sideways on top, held against the edge (up and down its share, never more)
  edgeWait: number; // s until that begins
  edgeRise: number; // s until it is all there
  zoom: number; // how much of all that is left, zoomed in
  invert: boolean; // up is down
  assist: boolean; // wants the aim assist; it isn't in here (src/pad/assist.ts)
};
type Num = Exclude<keyof StickSettings, 'curve' | 'invert' | 'assist'>;
export const STICK_LIMITS: Record<Num, readonly [min: number, max: number, step: number]> = {
  dead: [0, 0.4, 0.01], full: [0.6, 1, 0.01], turn: [60, 600, 10], tilt: [40, 480, 10], edge: [0, 300, 10], edgeWait: [0, 1, 0.05], edgeRise: [0, 1, 0.05], zoom: [0.2, 1, 0.05],
};
// °/s. No setting turns the view faster, in no direction.
export const STICK_MAX = STICK_LIMITS.turn[1] + STICK_LIMITS.edge[1];

export const DEFAULT_STICK: StickSettings = {
  dead: 0.1, full: 0.92, curve: [0.11, 0.53], turn: 260, tilt: 170, edge: 160, edgeWait: 0, edgeRise: 0.25, zoom: 0.6, invert: false, assist: true,
};

const within = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
// Anything at all in (typed in, sent by somebody, saved long ago), something that works out.
export function cleanStick(saved: unknown): StickSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const out: StickSettings = { ...DEFAULT_STICK };
  for (const k of Object.keys(STICK_LIMITS) as Num[]) if (isNum(s[k])) out[k] = within(s[k], STICK_LIMITS[k][0], STICK_LIMITS[k][1]);
  if (Array.isArray(s.curve) && isNum(s.curve[0]) && isNum(s.curve[1])) {
    const a = within(s.curve[0], 0, 1);
    out.curve = [a, within(s.curve[1], a, 1)];
  }
  for (const k of ['invert', 'assist'] as const) if (typeof s[k] === 'boolean') out[k] = s[k];
  return out;
}

// ── The curve ───────────────────────────────────────────────────────────────
// Through nothing, the two points and everything, without a kink and never downwards
// (Fritsch and Carlson's monotone cubic).
export const CURVE_AT = [0.3, 0.7] as const;
export function curveAt([a, b]: readonly [number, number], r: number): number {
  if (r <= 0) return 0;
  if (r >= 1) return 1;
  const [p, q] = CURVE_AT;
  const [h0, h1, h2] = [p, q - p, 1 - q];
  const [d0, d1, d2] = [a / h0, (b - a) / h1, (1 - b) / h2];
  if (r < p) return piece(r / h0, h0, 0, a, end(h0, h1, d0, d1), mid(h0, h1, d0, d1));
  if (r < q) return piece((r - p) / h1, h1, a, b, mid(h0, h1, d0, d1), mid(h1, h2, d1, d2));
  return piece((r - q) / h2, h2, b, 1, mid(h1, h2, d1, d2), end(h2, h1, d2, d1));
}
// How steep it is at a point between two pieces, and at an end.
const mid = (h0: number, h1: number, d0: number, d1: number): number => (d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1));
const end = (h0: number, h1: number, d0: number, d1: number): number => within(((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1), 0, 3 * d0);
function piece(t: number, h: number, y0: number, y1: number, m0: number, m1: number): number {
  const [t2, t3] = [t * t, t * t * t];
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * m1;
}

// ── A frame ─────────────────────────────────────────────────────────────────
// 0 inside of `dead`, 1 from `full` on, the same in every direction.
export const push = (x: number, y: number, dead: number, full: number): number => within((Math.hypot(x, y) - dead) / (full - dead), 0, 1);

export type StickState = {
  held: number; // s against the edge
  yaw: number; // rad this frame turned, to the right
  pitch: number; // … down
};
export const stickState = (): StickState => ({ held: 0, yaw: 0, pitch: 0 });

const DEG = Math.PI / 180;
// How long the extra speed was there after `t` s at the edge: its integral, so that two
// frames of 7 ms turn exactly as far as one of 14.
const extra = (t: number, wait: number, rise: number): number => {
  const on = t - wait;
  return on <= 0 ? 0 : on < rise ? (on * on) / (2 * rise) : on - rise / 2;
};
// `x` to the right and `y` down, -1 to 1, where the stick rests already taken off.
// `zoomed`: 0 not, 1 all the way in. What it turns stands in `st` afterwards.
export function stickLook(st: StickState, x: number, y: number, s: StickSettings, zoomed: number, dt: number): void {
  const r = push(x, y, s.dead, s.full);
  if (r === 0) {
    st.held = st.yaw = st.pitch = 0;
    return;
  }
  let edge = 0;
  if (r === 1) {
    edge = extra(st.held + dt, s.edgeWait, s.edgeRise) - extra(st.held, s.edgeWait, s.edgeRise);
    st.held += dt;
  } else st.held = 0;
  const far = Math.hypot(x, y);
  const much = curveAt(s.curve, r) * dt;
  const all = (1 + (s.zoom - 1) * zoomed) * DEG;
  st.yaw = (x / far) * (much * s.turn + edge * s.edge) * all;
  st.pitch = (y / far) * (much * s.tilt + edge * s.edge * Math.min(1, s.tilt / s.turn)) * all * (s.invert ? -1 : 1);
}
