// Your own death, and the camera that leaves your head for whoever did it. The heaviest
// moment of a match: the engine sends all of this past the water, the replay filter and
// every duck (Mixer.blow) and turns the rest of the world down under it (Mixer.drop).
import { clamp, glide, perc, rr, vary, type NoiseBank, type Voice } from './core';

/** A recorded layer (samples.ts). Without its file the synthesised part stands alone. */
export type Layer = { buf: AudioBuffer; gain: number; rate: number } | undefined;

// Soft clipping: it turns weight below 100 Hz into tones a laptop can play, and holds
// the blow at one level instead of a spike the limiter would take away.
let bent: Float32Array<ArrayBuffer> | null = null;
function drive(v: Voice, to: AudioNode = v.out): WaveShaperNode {
  bent ??= Float32Array.from({ length: 2048 }, (_, i) => Math.tanh(((i / 2047) * 2 - 1) * 2.2) / Math.tanh(2.2));
  const s = v.ctx.createWaveShaper();
  s.curve = bent;
  s.connect(to);
  return s;
}

export function lay(v: Voice, l: Layer, at: number, to: AudioNode, gain = 1) {
  if (l) v.sample(l.buf, at, l.rate).connect(v.gain(l.gain * gain, to));
}

export function tone(v: Voice, to: AudioNode, type: OscillatorType, at: number, f0: number, f1: number, fall: number, amp: number, d: number, attack = 0.002) {
  const o = v.osc(type, f0, at, at + d + 0.06);
  glide(o.frequency, at, f0, f1, fall);
  const g = v.gain(0, to);
  o.connect(g);
  perc(g.gain, at, amp, attack, d);
}

export function puff(v: Voice, to: AudioNode, buf: AudioBuffer, kind: BiquadFilterType, at: number, f0: number, f1: number, q: number, amp: number, d: number, attack = 0.001) {
  const n = v.noise(buf, at, at + d + 0.08);
  const fl = v.filter(kind, f0, q);
  if (f1 !== f0) glide(fl.frequency, at, f0, f1, d);
  n.connect(fl);
  const g = v.gain(0, to);
  fl.connect(g);
  perc(g.gain, at, amp, attack, d);
}

/** Pieces of a robot coming down left and right of you: a clank each, later ones quieter. */
function pieces(v: Voice, bank: NoiseBank, count: number, from: number, until: number, amp: number) {
  let side = rr(0, 1) < 0.5 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    const at = v.t + from + (until - from) * Math.pow((i + rr(0.1, 0.9)) / count, 1.25);
    const k = amp * (1 - (0.65 * i) / count);
    const to = v.pan(side * rr(0.35, 0.85));
    to.connect(v.out);
    side = -side;
    const f = rr(340, 900);
    puff(v, to, bank.white, 'bandpass', at, f * 2.1, f * 2.1, 4, k, 0.035);
    tone(v, to, 'sine', at, f, f * 0.97, 0.1, 0.16 * k, 0.12);
    tone(v, to, 'sine', at, f * 2.76, f * 2.7, 0.07, 0.08 * k, 0.07);
  }
}

/** Air coming up past your ears. */
function bubbles(v: Voice, count: number, from: number, until: number, amp: number) {
  for (let i = 0; i < count; i++) {
    const at = v.t + from + (until - from) * Math.pow((i + rr(0, 0.9)) / count, 0.8);
    const f = rr(260, 760);
    const to = v.pan(rr(-0.6, 0.6));
    to.connect(v.out);
    tone(v, to, 'sine', at, f, f * rr(1.5, 2), 0.06, amp * rr(0.5, 1), 0.07, 0.006);
  }
}

/**
 * You got railed:
 *  1. the slug going in: a dry crack and a short zip down, no ring (your own shot rings)
 *  2. the blow: a long sub drop and a mid punch, bent so small speakers carry it, and a rumble
 *  3. your robot in pieces around you, once the camera has seen it burst (0.3 s)
 *  4. its motors running down: everything about a frag of yours goes up, this goes down
 * `wet`: under water, where the pieces sink and the air leaves you.
 */
export function deathHit(v: Voice, bank: NoiseBank, wet: boolean, blow?: Layer, parts?: Layer, water?: Layer) {
  const t = v.t;
  // All of the weight up front, then out of the way of the pieces.
  const fall = v.gain(1, v.out);
  fall.gain.setValueAtTime(1, t + 0.06);
  fall.gain.setTargetAtTime(0.3, t + 0.06, 0.07);
  const hit = drive(v, fall);

  puff(v, v.out, bank.white, 'highpass', t, 1700, 1700, 0.8, 0.85, 0.045, 0.0006);
  tone(v, hit, 'sawtooth', t, 2900, 130, 0.06, 0.5, 0.09, 0.0008);

  const b = t + 0.012;
  lay(v, blow, b, hit, 1);
  const f = vary(1, 0.05);
  tone(v, hit, 'sine', b, 104 * f, 31, 0.34, 0.6, 0.8, 0.003);
  tone(v, hit, 'triangle', b, 232 * f, 74, 0.2, 0.42, 0.3);
  puff(v, hit, bank.pink, 'bandpass', b, 430 * f, 210, 0.8, 1.5, 0.27, 0.002);
  puff(v, hit, bank.pink, 'bandpass', b, 1050 * f, 600, 1.1, 0.8, 0.16, 0.002);
  puff(v, v.out, bank.brown, 'lowpass', b + 0.05, 420, 90, 0.7, 0.42, 1.4, 0.08);

  lay(v, parts, t + 0.4, v.out, wet ? 0.55 : 1);
  pieces(v, bank, parts ? 5 : 9, 0.42, wet ? 1.1 : 1.4, parts ? 1 : 1.7);

  const lp = v.filter('lowpass', 1500, 2.2);
  glide(lp.frequency, t, 1500, 190, 1.05);
  const down = v.gain(0, v.out);
  perc(down.gain, t + 0.03, 0.3, 0.05, 1.7);
  const beat = v.gain(0.65); // the coils skip, slower and slower
  lp.connect(beat).connect(down);
  const lfo = v.osc('square', 26, t, t + 1.25);
  glide(lfo.frequency, t, 26, 6, 1.1);
  const skip = v.gain(0.35);
  lfo.connect(skip);
  skip.connect(beat.gain);
  for (const [k, side] of [[1, -0.4], [1.012, 0.4]]) {
    const o = v.osc('sawtooth', 415 * f * k, t, t + 1.25);
    glide(o.frequency, t, 415 * f * k, 46 * k, 1.05);
    o.connect(v.pan(side)).connect(lp);
  }

  if (wet) {
    lay(v, water, t + 0.09, v.out);
    bubbles(v, water ? 8 : 16, 0.25, 1.5, 0.22);
  }
}

/** The camera flies from you to them in `sec` seconds and settles: air going past, then a soft stop. */
export function camZoom(v: Voice, bank: NoiseBank, sec: number) {
  const t = v.t;
  const s = clamp(sec, 0.15, 3);
  const land = t + s;
  for (const side of [-0.55, 0.55]) {
    const n = v.noise(bank.pink, t, land + 0.4);
    const bp = v.filter('bandpass', 260, 0.9);
    glide(bp.frequency, t, 260, vary(1500, 0.08), s * 0.55);
    bp.frequency.exponentialRampToValueAtTime(320, land + 0.12);
    const g = v.gain(0);
    n.connect(bp).connect(g).connect(v.pan(side)).connect(v.out);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.4, t + s * 0.25);
    g.gain.linearRampToValueAtTime(1.25, t + s * 0.55); // (the camera is fastest about there)
    g.gain.setTargetAtTime(0, t + s * 0.65, 0.05 + s * 0.12);
  }
  tone(v, v.out, 'sine', land - 0.02, 96, 58, 0.14, 0.22, 0.34, 0.018);
  puff(v, v.out, bank.pink, 'bandpass', land - 0.02, 420, 260, 1, 0.4, 0.16, 0.015);
}

/** Your robot coming apart right in front of the camera, and the pieces after it. */
export function camBurst(v: Voice, bank: NoiseBank, layer?: Layer) {
  const t = v.t;
  const hit = drive(v);
  lay(v, layer, t, hit, 1);
  const f = vary(1, 0.06);
  tone(v, hit, 'sine', t, 126 * f, 40, 0.2, 0.55, 0.4);
  puff(v, hit, bank.pink, 'bandpass', t, 560 * f, 300, 0.9, 1.6, 0.26, 0.002);
  puff(v, v.out, bank.white, 'highpass', t, 2400, 2400, 0.8, 0.45, 0.05);
  puff(v, v.out, bank.white, 'bandpass', t + 0.035, 1900, 900, 2, 0.8, 0.12); // sheet metal tearing
  pieces(v, bank, layer ? 7 : 10, 0.14, 1.15, 0.8);
}
