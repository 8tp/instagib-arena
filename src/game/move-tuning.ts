// How a body moves, every number in one place. The player and the bots read
// MOVE each tick, so a value changed while someone plays counts from the next
// one: `__move.airControl = 1.5` in a dev build's console, or
// /play?move=airControl:1.5,stepUp:0.3. /play?move=old is the movement before
// the pack below (move-dev.ts).

import {
  AIR_ACCEL,
  AIR_CONTROL,
  AIR_WISHSPEED_CAP,
  BOOST_AIRCTRL_BONUS,
  BOOST_AIRCTRL_TIME,
  BOOST_COOLDOWN,
  BOOST_FORWARD_BIAS,
  BOOST_IMPULSE,
  BOOST_RANGE,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  FRICTION,
  GRAVITY,
  GROUND_ACCEL,
  JUMP_SPEED,
  STOP_SPEED,
  WALK_SPEED,
  WALL_JUMP_GRACE,
  WALL_JUMP_NORMAL,
  WALL_JUMP_UP,
} from './constants';

export type MoveTuning = {
  runSpeed: number; // m/s
  groundAccel: number; // 1/s
  friction: number; // 1/s
  stopSpeed: number; // m/s
  gravity: number; // m/s²
  jumpSpeed: number; // m/s
  airAccel: number; // 1/s
  airBudget: number; // m/s along the keys' direction in the air (strafe-jumping)
  airControl: number; // how hard the flight turns toward the keys; never adds speed
  jumpBuffer: number; // s a press waits for the ground
  holdToHop: boolean; // holding jump hops on every landing (each player can switch it off)
  dashSpeed: number;
  dashTime: number;
  dashCooldown: number;
  dashJump: boolean; // a jump ends a dash and keeps its speed
  wallPush: number; // m/s away from the wall
  wallUp: number;
  wallGrace: number; // s after the touch
  wallKeep: number; // share of the speed along the wall that a wall-jump keeps
  stepUp: number; // m of ledge you walk onto without a jump
  boostRange: number;
  boostImpulse: number;
  boostForward: number;
  boostCarve: number; // extra airBudget after a boost …
  boostCarveTime: number; // … for this long
  boostCooldown: number;
};

export const MOVE: MoveTuning = {
  runSpeed: WALK_SPEED,
  groundAccel: GROUND_ACCEL,
  friction: FRICTION,
  stopSpeed: STOP_SPEED,
  gravity: GRAVITY,
  jumpSpeed: JUMP_SPEED,
  airAccel: AIR_ACCEL,
  airBudget: AIR_WISHSPEED_CAP,
  airControl: AIR_CONTROL,
  jumpBuffer: 0.1,
  holdToHop: true,
  dashSpeed: DASH_SPEED,
  dashTime: DASH_DURATION,
  dashCooldown: DASH_COOLDOWN,
  dashJump: true,
  // One wall-jump is a small gain up to 18 m/s; a chain of them levels off there
  // (keep 1, push 8 climbed without end, past what strafing pays).
  wallPush: 6.75,
  wallUp: WALL_JUMP_UP,
  wallGrace: WALL_JUMP_GRACE,
  wallKeep: 0.93,
  stepUp: 0.5,
  boostRange: BOOST_RANGE,
  boostImpulse: BOOST_IMPULSE,
  boostForward: BOOST_FORWARD_BIAS,
  boostCarve: BOOST_AIRCTRL_BONUS,
  boostCarveTime: BOOST_AIRCTRL_TIME,
  boostCooldown: BOOST_COOLDOWN,
};

// Before the pack.
export const OLD_MOVE: Partial<MoveTuning> = {
  airControl: 0.35,
  jumpBuffer: 0,
  holdToHop: false,
  dashJump: false,
  wallPush: WALL_JUMP_NORMAL,
  wallKeep: 0,
  stepUp: 0,
};
