// What a rail sounds like where it lands: on the map (by what the wall is made of) and in
// a robot (it breaks, it isn't wet). Synthesis on the shared Voice/NoiseBank.
import type { Stuff } from '../fx/surfaces';
import { glide, perc, rr, type NoiseBank, type Voice } from './core';

function tone(v: Voice, type: OscillatorType, at: number, f: number, amp: number, d: number, f1?: number, attack = 0.001) {
  const o = v.osc(type, f, at, at + d + 0.05);
  if (f1) glide(o.frequency, at, f, f1, d);
  const g = v.gain(0, v.out);
  o.connect(g);
  perc(g.gain, at, amp, attack, d);
}

function puff(v: Voice, buf: AudioBuffer, kind: BiquadFilterType, at: number, f: number, q: number, amp: number, d: number, attack = 0.0006) {
  const n = v.noise(buf, at, at + d + 0.08);
  const fl = v.filter(kind, f, q);
  n.connect(fl);
  const g = v.gain(0, v.out);
  fl.connect(g);
  perc(g.gain, at, amp, attack, d);
}

// Small things landing: each a click with a pitch, later ones quieter.
function patter(v: Voice, bank: NoiseBank, count: number, from: number, until: number, f0: number, f1: number, amp: number, q = 7) {
  for (let i = 0; i < count; i++) {
    const at = from + (until - from) * Math.pow((i + rr(0.1, 0.9)) / count, 1.3);
    puff(v, bank.white, 'bandpass', v.t + at, rr(f0, f1), q, amp * (1 - (0.7 * i) / count), rr(0.012, 0.03));
  }
}

export function wallHit(v: Voice, bank: NoiseBank, stuff: Stuff) {
  const t = v.t;
  switch (stuff) {
    case 'wood':
      // A dull knock, then splinters.
      tone(v, 'sine', t, rr(200, 235), 0.55, 0.11, 150);
      tone(v, 'triangle', t, rr(420, 480), 0.2, 0.06, 360);
      puff(v, bank.pink, 'bandpass', t, 520, 2.2, 1.5, 0.06);
      puff(v, bank.white, 'highpass', t, 2600, 0.8, 0.3, 0.012);
      return patter(v, bank, 4, 0.05, 0.3, 900, 2200, 0.7);
    case 'metal': {
      // A plate that rings: partials that don't line up, the high ones gone first.
      const f = rr(410, 560);
      const parts = [[1, 0.17, 0.42], [2.76, 0.13, 0.3], [5.4, 0.08, 0.16], [8.93, 0.05, 0.08]];
      for (const [k, amp, d] of parts) tone(v, 'sine', t, f * k * rr(0.99, 1.01), amp, d);
      puff(v, bank.white, 'highpass', t, 3200, 0.8, 0.65, 0.018);
      puff(v, bank.pink, 'bandpass', t, 760, 1.4, 0.9, 0.04);
      return puff(v, bank.white, 'highpass', t + 0.015, 6000, 0.7, 0.16, 0.2); // sparks
    }
    case 'tile':
      puff(v, bank.white, 'highpass', t, 4200, 0.8, 0.65, 0.014);
      puff(v, bank.white, 'bandpass', t, rr(2300, 2900), 3.5, 0.9, 0.05);
      tone(v, 'sine', t, rr(2100, 2500), 0.09, 0.09);
      tone(v, 'sine', t, 170, 0.3, 0.07, 90);
      return patter(v, bank, 6, 0.06, 0.48, 2600, 5200, 0.55, 12);
    case 'soft':
      // Plaster and carpet: a thud with nothing to ring.
      tone(v, 'sine', t, 150, 0.45, 0.1, 75);
      puff(v, bank.pink, 'lowpass', t, 760, 0.8, 1.3, 0.08);
      return puff(v, bank.pink, 'bandpass', t + 0.01, 1700, 0.8, 0.35, 0.12);
    case 'grass':
      tone(v, 'sine', t, 120, 0.45, 0.1, 62);
      puff(v, bank.pink, 'lowpass', t, 520, 0.8, 1.5, 0.1);
      return patter(v, bank, 5, 0.08, 0.42, 500, 1300, 0.6, 3);
    default:
      // Stone: a crack with weight behind it, then grit coming down.
      puff(v, bank.white, 'highpass', t, 2600, 0.8, 0.7, 0.016);
      puff(v, bank.pink, 'bandpass', t, rr(950, 1300), 1.2, 1.4, 0.055);
      tone(v, 'sine', t, 150, 0.42, 0.09, 66);
      return patter(v, bank, 5, 0.07, 0.42, 1500, 3600, 0.5);
  }
}

/**
 * A robot coming apart: the blow, a hollow body between 200 and 800 Hz, the shell
 * cracking, then its parts landing about when you see them land. A headshot rings.
 * `detail` < 1 (someone else's) keeps the blow, the body and two parts.
 */
export function robotBreak(v: Voice, bank: NoiseBank, headshot: boolean, detail: number, layer?: { buf: AudioBuffer; gain: number; rate: number }) {
  const t = v.t;
  const full = detail >= 1;
  if (layer) v.sample(layer.buf, t, layer.rate).connect(v.gain(layer.gain * 0.6, v.out));
  // The blow.
  tone(v, 'sine', t, 118, 0.5, 0.2, 42, 0.002);
  // The hollow body: the part small speakers can play.
  puff(v, bank.pink, 'bandpass', t, 330, 1.1, 1.9, 0.09, 0.002);
  tone(v, 'triangle', t, rr(285, 320), 0.2, 0.09, 190, 0.002);
  puff(v, bank.pink, 'bandpass', t, 720, 1.6, 1.1, 0.07, 0.002);
  // The shell.
  puff(v, bank.white, 'highpass', t, 2800, 0.8, full ? 0.5 : 0.3, 0.02);
  if (full) {
    puff(v, bank.white, 'bandpass', t + 0.042, rr(1500, 1900), 2.5, 0.7, 0.05); // it tears (gibs.ts holds it that long)
    const f = rr(560, 660);
    for (const [k, amp, d] of [[1, 0.07, 0.16], [2.4, 0.05, 0.12], [4.1, 0.03, 0.08]]) tone(v, 'sine', t + 0.042, f * k, amp, d);
  }
  // The parts come down.
  const n = full ? 7 : 2;
  for (let i = 0; i < n; i++) {
    const at = t + 0.3 + 0.55 * Math.pow((i + rr(0, 0.8)) / n, 1.2);
    const f = rr(480, 1500), amp = 0.75 * (1 - (0.65 * i) / n);
    puff(v, bank.white, 'bandpass', at, f, 9, amp, 0.025);
    tone(v, 'sine', at, f * 1.51, 0.035 * amp, 0.05);
  }
  if (headshot) {
    puff(v, bank.white, 'highpass', t, 4200, 0.8, 0.6, 0.03);
    // A bell, not a beep: the head is a hollow can.
    for (const [k, amp, d] of [[1, 0.13, 0.32], [1.52, 0.07, 0.22], [2.63, 0.05, 0.12]]) tone(v, 'sine', t + 0.002, 1760 * k, amp, d);
  }
}
