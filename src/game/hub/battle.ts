// What comes out of a case battle (docs/hub.md): the server draws with it, and a browser
// can work a battle out again with the same numbers. Every case with its plain odds: no
// promise, nothing an account has or has not got.
import { caseDef, rollCase, type CaseRoll, type Rng } from '../items/roll';
import { TIER_META, type CaseId } from '../items/types';

export const BATTLE_N = 1; // each battle has a secret of its own, and this is its one draw
// Both browsers' numbers, as they go into the draw. `a` is who asked.
export const battleNumbers = (a: string, b: string): string => `${a}-${b}`;

export type BattleDrop = CaseRoll & { value: number }; // what Salvage pays for it
export type BattleDraw = { rounds: { a: BattleDrop; b: BattleDrop }[]; sum: { a: number; b: number }; won: 'a' | 'b' | 'both' };

// One draw for the whole battle, in a fixed order: for each round a's case, then b's.
export function drawBattle(caseId: CaseId, rounds: number, draw: Rng): BattleDraw {
  const c = caseDef(caseId);
  const open = (): BattleDrop => {
    const roll = c && rollCase(c, draw);
    if (!roll) throw new Error(`battle: nothing in case ${caseId}`);
    return { ...roll, value: TIER_META[roll.tier].salvage };
  };
  const out: BattleDraw = { rounds: [], sum: { a: 0, b: 0 }, won: 'both' };
  for (let i = 0; i < rounds; i++) {
    const a = open();
    const b = open();
    out.rounds.push({ a, b });
    out.sum.a += a.value;
    out.sum.b += b.value;
  }
  if (out.sum.a !== out.sum.b) out.won = out.sum.a > out.sum.b ? 'a' : 'b';
  return out;
}
