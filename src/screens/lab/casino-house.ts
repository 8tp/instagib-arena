// A table for the lab, with the house behind it in the browser: the same messages and the
// server's own rules, but the lab picks the round.
import type { CasinoRound } from '../../game/casino/protocol';
import { CasinoTable, type CasinoSaid } from '../../game/casino/table';
import type { Choice, GameId, Played } from '../../game/casino/rules';

export type Deal = (bet: number, choice: Choice, moves: readonly string[]) => Played;
export function labTable(game: GameId, coins: number, deal: Deal): CasinoTable {
  const table = new CasinoTable();
  let [purse, change, n, step] = [coins, 0, 1, 0];
  let open: { bet: number; choice: Choice; moves: string[]; staked: number } | null = null;
  const rest = () => ({ coins: purse, change, left: 2000, day: 0 });
  const answer = (m: CasinoSaid) => {
    if (m.type === 'casino') return table.hear({ type: 'casino', open: true, next: n, round: null, ...rest() } as { type: string });
    if (m.type === 'casino-bet') {
      const { bet, risk, rows, mines } = m;
      open = { bet, choice: { ...(risk && { risk }), ...(rows && { rows }), ...(mines && { mines }) }, moves: [], staked: 0 };
      step = 0;
    } else { open!.moves.push(m.move); step += 1; }
    const { bet, choice, moves } = open!;
    const p = deal(bet, choice, moves);
    const won = p.won + (p.view.jackpot ?? 0) * 100;
    purse += open!.staked - p.staked + Math.floor((change + won) / 100);
    change = (change + won) % 100;
    open!.staked = p.staked;
    if (p.done) open = null;
    const round: CasinoRound = { type: 'casino-round', n: m.n, step, game, bet, ...choice, staked: p.staked, done: p.done, can: p.can, view: p.view, won, next: p.done ? ++n : n, ...rest() };
    table.hear(round);
  };
  table.plug((m) => queueMicrotask(() => answer(m)));
  table.sit(game);
  return table;
}
