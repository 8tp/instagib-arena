// Where the music shows: nothing until the player is here.
import { useSyncExternalStore } from 'react';
import { calmly } from '../juice/level';
import { musicHere, onMusic } from './signals';

/** `title`: only the name of a song that begins. */
export function Music({ title, reduced }: { title?: boolean; reduced: boolean }) {
  const here = useSyncExternalStore(onMusic, musicHere);
  if (!here) return null;
  const It = title ? here.SongTitle : here.NowPlaying;
  return <It player={here.player} still={calmly(reduced)} />;
}
