import * as THREE from 'three';
import { localRail } from '../fx/rail-state';
import { COIL_COUNT } from './gun-geometry';
import { gunFx, type GunUniforms } from './gun-material';
import { holdsFractions } from '../fractions';

// ─────────────────────────────────────────────────────────────────────────
// Drives a gun from its rail charge: the glow (coils, core, capacitor, charge
// windows, heat sinks) and the moving parts (breech, pump, trigger, fins,
// prongs, coil rotors).
//
// The reload, start to finish: the shot throws the breech open over a hot
// chamber, the prongs and heat sinks open and glow; the coils spin up and
// light one after another from the back; the pump is drawn back and shoved
// home, and the breech shuts on the very frame the rail is ready, whatever the
// cooldown. Everything is a function of the charge and of time, so it looks the
// same at any frame rate and in a slowed-down replay.
// ─────────────────────────────────────────────────────────────────────────

// Coil emissive levels (linear, on the band's crown). REST sits just over the
// bloom threshold (1.5, knee to 2.5): a charged gun carries a restrained glow
// on its coils, not a lamp under the crosshair. The fire flash blooms hard;
// the fill edge + ready glint lift a little more.
const COIL_REST = 2.0;
const COIL_DARK = 0.02;
const COIL_EDGE = 1.6; // leading-edge glint while a coil fills
const COIL_FLASH = 2.6;
const COIL_READY = 1.4;
const CORE_REST = 0.95;
const CORE_DARK = 0.05;
const CORE_FLASH = 2;
const WIN_REST = 0.8;
const CAP_REST = 0.45;
const CAP_FLASH = 1.6;
const FLASH_LIGHT = 1.5; // discharge light thrown on the barrel
const HEAT = 1.7; // heat sinks right after a shot
// An explicit drive (setCharge/notifyFire) lapses back to the shared local
// state after this long without a call (e.g. a spectator starts playing).
const EXTERNAL_LAPSE_MS = 600;

// The reload hand's window: the last PUMP_SEC before the rail is ready (less
// when the whole cooldown is short). Pulled back over the first part of it,
// held a moment, shoved home on the last frame.
const PUMP_SEC = 0.44;
const PUMP_SHARE = 0.72; // …but never more than this share of the cooldown
const PUMP_BACK = 0.42; // phase at which it is fully back
const PUMP_PUSH = 0.66; // phase at which the shove starts

const WHITE = new THREE.Color(1, 1, 1);
const EMBER = new THREE.Color(1, 0.13, 0.015);
const EMBER_HOT = new THREE.Color(1, 0.33, 0.06);
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
const drain = (t: number) => (t < 0 ? 1 : t > 0.3 ? 0 : Math.exp(-t * 48));

// What the gun is doing right now, for the hands (gun/hands) to follow.
export type GunAction = {
  charge: number; // 0 just fired … 1 ready
  sinceFire: number; // s, large when it has not fired
  sinceReady: number; // s since it became ready again, large at rest
  left: number; // s until ready (0 when ready)
  work: number; // 0…1 through the reload hand's window; 0 before it and after
  breech: number; // 0 shut … 1 open
  pump: number; // 0 home … 1 back
};

export class CoilDriver {
  external = false;
  externalMs = -1e9;
  charge = 1;
  // Sampled every update: 1 at the shot fading to 0 over ~0.25 s (custom guns).
  firing = 0;
  readonly action: GunAction = { charge: 1, sinceFire: 1e3, sinceReady: 1e3, left: 0, work: 0, breech: 0, pump: 0 };
  private shots = -1;
  private fireMs = -1e9;
  private readyMs = -1e9;
  private prevCharge = 1;
  private prevMs = 0;
  private rate = 1 / 1.2; // charge per second, measured
  private breech = 0;

  // `u` is null for a custom model, which only needs the sampled state.
  constructor(private readonly u: GunUniforms | null) {
    holdsFractions(this, ['externalMs', 'charge', 'firing', 'fireMs', 'readyMs', 'prevCharge', 'prevMs', 'breech']);
  }

  fire(now: number) {
    this.fireMs = now;
  }

  // `live` = follow the local rail (first-person viewmodel); otherwise the
  // explicit drive, or a full charge (locker / showcase).
  update(now: number, live: boolean) {
    this.sample(now, live);
    if (this.u) this.writeUniforms(now);
  }

  // Charge + shot state only (no uniform writes).
  sample(now: number, live: boolean) {
    if (this.external && now - this.externalMs > EXTERNAL_LAPSE_MS) this.external = false;
    if (!this.external) {
      if (live) {
        this.charge = localRail.charge;
        if (localRail.shots !== this.shots) {
          if (this.shots >= 0) this.fireMs = now;
          this.shots = localRail.shots;
        }
      } else {
        this.charge = 1;
      }
    }
    const charge = clamp01(this.charge);
    const dt = Math.min(0.1, Math.max(0, (now - this.prevMs) / 1000));
    this.prevMs = now;
    if (dt > 0 && charge > this.prevCharge && this.prevCharge > 0) {
      const r = (charge - this.prevCharge) / dt;
      if (r > 0.05 && r < 20 && charge < 1) this.rate += (r - this.rate) * (1 - Math.exp(-20 * dt));
    }
    if (charge >= 1 && this.prevCharge < 1) this.readyMs = now;
    // An explicitly driven gun (a replay) that drops its charge has fired.
    if (this.external && charge < this.prevCharge - 0.3) this.fireMs = now - (charge / this.rate) * 1000;
    this.prevCharge = charge;
    const since = (now - this.fireMs) / 1000;
    this.firing = since >= 0 && since < 0.25 ? 1 - since / 0.25 : 0;

    const a = this.action;
    a.charge = charge;
    a.sinceFire = since < 0 ? 1e3 : since;
    a.sinceReady = charge < 1 ? 1e3 : (now - this.readyMs) / 1000;
    a.left = (1 - charge) / this.rate;
    const span = Math.min(PUMP_SEC, PUMP_SHARE / this.rate);
    a.work = charge < 1 ? clamp01(1 - a.left / span) : 0;
    const w = a.work;
    a.pump = w <= 0 ? 0 : w < PUMP_BACK ? smooth(w / PUMP_BACK) : w < PUMP_PUSH ? 1 : 1 - ((w - PUMP_PUSH) / (1 - PUMP_PUSH)) ** 2;
    // Breech: thrown back in ~40 ms, shut by the pump's shove. If the charge
    // jumps to full (a range with no cooldown) it just springs shut.
    const open = charge < 1 ? (w < PUMP_PUSH ? 1 : a.pump) : 0;
    this.breech += (open - this.breech) * (1 - Math.exp(-(open > this.breech ? 70 : 90) * dt));
    a.breech = this.breech < 0.003 ? 0 : this.breech;
  }

  private writeUniforms(now: number) {
    const u = this.u!;
    const a = this.action;
    const accent = u.uAccent.value;
    const hot = u.uAccentHot.value;
    const charge = a.charge;
    // Reduced effects: no flash, and animated finishes + the coil shimmer hold still.
    const calm = gunFx.reduced;
    const flash = a.sinceFire < 0.4 && !calm ? Math.exp(-a.sinceFire * 26) : 0;
    const ready = a.sinceReady < 0.6 ? Math.exp(-a.sinceReady * 8) : 0;
    // The first ~12 % of the recharge stays dark so the discharge reads, then
    // the coils relight one after another from the back toward the muzzle.
    const fill = clamp01((charge - 0.12) / 0.86);
    const t = calm ? 0 : (now / 1000) % 3600;
    u.uCalm.value = calm ? 1 : 0;
    for (let i = 0; i < COIL_COUNT; i++) {
      // i = 0 is the front coil: it lights last.
      const p = clamp01(fill * COIL_COUNT - (COIL_COUNT - 1 - i));
      const level = smooth(p);
      const edge = p > 0 && p < 1 ? 4 * p * (1 - p) : 0;
      // Charged coils carry a faint wave running back along the barrel, so a
      // ready gun reads as live energy rather than a static light.
      const hum = calm ? 1 : 1 + 0.12 * level * Math.sin(t * 5.2 + i * 1.1);
      // The shot drains them from the back to the muzzle: a wave you see leave the gun.
      const burn = calm ? 0 : drain(a.sinceFire - 0.012 - (COIL_COUNT - 1 - i) * 0.02);
      const k = (COIL_DARK + (COIL_REST - COIL_DARK) * level) * hum + COIL_EDGE * edge + COIL_FLASH * burn + COIL_READY * ready;
      const h = Math.min(1, 0.08 + burn * 1.4 + edge * 0.7 + ready * 0.8);
      u.uCoil.value[i].copy(accent).lerp(WHITE, u.coilWhite.value).lerp(hot, h).multiplyScalar(k);
      // Rotor: six claws, so any multiple of 60° is its rest. It winds up as
      // the coil fills and settles past its stop and back; the shot jolts it.
      const wind = p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.exp(-5.2 * p) * Math.cos(5.4 * p) * (1 - p);
      const jolt = 0.35 * Math.exp(-a.sinceFire * 9) * Math.sin(Math.min(a.sinceFire, 1) * 26 + i);
      u.uSpin.value.setComponent(i, wind * Math.PI * (2 / 3) * (i % 2 ? -1 : 1) + (a.sinceFire < 1 ? jolt : 0));
    }
    // Core: powers down on the shot, refills with the charge.
    tmpA.copy(accent).lerp(hot, Math.min(1, 0.35 + flash * 1.5 + ready * 0.4));
    u.uCore.value.copy(tmpA).multiplyScalar(CORE_DARK + (CORE_REST - CORE_DARK) * fill + CORE_FLASH * flash + 0.7 * ready);
    // Charge windows: a gauge (w = fill), brighter as it tops out.
    const winK = WIN_REST * (0.7 + 0.3 * charge) + 3 * flash + 0.8 * ready;
    tmpB.copy(accent).lerp(hot, Math.min(1, 0.3 + 0.6 * ready + flash)).multiplyScalar(winK);
    u.uWin.value.set(tmpB.r, tmpB.g, tmpB.b, charge);
    // Capacitor.
    u.uCap.value.copy(accent).lerp(hot, Math.min(1, flash + 0.35)).multiplyScalar(0.05 + CAP_REST * fill + CAP_FLASH * flash + 0.8 * ready);
    // Discharge light on the barrel.
    u.uFlash.value.copy(hot).multiplyScalar(FLASH_LIGHT * flash);
    // Heat: embers that cool to nothing as the rail comes back.
    const heat = (1 - charge) ** 1.4;
    u.uHeat.value.copy(EMBER).lerp(EMBER_HOT, heat * heat).multiplyScalar(heat * HEAT);
    const vent = charge < 1 ? Math.min(1, a.sinceFire * 14) * Math.min(1, (1 - charge) * 5) : 0;
    u.uProngs.value = vent;
    u.uMove.value.set(a.breech, a.pump, Math.exp(-a.sinceFire * 14), vent);
    u.uTime.value = t;
  }
}
