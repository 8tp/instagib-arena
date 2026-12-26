// The case meter: every third finished match is a free standard case, in any
// mode, with people or bots. It never runs down and no day has to be played.
// The server decides what counts (server/case-meter.ts).
export { METER } from './economy-numbers';

export type MeterView = {
  have: number; // pips filled now, 0..of-1
  of: number;
  counted?: boolean; // this match filled one
  cases?: number; // and it paid this many free cases
};

export const matchesToCase = (m: MeterView): number => m.of - m.have;
export const meterLine = (m: MeterView): string => {
  const n = matchesToCase(m);
  return `Free case in ${n} match${n === 1 ? '' : 'es'}`;
};
