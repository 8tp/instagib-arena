import type { ItemSlot, Look } from '../../game/items/types';
import { lookColor, type RobotLook } from '../look';
import type { PictureSpec } from '../pictures';

// Which picture a thing has. (A dye is seen on somebody.)
export const specOf = (slot: ItemSlot, look: Look, you: RobotLook): PictureSpec =>
  slot === 'dye' ? { kind: 'bust', look: { color: you.color, body: you.body, items: { dye: { d: look.d } } } } : { kind: 'item', slot, look, color: lookColor(you) };
