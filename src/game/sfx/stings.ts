// ── Medal stings ─────────────────────────────────────────────────────────────
// A short rising figure per medal, under the announcer's voice (and on its own
// when the announcer is off). The multi-kill ladder climbs one step per extra
// kill, so you can hear how long the chain is before the voice gets to it.
// They sit in the 0.6–3 kHz gap above the voice's body and are over in half a
// second, except victory and defeat.
import { glide, perc, type NoiseBank, type Voice } from './core';

export type StingKind = 'multi' | 'streak';
/** One-off stings, by the clip or medal they belong to. */
export type StingName =
  | 'first-blood' | 'headshot' | 'jump-shot' | 'comeback'
  | 'match-point' | 'victory' | 'defeat' | 'objective' | 'reward';

const st = (semitones: number) => 2 ** (semitones / 12);
// E minor pentatonic from E5, one entry per chain length (2, 3, 4 …).
const LADDER = [0, 3, 5, 7, 10, 12, 15, 17, 19];
const E5 = 659.26;

/** A struck-metal note: a triangle with a detuned twin and a fast bright partial. */
function strike(v: Voice, out: AudioNode, at: number, f: number, amp: number, d: number) {
  for (const cents of [-5, 5]) {
    const o = v.osc('triangle', f * 2 ** (cents / 1200), at, at + d + 0.03);
    const g = v.gain(0, out);
    o.connect(g);
    perc(g.gain, at, amp, 0.002, d);
  }
  const p = v.osc('sine', f * 2.76, at, at + d * 0.4 + 0.02);
  const pg = v.gain(0, out);
  p.connect(pg);
  perc(pg.gain, at, amp * 0.45, 0.001, d * 0.35);
}

/** A soft low hit that gives the figure weight without touching the voice. */
function thud(v: Voice, bank: NoiseBank, at: number, amp: number) {
  const o = v.osc('sine', 150, at, at + 0.3);
  glide(o.frequency, at, 150, 52, 0.12);
  const g = v.gain(0, v.out);
  o.connect(g);
  perc(g.gain, at, amp, 0.002, 0.24);
  const n = v.noise(bank.white, at, at + 0.04);
  const hp = v.filter('highpass', 3000);
  n.connect(hp);
  const ng = v.gain(0, v.out);
  hp.connect(ng);
  perc(ng.gain, at, amp * 0.6, 0.0005, 0.03);
}

/** Chain sting: the step before, then this one, brighter and heavier each time. */
export function multiSting(v: Voice, bank: NoiseBank, chain: number) {
  const i = Math.max(0, Math.min(LADDER.length - 1, Math.floor(chain) - 2));
  const heat = i / (LADDER.length - 1);
  const t = v.t;
  const prev = E5 * st(i > 0 ? LADDER[i - 1] : -5);
  const here = E5 * st(LADDER[i]);
  thud(v, bank, t, 0.22 + 0.2 * heat);
  strike(v, v.out, t, prev, 0.07, 0.12);
  strike(v, v.out, t + 0.06, here, 0.12, 0.34 + 0.2 * heat);
  if (chain >= 4) strike(v, v.out, t + 0.06, here * st(7), 0.05 + 0.03 * heat, 0.3);
  if (chain >= 6) strike(v, v.out, t + 0.12, here * 2, 0.05, 0.4);
}

/** Streak: a power-chord swell through an opening low-pass; one whole tone up per milestone. */
export function streakSting(v: Voice, level: number) {
  const t = v.t;
  const lvl = Math.max(1, Math.min(5, level));
  const root = 110 * st((lvl - 1) * 2);
  const lp = v.filter('lowpass', 500, 2);
  glide(lp.frequency, t, 500, 2600 + 500 * lvl, 0.25);
  const g = v.gain(0, v.out);
  lp.connect(g);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.08, t + 0.06);
  g.gain.setTargetAtTime(0, t + 0.12, 0.14);
  for (const r of [1, 1.4983, 2, 2.004]) v.osc('sawtooth', root * r, t, t + 0.9).connect(lp);
  strike(v, v.out, t + 0.1, root * 8, 0.05 + 0.01 * lvl, 0.35);
}

export function sting(v: Voice, bank: NoiseBank, name: StingName) {
  const t = v.t;
  const out = v.out;
  switch (name) {
    case 'first-blood':
      thud(v, bank, t, 0.4);
      strike(v, out, t + 0.02, 440, 0.1, 0.25);
      strike(v, out, t + 0.1, 659.3, 0.11, 0.45);
      return;
    case 'headshot':
      strike(v, out, t, 1568, 0.08, 0.1);
      strike(v, out, t + 0.05, 2093, 0.09, 0.28);
      return;
    case 'jump-shot': {
      const o = v.osc('triangle', 520, t, t + 0.3);
      glide(o.frequency, t, 520, 1318, 0.12);
      const g = v.gain(0, out);
      o.connect(g);
      perc(g.gain, t, 0.13, 0.01, 0.25);
      strike(v, out, t + 0.1, 1318.5, 0.07, 0.25);
      return;
    }
    case 'comeback':
      [392, 523.3, 659.3, 784].forEach((f, i) => strike(v, out, t + i * 0.07, f, 0.08 + i * 0.01, i === 3 ? 0.6 : 0.16));
      return;
    case 'match-point':
      for (const at of [0, 0.16]) {
        thud(v, bank, t + at, 0.34);
        strike(v, out, t + at, 587.3, 0.1, at ? 0.5 : 0.14);
      }
      return;
    case 'objective':
      strike(v, out, t, 523.3, 0.09, 0.18);
      strike(v, out, t + 0.09, 784, 0.1, 0.4);
      return;
    case 'reward':
      [659.3, 987.8, 1318.5].forEach((f, i) => strike(v, out, t + i * 0.08, f, 0.09, i === 2 ? 0.7 : 0.2));
      return;
    case 'victory':
      // A rising fifth, held: root and fifth, then the octave on top.
      thud(v, bank, t, 0.3);
      chord(v, t, [130.8, 261.6, 329.6], 0.45);
      thud(v, bank, t + 0.34, 0.32);
      chord(v, t + 0.34, [196, 392, 493.9, 784], 1.0);
      strike(v, out, t + 0.34, 1568, 0.05, 0.8);
      return;
    case 'defeat':
      // A falling minor third, dark.
      thud(v, bank, t, 0.28);
      chord(v, t, [146.8, 293.7, 349.2], 0.5, 1100);
      chord(v, t + 0.42, [123.5, 246.9, 293.7], 0.95, 700);
      return;
  }
}

function chord(v: Voice, t: number, notes: number[], d: number, bright = 2200) {
  const lp = v.filter('lowpass', bright, 0.9);
  const g = v.gain(0, v.out);
  lp.connect(g);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.055, t + 0.02); // well under the voice that rides on it
  g.gain.setTargetAtTime(0, t + d * 0.35, d * 0.25);
  for (const f of notes) for (const c of [-6, 6]) v.osc('sawtooth', f * 2 ** (c / 1200), t, t + d * 1.8).connect(lp);
}
