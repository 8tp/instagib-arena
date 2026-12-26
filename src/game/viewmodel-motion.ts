import { VIEWMODEL_MOTION as T, VIEWMODEL_SCALE, WALK_SPEED } from './constants';
import type { GunAction } from './gun/coil-driver';
import { FIDGETS, FLOURISH, INSPECT, INSPECT_BARE, RAISE, sampleTrack, slapLift, touchOf, type Clip, type GunDelta, type Sample } from './gun/hands/clips';
import { gripOf, type Reload } from './gun/hands/grips';

// First-person viewmodel motion: everything that makes the railgun feel held
// instead of bolted to the camera. Pure math, no three.js dependency — the Game
// feeds it per-frame player state and applies the returned pose ON TOP of the
// base position + the user's viewmodel offset.
//
// Terms (each tuned in VIEWMODEL_MOTION, constants.ts):
//   bob     — figure-8 walk/run bob, amplitude by ground speed, gone in the air
//   sway    — the gun trails mouse look (rotation + position + roll), spring-smoothed
//   land    — damped dip on landing (∝ impact speed) + a tiny cosmetic camera dip
//   lean    — roll toward strafe direction; dash adds an inertia shove + roll kick
//   recoil  — two-stage fire kick: sharp back+up, then a slower settle with roll
//   zoom    — eased tuck toward a lowered offset while zoomed; bob/sway damped
//   idle    — barely-there breathing so the gun is never frozen
//   air     — hangs back while you rise, floats a little while you fall
//   brace   — a boost pulls it in to the chest first; also a wall jump's shove
//   reload  — the gun answers the hand that works it, and the lock at the end
//   clips   — authored moves (gun/hands/clips.ts): inspect, spawn, multi-kill,
//             a won match, fidgets. The hands play the same clip.
//
// Every term is frame-rate independent: springs use the exact damped-oscillator
// solution, decays are exp(-k·dt), and dt is clamped to maxDt so a hitch can't
// launch anything. Nothing here touches aim — the camera pitch offset is
// cosmetic, ≤ landCamMax, and the shot origin/direction never reads this.

export type ViewmodelMotionFrame = {
  dt: number; // seconds since last frame (clamped internally)
  yaw: number; // current aim yaw (rad) — look deltas are derived frame-to-frame
  pitch: number; // current aim pitch (rad)
  groundSpeed: number; // horizontal speed, m/s
  lateralSpeed: number; // signed strafe speed in view space, m/s (+ = right)
  grounded: boolean;
  zoom: number; // 0 (hipfire) … 1 (fully zoomed), pre-eased by the FOV lerp
  reducedEffects: boolean; // accessibility: suppress the camera dip
  hands?: boolean; // the robot's hands are shown: carry the gun where they fit
  verticalSpeed?: number; // m/s, + = up
  boostReady?: boolean; // a boost off this surface would fire right now
  water?: number; // 0 dry … 1 swimming
  slide?: number; // 0 … 1 sliding along the floor
  action?: GunAction; // the gun's own state (recharge, moving parts)
  idle?: boolean; // false = nobody at the controls: no fidgets
};

export type ViewmodelPose = {
  x: number; // position offsets (camera-local units, add to base + user offset)
  y: number;
  z: number;
  rx: number; // rotation (rad): pitch, yaw, roll
  ry: number;
  rz: number;
  camPitch: number; // cosmetic camera pitch offset (rad); 0 under reducedEffects
  muzzle: number; // muzzle bloom intensity 0…1 (decays after a shot)
  scale: number; // the gun's scale
};

const TWO_PI = Math.PI * 2;

const CLIP_OUT = 14; // 1/s: a fidget stopped by an input
const CUT_OUT = 30; // 1/s: the hand's way back after a shot (~0.1 s)
const INSPECT_TURN = 0.6; // rad/s: a real turn lowers an inspect, a nudge does not
const FIDGET_FIRST = 6; // s of standing still before the first one
const IN_HAND = 1; // s after the gun came up before it can be looked over
const NO_DELTA: GunDelta = [0, 0, 0, 0, 0, 0];

// Resting placement layered onto VIEWMODEL_BASE (camera-local units / rad):
// the classic right-handed arena carry — the gun sits low and to the right and
// is toed in so its muzzle points up toward the crosshair from the lower right,
// keeping the coils well clear of the aim point. Applies in every pose (it is
// placement, not motion, so the motion-intensity setting doesn't scale it).
// (Nudged 6 mm right/down for the chunkier railgun so its idle screen coverage
// stays at the old slim gun's — measured in /gunlab: 3.0 % vs 2.96 % at FOV 90.)
const PLACEMENT = { x: 0.306, y: -0.096, z: 0.02, yaw: 0.075, pitch: 0.035 } as const;
// With the hands on, the gun is carried a little higher at the back and a touch
// smaller, so the grip and both hands are in the picture. The muzzle is on the
// very same point either way: the crosshair stays exactly as clear and the
// beam leaves from the same place.
const MUZZLE = { y: 0.03, z: -0.9 } as const; // gun space
function carry(scale: number, yaw: number, pitch: number) {
  const tip = (k: number, ry: number, rx: number) => {
    const x = MUZZLE.z * Math.sin(ry) * k;
    const z = MUZZLE.z * Math.cos(ry) * k;
    const y = MUZZLE.y * k;
    return { x, y: y * Math.cos(rx) - z * Math.sin(rx), z: y * Math.sin(rx) + z * Math.cos(rx) };
  };
  const a = tip(VIEWMODEL_SCALE, PLACEMENT.yaw, PLACEMENT.pitch);
  const b = tip(scale, yaw, pitch);
  return { x: PLACEMENT.x + a.x - b.x, y: PLACEMENT.y + a.y - b.y, z: PLACEMENT.z + a.z - b.z, yaw, pitch, scale };
}
// (Bare: a hair smaller about the same muzzle point, so the gun on its own
// covers no more of the screen than the one before it: 3.07 %.)
export const CARRY_BARE = carry(0.788, PLACEMENT.yaw, PLACEMENT.pitch);
export const CARRY_HANDS = carry(0.756, 0.075, -0.05);
// Extra zoom tuck on top of VIEWMODEL_MOTION.zoomTuck: the heavier barrel
// tucks a little further while zoomed so it covers no more of the zoomed view
// than the old gun did (1.27 % vs 1.22 %).
const ZOOM_EXTRA = { x: 0.015, y: -0.02 } as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapPi(a: number): number {
  a = (a + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

// Damped harmonic spring toward a target, stepped with the closed-form solution
// (exact for any dt, unconditionally stable). zeta ≥ 1 → critically damped.
class Spring {
  x = 0;
  v = 0;

  step(target: number, omega: number, zeta: number, dt: number): void {
    const d = this.x - target;
    let xp: number;
    let xv: number;
    let vp: number;
    let vv: number;
    if (zeta >= 1) {
      const e = Math.exp(-omega * dt);
      xp = e * (1 + omega * dt);
      xv = e * dt;
      vp = -e * omega * omega * dt;
      vv = e * (1 - omega * dt);
    } else {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      const e = Math.exp(-zeta * omega * dt);
      const c = Math.cos(wd * dt);
      const si = Math.sin(wd * dt) / wd;
      xp = e * (c + zeta * omega * si);
      xv = e * si;
      vp = -e * omega * omega * si;
      vv = e * (c - zeta * omega * si);
    }
    this.x = target + d * xp + this.v * xv;
    this.v = d * vp + this.v * vv;
  }

  kick(dv: number): void {
    this.v += dv;
  }

  reset(): void {
    this.x = 0;
    this.v = 0;
  }
}

export class ViewmodelMotion {
  // 0…1 master scale for every cosmetic term (bob/sway/land/lean/dash/idle +
  // the camera dip). The fire kick and zoom tuck are feedback/function, not
  // flourish, so they stay at full strength.
  private intensity = 1;

  private t = 0; // idle clock
  private prevYaw = 0;
  private prevPitch = 0;
  private havePrev = false;

  // Bob
  private bobPhase = 0;
  private bobEnv = 0; // smoothed 0…1 amplitude envelope
  private wet = 0; // smoothed `water`

  // Look sway (critically damped)
  private readonly swayYaw = new Spring();
  private readonly swayPitch = new Spring();
  private readonly swayRoll = new Spring();
  private readonly swayX = new Spring();
  private readonly swayY = new Spring();

  // Landing / jump dip (impulse-driven)
  private readonly land = new Spring();

  // Strafe lean + dash inertia
  private readonly lean = new Spring();
  private readonly dashX = new Spring();
  private readonly dashZ = new Spring();

  // Fire kick: A is a sharp exponential, B an underdamped settle.
  private kickA = 0;
  private readonly kickB = new Spring();
  private kickSide = 1;
  private muzzle = 0;

  // Zoom tuck (own easing so the gun moves a touch slower than the FOV)
  private tuck = 0;

  // Off the ground; brace (boost); the lock at the end of a recharge.
  private readonly air = new Spring();
  private readonly brace = new Spring();
  private readonly lock = new Spring();
  private wasReady = true;

  // The clip being played: its clock, how much of the gun track shows, and how
  // much of the hands' (a shot drops the first at once, the second in ~0.1 s).
  private clip: Clip | null = null;
  private clipT = 0;
  private clipRate = 1;
  private clipAmp = 1;
  private gunW = 0;
  private handW = 0;
  private outRate = 0; // > 0 = on its way out
  private readonly sample: Sample<GunDelta> = { a: NO_DELTA, b: NO_DELTA, k: 0 };
  private readonly sampleLow: Sample<GunDelta> = { a: NO_DELTA, b: NO_DELTA, k: 0 };
  // An inspect is held up in the middle only while you stand still. The first
  // step or turn takes it down off the crosshair, and there it stays.
  private low = 0;
  private lowered = false;
  private quiet = 0; // s since the last input
  private nextFidget = FIDGET_FIRST;
  private fidgets = 0;
  private touch: Clip | null = null;
  private reload: Reload = 'pump';
  private holder: unknown = null;
  private up = 0; // s since the gun last came up

  // For the hands (gun/hands): what the gun is going through right now. `life` counts the fresh starts.
  readonly body = { kick: 0, air: 0, zoom: 0, quiet: 0, run: 0, bob: 0, water: 0, motion: 1, t: 0, life: 0 };

  private readonly pose: ViewmodelPose = {
    x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, camPitch: 0, muzzle: 0, scale: VIEWMODEL_SCALE,
  };

  setIntensity(v: number): void {
    this.intensity = Number.isFinite(v) ? clamp(v, 0, 1) : 1;
  }

  getIntensity(): number {
    return this.intensity;
  }

  // ── Events ──────────────────────────────────────────────────────────────

  // The gun being held (its custom-model key).
  setGun(model: string | null): void {
    this.touch = touchOf(model);
    this.reload = gripOf(model).reload;
  }

  private play(clip: Clip, amp = 1, rate = 1): void {
    this.clip = clip;
    this.clipT = 0;
    this.clipAmp = amp;
    this.clipRate = rate;
    this.gunW = this.handW = 1;
    this.outRate = 0;
  }

  private stop(rate: number, gunNow: boolean): void {
    if (!this.clip) return;
    if (gunNow) this.gunW = 0;
    this.outRate = Math.max(this.outRate, rate);
  }

  // Start the inspect. Under a low motion intensity / reduced effects it plays
  // shorter (×0.65) and at half amplitude. `moving` = start it low.
  startInspect(reduced: boolean, hands = false, moving = false): void {
    const calm = reduced || this.intensity < 0.5;
    this.play(hands ? INSPECT : INSPECT_BARE, calm ? 0.5 : 1, calm ? 1 / 0.65 : 1);
    this.lowered = moving;
    this.low = moving ? 1 : 0;
  }

  // Stop it: snaps back (immediately with `now`, else in ~0.1 s). Same for any
  // other clip.
  cancelInspect(now = false): void {
    if (now) this.clip = null;
    else this.stop(CUT_OUT, false);
  }

  get inspecting(): boolean {
    return this.clip === INSPECT || this.clip === INSPECT_BARE;
  }

  // A jump, a dash, a boost: hands back on the gun.
  private drop(): void {
    if (this.inspecting) this.stop(CUT_OUT, false);
  }

  // It has come up and settled. Keys hit while you were dead land right after the
  // respawn: an inspect then would take the place of the spawn clip and hold the gun
  // side-on for three seconds, on the run.
  get inHand(): boolean {
    return this.up >= IN_HAND;
  }

  // Moments. None of them delays or moves a shot: firing drops the clip.
  onSpawn(reduced: boolean): void {
    this.up = 0;
    if (this.intensity > 0.05) this.play(RAISE, (reduced ? 0.5 : 1) * this.intensity);
  }
  onMultiKill(reduced: boolean): void {
    if (!reduced && this.intensity > 0.05 && !this.inspecting) this.play(FLOURISH, this.intensity);
  }

  // The clip and how much of it the hands should follow; null = just hold on.
  get handClip(): { clip: Clip; t: number; weight: number } | null {
    if (!this.clip) return null;
    const c = this.clipOut;
    c.clip = this.clip;
    c.t = this.clipT;
    c.weight = this.handW;
    return c;
  }
  private readonly clipOut = { clip: INSPECT, t: 0, weight: 0 };

  onFire(): void {
    // Firing always wins. An inspect holds the gun up in the view, so it is gone
    // on the very frame of the shot, hands and all.
    if (this.inspecting) this.clip = null;
    else this.stop(CUT_OUT, true);
    this.kickA = 1;
    this.kickB.kick(T.recoilB.kick);
    this.kickSide = -this.kickSide;
    this.muzzle = 1;
  }

  // The view was turned for the player (a noclip door): not a flick to trail.
  turnedBy(angle: number) {
    this.prevYaw += angle;
  }

  // `impactSpeed` = downward speed at touchdown (m/s, positive).
  onLand(impactSpeed: number): void {
    const s = Math.abs(impactSpeed);
    if (!(s >= T.landMinImpact)) return; // soft step-downs don't dip (NaN-safe)
    this.land.kick(-Math.min(s, T.landMaxImpact) * T.landKick * this.intensity);
  }

  // Take-off (ground jump, air jump, boost): the body accelerates up, the gun lags down a hair.
  onJump(): void {
    this.drop();
    this.land.kick(-T.jumpKick * this.intensity);
  }

  // Pushed off a wall toward `lateral` (view space, + = right).
  onWallJump(lateral: number): void {
    this.drop();
    const k = this.intensity;
    this.lean.kick(-lateral * T.dashRollKick * 0.9 * k);
    this.dashX.kick(-lateral * T.dashKick * 0.6 * k);
    this.land.kick(-T.jumpKick * 0.6 * k);
  }

  // The boost: pulled in to the chest, then dragged behind the push.
  onBoost(): void {
    this.drop();
    this.brace.kick(30 * this.intensity);
    this.land.kick(-T.jumpKick * 1.6 * this.intensity);
  }

  // Dash burst; `forward`/`lateral` are the dash direction in view space (unit).
  onDash(forward: number, lateral: number): void {
    this.drop();
    const k = this.intensity;
    this.dashZ.kick(forward * T.dashKick * k); // dash forward → gun shoves back toward the camera
    this.dashX.kick(-lateral * T.dashKick * k); // dash right → gun lags left
    this.lean.kick(-lateral * T.dashRollKick * k); // …and rolls into the movement
  }

  // Who has the gun: you (null), the one who shot you while you are dead, a replay's
  // star, the player you watch. When it changes hands nothing of the last pose goes
  // along. Asked every frame; true = it just did.
  heldBy(who: unknown): boolean {
    if (who === this.holder) return false;
    this.holder = who;
    this.reset();
    return true;
  }

  // As new, but for the gun, the intensity and whose turn it is among the fidgets.
  reset(): void {
    this.t = 0;
    this.havePrev = false;
    this.bobPhase = 0;
    this.bobEnv = 0;
    this.wet = 0;
    this.tuck = 0;
    for (const s of [
      this.swayYaw, this.swayPitch, this.swayRoll, this.swayX, this.swayY,
      this.land, this.lean, this.dashX, this.dashZ, this.kickB, this.air, this.brace, this.lock,
    ]) s.reset();
    this.kickA = 0;
    this.kickSide = 1;
    this.muzzle = 0;
    this.wasReady = true;
    this.clip = null;
    this.outRate = 0;
    this.low = 0;
    this.lowered = false;
    this.quiet = 0;
    this.nextFidget = FIDGET_FIRST;
    this.body.life++;
  }

  // ── Per-frame ───────────────────────────────────────────────────────────

  update(f: ViewmodelMotionFrame): ViewmodelPose {
    const dt = Number.isFinite(f.dt) ? clamp(f.dt, 0, T.maxDt) : 0;
    const zoom = clamp(f.zoom, 0, 1);
    this.t += dt;
    this.up += dt;
    // Look deltas → rates (rad/s), so the sway is independent of frame rate.
    let yawRate = 0;
    let pitchRate = 0;
    if (this.havePrev && dt > 1e-4) {
      yawRate = wrapPi(f.yaw - this.prevYaw) / dt;
      pitchRate = (f.pitch - this.prevPitch) / dt;
    }
    this.prevYaw = f.yaw;
    this.prevPitch = f.pitch;
    this.havePrev = true;

    // An inspect goes low with the first step, fall or turn (~0.1 s).
    if (this.inspecting) {
      if (f.groundSpeed > 0.4 || !f.grounded || Math.hypot(yawRate, pitchRate) > INSPECT_TURN) this.lowered = true;
      if (this.lowered) this.low += (1 - this.low) * (1 - Math.exp(-CUT_OUT * dt));
    }
    // The clip: zooming stops it; it adds its gun track, scaled by its envelope.
    // Bob / sway / idle fade out while an inspect plays.
    if (this.clip && zoom > 0.05) this.stop(CUT_OUT, false);
    let ix = 0, iy = 0, iz = 0, irx = 0, iry = 0, irz = 0;
    if (this.clip) {
      if (this.outRate > 0) {
        const e = Math.exp(-this.outRate * dt);
        this.gunW *= e;
        this.handW *= e;
      }
      // (A stopped inspect holds where it is while it fades.)
      if (!(this.outRate > 0 && this.inspecting)) this.clipT += dt * this.clipRate;
      if (this.clipT >= this.clip.sec || this.handW < 0.01) this.clip = null;
      else if (this.gunW > 0 && (f.hands || this.inspecting || this.clip === RAISE)) {
        const { a, b, k: e } = sampleTrack(this.clip.gun, this.clipT, this.sample);
        const m = this.gunW * this.clipAmp;
        ix = (a[0] + (b[0] - a[0]) * e) * m;
        iy = (a[1] + (b[1] - a[1]) * e) * m;
        iz = (a[2] + (b[2] - a[2]) * e) * m;
        irx = (a[3] + (b[3] - a[3]) * e) * m;
        iry = (a[4] + (b[4] - a[4]) * e) * m;
        irz = (a[5] + (b[5] - a[5]) * e) * m;
        if (this.clip.low && this.low > 0) {
          const q = sampleTrack(this.clip.low, this.clipT, this.sampleLow);
          const L = this.low;
          // (Calmer = turned less, so held a little further down.)
          const place = this.gunW * (1.36 - 0.36 * this.clipAmp);
          const to = (now: number, i: number) => now + ((q.a[i] + (q.b[i] - q.a[i]) * q.k) * (i < 2 ? place : m) - now) * L;
          ix = to(ix, 0);
          iy = to(iy, 1);
          iz = to(iz, 2);
          irx = to(irx, 3);
          iry = to(iry, 4);
          irz = to(irz, 5);
        }
      }
    }
    const k = this.intensity * (this.clip && this.inspecting ? 1 - 0.85 * this.gunW : 1);

    // Quiet: standing still, looking nowhere, rail ready. After a while a fidget;
    // the first input stops it.
    const act = f.action;
    const still =
      f.idle !== false && f.grounded && !(f.groundSpeed > 0.4) && Math.abs(yawRate) < 0.02 && Math.abs(pitchRate) < 0.02 &&
      zoom < 0.02 && (!act || act.charge >= 1);
    this.quiet = still ? this.quiet + dt : 0;
    if (!still) {
      this.nextFidget = FIDGET_FIRST;
      if (this.clip?.idle) this.stop(CLIP_OUT, false);
    } else if (this.quiet > this.nextFidget && !this.clip && f.hands && !f.reducedEffects && this.intensity > 0.05) {
      const n = this.fidgets++;
      const next = this.touch && n % 2 === 0 ? this.touch : FIDGETS[(this.touch ? n >> 1 : n) % FIDGETS.length];
      this.play(next, this.intensity);
      this.nextFidget = this.quiet + next.sec + 7 + ((n * 7) % 5);
    }

    // Sway: the gun trails the turn. Turning left (+yaw) → the gun points a
    // little right (−ry), drifts right (+x), and banks into the turn (+roll).
    const swayK = k * (1 - T.zoomSwayCut * zoom);
    const rotMax = T.swayRotMax;
    const posMax = T.swayPosMax;
    this.swayYaw.step(clamp(-yawRate * T.swayRotPerRate, -rotMax, rotMax) * swayK, T.swayOmega, 1, dt);
    this.swayPitch.step(clamp(-pitchRate * T.swayRotPerRate, -rotMax, rotMax) * swayK, T.swayOmega, 1, dt);
    this.swayX.step(clamp(yawRate * T.swayPosPerRate, -posMax, posMax) * swayK, T.swayOmega, 1, dt);
    this.swayY.step(clamp(-pitchRate * T.swayPosPerRate, -posMax, posMax) * swayK, T.swayOmega, 1, dt);
    this.swayRoll.step(
      clamp(yawRate * T.swayRollPerRate, -T.swayRollMax, T.swayRollMax) * swayK,
      T.swayOmega, 1, dt,
    );

    // Bob: amplitude envelope follows ground speed (fast fade-out in the air,
    // gentler fade-in), phase advances with distance travelled so the cadence
    // ramps with acceleration instead of ticking at a fixed rate.
    const speed = Number.isFinite(f.groundSpeed) ? Math.max(0, f.groundSpeed) : 0;
    const envTarget = f.grounded ? smoothstep01(speed / WALK_SPEED) : 0;
    const tau = envTarget > this.bobEnv ? T.bobInTau : T.bobOutTau;
    this.bobEnv += (envTarget - this.bobEnv) * (1 - Math.exp(-dt / tau));
    if (f.grounded && speed > 0.05) {
      this.bobPhase = (this.bobPhase + (speed / T.bobStrideM) * TWO_PI * dt) % TWO_PI;
    }
    const bobAmp = this.bobEnv * k * (1 - T.zoomBobCut * zoom);
    const bs = Math.sin(this.bobPhase);
    const bobX = T.bobAmpX * bobAmp * bs;
    const bobY = -T.bobAmpY * bobAmp * Math.abs(bs);
    const bobRoll = T.bobRoll * bobAmp * bs;
    // Running: the gun is carried lower and points a little away from the middle.
    const run = this.bobEnv * clamp(speed / (WALK_SPEED * 1.2), 0, 1) * k * (1 - zoom);
    // Slow strokes in water, down and away from the crosshair; low and rolled in a slide.
    this.wet += (clamp(f.water ?? 0, 0, 1) - this.wet) * (1 - Math.exp(-5 * dt));
    const water = this.wet * k * (1 - zoom);
    const slide = clamp(f.slide ?? 0, 0, 1) * k * (1 - zoom);
    const w1 = Math.sin(this.t * 1.9) * water;
    const w2 = Math.sin(this.t * 1.27 + 0.8) * water;

    // Off the ground: hangs back on the way up, floats on the way down.
    const vs = Number.isFinite(f.verticalSpeed) ? clamp(f.verticalSpeed!, -14, 14) : 0;
    this.air.step(f.grounded ? 0 : clamp(-vs * T.airPerSpeed, -T.airUp, T.airDown) * k * (1 - 0.5 * zoom), T.airOmega, T.airZeta, dt);
    const air = this.air.x;
    // Boost: half braced while one is there to be taken, all the way as it goes.
    this.brace.step(f.boostReady && f.pitch < -0.45 ? T.braceReady * k * (1 - zoom) : 0, T.braceOmega, T.braceZeta, dt);
    const brace = this.brace.x;

    // The recharge: the gun gives a little to the hand that works it, and locks
    // on the frame it is ready.
    const ready = !act || act.charge >= 1;
    if (ready && !this.wasReady && act!.sinceFire > 0.2) this.lock.kick(T.lockKick * k);
    this.wasReady = ready;
    this.lock.step(0, T.lockOmega, T.lockZeta, dt);
    const lock = this.lock.x;
    const slap = this.reload === 'slap';
    const work = act ? (slap ? slapLift(act.work) : act.pump) * k : 0;

    // Landing dip (impulses arrive via onLand/onJump).
    this.land.step(0, T.landOmega, T.landZeta, dt);
    const landY = this.land.x;

    // Strafe lean + dash inertia. Roll toward the movement direction (moving
    // right → right side dips → −rz); the dash kicks add on top and settle.
    const lat = Number.isFinite(f.lateralSpeed) ? f.lateralSpeed : 0;
    this.lean.step(-clamp(lat / WALK_SPEED, -1, 1) * T.leanRoll * k, T.leanOmega, T.leanZeta, dt);
    this.dashX.step(0, T.dashOmega, T.dashZeta, dt);
    this.dashZ.step(0, T.dashOmega, T.dashZeta, dt);

    // Fire kick: A snaps the gun back+up and bleeds off fast; B rises over the
    // next ~60 ms and settles with a small forward overshoot + alternating roll.
    this.kickA *= Math.exp(-T.recoilA.decay * dt);
    this.kickB.step(0, T.recoilB.omega, T.recoilB.zeta, dt);
    this.muzzle *= Math.exp(-T.muzzleDecay * dt);
    const a = this.kickA;
    const b = this.kickB.x;

    // Zoom tuck.
    this.tuck += (zoom - this.tuck) * (1 - Math.exp(-T.zoomTuckRate * dt));
    const tk = this.tuck;

    // Idle breathing — two incommensurate slow sines so it never visibly loops.
    const breath = k * (1 + 0.9 * smoothstep01(this.quiet - 0.5)) * (f.hands ? 1.25 : 1);
    const i1 = Math.sin(this.t * TWO_PI * T.idle.hzA);
    const i2 = Math.sin(this.t * TWO_PI * T.idle.hzB + 1.7);

    const C = f.hands ? CARRY_HANDS : CARRY_BARE;
    if (this.clip?.idle) {
      // A fidget turns the gun about its muzzle, so the tip never comes any
      // nearer to the crosshair.
      ix -= MUZZLE.z * C.scale * (Math.sin(C.yaw + iry) - Math.sin(C.yaw));
      iy += MUZZLE.z * C.scale * (Math.sin(C.pitch + irx) - Math.sin(C.pitch));
    }
    const p = this.pose;
    p.scale = C.scale;
    p.x =
      ix + C.x + bobX + this.swayX.x + this.dashX.x + tk * (T.zoomTuck.x + ZOOM_EXTRA.x) + T.idle.x * i2 * breath +
      run * T.run.x + w2 * 0.008;
    p.y =
      iy + C.y + bobY + this.swayY.x + landY + a * T.recoilA.y + b * T.recoilB.y +
      tk * (T.zoomTuck.y + ZOOM_EXTRA.y) + T.idle.y * i1 * breath + run * T.run.y + air - brace * 0.014 +
      w1 * 0.009 - water * 0.012 - slide * 0.016 + (slap ? lock * 0.009 - work * 0.006 : lock * 0.003 - work * 0.002);
    p.z =
      iz + C.z + this.dashZ.x + a * T.recoilA.z + b * T.recoilB.z + tk * T.zoomTuck.z + brace * 0.03 +
      (slap ? 0 : work * 0.007 - lock * 0.009);
    p.rx =
      irx + C.pitch + this.swayPitch.x + landY * T.landPitch + a * T.recoilA.pitch + b * T.recoilB.pitch +
      tk * T.zoomTuck.pitch + T.idle.pitch * i1 * breath + run * T.run.pitch + T.bobPitch * bobAmp * Math.cos(this.bobPhase * 2) +
      air * T.airPitch - brace * 0.05 + (w1 - water) * 0.02 + (slap ? lock * 0.028 - work * 0.012 : work * 0.008 - lock * 0.014);
    p.ry = iry + C.yaw + this.swayYaw.x + run * T.run.yaw + T.bobYaw * bobAmp * bs + (w2 - water) * 0.018;
    p.rz =
      irz + bobRoll + this.swayRoll.x + this.lean.x + b * T.recoilB.roll * this.kickSide +
      T.idle.roll * i2 * breath + run * T.run.roll + brace * 0.05 + w2 * 0.05 - slide * 0.12 - work * 0.03 + lock * 0.012;
    p.camPitch = f.reducedEffects
      ? 0
      : clamp(landY * T.landCamPitch, -T.landCamMax, T.landCamMax);
    p.muzzle = this.muzzle < 0.01 ? 0 : this.muzzle;

    const h = this.body;
    h.kick = a + b;
    h.air = clamp(Math.abs(air) / T.airUp, 0, 1);
    h.zoom = tk;
    h.quiet = this.quiet;
    h.run = run;
    h.bob = bobAmp * bs;
    h.water = water;
    h.motion = this.intensity;
    h.t = this.t;

    // Safety net: a NaN anywhere (corrupt input) would stick the gun off-screen.
    if (!Number.isFinite(p.x + p.y + p.z + p.rx + p.ry + p.rz + p.camPitch + p.muzzle)) {
      this.reset();
      p.rz = p.camPitch = p.muzzle = 0;
      p.x = C.x; p.y = C.y; p.z = C.z;
      p.rx = C.pitch; p.ry = C.yaw;
    }
    return p;
  }
}
