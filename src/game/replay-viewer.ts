// ── Standalone full-run replay viewer ────────────────────────────────────────
//
// Plays back a downloaded weekly-challenge run end-to-end, first-person through
// the runner's eyes, with play/pause/scrub/speed controls. It is intentionally
// decoupled from `Game` (no net, no input, no match lifecycle): it builds its own
// renderer/scene/camera + map geometry + combatants and drives a full-run
// `ReplayPlayer`. Reuses the same scene/lighting/map builders the live game uses
// so the arena looks identical to playing it.

import * as THREE from 'three';
import { loadBotModel } from './bots';
import { buildMapMesh, mapById, setMapBuildQuality } from './map';
import { doorsOf } from './doors/handle';
import { poolOf } from './water/pool-handle';
import { loadFlat, skinOf } from './world/flat-load';
import { fxOnMap, fxStrength } from './fx/from-settings';
import { playOf, type Play } from '../settings/play';
import { behindBeams, flatOf, type MapChoice } from './world/flat-sets';
import { EffectsManager } from './effects';
import { ReplayPlayer, type ReplaySource } from './replay';
import { createCamera, createRenderer, createScene } from './renderer';
import type { ReplayData } from './replay-codec';
import { SoundManager, type AnnouncerPackId } from './audio';
import { makeReplaySfx } from './replay-audio';
import { spawnEffectById } from './cosmetics';
import type { Vec3 } from './types';

const BEAM_LIFE = 0.14; // seconds a replayed rail trace lingers before fading
const STATE_EMIT_MS = 80; // throttle the progress callback (≈12.5 Hz) for React

export type ReplayViewerState = {
  t: number; // current match-time (seconds)
  duration: number; // full run length (seconds)
  playing: boolean;
  atEnd: boolean;
  speed: number;
  ready: boolean;
};

// Mirror the player's own graphics settings so the replay looks like the game.
export type ReplayViewerOptions = MapChoice & Partial<Play> & {
  fov?: number;
  resolutionScale?: number;
  lowSpec?: boolean;
  plainWater?: boolean;
  // The player's audio settings, so the rewatch honours their mix + mute.
  volume?: number;
  sfxVolume?: number;
  announcerVolume?: number;
  announcerEnabled?: boolean;
  announcerPack?: AnnouncerPackId;
};

type Beam = { mesh: THREE.Mesh; life: number };

export class ReplayViewer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private mapMesh: THREE.Object3D | null = null;
  private effects = new EffectsManager();
  private audio = new SoundManager();
  private tmpDir = new THREE.Vector3();
  private player: ReplayPlayer | null = null;
  private beams: Beam[] = [];
  private beamGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true);
  private beamMat = new THREE.MeshBasicMaterial({
    color: 0x7ff0ff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private raf = 0;
  private prevNow = 0;
  private endT = 0;
  private disposed = false;
  private ready = false;
  private lastEmit = -1;
  private resizeHandler: () => void;
  private up = new THREE.Vector3(0, 1, 0);

  constructor(
    private canvas: HTMLCanvasElement,
    private data: ReplayData,
    private onState?: (s: ReplayViewerState) => void,
    private opts: ReplayViewerOptions = {},
  ) {
    this.renderer = createRenderer(canvas, !opts.lowSpec);
    this.scene = createScene(this.renderer);
    this.camera = createCamera(canvas);
    // Match the player's own FOV + render quality so the rewatch looks like the game.
    if (typeof opts.fov === 'number' && Number.isFinite(opts.fov)) {
      this.camera.fov = Math.max(60, Math.min(130, opts.fov));
      this.camera.updateProjectionMatrix();
    }
    this.applyQuality(opts.resolutionScale ?? 1, opts.lowSpec ?? false);
    setMapBuildQuality(opts.lowSpec ?? false, opts.plainWater);
    if (typeof opts.volume === 'number') this.audio.setVolume(opts.volume);
    if (typeof opts.sfxVolume === 'number') this.audio.setSfxVolume(opts.sfxVolume);
    if (typeof opts.announcerVolume === 'number') this.audio.setAnnouncerVolume(opts.announcerVolume);
    if (typeof opts.announcerEnabled === 'boolean') this.audio.setAnnouncerEnabled(opts.announcerEnabled);
    if (opts.announcerPack) this.audio.setAnnouncerPack(opts.announcerPack);
    this.audio.setLowSpec(opts.lowSpec ?? false);
    this.resizeHandler = () => this.handleResize();
    window.addEventListener('resize', this.resizeHandler);
  }

  // Render-resolution pixel ratio, mirroring Game.setQuality/applyPixelRatio.
  private applyQuality(resolutionScale: number, lowSpec: boolean) {
    const scale = Number.isFinite(resolutionScale) ? Math.max(0.4, Math.min(2, resolutionScale)) : 1;
    const dpr = window.devicePixelRatio || 1;
    const cap = lowSpec ? 1 : 2;
    this.renderer.setPixelRatio(Math.min(Math.min(dpr, cap) * scale, lowSpec ? 1.5 : 3));
    this.effects.setQuality(lowSpec ? 0.5 : 1);
  }

  // Async for API stability (the combatant is built in code now, so the model
  // token resolves immediately). Safe to call once.
  async start() {
    const arena = mapById(this.data.mapId);
    this.audio.setMap(this.data.mapId);
    // The replay's sound set (shots, frags + finishers, other runners' footsteps).
    // Best-effort: with no audio context the rewatch is simply silent.
    void this.audio.init().then(() => {
      if (this.disposed) {
        this.audio.dispose(); // disposed while the context was being created
        return;
      }
      this.audio.resume();
      this.audio.replayBegin(1, 0.25);
    });
    const look = flatOf(this.opts);
    if (look) await loadFlat();
    if (this.disposed) return;
    fxStrength(playOf(this.opts));
    fxOnMap(look);
    if (behindBeams.light > 0) { // light on light can't be seen
      this.beamMat.blending = THREE.NormalBlending;
      this.beamMat.color.setHex(0x1467b0);
    }
    this.mapMesh = buildMapMesh(arena, skinOf(look));
    this.scene.add(this.mapMesh);

    const botModel = await loadBotModel().catch(() => null);
    if (this.disposed) return;

    const frames = this.data.frames;
    this.endT = frames.length ? frames[frames.length - 1].t : this.data.durationMs / 1000;

    const source: ReplaySource = {
      profiles: new Map(this.data.profiles.map((p) => [p.id, p])),
      frames,
      kills: this.data.kills,
      shots: this.data.shots,
      taunts: this.data.taunts,
    };
    const localName = source.profiles.get(this.data.localId)?.name ?? 'Runner';

    const player = new ReplayPlayer({
      scene: this.scene,
      camera: this.camera,
      botModel,
      map: mapById(this.data.mapId),
      spawnBeam: (o, e) => this.spawnBeam(o, e),
      spawnMuzzleFlash: (at) =>
        this.effects.spawnMuzzleFlash(this.scene, new THREE.Vector3(at.x, at.y, at.z)),
      spawnKillEffect: (at, headshot, _killerId, finisher) =>
        this.effects.spawnKillBurst(this.scene, at, headshot, finisher),
      spawnIn: (at, id) => this.effects.spawnInBurst(this.scene, at, spawnEffectById(id).style),
      reducedEffects: () => false,
      sfx: makeReplaySfx(this.audio, { announcer: false }),
    });
    player.start(
      {
        starId: this.data.localId,
        starName: localName,
        startT: 0,
        endT: this.endT,
        kills: this.data.kills,
      },
      source,
      { holdAtEnd: true },
    );
    // Start paused on the first frame so the user presses play deliberately.
    player.pause();
    this.player = player;
    this.ready = true;
    this.handleResize();
    this.loop();
    this.emit(true);
  }

  // ── Controls (the React overlay drives these) ──
  play() { this.player?.resume(); this.emit(true); }
  pause() { this.player?.pause(); this.emit(true); }
  togglePlay() { this.player?.togglePause(); this.emit(true); }
  seek(t: number) { this.player?.seek(t); this.emit(true); }
  setSpeed(s: number) { this.player?.setSpeed(s); this.emit(true); }
  get duration(): number { return this.endT; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    fxOnMap(null);
    if (this.raf) cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resizeHandler);
    this.player?.dispose();
    this.player = null;
    this.audio.replayEnd(0.05);
    this.audio.dispose();
    for (const b of this.beams) this.scene.remove(b.mesh);
    this.beams.length = 0;
    this.effects.dispose(this.scene);
    if (this.mapMesh) {
      this.scene.remove(this.mapMesh);
      disposeObject(this.mapMesh);
    }
    this.beamGeo.dispose();
    this.beamMat.dispose();
    this.renderer.dispose();
    if (import.meta.env.PROD) this.renderer.forceContextLoss(); // see Game.dispose
  }

  // ── internals ──

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = this.prevNow ? Math.min(0.1, (now - this.prevNow) / 1000) : 1 / 60;
    this.prevNow = now;

    // A single bad frame (e.g. an actor mid-spawn) must never kill the loop and
    // leave a white canvas — advance defensively, then ALWAYS render.
    try {
      this.player?.update(dt);
      const pool = this.mapMesh && poolOf(this.mapMesh);
      const doors = this.mapMesh && doorsOf(this.mapMesh);
      if ((pool || doors) && this.player) {
        pool?.setClock(this.player.currentT * 1000);
        this.player.eachActor((id, x, y, z, alive) => {
          pool?.event({ kind: 'body', id, x, y, z, alive });
          doors?.body(id, x, y, z, alive);
        });
      }
      this.effects.step(dt, this.scene);
      this.stepBeams(dt);
      // Spatial audio follows the replay camera.
      this.camera.getWorldDirection(this.tmpDir);
      this.audio.setListenerPose(
        this.camera.position.x, this.camera.position.y, this.camera.position.z,
        this.tmpDir.x, this.tmpDir.y, this.tmpDir.z, 0, 1, 0,
      );
    } catch {
      /* keep rendering the last good state */
    }
    this.renderer.render(this.scene, this.camera);

    // Throttle the progress callback so React isn't re-rendered every frame.
    if (now - this.lastEmit >= STATE_EMIT_MS) this.emit(false);
  };

  private emit(force: boolean) {
    if (!this.onState || (!force && this.disposed)) return;
    this.lastEmit = performance.now();
    const p = this.player;
    this.onState({
      t: p ? p.currentT : 0,
      duration: this.endT,
      playing: p ? !p.isPaused : false,
      atEnd: p ? p.reachedEnd : false,
      speed: p ? p.speed : 1,
      ready: this.ready,
    });
  }

  // A short-lived additive cylinder along the rail path (a lightweight stand-in
  // for the live weapon's beam — the viewer doesn't own a Weapon).
  private spawnBeam(origin: Vec3, end: Vec3) {
    if (this.mapMesh) poolOf(this.mapMesh)?.event({ kind: 'shot', from: origin, to: end });
    const a = new THREE.Vector3(origin.x, origin.y, origin.z);
    const b = new THREE.Vector3(end.x, end.y, end.z);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-3) return;
    const mesh = new THREE.Mesh(this.beamGeo, this.beamMat.clone());
    mesh.scale.set(1, len, 1);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(this.up, dir.normalize());
    this.scene.add(mesh);
    this.beams.push({ mesh, life: BEAM_LIFE });
  }

  private stepBeams(dt: number) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.life -= dt;
      if (beam.life <= 0) {
        this.scene.remove(beam.mesh);
        (beam.mesh.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
        continue;
      }
      (beam.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, beam.life / BEAM_LIFE);
    }
  }

  private handleResize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

// Recursively free a built map mesh's geometries + materials.
function disposeObject(obj: THREE.Object3D) {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) (mat as THREE.Material).dispose();
  });
}
