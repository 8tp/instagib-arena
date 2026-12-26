// What a sample is replaced with while its file isn't loaded (or never arrives).
import { glide, perc, type NoiseBank, type Voice } from './core';
import { wallImpact } from './finisher-sfx';
import { sting, streakSting } from './stings';
import type { SampleName } from './samples';

/** Filtered noise sweeping f0 → f1. */
function wash(v: Voice, bank: NoiseBank, f0: number, f1: number, amp: number, attack: number, d: number) {
  const n = v.noise(bank.pink, v.t, v.t + attack + d + 0.05);
  const bp = v.filter('bandpass', f0, 0.8);
  glide(bp.frequency, v.t, f0, f1, attack + d);
  n.connect(bp);
  const g = v.gain(0, v.out);
  bp.connect(g);
  perc(g.gain, v.t, amp, attack, d);
}

export function standIn(v: Voice, bank: NoiseBank, name: SampleName) {
  switch (name) {
    case 'impact': return wallImpact(v, bank);
    case 'near-miss': return wash(v, bank, 6500, 1100, 1.4, 0.004, 0.16);
    case 'potg': return streakSting(v, 5);
    case 'case-open':
    case 'level-up':
    case 'achievement': return sting(v, bank, 'reward');
    case 'hill-capture': return sting(v, bank, 'objective');
    case 'hill-contested':
    case 'water-alarm': return sting(v, bank, 'match-point');
    case 'hill-tick': {
      const o = v.osc('triangle', 1175, v.t, v.t + 0.08);
      const g = v.gain(0, v.out);
      o.connect(g);
      perc(g.gain, v.t, 0.1, 0.001, 0.06);
      return;
    }
    case 'water-in': return wash(v, bank, 1800, 260, 1.8, 0.01, 0.6);
    case 'water-out': return wash(v, bank, 500, 2600, 1.2, 0.06, 0.45);
    case 'water-swim': return wash(v, bank, 380, 700, 1.2, 0.12, 0.35);
    default: // layers and beds: the sound works without them
  }
}
