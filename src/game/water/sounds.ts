// The pool on the game's audio: what sfx.ts asks for, as samples, a loop and a
// line. The running match puts it in place (setWaterSound) and takes it out.
import { audio, type LoopHandle } from '../audio';
import type { WaterSound } from './sfx';

// Louder or quieter than the file: a small body, a big one, a rail, a plume.
const LEVEL = { in: 0.75, 'in-big': 1.25, out: 1, swim: 1, wade: 0.6, shot: 0.45, plume: 0.9 } as const;
const SAMPLE = {
  in: 'water-in', 'in-big': 'water-in', shot: 'water-in', plume: 'water-in',
  out: 'water-out', swim: 'water-swim', wade: 'water-swim',
} as const;
// The pumps push up through the middle of the well, and it drains there too.
const DRAIN_LEVEL = 0.7;
const STEP = 0.04;

// `over`: the match is, so the alarm stays quiet (a replay runs the tide again).
export function poolSounds(well: { x: number; y: number; z: number }, over: () => boolean): WaterSound {
  let pump: LoopHandle | null = null;
  let heard = 0;
  let rise = 0;
  let drain = 0;
  const flow = () => {
    const v = Math.max(rise, drain * DRAIN_LEVEL);
    if (v <= 0) {
      pump?.stop(0.6);
      pump = null;
      heard = 0;
    } else if (!pump) {
      pump = audio.loop('water-pump', v, well); // null until the match can be heard
      heard = v;
    } else if (Math.abs(v - heard) > STEP) pump.volume(heard = v);
  };
  return {
    world: (name, x, y, z, volume) => audio.world(SAMPLE[name], x, y, z, volume * LEVEL[name]),
    under: (on) => audio.underwater(on),
    pumps() {
      if (over()) return;
      audio.ui('water-alarm');
      audio.say('water-rising');
    },
    rising(v) { rise = v; flow(); },
    draining(v) { drain = v; flow(); },
  };
}
