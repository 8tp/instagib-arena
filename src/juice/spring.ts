// Damped springs, solved exactly for each step, so they land the same at 30 and
// at 144 frames a second. `hz` = how fast, `damp` = 1 no overshoot, 0.4 bouncy.
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public hz = 4,
    public damp = 0.6,
    public to = x,
  ) {}

  step(dt: number): number {
    const w = this.hz * Math.PI * 2;
    const z = Math.min(0.999, this.damp);
    const wd = w * Math.sqrt(1 - z * z);
    const e = Math.exp(-z * w * dt);
    const c = Math.cos(wd * dt);
    const s = Math.sin(wd * dt);
    const x0 = this.x - this.to;
    const b = (this.v + z * w * x0) / wd;
    const x1 = e * (x0 * c + b * s);
    this.v = e * ((b * wd - z * w * x0) * c - (x0 * wd + z * w * b) * s);
    this.x = this.to + x1;
    return this.x;
  }

  // Shove it without moving the target.
  kick(v: number): this {
    this.v += v;
    return this;
  }
  snap(x: number): this {
    this.x = this.to = x;
    this.v = 0;
    return this;
  }
  get still(): boolean {
    return Math.abs(this.x - this.to) < 0.0015 && Math.abs(this.v) < 0.02;
  }
}

// The set the menus use, so every screen feels like the same material.
export const FEEL = {
  bump: { hz: 5.5, damp: 0.42 }, // a counter taking a coin
  land: { hz: 4.2, damp: 0.5 }, // something heavy coming to rest
  slide: { hz: 3.4, damp: 0.86 }, // lines and rows moving over
  soft: { hz: 2.2, damp: 0.95 }, // cameras
} as const;

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const ease = {
  linear: (k: number) => k,
  in: (k: number) => k * k,
  in3: (k: number) => k * k * k,
  out: (k: number) => 1 - (1 - k) * (1 - k),
  out3: (k: number) => 1 - (1 - k) ** 3,
  out5: (k: number) => 1 - (1 - k) ** 5,
  inOut: (k: number) => k * k * (3 - 2 * k),
  // Overshoots by about 10% and settles.
  back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
};
export type Ease = (k: number) => number;
