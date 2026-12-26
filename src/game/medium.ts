// The hook for anything thicker than air that a body can be in (a pool, say).
// While the player's `medium` answers with a step, that step replaces running,
// air steering, gravity and the jump key for the tick; null = out of it, move as
// always. Dashes, boosts and collision stay with the player's own step.

import type { Vec3 } from './types';

export type MediumBody = {
  pos: Vec3; // feet
  vel: Vec3;
  onGround: boolean;
  wishX: number; // unit direction of the keys (0,0 = none)
  wishZ: number;
  jumpHeld: boolean;
  jumpPressed: boolean; // … or a hop off the ground is due
  leapWait: number; // seconds until the next leap out is allowed
  launched: boolean; // just boosted
  dt: number;
};

export type MediumStep = {
  vel: Vec3;
  jumpHandled: boolean; // it used this press: no ground, wall or air jump on top
  leapt?: boolean; // jumped clear of it: the air jump comes back
  leapWait?: number; // … and the next leap has to wait this long
};

export type Medium = (body: MediumBody) => MediumStep | null;
