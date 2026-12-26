// The sound that calls somebody to a match found for them. It has to be as loud with the
// menu's sounds switched off as with them on, and silent only at volume 0.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// Just enough of an AudioContext to follow a sound to the speakers.
class Knob { value = 1; setValueAtTime() { return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } setTargetAtTime() { return this; } cancelScheduledValues() { return this; } }
class Node {
  to: Node[] = [];
  gain = new Knob(); frequency = new Knob(); detune = new Knob(); Q = new Knob(); playbackRate = new Knob();
  threshold = new Knob(); knee = new Knob(); ratio = new Knob(); attack = new Knob(); release = new Knob();
  constructor(readonly kind: string) {}
  connect(to: Node) { this.to.push(to); return to; }
  disconnect() {} addEventListener() {}
  start() { started.push(this); }
  stop() {}
}
let started: Node[] = [];
class Context {
  state = 'running'; currentTime = 1; sampleRate = 100; destination = new Node('speakers');
  createGain = () => new Node('gain'); createOscillator = () => new Node('sound'); createBufferSource = () => new Node('sound');
  createBiquadFilter = () => new Node('filter'); createDynamicsCompressor = () => new Node('compressor');
  createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
  resume = async () => {};
  decodeAudioData = async () => { throw new Error('no files here'); };
}
Object.assign(globalThis, { window: Object.assign(globalThis.window ?? {}, { AudioContext: Context, setTimeout, clearTimeout }), fetch: async () => { throw new Error('no files here'); } });
const { playCall, playUi, setUiVolume, unlockUiAudio } = await import('../src/game/audio');

// What each sound goes through, and the volume of the last knob before the compressor.
const heard = (play: () => void) => {
  started = [];
  play();
  return started.map((s) => {
    const way = [s];
    while (way.at(-1)!.to[0]) way.push(way.at(-1)!.to[0]);
    const at = way.findIndex((n) => n.kind === 'compressor');
    return { end: way.at(-1)!.kind, volume: at > 0 ? way[at - 1].gain.value : null };
  });
};

test('the call: the same way and volume with the menu’s sounds on and off', () => {
  unlockUiAudio();
  setUiVolume(0.7, 1, 0.7);
  const on = heard(() => playCall('matchOn'));
  assert.ok(on.length > 0 && on.every((s) => s.end === 'speakers' && s.volume! > 0), JSON.stringify(on));
  setUiVolume(0, 1, 0.7); // the menu's sounds off
  assert.deepEqual(heard(() => playCall('matchOn')), on);
  assert.deepEqual(heard(() => playUi('uiClick')), []); // and they stay off
  setUiVolume(0, 1, 0); // no volume at all
  assert.deepEqual(heard(() => playCall('matchOn')), []);
});
