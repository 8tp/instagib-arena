// A mode's symbol and its name, the same wherever a mode is named.
import type { SymbolName } from '../../kit';

export type ModeId = 'ffa' | 'teams' | 'hill' | 'duel' | 'ranked' | 'training' | 'weekly';
export const MODES: Record<ModeId, [SymbolName, string]> = {
  ffa: ['ffa', 'Free for all'],
  teams: ['teams', 'Team match'],
  hill: ['hill', 'King of the Hill'],
  duel: ['duel', 'Duel'],
  ranked: ['ranked', 'Ranked'],
  training: ['target', 'Training'],
  weekly: ['watch', 'Weekly challenge'],
};
