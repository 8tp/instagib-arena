// Reduce effects and lowest graphics for the 3D outside a match: the menu's
// robot, the Locker's pictures. (In a match the Game sets its own.)
import { onFxNow } from '../fx-now';
import { setDyeCalm } from './character/body';
import { setCharacterFxQuality } from './character/gibs';
import { setFxQuality } from './fx-pool';

onFxNow((v) => {
  setCharacterFxQuality(v);
  setDyeCalm(v.reducedEffects);
  setFxQuality(v.lowSpec ? 0.5 : 1);
});
