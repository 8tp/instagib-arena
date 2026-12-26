import * as THREE from 'three';
import { buildRailgun } from '../weapon-model';
import { AttachedRailgun } from '../character/gun';
import { RailBeams } from '../fx/rail-beam';

// ─────────────────────────────────────────────────────────────────────────
// Shader warm-up for the railgun track. Every finish pattern is a uniform
// branch (gun-material.ts), so the whole set of gun programs is small:
//   • viewmodel: the high-LOD surface (+ its discharge flare), compiled
//     against the viewmodel layer's lights;
//   • third person: the low-LOD surface, the per-gun energy material, the
//     claw flare, and the rail-beam core / spiral / impact-flare materials,
//     compiled against the world's lights.
// Drawn once before a match by rehearsal.ts, which also keeps them alive: a
// WebGL program is freed when the last material using it is disposed.
// ─────────────────────────────────────────────────────────────────────────

export function gunProbes(lowSpec: boolean): { viewmodel: THREE.Object3D; world: THREE.Object3D } {
  const vm = buildRailgun(undefined, { lod: 'high' });
  vm.setLowSpec(lowSpec);
  // Item-quality overlays (killstreak sheen, festive lights, the Tracked
  // counter module) are drawn only when on, so switch them on for the
  // warm-up: their programs (sheen, festive, the counter's LCD) then compile
  // here, not mid-match. Unusuals,
  // taunt auras and killstreak eyes share the unusual point/ribbon programs,
  // which the rehearsal's stand-in player wears.
  vm.setKillstreak('sheen.team', 'ks.fire');
  vm.setStreak(10);
  vm.setFestive(true);
  vm.setStrangeKills(1);
  const tp = new THREE.Group();
  const tpGun = new AttachedRailgun();
  tpGun.setKillstreak('sheen.team', 'ks.fire');
  tpGun.setStreak(10);
  tpGun.setFestive(true);
  tp.add(tpGun, new RailBeams(1).group);
  return { viewmodel: vm.group, world: tp };
}
