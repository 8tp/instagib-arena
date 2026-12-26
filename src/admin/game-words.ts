// Modes as the log writes them, in the game's words.
import { MODES } from '../screens/match/modes';
import type { SymbolName } from '../kit';

const SAME: Record<string, keyof typeof MODES> = { tdm: 'teams', practice: 'training' };
export const modeWord = (id: string): string => MODES[SAME[id] ?? (id as keyof typeof MODES)]?.[1] ?? 'Another mode';
export const modeSym = (id: string): SymbolName => MODES[SAME[id] ?? (id as keyof typeof MODES)]?.[0] ?? 'target';
