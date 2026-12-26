// The play-of-the-game title sound: a low strike as the picture lands, a quick
// climb, and an open chord as the robot stands in front of it.
const LAND = 0.2; // (as in ui/replay-cards.css)
const STANDS = 0.46;

function voice(ctx: AudioContext, out: AudioNode, type: OscillatorType, hz: number, at: number, len: number, gain: number, cut: number) {
  const o = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = hz;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(cut, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.25), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(f).connect(g).connect(out);
  o.start(at);
  o.stop(at + len + 0.02);
  return o;
}

export function playTitleSting(ctx: AudioContext, out: AudioNode) {
  const t = ctx.currentTime + LAND;
  const D = 73.42; // D2
  const strike = voice(ctx, out, 'sine', D * 1.6, t, 0.7, 0.5, 900);
  strike.frequency.exponentialRampToValueAtTime(D * 0.75, t + 0.35);
  voice(ctx, out, 'sawtooth', D * 2, t, 0.8, 0.09, 1400);
  // D – A – D, into the chord.
  [0.04, 0.12, 0.19].forEach((s, i) => voice(ctx, out, 'triangle', D * [4, 6, 8][i], t + s, 0.2, 0.12, 3800));
  const hit = t + STANDS - LAND;
  voice(ctx, out, 'sine', D, hit, 1.3, 0.42, 500);
  for (const [k, g] of [[2, 0.1], [3, 0.08], [4, 0.08], [6, 0.06], [9, 0.045]] as const) {
    voice(ctx, out, 'sawtooth', D * k, hit, 1.5, g, 3200);
    voice(ctx, out, 'triangle', D * k * 1.003, hit, 1.5, g, 5200);
  }
}
