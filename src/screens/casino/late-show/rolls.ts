// From the server's stops to what is seen: pictures, the lines that pay, the film reels.
import { machineOf, readWindow, windowOf, type Film as FilmId, type Machine, type Spin as Stops } from '../../../game/casino/slots';
import { winStep, type Played } from '../../../game/casino/rules';
import { PICTURE } from '../tables';
import type { Sym } from './film';
import { ROWS } from './layout';

export type Cell = readonly [number, number]; // reel, row
export type Tier = 'none' | 'back' | 'small' | 'good' | 'big'; // 'back': something, but no more than was bet
export type Roll = {
  grid: Sym[][];
  reels: Sym[][]; // every reel whole, from where it stopped
  lines: Cell[][]; // what pays, the best line first
  film: Cell[]; // film reels in sight
  waits: boolean[]; // a reel that runs longer: two film reels really stand on those before it
  coins: number; // what it brought, `times` counted
  times?: number;
  stay?: Cell[]; // the Wilds that stand, with the ones just landed
  more?: number; // rolls it adds
};
export type Spin = Roll & { tier: Tier; bet: number; won: number; jackpot?: number; opens?: number };
export type ShowPlan = { film: FilmId; rolls: number; list: Roll[]; first: number; won: number; bet: number; soldOut: boolean; jackpot?: number };

function rollOf(m: Machine, s: Stops, bet: number): Roll {
  const seen = readWindow(m, s.stops, s.stay);
  const grid = windowOf(m, s.stops, s.stay).map((reel) => reel.map((l) => PICTURE[l]));
  const film = grid.flatMap((reel, i) => reel.flatMap((p, row) => (p === 'double' ? [[i, row] as Cell] : [])));
  return {
    grid, film,
    reels: m.reels.map((strip, i) => Array.from(strip, (_, j) => PICTURE[strip[(s.stops[i] + j) % strip.length]])),
    lines: [...seen.lines].sort((a, b) => b.pays - a.pays).map((l) => Array.from({ length: l.count }, (_, i) => [i, m.lines[l.line][i]] as Cell)),
    waits: grid.map((_, i) => film.filter(([c]) => c < i).length === 2),
    coins: (s.pays * bet) / 100,
    ...(s.times && { times: s.times }), ...(s.more && { more: s.more }),
    ...(s.stay && { stay: s.stay.map((p) => [Math.floor(p / ROWS), p % ROWS] as Cell) }),
  };
}
export const TIERS = { over: 'none', win: 'small', good: 'good', big: 'big', jackpot: 'big' } as const;

// The first roll of a round, or the only one.
// `got`: the whole coins the round brought, once it is over. Halves wait in the purse for the
// next ones, so the number that is counted is the one the purse goes up by.
export function spinOf(p: Pick<Played, 'view' | 'staked' | 'done'>, bet: number, got: number): Spin {
  const first = p.view.spins![0];
  const won = p.done && !p.view.show ? got - (p.view.jackpot ?? 0) : Math.floor((first.pays * bet) / 100);
  const step = TIERS[winStep({ staked: p.staked, won: first.pays * bet, view: {} })];
  return {
    ...rollOf(machineOf('double'), first, bet), bet, won, tier: step === 'none' && won > 0 ? 'back' : step,
    ...(p.view.jackpot && { jackpot: p.view.jackpot }), ...(p.view.show && { opens: p.view.show.rolls }),
  };
}
export function showOf(p: Pick<Played, 'view'>, bet: number, got: number): ShowPlan {
  const { film, rolls, soldOut } = p.view.show!;
  const m = machineOf('double', film);
  const [first, ...rest] = p.view.spins!;
  let sum = first.pays * bet; // hundredths: the whole coins of all rolls add up to the total
  const whole = (pays: number): number => { const was = Math.floor(sum / 100); sum += pays * bet; return Math.floor(sum / 100) - was; };
  const list = rest.map((s) => ({ ...rollOf(m, s, bet), coins: whole(s.pays) }));
  return { film: film!, rolls, list, first: Math.floor((first.pays * bet) / 100), won: got - (p.view.jackpot ?? 0), bet, soldOut: !!soldOut, ...(p.view.jackpot && { jackpot: p.view.jackpot }) };
}
// What stands there when somebody sits down.
export const restOf = (stops: number[]): Roll => rollOf(machineOf('double'), { stops, pays: 0 }, 0);
