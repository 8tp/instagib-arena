// Picking an intro or a Parting Shot plays it over the whole window, with your own robot, and
// picking it again once more. With less motion only its picture stands there.
import { useCallback, useEffect } from 'react';
import { preparePartingSounds } from '../game/audio';
import { level } from '../juice/level';
import type { Thing } from './locker-data';
import type { RobotLook } from './look';
import type { StageHandle } from './StageView';

export const filmed = (t: Thing | null | undefined): boolean => t?.part === 'parting' || t?.part === 'intro';
export const plays = (t: Thing): boolean => filmed(t) && level() !== 'off'; // its tile has a play sign

export function useFilm(stage: { current: StageHandle | null } | undefined, picked: Thing | null, you: RobotLook, name: string): () => void {
  const id = picked && filmed(picked) ? picked.id : null;
  const look = JSON.stringify(you);
  const play = useCallback(() => {
    if (id && level() !== 'off') stage?.current?.film({ id, look: JSON.parse(look) as RobotLook, name });
  }, [id, look, name, stage]);
  const key = picked?.key;
  useEffect(preparePartingSounds, []);
  useEffect(() => {
    if (!id) return;
    play();
    const s = stage?.current;
    return () => s?.film(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it is picked, not when something is put on
  }, [key, id]);
  return play;
}
