// The ears for Backrooms: every room has its own hum and floor, and downstairs a
// second reverb takes over from the first. Fetched with the map (doors/sounds.ts),
// so the menu never pays for it.
import { Voice, type NoiseBank, type VoiceCat } from './core';
import type { Ears, SfxEngine } from './engine';
import { makeImpulse, type SpatialOpts } from './mixer';
import { FAR_ROOM, LIST, NEAR_ROOM, roomAt } from './rooms-audio';
import { doorStir, doorThrough, lampsOn, lampsOut } from './rooms-sfx';

type Sound = { play: (v: Voice, bank: NoiseBank) => void; cat: VoiceCat; space: SpatialOpts };
// Through and stir are what a player goes by near a door: heard as far as a frag
// and as a jump, and never quieter than somebody landing.
const LAMP: SpatialOpts = { ref: 8, rolloff: 1, max: 60, send: 0.3 };
const SOUNDS = {
  through: { play: doorThrough, cat: 'remote', space: { ref: 5, rolloff: 1.2, max: 70, send: 0.3 } },
  stir: { play: doorStir, cat: 'remote', space: { ref: 3, rolloff: 1.3, max: 45, send: 0.15 } },
  out: { play: lampsOut, cat: 'impact', space: LAMP },
  strike: { play: lampsOn, cat: 'impact', space: LAMP },
} as const satisfies Record<string, Sound>;
export type RoomSoundName = keyof typeof SOUNDS;

export class Rooms implements Ears {
  private room: number;
  private next: number;
  private since = 0;
  private low: boolean;
  private readonly near: GainNode;
  private readonly far: GainNode;
  private readonly tiled: ConvolverNode;

  constructor(private readonly e: SfxEngine) {
    const m = e.mixer;
    this.room = this.next = roomAt(m.lx, m.ly, m.lz);
    m.setRoom(NEAR_ROOM);
    this.low = m.lowSpec;
    this.near = e.ctx.createGain();
    this.far = e.ctx.createGain();
    this.tiled = e.ctx.createConvolver();
    this.tiled.buffer = this.impulse();
    const k = LIST[this.room].far;
    this.near.gain.value = 1 - k;
    this.far.gain.value = (k * FAR_ROOM.wet) / NEAR_ROOM.wet;
    m.convolver.disconnect();
    m.convolver.connect(this.near).connect(m.wet);
    m.reverbIn.connect(this.tiled).connect(this.far).connect(m.wet);
    void e.samples.load('water');
  }

  private impulse(): AudioBuffer {
    return makeImpulse(this.e.ctx, this.low ? 0.7 : FAR_ROOM.seconds, FAR_ROOM.predelay, FAR_ROOM.damp);
  }

  hear(x: number, y: number, z: number) {
    const now = this.e.ctx.currentTime;
    const k = roomAt(x, y, z);
    if (k !== this.next) {
      this.next = k;
      this.since = now;
    }
    // (Not for the quarter second somebody spends in a doorway.)
    if (k === this.room || now - this.since < 0.25) return;
    this.room = k;
    const { far } = LIST[k];
    this.near.gain.setTargetAtTime(1 - far, now, 0.17);
    this.far.gain.setTargetAtTime((far * FAR_ROOM.wet) / NEAR_ROOM.wet, now, 0.17);
    if (this.low !== this.e.mixer.lowSpec) {
      this.low = this.e.mixer.lowSpec;
      this.tiled.buffer = this.impulse();
    }
    this.e.rebed(0.8);
  }

  floor(x: number, y: number, z: number) {
    return LIST[roomAt(x, y, z)].surface;
  }

  bed() {
    return LIST[this.room].bed;
  }

  play(name: RoomSoundName, x: number, y: number, z: number, volume: number, at?: number) {
    const { e } = this;
    if (at === undefined && e.ctx.state !== 'running') return; // asleep: dropped, not saved up
    const { play, cat, space } = SOUNDS[name];
    const d = e.mixer.audible(x, y, z, space.max);
    if (d < 0) return;
    const v = new Voice(e.ctx, at ?? e.ctx.currentTime, volume);
    play(v, e.bank);
    e.mixer.spatial(v, x, y, z, d, space);
    e.commit(v, cat);
  }

  leave() {
    const m = this.e.mixer;
    m.reverbIn.disconnect(this.tiled);
    this.tiled.disconnect();
    this.far.disconnect();
    this.near.disconnect();
    m.convolver.disconnect();
    m.convolver.connect(m.wet);
  }
}
