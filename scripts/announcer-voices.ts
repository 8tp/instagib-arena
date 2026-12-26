// Who voices each announcer pack, and how the raw take is finished. Used by
// scripts/gen-announcers.ts. Voice ids are ElevenLabs ids, not secrets.
import type { AnnouncerPackId } from '../src/game/announcer/packs';

export type PackVoice = {
  voiceId: string;
  /** 'library' = shared by its maker in ElevenLabs' Voice Library; 'design' = invented from a text description. */
  source: 'library' | 'design';
  voiceName: string;
  /** Second choice from the audition, same licence. */
  runnerUp: { voiceId: string; voiceName: string };
  settings: { stability: number; similarity_boost: number; style: number; speed?: number };
  /** Text as sent to the model: a direction in brackets, and a word it mumbles spelled by ear. */
  say: (line: string) => string;
  /** < 1 = a bigger, deeper body, at the same length. */
  body?: number;
  /** ffmpeg filters after trimming, before loudness. */
  finish: string;
};

const byEar = (l: string) => l.replace('Quad', 'Kwod').replace('Penta', 'Pentah');

const PUNCH = 'acompressor=threshold=-20dB:ratio=3:attack=4:release=80:makeup=2';

export const PACK_VOICES: Record<AnnouncerPackId, PackVoice> = {
  arena: {
    voiceId: 'zfWx5IjUaWGWTId9hv9t', source: 'library', voiceName: 'Atlas',
    runnerUp: { voiceId: 'ag4kjYdiIbyMcC3SMAUh', voiceName: 'IGA arena-a2 (design)' },
    settings: { stability: 0.4, similarity_boost: 0.8, style: 0.5, speed: 1.2 },
    // "fast" keeps a line shorter than the rail's 1.2 s reload; a full stop keeps it low instead of shouted.
    say: (l) => `[deep, fast, menacing] ${l.replace(/!$/, '.')}`,
    body: 0.92,
    finish: `highpass=f=45,bass=g=4:f=120:w=0.7,equalizer=f=2800:t=q:w=1:g=3,${PUNCH},asoftclip=type=tanh:threshold=0.8`,
  },
  anime: {
    voiceId: 'InP540YlNXzFfJ7rzlwU', source: 'design', voiceName: 'IGA anime-b2',
    runnerUp: { voiceId: 'XvLoeRMiL61xTijlXYxl', voiceName: 'Valf - High-Pitched, Cute Anime (library)' },
    settings: { stability: 0.3, similarity_boost: 0.8, style: 0.7 },
    say: (l) => `[excited] ${l.replace('Penta', 'Pentah')}`,
    finish: `highpass=f=140,equalizer=f=7500:t=q:w=1:g=2,${PUNCH}`,
  },
  guy: {
    voiceId: 'CyU7Wdw4NycpZBXgjUWM', source: 'library', voiceName: 'Matthew - Laid-Back, Friendly Surfer',
    runnerUp: { voiceId: 'lCfIptVKzlPoj4vLmTLz', voiceName: 'Drew - Deadpan Narrator (library)' },
    settings: { stability: 0.5, similarity_boost: 0.8, style: 0.3, speed: 0.95 },
    // "quick" made him rush ("Blackout" in 0.4 s); he is in no hurry.
    say: (l) => `[deadpan, relaxed] ${l}`,
    finish: `highpass=f=70,bass=g=2:f=140,equalizer=f=3500:t=q:w=1:g=2,${PUNCH},asoftclip=type=tanh:threshold=0.7`,
  },
  girl: {
    voiceId: 'ucgJ8SdlW1CZr9MIm8BP', source: 'library', voiceName: 'Cera - Laid-Back Radio Host',
    runnerUp: { voiceId: 'ugd1Z8vUe3eAaFpNkSAd', voiceName: 'IGA girl-a2 (design)' },
    settings: { stability: 0.35, similarity_boost: 0.8, style: 0.6 },
    say: (l) => `[confident, smirking] ${l}`,
    finish: `highpass=f=110,equalizer=f=3000:t=q:w=1:g=1.5,${PUNCH}`,
  },
  robot: {
    voiceId: 'C8pwanAs1iA59ZzEfl0J', source: 'design', voiceName: 'IGA robot-b1',
    runnerUp: { voiceId: 'ZEcx3Wdpj4EvM8PltzHY', voiceName: 'Retro Robot (library)' },
    settings: { stability: 0.6, similarity_boost: 0.8, style: 0.2 },
    say: byEar,
    body: 0.9,
    finish: `highpass=f=180,acrusher=bits=7:mix=0.35:mode=log,tremolo=f=55:d=0.35,aecho=0.9:0.7:9|14:0.35|0.25,lowpass=f=6500,${PUNCH}`,
  },
  pirate: {
    voiceId: 'U4Y0Z2HmYcQYMkJB8hrg', source: 'library', voiceName: 'Tom - Pirate Character',
    runnerUp: { voiceId: 'PPzYpIqttlTYA83688JI', voiceName: 'Pirate Marshal (library)' },
    settings: { stability: 0.35, similarity_boost: 0.8, style: 0.7, speed: 1.12 },
    // Not "roaring": he then growls over the first letter ("Rack out").
    say: (l) => `[loud, jolly, fast] ${l}`,
    finish: `highpass=f=70,equalizer=f=2500:t=q:w=1:g=2,${PUNCH},asoftclip=type=tanh:threshold=0.9`,
  },
  referee: {
    voiceId: 'y0SYydk17lMbUIUvSf3N', source: 'library', voiceName: 'AK - British Posh Well-Spoken Old Man',
    runnerUp: { voiceId: 'qkG6pQFWpZTnYnoQZGFs', voiceName: 'Timothy Pemberton - British Posh (library)' },
    settings: { stability: 0.5, similarity_boost: 0.8, style: 0.4, speed: 1 },
    // The longer lines are "[bored, brisk]" at speed 1.2, which rushed the one-word calls.
    say: (l) => `[bored, unhurried] ${l}`,
    finish: `highpass=f=100,equalizer=f=1800:t=q:w=1:g=2,${PUNCH},asoftclip=type=tanh:threshold=0.7`,
  },
  villain: {
    voiceId: 'YNnGYw9rfcTZIM9iIc5u', source: 'design', voiceName: 'IGA villain-b1',
    runnerUp: { voiceId: 'jCIsAm0RSRgswdHA3o2q', voiceName: 'IGA villain-a1 (design)' },
    settings: { stability: 0.35, similarity_boost: 0.8, style: 0.7, speed: 1.2 },
    say: (l) => `[sinister, fast] ${byEar(l)}`,
    body: 0.96,
    finish: `highpass=f=70,bass=g=2:f=150,equalizer=f=6000:t=q:w=1:g=1.5,${PUNCH}`,
  },
};
