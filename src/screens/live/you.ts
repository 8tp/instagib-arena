import { skinColorFor } from '../../game/character/skin';
import { bodyOf } from '../../game/bodies';
import type { Loadout } from '../../game/items/types';
import type { RobotLook } from '../look';

// Your robot as it is drawn: what you wear, over the color of your name.
export const robotOf = (name: string, looks: Loadout | undefined): RobotLook => ({ color: skinColorFor(name), who: name, items: looks ?? {}, body: bodyOf(looks) });

// The robot of a name that wears nothing, or nobody said what.
export const plainRobot = (name: string): RobotLook => ({ color: skinColorFor(name), who: name, items: {} });
