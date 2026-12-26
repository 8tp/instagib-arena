// The noclip doors and the ceiling lamps, synthesised. Recordings may replace
// them one day; they are complete without.
import { glide, perc, type NoiseBank, type Voice } from './core';

const sweep = (v: Voice, buf: AudioBuffer, t: number, f0: number, f1: number, q: number, amp: number, a: number, d: number) => {
  const n = v.noise(buf, t, t + a + d + 0.05);
  const bp = v.filter('bandpass', f0, q);
  glide(bp.frequency, t, f0, f1, a + d);
  n.connect(bp);
  const g = v.gain(0, v.out);
  bp.connect(g);
  perc(g.gain, t, amp, a, d);
};
const tone = (v: Voice, type: OscillatorType, t: number, f0: number, f1: number, amp: number, a: number, d: number) => {
  const o = v.osc(type, f0, t, t + a + d + 0.05);
  glide(o.frequency, t, f0, f1, a + d);
  const g = v.gain(0, v.out);
  o.connect(g);
  perc(g.gain, t, amp, a, d);
};

// Levels are set against somebody landing at the same distance (preview.ts):
// through is plainly louder, stir as loud. Most of both is above 150 Hz, where a
// laptop's speakers still play.

// Somebody goes through: the air pulled in, then a soft slam with no echo of its own.
export function doorThrough(v: Voice, bank: NoiseBank) {
  const { t } = v;
  sweep(v, bank.pink, t, 420, 2600, 1.6, 0.3, 0.07, 0.05);
  sweep(v, bank.pink, t + 0.07, 1700, 260, 0.9, 0.52, 0.004, 0.3);
  tone(v, 'sine', t + 0.07, 150, 48, 0.07, 0.003, 0.26);
  tone(v, 'triangle', t + 0.05, 330, 247, 0.03, 0.03, 0.5);
}

// Somebody is about to come out: a breath that leans in.
export function doorStir(v: Voice, bank: NoiseBank) {
  const { t } = v;
  sweep(v, bank.pink, t, 380, 1500, 2, 0.65, 0.3, 0.12);
  tone(v, 'triangle', t, 165, 262, 0.045, 0.3, 0.14);
}

// A block of lamps goes out: a relay lets go, and the hum runs down.
export function lampsOut(v: Voice, bank: NoiseBank) {
  const { t } = v;
  sweep(v, bank.white, t, 2600, 1500, 2.5, 0.3, 0.0008, 0.03);
  tone(v, 'sine', t, 190, 80, 0.1, 0.002, 0.16);
  tone(v, 'triangle', t + 0.01, 240, 96, 0.03, 0.01, 0.5);
}

// … and strikes again: two ticks of the starter, then the tube rings.
export function lampsOn(v: Voice, bank: NoiseBank) {
  const { t } = v;
  for (const [at, amp] of [[0, 0.7], [0.13, 0.5], [0.3, 1]] as const) {
    sweep(v, bank.white, t + at, 4200, 3000, 5, amp * 0.8, 0.0006, 0.022);
    tone(v, 'sine', t + at, 2350, 2290, amp * 0.03, 0.001, 0.18);
  }
  tone(v, 'triangle', t + 0.3, 236, 240, 0.028, 0.08, 0.6);
}
