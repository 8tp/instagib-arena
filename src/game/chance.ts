// The chance bots and spawns act on: Math.random, unless a run is played from a seed.
let seeded: (() => number) | null = null;
export const random = (): number => (seeded ? seeded() : Math.random());

export function withChance<T>(chance: () => number, run: () => T): T {
  const old = seeded;
  seeded = chance;
  try {
    return run();
  } finally {
    seeded = old;
  }
}
