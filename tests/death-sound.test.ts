// Your own death: the loudest sound of a match, heard through nothing, and the world it
// turns down always comes back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PARTING_KINDS } from '../src/game/parting';
import { SfxEngine } from '../src/game/sfx/engine';

// Just enough of an AudioContext to follow a sound to the speakers and a knob through time.
class Knob {
  steps: { at: number; to: number }[] = [];
  constructor(public value = 1) {}
  setValueAtTime(to: number, at: number) { this.steps.push({ at, to }); return this; }
  linearRampToValueAtTime(to: number, at: number) { return this.setValueAtTime(to, at); }
  exponentialRampToValueAtTime(to: number, at: number) { return this.setValueAtTime(to, at); }
  setTargetAtTime(to: number, at: number) { return this.setValueAtTime(to, at); }
  cancelScheduledValues(from: number) { this.steps = this.steps.filter((s) => s.at < from); return this; }
  last() { return this.steps.reduce((a, b) => (b.at >= a.at ? b : a), { at: -1, to: this.value }).to; }
}
class Node {
  to: (Node | Knob)[] = [];
  gain = new Knob(); frequency = new Knob(); detune = new Knob(); Q = new Knob(); playbackRate = new Knob(); pan = new Knob();
  threshold = new Knob(); knee = new Knob(); ratio = new Knob(); attack = new Knob(); release = new Knob();
  stopped = Infinity;
  constructor(readonly kind: string) {}
  connect<T extends Node | Knob>(to: T): T { this.to.push(to); return to; }
  disconnect() {}
  start() {}
  stop(at: number) { this.stopped = at; }
}
const make = (kind: string) => () => new Node(kind);
class Context {
  currentTime = 1; sampleRate = 200; destination = new Node('speakers');
  createGain = make('gain'); createOscillator = make('osc'); createBufferSource = make('source'); createBiquadFilter = make('filter');
  createConvolver = make('hall'); createDynamicsCompressor = make('limiter'); createWaveShaper = make('shaper'); createStereoPanner = make('pan');
  createBuffer = (_: number, n: number) => ({ duration: n / 200, getChannelData: () => new Float32Array(n) });
}
const start = () => {
  const ctx = new Context();
  const e = new SfxEngine(ctx as unknown as BaseAudioContext);
  return { ctx, e, m: e.mixer as unknown as Record<'medium' | 'dropGain' | 'replayGain' | 'blow' | 'sfxBus', Node> };
};
/** Every node between a sound and the speakers. */
function through(n: Node, seen = new Set<Node | Knob>()) {
  for (const t of n.to) if (!seen.has(t)) { seen.add(t); if (t instanceof Node) through(t, seen); }
  return seen;
}

test('your death is heard past the water, the replay and every duck; a frag of yours is not', () => {
  const { e, m } = start();
  const own = through(e.death(1, true).out as unknown as Node);
  for (const n of ['medium', 'dropGain', 'replayGain', 'sfxBus'] as const) assert.ok(!own.has(m[n]), n);
  assert.ok(own.has(m.blow));
  const frag = through(e.kill(false).out as unknown as Node);
  for (const n of ['medium', 'dropGain', 'replayGain', 'sfxBus'] as const) assert.ok(frag.has(m[n]), n);
});

test('the effects volume holds for it too', () => {
  const { e, m } = start();
  e.setSfxVolume(0.3);
  assert.deepEqual([m.blow.gain.value, m.sfxBus.gain.value], [0.3, 0.3]);
});

test('the world drops, and comes back by itself or at once when you are back', () => {
  const { ctx, e, m } = start();
  e.death();
  const drop = m.dropGain.gain;
  assert.ok(Math.min(...drop.steps.map((s) => s.to)) < 0.1);
  assert.equal(drop.last(), 1);
  assert.ok(Math.max(...drop.steps.map((s) => s.at)) <= ctx.currentTime + 2.4 + 1e-9);
  ctx.currentTime += 0.2;
  e.killcam('end');
  assert.equal(drop.last(), 1);
  assert.ok(Math.max(...drop.steps.map((s) => s.at)) <= ctx.currentTime + 0.1 + 1e-9);
});

test("the killcam's end: safe at any moment, silences its own sounds and never the hit", () => {
  const { ctx, e } = start();
  e.killcam('end');
  const hit = e.death();
  const all = (v: { srcs: AudioScheduledSourceNode[] }) => v.srcs.map((s) => (s as unknown as Node).stopped);
  const before = all(hit);
  ctx.currentTime += 0.4;
  e.killcam('burst');
  e.killcam('zoom', 0.6);
  ctx.currentTime += 0.2;
  e.killcam('end');
  assert.deepEqual(all(hit), before);
  assert.ok(hit.end > ctx.currentTime + 0.5);
  ctx.currentTime += 0.8; // …once the hit itself is over, its tail may go
  e.killcam('end');
  assert.ok(hit.end <= ctx.currentTime + 0.11);
});

test('a fight cannot cut it short', () => {
  const { ctx, e } = start();
  const hit = e.death();
  for (let i = 0; i < 12; i++) { ctx.currentTime += 0.02; e.railShot(); e.kill(true); }
  assert.ok(hit.end > ctx.currentTime + 0.5);
});

test('a Parting Shot: every kind but the red border, over the death sound, until the end', () => {
  const { ctx, e, m } = start();
  for (const kind of PARTING_KINDS) {
    const live = (e.mixer as unknown as { live: { srcs: unknown[]; out: unknown; end: number }[] }).live;
    live.length = 0;
    e.parting(kind);
    assert.equal(live.length, kind === 'red' ? 0 : 1, kind);
    if (kind === 'red') continue;
    const [v] = live;
    const way = through(v.out as Node);
    assert.ok(v.srcs.length > 0 && way.has(m.blow) && !way.has(m.sfxBus) && !way.has(m.medium), kind);
    ctx.currentTime += 0.3;
    e.killcam('end');
    assert.ok(v.srcs.every((s) => (s as Node).stopped <= ctx.currentTime + 0.3), `${kind} ends`);
  }
});

test('on a weak machine too, nothing of the killcam cuts the hit short', () => {
  const { ctx, e } = start();
  e.setLowSpec(true);
  const hit = e.death();
  const before = hit.srcs.map((s) => (s as unknown as Node).stopped);
  e.parting('shattered');
  ctx.currentTime += 0.35;
  e.killcam('zoom', 0.6);
  e.killcam('burst');
  assert.deepEqual(hit.srcs.map((s) => (s as unknown as Node).stopped), before);
});
