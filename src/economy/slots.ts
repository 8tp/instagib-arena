// The Locker's kinds of things, and which of them are earned.
import type { ItemSlot } from '../game/items/types';

export const ALL_SLOTS: readonly ItemSlot[] = ['body', 'hat', 'face', 'back', 'dye', 'trail', 'finish', 'beam', 'mark', 'finisher', 'spawn', 'nameColor', 'emote', 'intro', 'parting', 'car'];
// Yours because you did something: no copies, no trading, never in a case.
export const EARNED_SLOTS: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['body', 'trail', 'mark']);
