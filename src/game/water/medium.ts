// The pool as the player's medium (../medium.ts).
import type { Medium } from '../medium';
import { SWIM, stepWater } from './physics';
import { depthAt, type Medium as Pool } from './pool';

export const swimIn = (pool: Pool): Medium | null =>
  pool &&
  ((body) => {
    const depth = depthAt(pool, body.pos);
    return depth > 0 ? { ...stepWater({ ...body, depth }), leapWait: SWIM.leapCooldown } : null;
  });
