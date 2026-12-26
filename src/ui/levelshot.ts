import { useEffect, useState } from 'react';
import { whenQuiet } from '../downloads';
import { mapStill } from './map-stills';

// The full-size picture of one map (loading screens). It makes way for the map
// itself: until that is in, the small picture stands there. When that takes long,
// the big one would only arrive after its screen is gone.
const TOO_LATE_MS = 1000;
export function useLevelshot(mapId: string | null): string | null {
  const full = mapId ? mapStill(mapId) : null;
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!full) return;
    let alive = true;
    const asked = performance.now();
    void whenQuiet(async () => full).then(() => {
      if (alive && performance.now() - asked <= TOO_LATE_MS) setLate(full);
    });
    return () => {
      alive = false;
    };
  }, [full]);
  return late === full ? full : mapId && mapStill(mapId, 'card');
}
