// The curves that are ready to take. Any other pair of points is one of your own.
export const CURVES = [
  { id: 'straight', label: 'Straight', at: [0.3, 0.7] },
  { id: 'smooth', label: 'Smooth', at: [0.11, 0.53] },
  { id: 'fine', label: 'Fine', at: [0.03, 0.34] },
  { id: 'quick', label: 'Quick', at: [0.17, 0.83] },
] as const;
export type CurveId = (typeof CURVES)[number]['id'];
export const curveOf = ([a, b]: readonly [number, number]): CurveId | null => CURVES.find((c) => c.at[0] === a && c.at[1] === b)?.id ?? null;
