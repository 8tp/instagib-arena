// Our music. The files are in the sound archive (docs/audio.md), served as
// /sounds/music/<id>.mp3; how each was made: scripts/gen-music.ts.

/** Two takes of the same piece share `piece`: they are kept apart (rotation.ts).
 * Every file starts on the first beat of a bar and keeps its tempo to the end. */
export type Song = { id: string; name: string; for: 'menu' | 'match'; piece: string; bpm: number };

export const SONGS: readonly Song[] = [
  { id: 'wind-up', name: 'Wind-Up', for: 'menu', piece: 'funk', bpm: 100 },
  { id: 'big-yellow', name: 'Big Yellow', for: 'match', piece: 'big-beat', bpm: 130 },
  { id: 'double-jump', name: 'Double Jump', for: 'match', piece: 'drum-and-bass', bpm: 172 },
  { id: 'near-miss', name: 'Near Miss', for: 'match', piece: 'surf', bpm: 160 },
  { id: 'loose-bolts', name: 'Loose Bolts', for: 'match', piece: 'house', bpm: 126 },
  { id: 'respawn', name: 'Respawn', for: 'match', piece: 'jungle', bpm: 165 },
  { id: 'spare-key', name: 'Spare Key', for: 'menu', piece: 'funk', bpm: 100 },
  { id: 'play-button', name: 'Play Button', for: 'match', piece: 'big-beat', bpm: 130 },
  { id: 'wall-jump', name: 'Wall Jump', for: 'match', piece: 'drum-and-bass', bpm: 172 },
  { id: 'close-call', name: 'Close Call', for: 'match', piece: 'surf', bpm: 160 },
  { id: 'spare-parts', name: 'Spare Parts', for: 'match', piece: 'house', bpm: 126 },
  { id: 'overtime', name: 'Overtime', for: 'match', piece: 'jungle', bpm: 165 },
];

/** A few seconds when a match is over. `turn`: from here to the end it is a short one by itself. */
export type Tune = { id: string; name: string; for: 'win' | 'lose'; turn?: number };

export const TUNES: readonly Tune[] = [
  { id: 'win-brass', name: 'First Place', for: 'win', turn: 3.636 },
  { id: 'win-slap', name: 'Strut', for: 'win', turn: 4 },
  { id: 'win-surf', name: 'Clean Sweep', for: 'win', turn: 4.5 },
  { id: 'win-vibes', name: 'Ring the Bell', for: 'win', turn: 4.364 },
  { id: 'lose-stumble', name: 'Loose Screw', for: 'lose' },
  { id: 'lose-shrug', name: 'Oh Well', for: 'lose' },
  { id: 'lose-next', name: 'Next One', for: 'lose' },
];

/** Bump when a file changes: it is part of the address, which is kept for a year. */
const VERSION = 1;
export const songUrl = (id: string) => `/sounds/music/${id}.mp3?v=${VERSION}`;
