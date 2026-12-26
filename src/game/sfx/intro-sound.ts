// What is heard in an intro (src/game/intros): its effects and its music, two files that both
// begin with its first picture. Either may be missing; without a file it is silent.
import { decodeSound } from './files';

export type IntroFiles = { sfx?: string; music?: string };

const UNDER = 0.5; // under the announcer: 6 dB down, and back this soon after
const DOWN_SEC = 0.03;
const UP_SEC = 0.12;
const LEVEL = 0.7; // they are as loud as the winner's tune, and that plays at this (music/tunes.ts)

export class IntroSound {
  private readonly made = new Map<string, AudioBuffer>();
  private playing: { src: AudioBufferSourceNode; gain: GainNode }[] = [];

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode) {}

  async load(f: IntroFiles): Promise<void> {
    await Promise.all([f.sfx, f.music].map(async (url) => {
      if (!url || this.made.has(url)) return;
      const b = await decodeSound(this.ctx, url);
      if (b) this.made.set(url, b);
    }));
  }

  /** `music: false`: somebody switched the tunes off. */
  play(f: IntroFiles, music = true): void {
    this.stop(0.05);
    const at = this.ctx.currentTime;
    for (const url of [f.sfx, music ? f.music : undefined]) {
      const buffer = url && this.made.get(url);
      if (!buffer) continue;
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buffer;
      gain.gain.value = LEVEL;
      src.connect(gain).connect(this.out);
      src.start(at);
      this.playing.push({ src, gain });
    }
  }

  /** The announcer speaks for this long. */
  duck(seconds: number): void {
    const now = this.ctx.currentTime;
    for (const { gain: { gain } } of this.playing) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(LEVEL * UNDER, now + DOWN_SEC);
      gain.setValueAtTime(LEVEL * UNDER, now + Math.max(DOWN_SEC, seconds));
      gain.linearRampToValueAtTime(LEVEL, now + Math.max(DOWN_SEC, seconds) + UP_SEC);
    }
  }

  /** What still rings is faded out. */
  stop(seconds: number): void {
    const now = this.ctx.currentTime;
    for (const { src, gain } of this.playing.splice(0)) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + seconds);
      src.stop(now + seconds + 0.02);
    }
  }
}
