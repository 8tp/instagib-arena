// What the settings page says about effects, for every effect to read when it starts:
// how strong they are drawn, and the colors of a flat map.
import type { Play } from '../../settings/play';
import { noteBehindBeams, type FlatLook } from '../world/flat-sets';
import { fxLevels } from './fx-settings';
import { setFlatSurfaces } from './surfaces';

export function fxStrength(p: Play): void {
  Object.assign(fxLevels, {
    beamWidth: p.beamWidth, beamGlow: p.beamGlow, beamTime: p.beamTime,
    others: p.otherShots === 'less' ? 0.5 : 1, kills: p.killFx === 'less' ? 0.5 : 1, push: p.push === 'off' ? 0 : 1,
  } satisfies typeof fxLevels);
}

// null: painted.
export function fxOnMap(look: FlatLook | null): void {
  noteBehindBeams(look);
  setFlatSurfaces(look);
}
