import { useEffect } from 'react';
import { achievementById, featCredits } from '../game/achievements';
import { audio } from '../game/audio';
import { tell, type Note } from '../notes';
import { featsShown, featsWaiting, onFeats } from './feat-bus';

const MOST = 3; // notes in a row
const BACK_MS = 400; // out of a match: once the menu stands

// In the menu an achievement is one of its notes; FeatToasts is the match's.
// It also says what a match earned that nobody has seen yet.
export function useFeatToasts(): void {
  useEffect(() => {
    const told = new Set<string>();
    const back: (() => void)[] = [];
    const say = () => {
      const ids = featsWaiting().filter((id) => !told.has(id));
      if (!ids.length) return;
      ids.forEach((id) => told.add(id));
      const alone = ids.length > MOST ? ids.slice(0, MOST - 1) : ids;
      const rest = ids.slice(alone.length);
      const note = (text: string, of: readonly string[]): Note => ({ text, feat: { coins: of.map(achievementById).reduce((n, a) => n + (a ? featCredits(a) : 0), 0) }, sound: 'none', said: () => audio.ui('achievement'), seen: () => featsShown(of) });
      const notes = alone.map((id) => note(achievementById(id)?.name ?? '', [id]));
      if (rest.length) notes.push(note(`+${rest.length} achievements`, rest));
      back.push(tell(notes));
    };
    let off = () => {};
    const t = window.setTimeout(() => {
      say();
      off = onFeats((fresh) => { if (fresh.length) say(); });
    }, BACK_MS);
    return () => {
      window.clearTimeout(t);
      off();
      back.forEach((f) => f()); // a match starts: they wait for its results, or for the menu
    };
  }, []);
}
