// The same two again count less and less, the fourth time nothing until tomorrow.
export const WORTH = { 1: '', 0.5: 'Half rating today', 0.25: 'Quarter rating today', 0: 'Unrated today' } as const;
export const worthOf = (counts = 1): string => (WORTH as Record<number, string>)[counts] ?? '';
