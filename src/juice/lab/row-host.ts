import type { EffectsManager } from '../../game/effects';
import type { RowHost } from '../../screens/results/row-stage';
import type { Street } from '../stage/street';

// What the game lends the results row after a match, on the lab's own renderer.
export function hostOf(street: Street, effects: EffectsManager, onHold: (on: boolean) => void = () => {}): RowHost {
  return {
    world: street.scene, camera: street.camera, effects, low: street.low, bloom: 0.35,
    overlay: (o) => street.setOverlay(o),
    warm: (o) => street.warmOverlay(o),
    hold: onHold,
  };
}
