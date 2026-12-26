// ── Recorded-style effects ───────────────────────────────────────────────────
// Short files for the sounds a synth can't fake (docs/audio.md says which won and
// why). Everything here has a synthesised stand-in (stand-ins.ts), so a file that
// is late or missing is never silence. Files: /sounds/sfx/<name>_<n>.mp3.
import { decodeSound, inParallel, soundFile } from './files';
import type { SpatialOpts } from './mixer';
import type { VoiceCat } from './core';

/** Files are fetched a set at a time, when something is about to need them. */
export type SampleSet = 'match' | 'menu' | 'feat' | 'case' | 'hill' | 'water' | 'cars' | 'parting';

export type Sample = {
  set: SampleSet;
  /** Variants on disk. */
  n: number;
  /** Level that sits right beside the synthesised sounds. */
  gain: number;
  /** ± pitch variation per play (0.03 = half a semitone). Effects only, never the voice. */
  vary: number;
  /** Where it goes when it has no place in the world: your own body, or the interface. */
  bus: 'body' | 'hud';
  cat: VoiceCat;
  /** How it carries when it does. */
  space: SpatialOpts;
  loop?: boolean;
  /** Its files are in this folder of /sounds instead of sfx/. */
  from?: 'corner';
};

const NEAR: SpatialOpts = { ref: 5, rolloff: 1.2, max: 70, send: 0.3 }; // same as a frag
const BODY: SpatialOpts = { ref: 3, rolloff: 1.3, max: 45, send: 0.15 }; // same as a jump
const STEP: SpatialOpts = { ref: 2.5, rolloff: 1.5, max: 30, send: 0.08 }; // same as a footstep
const WHIP: SpatialOpts = { ref: 3, rolloff: 1, max: 12, send: 0.05 };
const ARENA: SpatialOpts = { ref: 12, rolloff: 0.7, max: 220, send: 0.3 };
const CASE: SpatialOpts = { ref: 4, rolloff: 1.2, max: 25, send: 0.2 };
const CAR: SpatialOpts = { ref: 5, rolloff: 1.2, max: 40, send: 0.2 };
const MACHINE: SpatialOpts = { ref: 4, rolloff: 1.4, max: 45, send: 0.12 };
/** What a killer puts on your screen: whole mixes, stereo, in time with the picture (parting-sfx.ts). */
const parting = (n: number) =>
  ({ set: 'parting', n, gain: 2.2, vary: 0.012, bus: 'body', cat: 'death', space: NEAR }) as const;
/** Menu sounds have no place in the world. */
const menu = <S extends SampleSet>(set: S, n: number, gain: number, vary: number) =>
  ({ set, n, gain, vary, bus: 'hud', cat: 'hud', space: NEAR }) as const;
/** …but others' cases also fall in the Drive-in (`playAt`). */
const crate = (n: number, gain: number, vary: number) => ({ ...menu('case', n, gain, vary), space: CASE }) as const;

export const SAMPLES = {
  // Layers over the synth's own rail and kill (weapon-sfx.ts), not played alone.
  'rail':           { set: 'match', n: 3, gain: 0.55, vary: 0.02, bus: 'body', cat: 'self', space: NEAR },
  'kill':           { set: 'match', n: 3, gain: 0.5, vary: 0.05, bus: 'body', cat: 'self', space: NEAR },
  // Layers of your own death and its killcam (death-sfx.ts). The pieces and the burst are stereo.
  'death':          { set: 'match', n: 4, gain: 0.9, vary: 0.04, bus: 'body', cat: 'death', space: NEAR },
  'death-parts':    { set: 'match', n: 4, gain: 0.95, vary: 0.05, bus: 'body', cat: 'death', space: NEAR },
  'death-water':    { set: 'match', n: 2, gain: 0.85, vary: 0.05, bus: 'body', cat: 'death', space: NEAR },
  'cam-burst':      { set: 'match', n: 3, gain: 0.9, vary: 0.05, bus: 'body', cat: 'death', space: NEAR },
  'parting-shattered': parting(1),
  'parting-splat':     parting(3),
  'parting-frostbite': parting(1),
  'parting-signal':    parting(1),
  'parting-denied':    parting(1),
  'parting-bite':      parting(3),
  'parting-ducks':     parting(3),
  'parting-swallowed': parting(1),
  'parting-curtains':  parting(1),
  'impact':         { set: 'match', n: 3, gain: 0.4, vary: 0.06, bus: 'body', cat: 'impact', space: NEAR },
  'near-miss':      { set: 'match', n: 3, gain: 0.55, vary: 0.04, bus: 'body', cat: 'impact', space: WHIP },
  'potg':           { set: 'parting', n: 1, gain: 0.7, vary: 0, bus: 'hud', cat: 'hud', space: ARENA },
  'case-open':      menu('menu', 1, 0.3, 0),
  'level-up':       menu('menu', 1, 0.225, 0),
  'achievement':    menu('feat', 1, 0.3, 0), // earned in a match or in the menu: both load it
  // Played by name through playUi (ui-sounds.ts): heard hundreds of times, so quiet.
  'coin-in':        menu('menu', 4, 0.07, 0.015),
  'coin-out':       menu('menu', 3, 0.085, 0.03),
  'coin-no':        menu('menu', 2, 0.12, 0.02),
  'pip':            menu('menu', 3, 0.13, 0.01),
  'pip-full':       menu('menu', 1, 0.15, 0),
  'xp-fill':        { ...menu('menu', 1, 0.2, 0), loop: true },
  'equip-hat':      menu('menu', 2, 0.13, 0.03),
  'equip-gun':      menu('menu', 2, 0.14, 0.03),
  'equip-name':     menu('menu', 2, 0.12, 0.03),
  'stamp':          menu('menu', 2, 0.19, 0.02),
  'slab-press':     menu('menu', 4, 0.07, 0.03),
  'slab-hover':     menu('menu', 4, 0.035, 0.04),
  'menu-whoosh':    menu('menu', 3, 0.06, 0.04),
  'crate-drop':     crate(2, 0.25, 0.02),
  'crate-rattle':   crate(3, 0.14, 0.04),
  'crate-shot':     crate(1, 0.25, 0),
  'reel-tick':      menu('case', 4, 0.05, 0.02),
  'reel-land':      menu('case', 1, 0.17, 0),
  // One file per tier, Common to Unobtainable, then Anomalous. Asked for by number, never at random.
  'reveal':         crate(8, 0.3, 0),
  'battle-sweep':   { ...crate(1, 0.3, 0), from: 'corner' }, // all of it flies to the winner of a case battle
  // One file per car (carNo in case-at.ts). Only in the Drive-in.
  'car-in':         { ...menu('cars', 6, 0.18, 0), space: CAR },
  'car-off':        { ...menu('cars', 6, 0.18, 0), space: CAR },
  'car-honk':       { ...menu('cars', 6, 0.42, 0), space: CAR },
  'car-sold':       { ...menu('cars', 1, 0.36, 0), space: CAR },
  'hill-capture':   { set: 'hill', n: 1, gain: 0.45, vary: 0, bus: 'hud', cat: 'hud', space: ARENA },
  'hill-contested': { set: 'hill', n: 1, gain: 0.45, vary: 0, bus: 'hud', cat: 'hud', space: ARENA },
  'hill-tick':      { set: 'hill', n: 1, gain: 0.18, vary: 0.01, bus: 'hud', cat: 'hud', space: ARENA },
  'water-in':       { set: 'water', n: 3, gain: 0.35, vary: 0.06, bus: 'body', cat: 'remote', space: BODY },
  'water-out':      { set: 'water', n: 2, gain: 0.3, vary: 0.06, bus: 'body', cat: 'remote', space: BODY },
  'water-swim':     { set: 'water', n: 3, gain: 0.09, vary: 0.08, bus: 'body', cat: 'remote', space: STEP },
  'water-pump':     { set: 'water', n: 1, gain: 0.8, vary: 0, bus: 'body', cat: 'remote', space: MACHINE, loop: true },
  'water-under':    { set: 'water', n: 1, gain: 0.7, vary: 0, bus: 'body', cat: 'remote', space: BODY, loop: true },
  'water-alarm':    { set: 'water', n: 1, gain: 0.55, vary: 0, bus: 'hud', cat: 'hud', space: ARENA },
} as const satisfies Record<string, Sample>;

export type SampleName = keyof typeof SAMPLES;
export const SAMPLE_NAMES = Object.keys(SAMPLES) as SampleName[];
export const sampleOf = (name: SampleName): Sample => SAMPLES[name];

/** Bump when a file changes: it is part of the address, so caches can't mix old and new. */
const VERSION = 2;
const urlOf = (name: SampleName, n: number) => `/sounds/${sampleOf(name).from ?? 'sfx'}/${name}_${n}.mp3?v=${VERSION}`;
const filesOf = (set: SampleSet) =>
  SAMPLE_NAMES.filter((name) => SAMPLES[name].set === set)
    .flatMap((name) => Array.from({ length: SAMPLES[name].n }, (_, i) => ({ name, n: i + 1 })));

/** Download a set without decoding it (from the menu, before there is an AudioContext). */
export function downloadSamples(set: SampleSet): Promise<void> {
  return inParallel(2, filesOf(set).map(({ name, n }) => () => soundFile(urlOf(name, n))));
}

export class SampleBank {
  private buffers = new Map<string, AudioBuffer>();
  private sets = new Map<SampleSet, Promise<void>>();
  private last = new Map<SampleName, number>();

  constructor(private readonly ctx: BaseAudioContext) {}

  /** Fetch and decode a set, two files at a time. Safe to call again. */
  load(set: SampleSet): Promise<void> {
    let p = this.sets.get(set);
    if (!p) {
      p = inParallel(2, filesOf(set).map(({ name, n }) => async () => {
        const buf = await decodeSound(this.ctx, urlOf(name, n));
        if (buf) this.buffers.set(`${name}_${n}`, sampleOf(name).loop ? seamless(this.ctx, buf) : buf);
      }));
      this.sets.set(set, p);
    }
    return p;
  }

  /** Variant `which`, or one that wasn't the last played. Null while its set isn't loaded (this starts loading it). */
  pick(name: SampleName, which?: number): AudioBuffer | null {
    const { set, n } = sampleOf(name);
    if (!this.sets.has(set)) void this.load(set);
    if (which !== undefined) return this.buffers.get(`${name}_${which}`) ?? null;
    let i = 1 + Math.floor(Math.random() * n);
    if (n > 1 && i === this.last.get(name)) i = (i % n) + 1;
    const buf = this.buffers.get(`${name}_${i}`) ?? this.buffers.get(`${name}_1`) ?? null;
    if (buf) this.last.set(name, i);
    return buf;
  }

  clear() {
    this.buffers.clear();
    this.sets.clear();
  }
}

/** An mp3 can't loop cleanly (its ends are padded): drop the ends and blend the tail into the head. */
function seamless(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const sr = buf.sampleRate;
  const cut = Math.floor(sr * 0.06);
  const blend = Math.floor(sr * 0.35);
  const n = buf.length - 2 * cut - blend;
  if (n < blend * 2) return buf;
  const out = ctx.createBuffer(buf.numberOfChannels, n, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const from = buf.getChannelData(c);
    const to = out.getChannelData(c);
    for (let i = 0; i < n; i++) to[i] = from[cut + i];
    for (let i = 0; i < blend; i++) {
      const k = i / blend;
      to[i] = from[cut + i] * Math.sqrt(k) + from[cut + n + i] * Math.sqrt(1 - k);
    }
  }
  return out;
}
