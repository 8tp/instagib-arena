// From the server's stops to what is seen on three reels.
import { machineOf, readWindow, windowOf } from '../../../game/casino/slots';
import { winStep, type Played } from '../../../game/casino/rules';
import { TIERS, type Cell, type Tier } from '../late-show/rolls';

export type TrioId = 'popcorn' | 'overcharge';
export type Roll = { grid: string[][]; reels: string[][]; lines: Cell[][]; tier: Tier; won: number; jackpot?: number };

function rollOf(id: TrioId, stops: number[]): Pick<Roll, 'grid' | 'reels' | 'lines'> {
  const m = machineOf(id);
  return {
    grid: windowOf(m, stops),
    reels: m.reels.map((strip, i) => Array.from(strip, (_, j) => strip[(stops[i] + j) % strip.length])),
    lines: [...readWindow(m, stops).lines].sort((a, b) => b.pays - a.pays).map((l) => Array.from({ length: l.count }, (_, i) => [i, m.lines[l.line][i]] as Cell)),
  };
}
// `got`: the whole coins the round brought (late-show/rolls.ts).
export function trioOf(id: TrioId, p: Pick<Played, 'view' | 'staked'>, bet: number, got: number): Roll {
  const { stops, pays } = p.view.spins![0];
  const won = got - (p.view.jackpot ?? 0);
  const step = TIERS[winStep({ staked: p.staked, won: pays * bet, view: {} })];
  return { ...rollOf(id, stops), won, tier: step === 'none' && won > 0 ? 'back' : step, ...(p.view.jackpot && { jackpot: p.view.jackpot }) };
}
export const restOf = (id: TrioId, stops: number[]): Roll => ({ ...rollOf(id, stops), tier: 'none', won: 0 });
