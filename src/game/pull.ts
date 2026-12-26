// How much help a stick gets (src/pad/assist.ts), in one place: the server sends both
// numbers when somebody joins and checks what comes back against them, so it can be
// turned down or off without a new version of the page.
export type Strength = {
  pull: number; // the share of an enemy's movement across the view that the view goes along with
  slow: number; // how much slower the stick turns near one, 0.25 = a quarter
};
export const PULL: Strength = { pull: 0.2, slow: 0 };
export const NO_PULL: Strength = { pull: 0, slow: 0 };
const MOST = 0.4; // of either, whatever is asked for
export const PULL_FAR = 65; // m: nobody further away counts
export const PULL_MAX = (18 * Math.PI) / 180; // rad/s: never faster than that along with anybody

const share = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MOST, Math.max(0, v)) : or);
// From the server, or from its environment. An old server sends none: then there is no help.
export const readStrength = (v: unknown, or: Strength): Strength => {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { pull: share(s.pull, or.pull), slow: share(s.slow, or.slow) };
};
export const isOn = (s: Strength): boolean => s.pull > 0 || s.slow > 0;
