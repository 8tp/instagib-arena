import type { InputState, Vec3 } from './types';
import type { ArenaMap } from './arena-map-data';
import { carryUnder, slideBelow, type Carry } from './carry';
import { floorUnder, movePlayer, movePlayerStepped, rayAabbNormal } from './collision';
import * as Math from './sim-math';
import { carried, doorAt, turned, type DoorWay } from './doors/doors';
import type { Medium } from './medium';
import { MOVE } from './move-tuning';
import { AIR_JUMPS, EYE_HEIGHT, MAX_HORIZONTAL_SPEED, PLAYER_HEIGHT, PLAYER_RADIUS } from './constants';
import { holdsFractions } from './fractions';

const BODY: Vec3 = { x: PLAYER_RADIUS * 2, y: PLAYER_HEIGHT, z: PLAYER_RADIUS * 2 };

export class Player {
  pos: Vec3;
  vel: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  onGround = false;
  airJumpsLeft = AIR_JUMPS;
  dashCooldown = 0;
  dashTimer = 0;
  // Ratz-style boost jump (RMB). `boostInRange` drives the HUD range ring;
  // `didBoost` is a one-shot flag the game reads to fire SFX/FX, then clears.
  boostCooldown = 0;
  boostInRange = false;
  didBoost = false;
  boostContact: Vec3 = { x: 0, y: 0, z: 0 };
  // Per-step movement events for audio / game feel. Reset at the start of every
  // step() and read by the Game right after it. Pure outputs — nothing here
  // feeds back into the simulation.
  readonly events = holdsFractions({
    jumped: false, // ground jump
    airJumped: false, // double jump
    wallJumped: false,
    boosted: false,
    dashed: false,
    dashX: 0, // dash direction (unit, horizontal) when `dashed`
    dashZ: 0,
    landed: false, // touched down this step
    impactSpeed: 0, // downward speed at touchdown, m/s (when `landed`)
    door: null as DoorWay | null, // went through a noclip door
    leapt: false, // jumped clear of the medium
    stepped: 0, // m the feet were lifted onto a ledge (the camera follows softly); below 0: down a slide
  }, ['dashX', 'dashZ', 'impactSpeed', 'stepped']);
  // Stand still with every ability ready (training-range start marks): no
  // leftover dash, wall-jump window, boost carve or cooldown.
  resetMotion() {
    this.vel = { x: 0, y: 0, z: 0 };
    this.onGround = false;
    this.airJumpsLeft = AIR_JUMPS;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.boostCooldown = 0;
    this.boostAirCtrlTimer = 0;
    this.wallNormal = null;
    this.wallTimer = 0;
    this.jumpWait = 0;
    this.dashWait = 0;
    this.leapWait = 0;
  }

  // Holding jump hops on every landing (Settings → Controls).
  holdToHop = true;
  // What the body moves through this tick; the game sets it. null = air.
  medium: Medium | null = null;
  // The floor under the feet moves, and this way (carry.ts). null = it doesn't.
  floor: Carry | null = null;
  private leapWait = 0;
  // Seconds a press still waits for the ground.
  private jumpWait = 0;
  private dashWait = 0;

  // Post-boost window of extra air-control (the Soldier "rocket then carve").
  private boostAirCtrlTimer = 0;
  private dashDir: Vec3 = { x: 0, y: 0, z: 0 };
  private wallNormal: Vec3 | null = null;
  private wallTimer = 0;

  constructor(spawn: Vec3) {
    this.pos = { ...spawn };
  }

  step(input: InputState, dt: number, map: ArenaMap, frozen = false) {
    // NOTE: yaw/pitch are applied per render frame in Game.applyLook(), not here,
    // so aim stays smooth above the fixed sim rate. step() only reads the current
    // yaw for movement direction below.

    const ev = this.events;
    ev.jumped = ev.airJumped = ev.wallJumped = ev.boosted = ev.dashed = ev.landed = ev.leapt = false;
    ev.door = null;
    ev.stepped = 0;

    // Countdown freeze: you can look around, but you can't move/jump/boost yet.
    if (frozen) {
      this.vel.x = 0;
      this.vel.y = 0;
      this.vel.z = 0;
      this.jumpWait = this.dashWait = 0;
      return;
    }

    // A press the ground wasn't there for is kept for a moment. One that waited
    // for a landing that didn't come is the air jump after all.
    let late = false;
    if (this.jumpWait > 0) {
      this.jumpWait = Math.max(0, this.jumpWait - dt);
      late = this.jumpWait === 0;
    }
    if (this.dashWait > 0) this.dashWait = Math.max(0, this.dashWait - dt);
    if (this.leapWait > 0) this.leapWait = Math.max(0, this.leapWait - dt);

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const sx = Math.cos(this.yaw);
    const sz = -Math.sin(this.yaw);
    let wx = 0;
    let wz = 0;
    if (input.forward) { wx += fx; wz += fz; }
    if (input.back)    { wx -= fx; wz -= fz; }
    if (input.right)   { wx += sx; wz += sz; }
    if (input.left)    { wx -= sx; wz -= sz; }
    // A stick goes any way, and slower if it isn't pushed all the way. Never faster than a key.
    let part = 1;
    if ((input.moveX || input.moveY) && !input.forward && !input.back && !input.left && !input.right) {
      const x = input.moveX ?? 0;
      const y = input.moveY ?? 0;
      wx = sx * x + fx * y;
      wz = sz * x + fz * y;
      part = Math.min(1, Math.hypot(x, y));
    }
    const wlen = Math.hypot(wx, wz);
    if (wlen > 0) { wx /= wlen; wz /= wlen; }

    // Boost-jump surface probe: raycast the full 3D look direction (pitch +
    // yaw) against the map and find the nearest surface. Drives both the HUD
    // range ring and the boost impulse below. Look dir for YXZ(pitch,yaw):
    //   (-cos p·sin y, sin p, -cos p·cos y) = (fx·cos p, sin p, fz·cos p)
    const aim = input.boostAim ?? this;
    const cp = Math.cos(aim.pitch);
    const eye: Vec3 = { x: this.pos.x, y: this.pos.y + EYE_HEIGHT, z: this.pos.z };
    const look: Vec3 = { x: -Math.sin(aim.yaw) * cp, y: Math.sin(aim.pitch), z: -Math.cos(aim.yaw) * cp };
    let boostProbe: { t: number; normal: Vec3 } | null = null;
    for (const b of map.boxes) {
      const hit = rayAabbNormal(eye, look, b);
      if (hit && hit.t > 1e-3 && (!boostProbe || hit.t < boostProbe.t)) {
        boostProbe = hit;
      }
    }
    this.boostInRange = boostProbe !== null && boostProbe.t <= MOVE.boostRange;

    const press = input.jumpPressed;
    const dashNow =
      (input.dashPressed || this.dashWait > 0) && this.onGround && this.dashCooldown <= 0 && this.dashTimer <= 0;
    // Hopping: the tick that jumps skips ground friction, so landing and jumping
    // at once keeps your speed. A dash asked for in the same tick goes first; a
    // press then jumps out of it.
    const hop =
      this.onGround &&
      (this.dashTimer <= 0 || !MOVE.dashJump) &&
      (press || this.jumpWait > 0 || (MOVE.holdToHop && this.holdToHop && input.jump)) &&
      !(dashNow && MOVE.dashJump);
    let jumpHandled = false;
    const belt = this.onGround ? carryUnder(map.boxes, this.pos) : null;

    const through =
      this.dashTimer > 0 || !this.medium
        ? null
        : this.medium({
            pos: this.pos, vel: this.vel, onGround: this.onGround, wishX: wx, wishZ: wz,
            jumpHeld: input.jump, jumpPressed: press || hop, leapWait: this.leapWait,
            launched: this.boostAirCtrlTimer > 0, dt,
          });
    if (this.dashTimer > 0) {
      this.vel.x = this.dashDir.x * MOVE.dashSpeed;
      this.vel.z = this.dashDir.z * MOVE.dashSpeed;
      this.vel.y = 0;
    } else if (through) {
      this.vel = through.vel;
      jumpHandled = through.jumpHandled;
      if (through.leapt) {
        this.leapWait = through.leapWait ?? 0;
        this.airJumpsLeft = AIR_JUMPS;
        ev.jumped = ev.leapt = true;
      } else if (jumpHandled && this.onGround) {
        this.onGround = false;
        ev.jumped = true;
      }
    } else {
      // On a floor that moves, everything up to the jump is meant against that floor.
      if (belt) {
        this.vel.x -= belt.x;
        this.vel.z -= belt.z;
      }
      if (this.onGround && !hop) {
        const speed = Math.hypot(this.vel.x, this.vel.z);
        if (speed > 0) {
          const ctrl = speed < MOVE.stopSpeed ? MOVE.stopSpeed : speed;
          const drop = ctrl * MOVE.friction * dt;
          const newSpeed = Math.max(0, speed - drop);
          const scale = newSpeed / speed;
          this.vel.x *= scale;
          this.vel.z *= scale;
        }
      }
      const wishspeed = wlen > 0 ? MOVE.runSpeed * part : 0;
      if (this.onGround) {
        // Ground: full wishspeed is both the budget and the rate.
        this.accelerate(wx, wz, wishspeed, wishspeed, MOVE.groundAccel, dt);
      } else {
        // Air: the velocity-along-wishdir BUDGET is capped (this is what makes
        // strafe-jumping a skill), but the accel RATE uses full wishspeed so it
        // saturates the budget every tick — instant, forgiving steering (TF2).
        const capBonus = this.boostAirCtrlTimer > 0 ? MOVE.boostCarve : 0;
        const cap = Math.min(wishspeed, MOVE.airBudget + capBonus);
        this.accelerate(wx, wz, wishspeed, cap, MOVE.airAccel, dt);
        // Magnitude-preserving carve toward wishdir — lets you steer the arc
        // by holding a direction, on top of the strafe-jump speed gain.
        this.airControl(wx, wz, dt);
      }
      if (belt) {
        this.vel.x += belt.x;
        this.vel.z += belt.z;
      }

      this.vel.y -= MOVE.gravity * dt;

      // Sanity cap on horizontal speed. Real Q3 strafe-jumping peaks
      // around 25 m/s; this cap stays out of the way unless something
      // goes numerically wrong.
      const horiz = Math.hypot(this.vel.x, this.vel.z);
      if (horiz > MAX_HORIZONTAL_SPEED) {
        const scale = MAX_HORIZONTAL_SPEED / horiz;
        this.vel.x *= scale;
        this.vel.z *= scale;
      }
    }

    if (jumpHandled) this.jumpWait = 0;
    else if (hop) this.jump('jumped');
    else if (this.dashTimer > 0 && MOVE.dashJump) {
      // A press ends the dash and takes its speed along. Past an edge that is
      // the air jump, as anywhere else in the air.
      if (press || this.jumpWait > 0) {
        if (floorUnder(this.pos, BODY, 0.05, map.boxes) !== null) this.jump('jumped');
        else if (this.airJumpsLeft > 0) this.jump('airJumped');
        else if (press) this.jumpWait = MOVE.jumpBuffer + dt;
      }
    } else if (press && this.onGround) {
      this.jumpWait = MOVE.jumpBuffer + dt; // the dash starting now goes first
    } else if (press && this.wallNormal && this.wallTimer > 0) {
      // Away from the wall, on top of the speed along it.
      const n = this.wallNormal;
      const out = this.vel.x * n.x + this.vel.z * n.z;
      const push = Math.max(MOVE.wallPush, out * MOVE.wallKeep);
      this.vel.x = (this.vel.x - n.x * out) * MOVE.wallKeep + n.x * push;
      this.vel.z = (this.vel.z - n.z * out) * MOVE.wallKeep + n.z * push;
      this.vel.y = MOVE.wallUp;
      this.wallNormal = null;
      this.wallTimer = 0;
      this.jumpWait = 0;
      this.airJumpsLeft = AIR_JUMPS;
      ev.wallJumped = true;
    } else if (press && MOVE.jumpBuffer > 0 && (this.airJumpsLeft <= 0 || this.landsWithin(MOVE.jumpBuffer, dt, map))) {
      this.jumpWait = MOVE.jumpBuffer + dt;
    } else if ((press || late) && !this.onGround && this.airJumpsLeft > 0) {
      this.jump('airJumped');
    }

    // Boost jump (RMB): shove the player along the aimed surface's normal —
    // a damage-free rocket-jump. Cancel any velocity going INTO the surface
    // first so a fast approach doesn't eat the launch, then add the impulse.
    if (
      input.boostPressed &&
      this.boostCooldown <= 0 &&
      boostProbe &&
      boostProbe.t <= MOVE.boostRange
    ) {
      const n = boostProbe.normal;
      const into = this.vel.x * n.x + this.vel.y * n.y + this.vel.z * n.z;
      if (into < 0) {
        this.vel.x -= n.x * into;
        this.vel.y -= n.y * into;
        this.vel.z -= n.z * into;
      }
      // Launch dir = surface normal blended toward look-horizontal, so a floor
      // boost arcs up+forward (distance) like an at-feet rocket. Aiming straight
      // down (no look-horizontal) stays a pure straight-up launch (max height).
      const lh = Math.hypot(look.x, look.z) || 1;
      let dx = n.x + MOVE.boostForward * (look.x / lh);
      let dy = n.y;
      let dz = n.z + MOVE.boostForward * (look.z / lh);
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      this.vel.x += dx * MOVE.boostImpulse;
      this.vel.y += dy * MOVE.boostImpulse;
      this.vel.z += dz * MOVE.boostImpulse;
      this.onGround = false;
      this.airJumpsLeft = AIR_JUMPS;
      this.boostCooldown = MOVE.boostCooldown;
      this.boostAirCtrlTimer = MOVE.boostCarveTime;
      this.didBoost = true;
      ev.boosted = true;
      this.boostContact = {
        x: eye.x + look.x * boostProbe.t,
        y: eye.y + look.y * boostProbe.t,
        z: eye.z + look.z * boostProbe.t,
      };
    }

    // Dash is ground-only: an airborne dash zeroed vel.y and skipped gravity,
    // giving a free mid-air hover / fall-cancel. Gating on onGround keeps dash a
    // ground burst; air mobility stays the boost-jump + air-control's job.
    if (input.dashPressed) this.dashWait = MOVE.jumpBuffer + dt;
    if (dashNow && this.onGround) {
      this.dashWait = 0;
      let ddx: number;
      let ddz: number;
      if (wlen > 0) {
        ddx = wx;
        ddz = wz;
      } else {
        ddx = fx;
        ddz = fz;
      }
      this.dashDir = { x: ddx, y: 0, z: ddz };
      this.dashTimer = MOVE.dashTime;
      this.dashCooldown = MOVE.dashCooldown;
      ev.dashed = true;
      ev.dashX = ddx;
      ev.dashZ = ddz;
    }

    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.boostCooldown > 0) this.boostCooldown = Math.max(0, this.boostCooldown - dt);
    if (this.boostAirCtrlTimer > 0) this.boostAirCtrlTimer = Math.max(0, this.boostAirCtrlTimer - dt);
    if (this.wallTimer > 0) {
      this.wallTimer = Math.max(0, this.wallTimer - dt);
      if (this.wallTimer === 0) this.wallNormal = null;
    }

    const delta: Vec3 = { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt };
    const preMoveVy = this.vel.y; // for the touchdown impact event (collision zeroes vel.y)
    const result = movePlayerStepped(this.pos, BODY, delta, map.boxes, MOVE.stepUp);
    this.pos = result.position;
    ev.stepped = result.stepped;
    // Down a slide, from box to box, without leaving it.
    if (belt && this.onGround && !result.groundContact && !through) {
      const next = slideBelow(map.boxes, this.pos);
      if (next !== null) {
        ev.stepped = next + 1e-4 - this.pos.y;
        this.pos.y = next + 1e-4;
        result.groundContact = result.blocked.y = true;
      }
    }

    if (result.blocked.x) this.vel.x = 0;
    if (result.blocked.z) this.vel.z = 0;
    if (result.blocked.y) this.vel.y = 0;

    const wasOnGround = this.onGround;
    this.onGround = result.groundContact;
    if (this.onGround && !wasOnGround) {
      this.airJumpsLeft = AIR_JUMPS;
      ev.landed = true;
      ev.impactSpeed = Math.max(0, -preMoveVy);
    }

    this.floor = this.onGround ? carryUnder(map.boxes, this.pos) : null;

    if (!this.onGround && (result.blocked.x || result.blocked.z) && result.wallNormal) {
      this.wallNormal = result.wallNormal;
      this.wallTimer = MOVE.wallGrace;
    }

    // Through a noclip door: the same step, going on out of the other one.
    const door = doorAt(map, this.pos);
    if (door) {
      this.pos = carried(door, this.pos);
      this.vel = { ...turned(door, this.vel), y: this.vel.y };
      this.dashDir = { ...turned(door, this.dashDir), y: 0 };
      this.yaw += door.turn;
      ev.door = door;
      this.wallNormal = null;
      this.wallTimer = 0;
    }
  }

  // Off the ground or, with `airJumped`, out of the air. Ends a dash.
  private jump(kind: 'jumped' | 'airJumped') {
    this.vel.y = MOVE.jumpSpeed;
    this.onGround = false;
    if (MOVE.dashJump) this.dashTimer = 0;
    this.jumpWait = 0;
    if (kind === 'airJumped') this.airJumpsLeft -= 1;
    this.events[kind] = true;
  }

  // Will the feet touch down within `seconds`, moving as now?
  private landsWithin(seconds: number, dt: number, map: ArenaMap): boolean {
    if (this.vel.y > MOVE.gravity * seconds) return false;
    let pos = this.pos;
    let vy = this.vel.y;
    for (let t = 0; t < seconds; t += dt) {
      const r = movePlayer(pos, BODY, { x: this.vel.x * dt, y: vy * dt, z: this.vel.z * dt }, map.boxes);
      if (r.groundContact) return true;
      pos = r.position;
      vy -= MOVE.gravity * dt;
    }
    return false;
  }

  // Quake/Source PM_Accelerate. The cap target (`wishCap`) and the accel rate
  // (`wishFull`) are decoupled exactly as Source does it: only the velocity
  // component along wishdir is limited (to wishCap), but the per-tick push uses
  // the full wishspeed so it saturates that budget in one tick. Using the cap
  // for BOTH (the old bug) throttled air steering and made it feel stiff.
  private accelerate(
    wx: number,
    wz: number,
    wishFull: number,
    wishCap: number,
    accel: number,
    dt: number,
  ) {
    if (wishCap <= 0) return;
    const currentSpeed = this.vel.x * wx + this.vel.z * wz;
    const addSpeed = wishCap - currentSpeed;
    if (addSpeed <= 0) return;
    let accelSpeed = accel * wishFull * dt;
    if (accelSpeed > addSpeed) accelSpeed = addSpeed;
    this.vel.x += wx * accelSpeed;
    this.vel.z += wz * accelSpeed;
  }

  // CPM-style air control: rotate the horizontal velocity toward wishdir while
  // PRESERVING its magnitude (adds steering, not speed). `dot²` weighting makes
  // it a strong carve when you're already heading where you aim and ~nothing
  // when wishdir is perpendicular — so it stacks with strafe-jumping (which
  // gains speed via accelerate) instead of fighting it.
  private airControl(wx: number, wz: number, dt: number) {
    if (Math.hypot(wx, wz) < 1e-3) return;
    let vx = this.vel.x;
    let vz = this.vel.z;
    const speed = Math.hypot(vx, vz);
    if (speed < 1e-3) return;
    vx /= speed;
    vz /= speed;
    const dot = vx * wx + vz * wz;
    if (dot > 0) {
      const k = 32 * MOVE.airControl * dot * dot * dt;
      vx = vx * speed + wx * k;
      vz = vz * speed + wz * k;
      const nlen = Math.hypot(vx, vz);
      if (nlen > 1e-6) {
        vx /= nlen;
        vz /= nlen;
      }
      this.vel.x = vx * speed;
      this.vel.z = vz * speed;
    }
  }
}
