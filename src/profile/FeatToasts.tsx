import '../screens/match/theme.css';
import '../screens/match/hud.css';
import { useEffect, useState } from 'react';
import { audio } from '../game/audio';
import { achievementById } from '../game/achievements';
import { Medal } from '../ui/card/medal';
import { featsShown, onFeats } from './feat-bus';

const SHOW_MS = 4200;
const SEEN_MS = 1500; // cut off before that, it comes again with the results
const LAST_MS = 150; // the last kill earned it: the match is over before it shows

// In a match: one at a time at the left edge, under the score. Takes no clicks.
// `held`: the match is over. What comes then waits for the results.
export function FeatToasts({ held }: { held: boolean }) {
  const [queue, setQueue] = useState<readonly string[]>([]);
  if (held && queue.length) setQueue([]);
  useEffect(() => {
    if (held) return;
    const late: number[] = [];
    const off = onFeats((ids) => {
      if (ids.length) late.push(window.setTimeout(() => setQueue((q) => [...q, ...ids]), LAST_MS));
    });
    return () => {
      off();
      late.forEach(window.clearTimeout);
    };
  }, [held]);
  const id = queue[0];
  useEffect(() => {
    if (!id) return;
    audio.ui('achievement');
    audio.say('achievement');
    const seen = window.setTimeout(() => featsShown([id]), SEEN_MS);
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => {
      window.clearTimeout(seen);
      window.clearTimeout(t);
    };
  }, [id]);
  const a = id ? achievementById(id) : undefined;
  if (!a) return null;
  return (
    <div key={id} className='k is-match o-feat' role='status'>
      <Medal feat={a} />
      <b>{a.name}<small>{a.how}</small></b>
    </div>
  );
}
