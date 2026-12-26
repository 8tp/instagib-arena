import * as THREE from 'three';
import type { RailgunFinish } from './cosmetics';
import type { CustomGunBuild } from './gun/custom/types';
import { SheenOverlay, festiveKit } from './gun/gun-extras';
import { TrackedCounter } from './gun/tracker';
import { MarkStuds } from './gun/coil-marks';
import { localRail, nowMs } from './fx/rail-state';
import { CoilDriver, type GunAction } from './gun/coil-driver';
import { BARREL_Y, MUZZLE_Z, TRACKER_MOUNT, railgunGeometry, type GunLod } from './gun/gun-geometry';
import { GunMaterial, STOCK_FINISH, gunFx } from './gun/gun-material';
import { fxFlags } from './fx/fx-settings';
import { flareMesh, flareTint } from './fx/flare';
import './gun/custom/load';
import { customGun } from './gun/custom/registry';
import { makeTicker } from './gun/custom/ticker';
import type { CustomGunInstance } from './gun/custom/types';

// ─────────────────────────────────────────────────────────────────────────
// Procedural railgun (no external asset — the art pipeline is all procedural).
// A chunky Q3-style rail: heavy receiver with heat-sink fins and a charge
// window in each flank, rear capacitor, skeletal stock, and a long accelerator
// — a glowing energy core between four conductor rails, ringed by four bold
// coils, ending in a pronged emitter. Geometry: gun/gun-geometry.ts (built once
// per LOD, shared). Surface + finish patterns: gun/gun-material.ts (one
// material, one draw call for the whole gun).
//
// The coils ARE the ammo readout (first-person viewmodel): lit when ready; on
// a shot they flash white-hot, drop dark, and relight one by one from the back
// (receiver) toward the muzzle over the recharge, with a glint when the rail
// is ready. The core, the capacitor, the flank charge windows, the heat sinks
// and the moving parts follow the same charge: gun/coil-driver.ts.
//
// MODEL-SPACE CONVENTION (stable — third-person sockets depend on it):
//   • origin   = the grip / trigger point (the right hand's palm sits just
//                below and behind it, around (0, -0.12, 0.09));
//   • forward  = -Z (the barrel points down -Z, the camera's forward);
//   • up       = +Y; the gun is symmetric about X = 0;
//   • scale    = 1 unit ≈ 1 m at scale 1: ~1.36 long (butt +0.45 → prong tips
//                -0.92), muzzle marker at (0, 0.03, -0.9). Callers scale the
//                group (first person 0.8; the combatant hand socket ~0.6, see
//                character/gun.ts).
//
// Resources: the geometry is shared (userData.shared) — never dispose it; the
// material + flare material are per gun: free them with `model.dispose()`.
// ─────────────────────────────────────────────────────────────────────────

export type RailgunLod = GunLod;

export type RailgunModel = {
  group: THREE.Group;
  muzzle: THREE.Object3D; // barrel-tip marker (beam origin)
  // The gun's material. Its emissive (accent-hot × emissiveIntensity) lights
  // the status strips + emitter ring: the Game pops the intensity on fire /
  // kill and eases it back to 0.8.
  glow: THREE.MeshStandardMaterial;
  // Additive discharge flare seated on the muzzle, hidden at rest. The first-
  // person viewmodel drives it (visible + opacity 1→0 + scale 1→1.9) per shot.
  muzzleFlash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  // The custom-model key this gun was built from (finish.model), or null for the
  // standard gun. A finish with a DIFFERENT model needs a rebuild (setFinish only
  // recolours): compare with `finish.model ?? null` and rebuild when they differ.
  readonly modelKey: string | null;
  // What the gun is doing (charge, reload phase, moving parts), sampled as it
  // draws: the first-person hands follow it.
  readonly action: GunAction;
  // The same, brought up to this instant: for whoever poses the hands before the
  // gun is drawn, so both show the same moment.
  sampleAction(): GunAction;
  // Drive the coils explicitly: 0 = just fired … 1 = ready. Once called, the
  // gun ignores the shared local-rail state (fx/rail-state.ts). A first-person
  // viewmodel parented to a camera follows that state automatically.
  setCharge(charge: number): void;
  // Flash the coils for a shot (explicit drive only; pairs with setCharge).
  notifyFire(): void;
  // Swap the finish in place (uniforms only — no shader compile, no geometry
  // rebuild). Same as recolorRailgun(model, finish).
  setFinish(finish?: RailgunFinish): void;
  // Low-spec tier: drop the per-pixel extras (pattern relief, bounce light).
  setLowSpec(low: boolean): void;
  // ── Item qualities (economy v3) — cosmetic overlays, all cheap and off by default ──
  // Current killstreak of the owner. ≥ 5 lights the sheen (and, on a custom
  // model, is passed through as CustomGunState.streak). Call whenever it changes.
  setStreak(n: number): void;
  // Killstreak sheen: a KS_SHEENS id (glow colour sweeping along the gun) and,
  // for Professional Killstreak, the KS_EFFECTS id (null = plain Killstreak; the
  // sheen is then a touch stronger — the eye effects live on the CHARACTER,
  // see fx/killstreak-eyes.ts). Pass null/null to remove.
  setKillstreak(sheen: string | null, ksEffect: string | null): void;
  // Festive: string lights round the barrel + a small bow.
  setFestive(on: boolean): void;
  // Tracked (internal id 'strange'): the kill-counter module bolted to the
  // left flank (gun/tracker.ts) reading `n` confirmed kills; a rise rolls the
  // changed digits. 'high' builds only (viewmodel, locker) — a 'low' build
  // ignores it. null hides the module.
  setStrangeKills(n: number | null): void;
  // Coil Marks (gun/coil-marks.ts): 0 … 4 marked coils; gold studs on a custom gun.
  setMarks(n: number): void;
  // Free this gun's own resources (materials). The geometry is shared.
  dispose(): void;
};

export type BuildRailgunOptions = {
  // 'high' (default): first-person / locker detail (relief, bounce light).
  // 'low': third person — fewer segments, flat shading of the patterns.
  lod?: RailgunLod;
};

// ── Builder ─────────────────────────────────────────────────────────────────

// Canonical railgun (see the convention above). `finish` (a railgun-finish
// cosmetic's colours + pattern) recolours it; omitted = stock.
export function buildRailgun(finish?: RailgunFinish, opts: BuildRailgunOptions = {}): RailgunModel {
  const lod: RailgunLod = opts.lod ?? 'high';
  const f = finish ?? STOCK_FINISH;
  // High-tier finishes swap in a custom model (gun/custom registry); an unknown
  // key falls back to the standard gun.
  const custom = customGun(f.model);
  if (custom) return buildCustomRailgun(custom, f, lod);
  const group = new THREE.Group();
  group.name = 'railgun';

  const material = new GunMaterial(f, { lod });
  const mesh = new THREE.Mesh(railgunGeometry(lod), material);
  mesh.name = 'railgun-body';
  group.add(mesh);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, BARREL_Y, MUZZLE_Z);
  group.add(muzzle);

  const muzzleFlash = flareMesh(f.accentHot);
  muzzle.add(muzzleFlash);

  // ── Coil drive ─────────────────────────────────────────────────────────────
  // Every frame the gun renders (onBeforeRender): a viewmodel (parented to a
  // camera) registers its muzzle for the local beam and follows the shared
  // local-rail charge unless driven explicitly; anything else shows a full
  // charge (locker) or its explicit drive.
  const driver = new CoilDriver(material.gun);
  driver.update(nowMs(), false);
  mesh.frustumCulled = lod === 'low'; // the hook must run even when off-frame
  mesh.onBeforeRender = () => {
    const parent = group.parent as (THREE.Object3D & { isCamera?: boolean }) | null;
    const isViewmodel = !!parent?.isCamera;
    const now = nowMs();
    if (isViewmodel) {
      localRail.muzzle = muzzle;
      localRail.muzzleSeenMs = now;
    }
    driver.update(now, isViewmodel);
  };

  const extras = buildExtras(group, [mesh], lod, f.accentHot, () => new TrackedCounter({ material, ownsMaterial: false, hook: true }), (n) => {
    material.gun.uMarks.value = n;
  });
  const model: RailgunModel = {
    group,
    muzzle,
    glow: material,
    ...extras.api,
    muzzleFlash,
    modelKey: null,
    action: driver.action,
    sampleAction() {
      driver.sample(nowMs(), !!(group.parent as (THREE.Object3D & { isCamera?: boolean }) | null)?.isCamera);
      return driver.action;
    },
    setCharge(charge: number) {
      driver.external = true;
      driver.externalMs = nowMs();
      driver.charge = Number.isFinite(charge) ? charge : 1;
    },
    notifyFire() {
      driver.external = true;
      driver.externalMs = nowMs();
      driver.fire(nowMs());
    },
    setFinish(next?: RailgunFinish) {
      const nf = next ?? STOCK_FINISH;
      material.setFinish(nf);
      extras.setAccent(nf.accentHot);
      muzzleFlash.material.color.copy(flareTint(nf.accentHot));
    },
    setLowSpec(low: boolean) {
      if (lod === 'high') material.setHighDetail(!low);
      extras.setLowSpec(low);
    },
    dispose() {
      extras.dispose();
      material.dispose();
      muzzleFlash.material.dispose();
    },
  };
  return model;
}

// The quality overlays shared by the standard and custom builds. The Tracked
// counter is built on first use (most guns never show one).
function buildExtras(
  group: THREE.Group,
  sources: THREE.Mesh[],
  lod: RailgunLod,
  accentHot: number,
  makeCounter: () => TrackedCounter,
  showMarks: (n: number, counter: boolean) => void,
) {
  const sheen = new SheenOverlay(group, sources, lod === 'high' ? 1 : 0.75);
  let counter: TrackedCounter | null = null;
  let hot = accentHot;
  let low = false;
  let festive: THREE.Mesh | null = null;
  let streak = 0;
  let marks = 0;
  return {
    get streak() { return streak; },
    api: {
      setStreak(n: number) {
        streak = Number.isFinite(n) ? n : 0;
        sheen.setStreak(streak);
      },
      setKillstreak(s: string | null, k: string | null) {
        sheen.set(s, !!k);
      },
      setFestive(on: boolean) {
        if (on && !festive) {
          festive = festiveKit();
          group.add(festive);
        } else if (!on && festive) {
          festive.removeFromParent();
          festive = null;
        }
      },
      setStrangeKills(n: number | null) {
        if (lod !== 'high') return;
        if (!counter) {
          if (n === null || !Number.isFinite(n)) return;
          counter = makeCounter();
          counter.setColor(hot);
          counter.setLowSpec(low);
          group.add(counter.group);
        }
        counter.set(n);
        showMarks(marks, counter.group.visible);
      },
      setMarks(n: number) {
        marks = n;
        showMarks(n, !!counter?.group.visible);
      },
    },
    setAccent(hex: number) {
      hot = hex;
      counter?.setColor(hex);
    },
    setLowSpec(on: boolean) {
      low = on;
      counter?.setLowSpec(on);
    },
    dispose() {
      sheen.dispose();
      counter?.dispose();
      festive?.removeFromParent();
    },
  };
}

// A custom model (finish.model → gun/custom registry): the model's own group +
// muzzle, driven every frame it is drawn with charge / firing / streak. Same
// RailgunModel surface as the standard gun, so the Game code is unchanged.
function buildCustomRailgun(build: CustomGunBuild, f: RailgunFinish, lod: RailgunLod): RailgunModel {
  const inst: CustomGunInstance = build({ lod, finish: f });
  const group = new THREE.Group();
  group.name = 'railgun';
  group.add(inst.group);
  const muzzle = inst.muzzle;
  const muzzleFlash = flareMesh(f.accentHot);
  muzzle.add(muzzleFlash);
  const glow = new THREE.MeshStandardMaterial(); // never drawn: the Game's glow knob has nothing to pop here
  const driver = new CoilDriver(null);
  const meshes: THREE.Mesh[] = [];
  inst.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && meshes.length < 24) meshes.push(o as THREE.Mesh);
  });
  // A custom model seats the counter where it says (trackerMount), else on the
  // standard gun's mount; the housing gets its own surface in the finish.
  const studs = lod === 'high' ? new MarkStuds(inst.trackerMount) : null;
  if (studs) group.add(studs.group);
  const extras = buildExtras(group, meshes, lod, f.accentHot, () => {
    counterMat ??= new GunMaterial(curFinish, { lod: 'high' });
    counterMat.setHighDetail(!lowSpec);
    return new TrackedCounter({ material: counterMat, ownsMaterial: true, mount: inst.trackerMount ?? TRACKER_MOUNT, hook: !inst.trackerMount });
  }, (n, counter) => studs?.set(n, counter));
  let counterMat: GunMaterial | null = null;
  let curFinish = f;
  let lowSpec = false;
  let last = nowMs();
  group.add(
    makeTicker(() => {
      const parent = group.parent as (THREE.Object3D & { isCamera?: boolean }) | null;
      const isViewmodel = !!parent?.isCamera;
      const now = nowMs();
      if (isViewmodel) {
        localRail.muzzle = muzzle;
        localRail.muzzleSeenMs = now;
      }
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      driver.sample(now, isViewmodel);
      inst.update(dt, {
        charge: driver.charge,
        firing: driver.firing,
        streak: extras.streak,
        reduced: gunFx.reduced,
        lowSpec: lowSpec || fxFlags.low,
      });
    }),
  );
  return {
    group,
    muzzle,
    glow,
    muzzleFlash,
    ...extras.api,
    modelKey: f.model ?? null,
    action: driver.action,
    sampleAction() {
      driver.sample(nowMs(), !!(group.parent as (THREE.Object3D & { isCamera?: boolean }) | null)?.isCamera);
      return driver.action;
    },
    setCharge(charge: number) {
      driver.external = true;
      driver.externalMs = nowMs();
      driver.charge = Number.isFinite(charge) ? charge : 1;
    },
    notifyFire() {
      driver.external = true;
      driver.externalMs = nowMs();
      driver.fire(nowMs());
    },
    setFinish(next?: RailgunFinish) {
      const nf = next ?? STOCK_FINISH;
      inst.setFinish?.(nf);
      curFinish = nf;
      counterMat?.setFinish(nf);
      extras.setAccent(nf.accentHot);
      muzzleFlash.material.color.copy(flareTint(nf.accentHot));
    },
    setLowSpec(low: boolean) {
      lowSpec = low;
      counterMat?.setHighDetail(!low);
      extras.setLowSpec(low);
    },
    dispose() {
      extras.dispose();
      inst.dispose();
      glow.dispose();
      muzzleFlash.material.dispose();
    },
  };
}

// Reduced effects (accessibility) for every railgun, first and third person:
// animated finishes (plasma veins, glitch bands, void stars, spectrum drift)
// and the coil shimmer hold still; the glitch finish stops flickering.
export function setRailgunReducedEffects(on: boolean): void {
  gunFx.reduced = !!on;
}

// Recolour a built railgun in place (no geometry rebuild): the finish's
// palette + pattern, the coil/core accent and the discharge flare.
export function recolorRailgun(model: RailgunModel, finish?: RailgunFinish): void {
  model.setFinish(finish);
}

// Third-person gun for a character's hand socket: the low-detail build in the
// same model space. character/gun.ts attachRailgun is the cached, shared-
// material version combatants use.
export function buildThirdPersonRailgun(finish?: RailgunFinish): RailgunModel {
  return buildRailgun(finish, { lod: 'low' });
}
