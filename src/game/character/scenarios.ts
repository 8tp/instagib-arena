// Analytic entity trajectories (position / yaw / pitch over time) for the labs and
// for tests/robot-measure.ts. No imports: it must load without a browser.

export type Sample = { x: number; y: number; z: number; yaw: number; pitch: number };
export type Scenario = { dur: number; at(t: number, out: Sample): void; death?: number };

const G = 25;
function ballistic(t: number, t0: number, vy0: number): number {
  const u = t - t0;
  if (u <= 0) return 0;
  const y = vy0 * u - 0.5 * G * u * u;
  return y > 0 ? y : 0;
}

export const SCEN: Record<string, Scenario> = {
  idle: { dur: 6, at: (_t, o) => set(o, 0, 0, 0) },
  walk: { dur: 4, at: (t, o) => set(o, 0, 0, -3 * t) },
  jog: { dur: 4, at: (t, o) => set(o, 0, 0, -6 * t) },
  run: { dur: 4, at: (t, o) => set(o, 0, 0, -10 * t) },
  sprint: { dur: 4, at: (t, o) => set(o, 0, 0, -12 * t) },
  strafeR: { dur: 4, at: (t, o) => set(o, 10 * t, 0, 0) },
  strafeL: { dur: 4, at: (t, o) => set(o, -10 * t, 0, 0) },
  back: { dur: 4, at: (t, o) => set(o, 0, 0, 8 * t) },
  diag: { dur: 4, at: (t, o) => set(o, 7 * t, 0, -7 * t) },
  backdiag: { dur: 4, at: (t, o) => set(o, 6 * t, 0, 6 * t) },
  // run, jump at 1.0 s (vy 9), land ~1.72 s
  jump: { dur: 3, at: (t, o) => set(o, 0, ballistic(t, 1, 9), -10 * t) },
  // standing jump
  hop: { dur: 3, at: (t, o) => set(o, 0, ballistic(t, 1, 9), 0) },
  // run off a 3 m ledge at 1.0 s (landing hard)
  fall: { dur: 3, at: (t, o) => set(o, 0, t < 1 ? 3 : Math.max(0, 3 - 0.5 * G * (t - 1) ** 2), -9 * t) },
  // dash burst at 1.0 s for 0.15 s
  dash: {
    dur: 3,
    at: (t, o) => {
      const d = t < 1 ? 10 * t : t < 1.15 ? 10 + 22 * (t - 1) : 13.3 + 10 * (t - 1.15);
      set(o, 0, 0, -d);
    },
  },
  // jump toward a wall on the right, kick off it at 1.35 s (away = −X, up)
  walljump: {
    dur: 3,
    at: (t, o) => {
      if (t < 1) return set(o, 6 * t, 0, -6 * t);
      if (t < 1.35) return set(o, 6 * t, ballistic(t, 1, 9), -6 * t);
      const y1 = ballistic(1.35, 1, 9);
      const u = t - 1.35;
      const y = Math.max(0, y1 + 7 * u - 0.5 * G * u * u);
      set(o, 6 * 1.35 - 8 * u, y, -6 * t);
    },
  },
  // aim yaw sweeps 100° while standing still
  turn: { dur: 4, at: (t, o) => set(o, 0, 0, 0, t < 1 ? 0 : Math.min(1, (t - 1) / 0.6) * 1.75) },
  // aim pitch sweep while standing
  aim: { dur: 4, at: (t, o) => set(o, 0, 0, 0, 0, Math.sin(t * 1.2) * 1.1) },
  // idle, then gibbed at 1.0 s
  gib: { dur: 3, death: 1.0, at: (t, o) => set(o, 0, 0, t < 1 ? -10 * t : -10) },
};

function set(o: Sample, x: number, y: number, z: number, yaw = 0, pitch = 0): void {
  o.x = x;
  o.y = y;
  o.z = z;
  o.yaw = yaw;
  o.pitch = pitch;
}
