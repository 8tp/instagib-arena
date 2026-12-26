// What a Parting Shot sounds like to whoever it hit: over their own death sound and never louder.
// The engine calls it once, on the first picture (engine.ts, `parting`). Every one is a single
// recorded mix, timed to its picture in ui/kill-screen.tsx: move one and the other has to follow.
// The synthesised ones below stand in, on the same moments, while a file isn't there.
import type { PartingKind } from '../parting';
import { rr, vary, type NoiseBank, type Voice } from './core';
import { lay, puff, tone, type Layer } from './death-sfx';

/** The red border is the death sound alone. */
export type PartingSound = Exclude<PartingKind, 'red'>;

export function partingShot(v: Voice, bank: NoiseBank, kind: PartingSound, file?: Layer) {
  if (file) return lay(v, file, v.t, v.out);
  v.out.gain.value *= LEVEL[kind];
  STAND_INS[kind](v, bank);
}

/** `count` times between `from` and `until`, a little uneven, each somewhere left or right. */
function spread(v: Voice, count: number, from: number, until: number, one: (at: number, to: AudioNode, left: number) => void) {
  for (let i = 0; i < count; i++) {
    const to = v.pan(rr(-0.8, 0.8));
    to.connect(v.out);
    one(v.t + from + ((until - from) * (i + rr(0, 0.8))) / count, to, 1 - i / count);
  }
}
const glass = (v: Voice, to: AudioNode, at: number, amp: number) => {
  const f = rr(2400, 5200);
  tone(v, to, 'sine', at, f, f, 0.1, amp, 0.22, 0.001);
  tone(v, to, 'sine', at, f * 1.53, f * 1.53, 0.1, amp * 0.6, 0.12, 0.001);
};
const drip = (v: Voice, to: AudioNode, at: number, f: number, amp: number) => tone(v, to, 'sine', at, f, f * 2, 0.08, amp, 0.12, 0.004);
const thud = (v: Voice, bank: NoiseBank, at: number, f: number, amp: number) => {
  tone(v, v.out, 'triangle', at, f, f * 0.45, 0.1, amp, 0.18, 0.001);
  puff(v, v.out, bank.pink, 'bandpass', at, f * 3, f * 2, 0.9, amp * 1.6, 0.12);
};
const squeak = (v: Voice, to: AudioNode, at: number, f0: number, f1: number, amp: number, d: number) => {
  const lp = v.filter('lowpass', 4200);
  lp.connect(to);
  tone(v, lp, 'sawtooth', at, f0, f1, d, amp, d * 2.5, 0.008);
};

/** Brings each stand-in to the loudness of its recording. */
const LEVEL: Record<PartingSound, number> = {
  shattered: 1.8, splat: 1.7, frostbite: 4.4, signal: 0.85, denied: 1.3, bite: 3.2, ducks: 3, swallowed: 0.86, curtains: 1.4,
};

const STAND_INS: Record<PartingSound, (v: Voice, bank: NoiseBank) => void> = {
  shattered(v, bank) {
    puff(v, v.out, bank.white, 'highpass', v.t, 2200, 2200, 0.8, 0.9, 0.16);
    thud(v, bank, v.t, 420, 0.4);
    spread(v, 4, 0, 0.06, (at, to) => glass(v, to, at, 0.16));
    spread(v, 14, 0.4, 0.85, (at, to, left) => glass(v, to, at, 0.1 + 0.12 * left)); // the pieces fall
  },
  splat(v, bank) {
    const t = v.t + 0.04;
    puff(v, v.out, bank.white, 'bandpass', t, 2600, 500, 0.8, 1.5, 0.24);
    thud(v, bank, t, vary(400, 0.12), 0.5);
    puff(v, v.out, bank.pink, 'bandpass', v.t + 0.15, 1500, 380, 3, 1.1, 0.8, 0.08); // and runs down
    spread(v, 4, 0.4, 0.85, (at, to) => drip(v, to, at, rr(420, 700), 0.16));
  },
  frostbite(v, bank) {
    spread(v, 26, 0, 0.36, (at, to, left) => puff(v, to, bank.white, 'bandpass', at, rr(3000, 8000), 3000, 3, 0.4 + 0.9 * left, 0.025, 0.0005));
    for (const f of [2093, 3136, 4186]) tone(v, v.out, 'sine', v.t + 0.02, f, f, 0.3, 0.05, 0.6, 0.05);
    spread(v, 4, 0.55, 0.85, (at, to) => drip(v, to, at, rr(850, 1400), 0.16));
  },
  signal(v, bank) {
    const { t } = v;
    const on = v.gain(1, v.out);
    for (const [at, to] of [[0.05, 0.3], [0.08, 1], [0.12, 0.3], [0.16, 1], [0.25, 0]]) on.gain.setValueAtTime(to, t + at);
    v.noise(bank.white, t, t + 0.26).connect(v.gain(0.55, on));
    for (const [at, d] of [[0.05, 0.03], [0.12, 0.04]]) v.osc('sine', 1000, t + at, t + at + d).connect(v.gain(0.3, v.out));
    puff(v, v.out, bank.white, 'bandpass', t + 0.25, 2200, 900, 0.8, 1.6, 0.05); // the switch
    tone(v, v.out, 'triangle', t + 0.26, 5200, 260, 0.2, 0.4, 0.34);
    puff(v, v.out, bank.white, 'highpass', t + 0.42, 3000, 3000, 0.8, 0.4, 0.03);
  },
  denied(v, bank) {
    puff(v, v.out, bank.pink, 'bandpass', v.t, 500, 2200, 1, 0.5, 0.09, 0.07); // coming down
    puff(v, v.out, bank.white, 'bandpass', v.t + 0.09, 1900, 1200, 0.8, 1.9, 0.06);
    thud(v, bank, v.t + 0.09, 330, 0.9);
    for (const [at, amp] of [[0.135, 0.3], [0.17, 0.22], [0.2, 0.14]]) thud(v, bank, v.t + at, 620, amp);
  },
  bite(v, bank) {
    for (const [at, side] of [[0.03, -0.55], [0.16, 0.5], [0.29, 0.35]]) {
      const to = v.pan(side);
      to.connect(v.out);
      for (let i = 0; i < 7; i++) puff(v, to, bank.white, 'bandpass', v.t + at + i * rr(0.009, 0.014), rr(900, 3600), 900, 1.6, 1.5 - i * 0.14, 0.02, 0.0005);
      tone(v, to, 'triangle', v.t + at, vary(280, 0.1), 130, 0.07, 0.4, 0.1);
    }
    spread(v, 8, 0.36, 0.7, (at, to, left) => puff(v, to, bank.white, 'bandpass', at, rr(2000, 4500), 2000, 4, 0.5 * left, 0.02)); // crumbs
  },
  ducks(v) {
    const k = vary(1, 0.08);
    [784, 988, 1175, 1568].forEach((f, i) => {
      const to = v.pan([-0.6, 0.55, -0.15, 0.7][i]);
      to.connect(v.out);
      squeak(v, to, v.t + 0.04 + 0.08 * i, f * k, f * k * 1.2, 0.34, 0.07);
    });
    spread(v, 3, 0.41, 0.66, (at, to) => squeak(v, to, at, 990 * k, 1130 * k, 0.17, 0.06)); // they bob
    squeak(v, v.out, v.t + 0.72, 990 * k, 540 * k, 0.24, 0.2); // and go under
  },
  swallowed(v, bank) {
    const { t } = v;
    puff(v, v.out, bank.pink, 'bandpass', t, 300, 1500, 1.2, 1.2, 0.42, 0.38);
    tone(v, v.out, 'triangle', t, 190, 980, 0.4, 0.2, 0.05, 0.4);
    tone(v, v.out, 'triangle', t + 0.42, 640, 130, 0.12, 0.9, 0.3, 0.006); // the gulp
    tone(v, v.out, 'triangle', t + 0.52, 300, 170, 0.12, 0.5, 0.25, 0.01);
    puff(v, v.out, bank.pink, 'bandpass', t + 0.55, 900, 320, 1, 0.8, 0.34, 0.08);
  },
  curtains(v, bank) {
    const ring = (at: number, to: AudioNode, amp: number) => {
      const f = rr(2300, 4200);
      tone(v, to, 'sine', at, f, f, 0.05, amp, 0.08, 0.001);
      tone(v, to, 'sine', at, f * 1.47, f * 1.47, 0.05, amp * 0.6, 0.06, 0.001);
    };
    spread(v, 10, 0, 0.2, (at, to) => ring(at, to, 0.22));
    puff(v, v.out, bank.pink, 'bandpass', v.t, 1300, 500, 0.8, 1, 0.26, 0.12);
    thud(v, bank, v.t + 0.2, 210, 0.5); // shut
    puff(v, v.out, bank.pink, 'bandpass', v.t + 0.28, 600, 1200, 0.8, 0.9, 0.5, 0.16);
    spread(v, 12, 0.28, 0.8, (at, to, left) => ring(at, to, 0.08 + 0.1 * left));
  },
};
