// What is playing: three small buttons and its name, for Home and the pause menu,
// and in a match only the name, for three seconds.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Slab } from '../kit';
import type { Player } from './player';
import './music.css';

const NAME_MS = 3000;

const Name = ({ name, on, still }: { name: string; on: boolean; still: boolean }) => (
  <span className='u-song k-x' data-on={on && !still ? '' : undefined}>
    <i aria-hidden='true'><b /><b /><b /></i>
    <span key={name}>{name}</span>
  </span>
);

export function NowPlayingView({ name, on, still, back, toggle, skip }: { name: string; on: boolean; still: boolean; back?: () => void; toggle?: () => void; skip?: () => void }) {
  return (
    <div className='u-music' role='group' aria-label={`Music: ${name}`}>
      <Slab small mid sym='before' aria-label='Previous song' onClick={back} />
      <Slab small mid sym={on ? 'pause' : 'play'} aria-label={on ? 'Pause music' : 'Play music'} onClick={toggle} />
      <Slab small mid sym='after' aria-label='Next song' onClick={skip} />
      <Name name={name} on={on} still={still} />
    </div>
  );
}

const usePlaying = (player: Player) => useSyncExternalStore(player.subscribe, () => player.playing);

export function NowPlaying({ player, still }: { player: Player; still: boolean }) {
  const p = usePlaying(player);
  return p && <NowPlayingView name={p.name} on={p.on} still={still} back={player.back} toggle={player.toggle} skip={player.skip} />;
}

export function SongTitle({ player, still }: { player: Player; still: boolean }) {
  const p = usePlaying(player);
  const began = p?.on ? p.began : -1;
  const [, gone] = useState(0);
  const left = began < 0 ? 0 : began + NAME_MS - performance.now();
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => gone(began), left);
    return () => window.clearTimeout(t);
  }, [began, left]);
  return p && left > 0 ? <div key={began} className='u-title' role='status'><Name name={p.name} on still={still} /></div> : null;
}
