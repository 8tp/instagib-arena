import * as THREE from 'three';
import { RemotePlayer } from './remote-player';
import type { BotModel } from './bots';
import type { RemotePlayerSnapshot } from './net';
import type { AABB, Vec3 } from './types';
import type { HighlightClip } from './replay-recorder';
import type { KillEffectStyle } from './cosmetics';
import { EYE_HEIGHT, MULTIKILL_WINDOW_SEC, TEAM_COLORS } from './constants';
import { room, shoulderView, victimView, type OutsideView } from './replay-camera';
import type { Program } from './replay-program';
import {
  type ReplayActorProfile,
  type ReplayFrame,
  type ReplayKill,
  type ReplayPose,
  type ReplayShot,
  type ReplayTaunt,
} from './replay-codec';
import { emoteClip } from './emotes';
import { emoteKindOfLook } from './look-runtime';
import { isKillEffectStyle, DEFAULT_KILL_EFFECT } from './cosmetics';
import { MotionTracker, type MotionEventKind } from './sfx/motion-tracker';
import { between, type DoorPair } from './doors/doors';

// The pure data shapes live in replay-codec (so the server can import them too);
// re-export here so existing call sites keep importing them from './replay'.
export type {
  ReplayActorKind,
  ReplayActorProfile,
  ReplayPose,
  ReplayFrame,
  ReplayKill,
  ReplayShot,
  ReplayTaunt,
} from './replay-codec';
export { MatchRecorder, type HighlightClip } from './replay-recorder';

// ── Playback ─────────────────────────────────────────────────────────────────

// A finisher's pieces are gone from the air 0.46 s after the death (gibs.ts).
const BURST_SEC = 0.44;

export type ReplayDeps = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  botModel: BotModel | null;
  map?: { doors?: readonly DoorPair[] }; // the arena, for bodies going through its noclip doors
  // `shooterId` = the replay actor who fired; `star` = it's the POV star's own
  // shot (the host can start that beam at the first-person gun's muzzle).
  spawnBeam: (origin: Vec3, end: Vec3, shooterId: string, star: boolean) => void;
  spawnMuzzleFlash: (at: Vec3) => void;
  // The shooter's rail colour, for the flash on their gun's claw.
  railHelix?: (shooterId: string) => number;
  // The host draws the star's first-person gun (its own muzzle bloom covers the
  // star's shots, so no world flash is spawned at the recorded origin — for a
  // bot that is the eye, i.e. right in the lens).
  starViewmodel?: boolean;
  // Nameplates on the replay actors: 'small' (a compact plate; the default) or
  // 'off'. Full-size plates crowd a first-person cinematic frame.
  plates?: 'small' | 'off';
  // Optional actor pool (the in-game Play of the Match): a body built ahead of
  // time or for one segment is handed back on dispose and reused by the next, so
  // the cinematic never builds everyone's character + custom gun on one frame. `acquireActor` returns a pooled
  // body for this id (already back in the scene) or null to build a new one.
  acquireActor?: (id: string, name: string) => RemotePlayer | null;
  releaseActor?: (actor: RemotePlayer) => void;
  // `finisher` is the killer's recorded finisher (from their looks; the caller's
  // `finisherFor` covers profiles recorded without looks).
  spawnKillEffect: (at: THREE.Vector3, headshot: boolean, killerId: string, finisher: KillEffectStyle) => void;
  // Fallback finisher lookup for a killer whose profile has no finisher Look.
  finisherFor?: (killerId: string) => KillEffectStyle;
  // A (re)spawn: the actor's own spawn-in effect (their equipped spawn id).
  spawnIn?: (at: THREE.Vector3, spawnEffectId: string) => void;
  reducedEffects: () => boolean;
  // Fired when the POV star (whose eyes we're in) scores a kill in the clip, so
  // the HUD can flash a hit-marker over the crosshair. `chain` = the star's
  // running multi-kill count (1 = a lone kill).
  onStarKill?: (headshot: boolean, chain: number) => void;
  // The star's own body events (for the first-person viewmodel: fire kick, hop,
  // landing dip).
  onStarEvent?: (kind: 'fire' | MotionEventKind, strength: number) => void;
  // Replay audio (see replay-audio.ts). Optional: the player is silent without it.
  sfx?: ReplaySfx;
  // The map's walls: where an outside camera may stand. Without them there is none.
  boxes?: () => readonly AABB[];
};

export interface ReplaySfx {
  // A replayed rail shot; `lethal` = it killed someone (the gib carries the sound).
  shot(s: ReplayShot, star: boolean, lethal: boolean): void;
  // A replayed frag at the victim's body.
  kill(at: Vec3, k: ReplayKill, finisher: KillEffectStyle, star: boolean, chain: number): void;
  // Footsteps / jumps / lands of replay actors (feet position, strength = m/s).
  move(kind: MotionEventKind, x: number, y: number, z: number, strength: number, star: boolean): void;
}

const LENS_CLEAR_M = 1.5; // nobody but the star may stand this close to an outside lens

// First-person replay camera: the clip is shown through the star's own eyes
// (like Overwatch's Play of the Game). Light exponential smoothing masks the
// 30Hz pose sampling without making the look feel laggy.
// The poses themselves are Catmull-Rom interpolated (C1-continuous through the
// 30 Hz samples), so this is only a light residual filter — it must stay well
// above the render rate's Nyquist so it never reads as lag, in slow-mo included.
const EYE_POS_SMOOTH = 34; // exp smoothing rate for the eye position
const EYE_LOOK_SMOOTH = 40; // exp smoothing rate for yaw/pitch
// Aim lock: around each of the star's shots the view eases onto the exact line
// the shot travelled (eye → impact), so the crosshair sits on the target as the
// rail leaves the gun. Recorded look angles are 30 Hz samples (and a bot's
// pitch is its smoothed aim, not its error-coned shot), so without this the
// beam can leave visibly off-centre. Match-time seconds either side of the shot.
const AIM_LOCK_SEC = 0.16;
// Nameplate scale on replay actors ('small' plates).
const REPLAY_PLATE_SCALE = 0.5;

// Replay playback options. `timeScale` < 1 plays the clip in slow motion;
// `freezeSec` holds on the final frame afterwards (the cinematic "pause").
// `holdAtEnd` (full-run rewatch) pauses on the final frame instead of finishing,
// so the viewer can scrub back / replay rather than auto-tearing-down.
// `aimHoldAfter` (final blow): from this match-time on, the star's view holds the
// line of their shot that landed there instead of following their recorded
// look — the freeze sits on the kill, not on the killer spinning to a new target.
// `program` (the end-of-match replays) replaces timeScale / freezeSec: it says
// which moment is on screen at every second (see replay-program.ts), and `outside`
// which outside view its cut goes to (dropped when the walls leave no room for it).
export type ReplayOptions = {
  timeScale?: number;
  freezeSec?: number;
  holdAtEnd?: boolean;
  aimHoldAfter?: number;
  program?: (outside: boolean) => Program;
  outside?: 'victim' | 'shoulder';
};

// The buffers ReplayPlayer reads. MatchRecorder satisfies this directly; a
// downloaded+decoded replay is adapted into it (replay-viewer). The fields match
// MatchRecorder's so either can be passed to start().
export type ReplaySource = {
  profiles: Map<string, ReplayActorProfile>;
  frames: ReplayFrame[];
  kills: ReplayKill[];
  shots: ReplayShot[];
  taunts?: ReplayTaunt[];
  localLag?: number; // see MatchRecorder.localLag
};

// A victim glides onto the spot they were hit at over this long before the shot.
const HIT_ALIGN_SEC = 0.35;
// Past the last recorded frame everyone coasts to a stop with this time constant.
const COAST_SEC = 0.14;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// First index of a time-sorted event list whose `t >= time` (binary search) —
// where to point an event cursor after a seek so only forward events still fire.
function firstAtOrAfter(events: { t: number }[], time: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class ReplayPlayer {
  private actors = new Map<string, RemotePlayer>();
  private frames: ReplayFrame[] = [];
  private kills: ReplayKill[] = [];
  private shots: ReplayShot[] = [];
  private clip!: HighlightClip;
  private t = 0; // replay clock (match-time seconds)
  private frameIdx = 0;
  private nextShotIdx = 0;
  private nextKillIdx = 0;
  private taunts: ReplayTaunt[] = [];
  private nextTauntIdx = 0;
  private profiles = new Map<string, ReplayActorProfile>();
  // Each actor's running killstreak this life (drives the gun's killstreak sheen).
  private streaks = new Map<string, number>();
  private wasVisible = new Map<string, boolean>();
  private forcedDead = new Set<string>(); // killed in the clip, recording not yet hidden
  // Footsteps / jumps / lands from observed motion: the star's (centred, own
  // body) and everyone else's (positional).
  private starMotion = new MotionTracker((kind, x, y, z, s) => {
    this.deps.sfx?.move(kind, x, y, z, s, true);
    this.deps.onStarEvent?.(kind, s);
  });
  private otherMotion = new MotionTracker((kind, x, y, z, s) => this.deps.sfx?.move(kind, x, y, z, s, false));
  private starVel = { x: 0, z: 0 };
  private lastStar = { x: 0, z: 0 };
  private lastStarValid = false;
  // The star's shots in (and just around) the clip, with the look that lands
  // each one — see AIM_LOCK_SEC.
  private starShots: { t: number; yaw: number; pitch: number }[] = [];
  private lastStarShotT = -1e9; // match-time of the star's latest shot (coil recharge)
  private camPos = new THREE.Vector3();
  private camYaw = 0;
  private camPitch = 0;
  private tmpPose: Record<string, ReplayPose> = {};
  // Slow-mo + freeze state.
  private timeScale = 1;
  private freezeSec = 0;
  private frozen = false;
  private holdRemaining = 0;
  private wallElapsed = 0; // real (wall-clock) seconds since the clip started
  private totalWallSec = 0; // wall-clock length incl. slow-mo + the freeze hold
  // Full-run rewatch state (unused by the cinematic PoM segments).
  private holdAtEnd = false;
  private aimHoldAfter: number | null = null;
  private paused = false;
  private atEnd = false;
  private seekSnap = false;
  // The end-of-match clock + its outside view.
  private program: Program | null = null;
  private view: OutsideView | null = null;
  private viewT = 0; // wall seconds since the cut
  private rateNow = 1; // match-seconds per wall second, this frame
  private lastKillT = Infinity;
  private burst = 0; // how far the last kill's effects have run, seconds
  private shift = 0; // how far 'you' are moved back onto the star's clock
  private fixes: { id: string; t: number; dx: number; dy: number; dz: number }[] = [];
  done = false;

  constructor(private deps: ReplayDeps) {}

  // Wall-clock progress (accounts for slow-mo + freeze) — drives the overlay
  // progress bar and the HUD countdown.
  get totalWall(): number {
    return this.totalWallSec;
  }
  get wallRemaining(): number {
    return Math.max(0, this.totalWallSec - this.wallElapsed);
  }
  // True once the clip has reached its end and is holding on the frozen frame
  // (the cinematic pause — used as the VICTORY/DEFEAT beat for the finale).
  get isFrozen(): boolean {
    return this.frozen;
  }
  // The picture has left the star's eyes (their gun and crosshair go too).
  get isOutside(): boolean {
    return this.view !== null && this.program !== null && this.program.cut !== null && this.t >= this.program.cut;
  }
  get hasOutside(): boolean {
    return this.view !== null;
  }
  // The outside lens, or null for the viewer's own.
  get fov(): number | null {
    return this.isOutside ? this.view!.fov : null;
  }
  get isSlow(): boolean {
    return this.rateNow < 0.7;
  }
  // How fast beams, bursts and gibs run. From the last kill on they slow toward
  // BURST_SEC and never reach it, so the flash and the finisher play out and the
  // pieces are still in the air behind the last picture.
  // Where in the match the picture is, in the recorder's seconds.
  get at(): number {
    return this.t;
  }

  get fxRate(): number {
    if (!this.program) return this.timeScale;
    if (this.t >= this.lastKillT) return 0.7 * Math.max(0, 1 - this.burst / BURST_SEC);
    return Math.min(1, this.rateNow >= 0.99 ? 1 : Math.max(0.6, this.rateNow));
  }

  // ── Full-run rewatch controls (the standalone ReplayViewer) ──
  get currentT(): number { return this.t; }
  get clipStartT(): number { return this.clip?.startT ?? 0; }
  get clipEndT(): number { return this.clip?.endT ?? 0; }
  get isPaused(): boolean { return this.paused; }
  get reachedEnd(): boolean { return this.atEnd; }
  get speed(): number { return this.timeScale; }
  // The star's camera orientation + horizontal speed, for the first-person
  // viewmodel's sway / bob (the game feeds these to its viewmodel motion).
  // Match time being shown, and where everyone is in it (the pool reads both).
  get clockSec(): number { return this.t; }
  eachActor(fn: (id: string, x: number, y: number, z: number, visible: boolean) => void): void {
    for (const [id, a] of this.actors) fn(id, a.group.position.x, a.group.position.y, a.group.position.z, a.group.visible);
  }
  get camYawNow(): number { return this.camYaw; }
  get camPitchNow(): number { return this.camPitch; }
  get starStreak(): number { return this.streaks.get(this.clip?.starId ?? '') ?? 0; }
  get starGroundSpeed(): number { return Math.hypot(this.starVel.x, this.starVel.z); }
  // Match-seconds since the star's last shot in the clip (large before the
  // first one) — drives the first-person gun's coil recharge.
  get starSinceShot(): number { return this.t - this.lastStarShotT; }

  pause() { this.paused = true; }
  resume() {
    // Resuming from the very end restarts the run from the top (replay button).
    if (this.atEnd) this.seek(this.clip.startT);
    this.paused = false;
  }
  togglePause() { if (this.paused) this.resume(); else this.pause(); }
  setSpeed(s: number) { this.timeScale = s > 0 ? s : 1; }

  // Jump to an absolute match-time (seconds), clamped to the clip window. Resets
  // the frame + event cursors so playback resumes cleanly from there, and snaps
  // the camera (no long slide from the old vantage).
  seek(time: number) {
    const t = Math.max(this.clip.startT, Math.min(this.clip.endT, time));
    this.t = t;
    this.atEnd = t >= this.clip.endT - 1e-4;
    this.frameIdx = 0; // sampleAll re-advances forward from 0
    this.nextShotIdx = firstAtOrAfter(this.shots, t);
    this.nextKillIdx = firstAtOrAfter(this.kills, t);
    this.nextTauntIdx = firstAtOrAfter(this.taunts, t);
    this.seekSnap = true;
    this.lastStarShotT = -1e9;
    this.starMotion.clear();
    this.otherMotion.clear();
    this.wasVisible.clear();
    this.forcedDead.clear();
    this.recomputeStreaks(t);
  }

  // Every actor's killstreak as of match-time `time` (kills since their last death).
  private recomputeStreaks(time: number) {
    this.streaks.clear();
    for (const k of this.kills) {
      if (k.t >= time) break;
      this.streaks.set(k.killerId, (this.streaks.get(k.killerId) ?? 0) + 1);
      this.streaks.delete(k.victimId);
    }
    for (const [id, actor] of this.actors) actor.setStreak(this.streaks.get(id) ?? 0);
  }

  private diesWithin(id: string, sec: number): boolean {
    for (let i = this.nextKillIdx; i < this.kills.length && this.kills[i].t <= this.t + sec; i++) {
      if (this.kills[i].victimId === id) return true;
    }
    return false;
  }

  // The finisher a killer's frag plays: their recorded Look, else the caller's
  // lookup (profiles recorded without looks), else the default.
  private finisherOf(killerId: string): KillEffectStyle {
    const d = this.profiles.get(killerId)?.looks?.finisher?.d;
    if (d && isKillEffectStyle(d)) return d;
    return this.deps.finisherFor?.(killerId) ?? DEFAULT_KILL_EFFECT;
  }

  // The running multi-kill count of the killer of kills[idx]: how many of their
  // kills chain back within the multi-kill window.
  private chainOf(idx: number): number {
    const id = this.kills[idx].killerId;
    let chain = 1;
    let lastT = this.kills[idx].t;
    for (let i = idx - 1; i >= 0; i--) {
      const k = this.kills[i];
      if (lastT - k.t > MULTIKILL_WINDOW_SEC) break;
      if (k.killerId !== id) continue;
      chain++;
      lastT = k.t;
    }
    return chain;
  }

  start(clip: HighlightClip, src: ReplaySource, opts: ReplayOptions = {}) {
    this.clip = clip;
    this.frames = src.frames;
    this.kills = src.kills;
    this.shots = src.shots;
    this.taunts = src.taunts ?? [];
    this.profiles = src.profiles;
    this.t = clip.startT;
    this.timeScale = opts.timeScale && opts.timeScale > 0 ? opts.timeScale : 1;
    this.freezeSec = Math.max(0, opts.freezeSec ?? 0);
    this.holdAtEnd = opts.holdAtEnd === true;
    this.aimHoldAfter = typeof opts.aimHoldAfter === 'number' ? opts.aimHoldAfter : null;
    this.totalWallSec = (clip.endT - clip.startT) / this.timeScale + this.freezeSec;

    // Seen through someone else's eyes, you go back onto their clock.
    this.shift = clip.starId === 'you' ? 0 : src.localLag ?? 0;
    if (this.shift > 0) {
      const late = <T extends { t: number; killerId: string }>(list: T[]): T[] =>
        list.map((e) => (e.killerId === 'you' ? { ...e, t: e.t + this.shift } : e)).sort((a, b) => a.t - b.t);
      this.kills = late(this.kills);
      this.shots = late(this.shots);
    }
    this.fixes = [];
    for (const k of clip.kills) {
      const at = k.hit && this.poseAt(k.victimId, k.t - 1e-3);
      if (!at || !at.visible || !k.hit) continue;
      const f = { id: k.victimId, t: k.t, dx: k.hit.x - at.x, dy: k.hit.y - at.y, dz: k.hit.z - at.z };
      if (Math.hypot(f.dx, f.dy, f.dz) < 5) this.fixes.push(f);
    }
    this.view = null;
    this.viewT = 0;
    this.rateNow = 1;
    this.burst = 0;
    if (opts.program) {
      const last = clip.kills[clip.kills.length - 1];
      const boxes = this.deps.boxes?.();
      const from = this.poseAt(clip.starId, last.t);
      const to = last.hit ?? this.poseAt(last.victimId, last.t - 1e-3);
      if (boxes && opts.outside && from && to) this.view = (opts.outside === 'victim' ? victimView : shoulderView)(boxes, from, to);
      this.program = opts.program(this.view !== null);
      this.lastKillT = last.t;
      this.t = this.program.startT;
      this.totalWallSec = this.program.total;
      clip = this.clip = { ...clip, startT: this.program.startT, endT: this.program.endT };
    }

    // Only build actors that actually appear (visible) in the clip window, or
    // are kill participants — avoids spawning ghosts for players long gone. The
    // star is skipped while we ride their eyes the whole way; with an outside view
    // their body is built too, and shown from the cut.
    const present = new Set<string>();
    for (const f of this.frames) {
      if (f.t < clip.startT || f.t > clip.endT) continue;
      for (const id in f.poses) if (f.poses[id].visible) present.add(id);
    }
    for (const k of clip.kills) {
      present.add(k.killerId);
      present.add(k.victimId);
    }
    if (this.view) present.add(clip.starId);
    else present.delete(clip.starId);

    for (const [id, profile] of src.profiles) {
      if (!present.has(id)) continue;
      const pooled = this.deps.acquireActor?.(id, profile.name) ?? null;
      const actor = pooled ?? new RemotePlayer(id, profile.name, this.deps.scene, this.deps.botModel);
      dressReplayActor(actor, profile); // (a body from an earlier replay drops what it was doing)
      // Seed cosmetics with one apply() at the actor's first pose so the hat /
      // unusual / name-color install; snap() drives every frame after that.
      const first = this.poseAt(id, clip.startT) ?? ZERO_POSE;
      actor.apply(seedSnapshot(profile, first), 0);
      actor.setStreak(0);
      actor.group.visible = false;
      actor.setPlateScale(REPLAY_PLATE_SCALE);
      actor.setPlateSuppressed(this.deps.plates === 'off' || id === clip.starId); // (their name is on screen already)
      if (id === clip.starId) actor.setFirstPersonHidden(true);
      this.actors.set(id, actor);
    }

    // The look that lands each of the star's shots: from their eye at the
    // shot's time straight at where the rail ended.
    this.starShots = [];
    this.lastStarShotT = -1e9;
    for (const s of this.shots) {
      if (s.killerId !== clip.starId) continue;
      if (s.t < clip.startT - AIM_LOCK_SEC || s.t > clip.endT + AIM_LOCK_SEC) continue;
      const p = this.poseAt(clip.starId, s.t);
      if (!p || !p.visible) continue;
      const dx = s.end.x - p.x;
      const dy = s.end.y - (p.y + EYE_HEIGHT);
      const dz = s.end.z - p.z;
      const h = Math.hypot(dx, dz);
      if (h + Math.abs(dy) < 0.5) continue; // point-blank: the angle is meaningless
      this.starShots.push({ t: s.t, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, h) });
    }

    // Seek event cursors to the clip start (skip everything before it).
    while (this.nextShotIdx < this.shots.length && this.shots[this.nextShotIdx].t < clip.startT) {
      this.nextShotIdx++;
    }
    while (this.nextKillIdx < this.kills.length && this.kills[this.nextKillIdx].t < clip.startT) {
      this.nextKillIdx++;
    }
    this.nextTauntIdx = firstAtOrAfter(this.taunts, clip.startT);
    this.recomputeStreaks(clip.startT);

    // Seed the camera in the star's eyes so it doesn't snap on the first frame.
    const star = this.poseAt(clip.starId, clip.startT);
    if (star) this.placeFirstPersonCam(star, true);
  }

  update(dt: number) {
    if (this.done) return;
    this.lastDt = dt;
    this.wallElapsed += dt;
    if (this.program) {
      if (this.wallElapsed >= this.program.total) {
        this.done = true;
        return;
      }
      const next = this.program.at(this.wallElapsed);
      this.rateNow = dt > 1e-5 ? Math.max(0, (next - this.t) / dt) : this.rateNow;
      this.t = next;
      this.frozen = this.wallElapsed >= this.program.moving;
      this.timeScale = Math.max(0.05, this.rateNow);
      if (this.t >= this.lastKillT) this.burst += dt * this.fxRate;
    } else if (this.frozen) {
      // Holding on the final frame (the cinematic pause): keep rendering the
      // last pose but stop advancing the clock and spawning events.
      this.holdRemaining -= dt;
      if (this.holdRemaining <= 0) this.done = true;
    } else if (!this.paused) {
      this.t += dt * this.timeScale; // slow motion when timeScale < 1
      if (this.t >= this.clip.endT) {
        this.t = this.clip.endT;
        if (this.holdAtEnd) {
          // Full-run rewatch: stop at the end and hold so the viewer can scrub
          // back or replay — never auto-dispose.
          this.paused = true;
          this.atEnd = true;
        } else if (this.freezeSec > 0) {
          this.frozen = true;
          this.holdRemaining = this.freezeSec;
        } else {
          this.done = true;
          return;
        }
      }
    }

    // Sample poses at the current replay time and drive every actor. This
    // frame's victims are tagged with their killer's finisher first, so the
    // snap that hides (gibs) them plays the right death.
    const advancing = !this.frozen && !this.paused && !this.seekSnap;
    const poses = this.sampleAll();
    for (let i = this.nextKillIdx; i < this.kills.length && this.kills[i].t <= this.t; i++) {
      const k = this.kills[i];
      const victim = this.actors.get(k.victimId);
      if (victim) {
        victim.replayFinisher = this.finisherOf(k.killerId);
        this.forcedDead.add(k.victimId);
      }
    }
    for (const [id, actor] of this.actors) {
      let pose = poses[id] ?? ZERO_POSE;
      // A kill drops its victim on the kill's own frame, even when the recording
      // stopped before their body was hidden (the match-ending blow: nothing is
      // recorded after it). Released once the recording itself shows them gone.
      if (this.forcedDead.has(id)) {
        if (!pose.visible) this.forcedDead.delete(id);
        else pose = { ...pose, visible: false };
      } else if (this.program && !pose.visible && this.wasVisible.get(id) && this.diesWithin(id, 0.15)) {
        // Hidden a frame or two early (the news and the bodies run on different
        // clocks): they stand until the shot that drops them lands.
        pose = { ...pose, visible: true };
      }
      // A hidden → visible flip on a live clock is a respawn: play their own
      // spawn-in effect (cosmetic; first sight / a seek never triggers it).
      const was = this.wasVisible.get(id);
      if (advancing && was === false && pose.visible) {
        this.deps.spawnIn?.(new THREE.Vector3(pose.x, pose.y, pose.z), actor.equippedSpawnEffect);
      }
      this.wasVisible.set(id, pose.visible);
      if (id === this.clip.starId) {
        if (this.isOutside) {
          actor.setFirstPersonHidden(false);
          pose = this.aimLocked({ ...pose });
        }
      }
      // Bodies move on the match's clock; one that is bursting, on the effects'.
      actor.snap(pose, !this.program ? dt : pose.visible ? (this.frozen ? 1e-4 : dt * this.rateNow) : dt * this.fxRate);
    }

    // Taunts that started in this slice of time: the emote clip + its aura.
    while (this.nextTauntIdx < this.taunts.length && this.taunts[this.nextTauntIdx].t <= this.t) {
      const tn = this.taunts[this.nextTauntIdx++];
      const actor = this.actors.get(tn.actorId);
      if (actor && (poses[tn.actorId]?.visible ?? false)) {
        const kind = emoteKindOfLook(tn.look);
        actor.playTaunt(kind, tn.look, emoteClip(kind).duration);
      }
    }

    // Footsteps / jumps / lands from observed motion (live clock only).
    if (advancing) {
      for (const id in poses) {
        const p = poses[id];
        (id === this.clip.starId ? this.starMotion : this.otherMotion).sample(id, p.x, p.y, p.z, this.t, p.visible);
      }
    }
    // The star's ground speed (viewmodel bob), measured from the sampled poses.
    const sp = poses[this.clip.starId];
    if (sp) {
      if (advancing && this.lastStarValid && dt > 1e-4 && Math.hypot(sp.x - this.lastStar.x, sp.z - this.lastStar.z) < 4) {
        const k = 1 - Math.exp(-14 * dt);
        this.starVel.x += ((sp.x - this.lastStar.x) / (dt * this.timeScale) - this.starVel.x) * k;
        this.starVel.z += ((sp.z - this.lastStar.z) / (dt * this.timeScale) - this.starVel.z) * k;
      } else if (!advancing) {
        this.starVel.x = 0;
        this.starVel.z = 0;
      }
      this.lastStar.x = sp.x;
      this.lastStar.z = sp.z;
      this.lastStarValid = !this.seekSnap;
    }

    // Replay rail beams (everyone the client saw fire: you, bots, and online
    // the server-broadcast beams of other players).
    const reduced = this.deps.reducedEffects();
    while (this.nextShotIdx < this.shots.length && this.shots[this.nextShotIdx].t <= this.t) {
      const s = this.shots[this.nextShotIdx++];
      const star = s.killerId === this.clip.starId;
      const eyes = star && !this.isOutside;
      // A body on screen fires from its gun, not from its eyes.
      const from = eyes ? null : this.actors.get(s.killerId)?.gunMuzzle(this.tmpMuzzle);
      this.deps.spawnBeam(from ?? s.origin, s.end, s.killerId, eyes);
      if (!eyes) this.actors.get(s.killerId)?.notifyFire(this.deps.railHelix?.(s.killerId));
      if (!reduced && !from && !(eyes && this.deps.starViewmodel)) this.deps.spawnMuzzleFlash(s.origin);
      if (star) {
        this.lastStarShotT = s.t;
        this.deps.onStarEvent?.('fire', 0);
      }
      // A shot that killed (a kill by the same shooter within a tick) is voiced by
      // the frag's gib; only a miss gets the wall impact.
      const lethal = this.kills.some((k) => k.killerId === s.killerId && Math.abs(k.t - s.t) < 0.12);
      this.deps.sfx?.shot(s, star, lethal);
    }

    // Replay kill bursts at the victim's recorded position.
    while (this.nextKillIdx < this.kills.length && this.kills[this.nextKillIdx].t <= this.t) {
      const idx = this.nextKillIdx++;
      const k = this.kills[idx];
      const finisher = this.finisherOf(k.killerId);
      const vp = poses[k.victimId] ?? this.poseAt(k.victimId, k.t);
      const isStarKill = k.killerId === this.clip.starId;
      const chain = isStarKill ? this.chainOf(idx) : 1;
      if (vp) {
        const at = new THREE.Vector3(vp.x, vp.y + 0.9, vp.z);
        this.deps.spawnKillEffect(at, k.headshot, k.killerId, finisher);
        this.deps.sfx?.kill({ x: at.x, y: at.y, z: at.z }, k, finisher, isStarKill, chain);
      }
      // Killstreaks: the killer's climbs, the victim's resets — on the gun sheen.
      const n = (this.streaks.get(k.killerId) ?? 0) + 1;
      this.streaks.set(k.killerId, n);
      this.streaks.delete(k.victimId);
      this.actors.get(k.killerId)?.setStreak(n);
      this.actors.get(k.victimId)?.setStreak(0);
      // A kill BY the star we're spectating → flash a hit-marker on the crosshair.
      if (isStarKill) this.deps.onStarKill?.(k.headshot, chain);
    }

    if (this.isOutside) {
      this.placeOutsideCam(dt, poses[this.clip.starId] ?? null);
      this.clearLens(poses);
      this.seekSnap = false;
      return;
    }
    // First-person camera riding the star's eyes (snap on the frame after a seek
    // so the view jumps to the new vantage instead of sliding across the map).
    const star = poses[this.clip.starId] ?? this.poseAt(this.clip.starId, this.t);
    if (star) this.placeFirstPersonCam(this.aimLocked(star), this.seekSnap);
    this.seekSnap = false;
  }

  // The outside lens drifts slowly from the cut to the last frame, then stands.
  private placeOutsideCam(dt: number, star: ReplayPose | null) {
    const v = this.view!;
    if (!this.frozen) this.viewT += dt;
    const u = this.deps.reducedEffects() ? 0 : Math.min(1, this.viewT / 1.2);
    const e = u * (2 - u);
    const cam = this.deps.camera;
    cam.position.set(
      v.from.x + (v.to.x - v.from.x) * e,
      v.from.y + (v.to.y - v.from.y) * e,
      v.from.z + (v.to.z - v.from.z) * e,
    );
    // Over the shoulder it goes where they go (they are mid-jump, often as not).
    if (v.rides && star) {
      const head = { x: star.x, y: star.y + EYE_HEIGHT - 0.05, z: star.z };
      const off = { x: cam.position.x - v.rides.x, y: cam.position.y - v.rides.y, z: cam.position.z - v.rides.z };
      const len = Math.hypot(off.x, off.y, off.z);
      const k = room(this.deps.boxes?.() ?? [], head, off, len) / Math.max(1e-3, len);
      cam.position.set(head.x + off.x * k, head.y + off.y * k, head.z + off.z * k);
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(v.look.x, v.look.y, v.look.z);
  }

  // Somebody else standing right at the outside lens would be all one sees.
  private clearLens(poses: Record<string, ReplayPose>) {
    const c = this.deps.camera.position;
    for (const [id, actor] of this.actors) {
      if (id === this.clip.starId) continue;
      const p = poses[id];
      const near = p !== undefined && Math.hypot(p.x - c.x, p.z - c.z) < LENS_CLEAR_M && c.y > p.y - 0.4 && c.y < p.y + 2.6;
      actor.setFirstPersonHidden(near);
    }
  }

  private readonly tmpMuzzle = new THREE.Vector3();

  dispose() {
    const release = this.deps.releaseActor;
    for (const actor of this.actors.values()) {
      actor.setFirstPersonHidden(false);
      if (release) release(actor);
      else actor.dispose(this.deps.scene);
    }
    this.actors.clear();
    this.done = true;
  }

  // ── internals ──

  // Ease the star's recorded look onto the line of their nearest shot (see
  // AIM_LOCK_SEC). Weight is a smooth bump in match-time, so it is identical at
  // any frame rate and in slow motion. Mutates + returns `pose` (a fresh sample).
  private aimLocked(pose: ReplayPose): ReplayPose {
    let best: { t: number; yaw: number; pitch: number } | null = null;
    let bestD = AIM_LOCK_SEC;
    const hold = this.aimHoldAfter;
    for (const s of this.starShots) {
      // Past the hold point, the shot that landed there keeps full weight.
      const d = hold !== null && this.t >= hold && s.t <= hold + 1e-3 && hold - s.t < AIM_LOCK_SEC
        ? 0
        : Math.abs(this.t - s.t);
      if (d < bestD || (d === 0 && best && s.t > best.t)) {
        bestD = d;
        best = s;
      }
    }
    if (!best || pose === ZERO_POSE) return pose;
    // (A noclip door in between: the shot was lined up in another room.)
    const there = this.poseAt(this.clip.starId, best.t);
    if (there && Math.hypot(there.x - pose.x, there.y - pose.y, there.z - pose.z) > 6) return pose;
    const x = 1 - bestD / AIM_LOCK_SEC;
    const w = x * x * (3 - 2 * x);
    pose.yaw = lerpAngle(pose.yaw, best.yaw, w);
    pose.pitch += (best.pitch - pose.pitch) * w;
    return pose;
  }

  private placeFirstPersonCam(star: ReplayPose, immediate: boolean) {
    // Sit in the star's eyes and face exactly where they were looking — same
    // eye height and YXZ orientation the live first-person camera uses.
    const eyeX = star.x;
    const eyeY = star.y + EYE_HEIGHT;
    const eyeZ = star.z;
    // (Further than anybody moves in a frame: they respawned or took a door.)
    if (immediate || Math.hypot(eyeX - this.camPos.x, eyeY - this.camPos.y, eyeZ - this.camPos.z) > 4) {
      this.camPos.set(eyeX, eyeY, eyeZ);
      this.camYaw = star.yaw;
      this.camPitch = star.pitch;
    } else {
      const dt = this.lastDt;
      const ap = 1 - Math.exp(-EYE_POS_SMOOTH * dt);
      const al = 1 - Math.exp(-EYE_LOOK_SMOOTH * dt);
      this.camPos.x += (eyeX - this.camPos.x) * ap;
      this.camPos.y += (eyeY - this.camPos.y) * ap;
      this.camPos.z += (eyeZ - this.camPos.z) * ap;
      this.camYaw = lerpAngle(this.camYaw, star.yaw, al);
      this.camPitch += (star.pitch - this.camPitch) * al;
    }
    this.deps.camera.position.copy(this.camPos);
    this.deps.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
  }

  private lastDt = 1 / 60;

  // Sample every present actor's pose at the current replay time, reusing a
  // scratch object to avoid per-frame allocation. (The star is sampled the same
  // way whether or not they have a body here.)
  private sampleAll(): Record<string, ReplayPose> {
    // Advance the frame cursor to the pair straddling `t`.
    while (this.frameIdx < this.frames.length - 1 && this.frames[this.frameIdx + 1].t <= this.t) {
      this.frameIdx++;
    }
    const out = this.tmpPose;
    for (const id of this.actors.keys()) out[id] = this.smoothPose(id);
    const sid = this.clip.starId;
    out[sid] = this.smoothPose(sid);
    return out;
  }

  private smoothPose(id: string): ReplayPose {
    const fr = this.frames;
    const t = id === 'you' ? this.t - this.shift : this.t;
    let i = this.frameIdx;
    while (i > 0 && fr[i].t > t) i--;
    const f0 = fr[i];
    const f1 = fr[Math.min(i + 1, fr.length - 1)];
    const span = f1.t - f0.t;
    const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (t - f0.t) / span)) : 0;
    const pose = cubicPose(fr[Math.max(0, i - 1)].poses[id], f0.poses[id], f1.poses[id], fr[Math.min(fr.length - 1, i + 2)].poses[id], alpha, this.deps.map);
    // Past the end of the recording: coast to a stop instead of a dead halt.
    if (this.program && t > f1.t && i > 0) {
      const a = fr[i - 1].poses[id];
      const b = f0.poses[id];
      const dt = f0.t - fr[i - 1].t;
      if (a?.visible && b?.visible && dt > 1e-3 && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < 3) {
        const k = (COAST_SEC * (1 - Math.exp(-(t - f0.t) / COAST_SEC))) / dt;
        pose.x += (b.x - a.x) * k;
        pose.y += (b.y - a.y) * k;
        pose.z += (b.z - a.z) * k;
      }
    }
    // Someone about to be hit eases onto the spot the shooter hit them at.
    for (const f of this.fixes) {
      if (f.id !== id || this.t < f.t - HIT_ALIGN_SEC || this.t > f.t + 0.3) continue;
      const x = Math.min(1, (this.t - f.t + HIT_ALIGN_SEC) / HIT_ALIGN_SEC);
      const w = x * x * (3 - 2 * x);
      pose.x += f.dx * w;
      pose.y += f.dy * w;
      pose.z += f.dz * w;
    }
    return pose;
  }

  // Pose of one actor at an arbitrary match-time (binary-search the frames).
  private poseAt(id: string, time: number): ReplayPose | null {
    const fr = this.frames;
    if (fr.length === 0) return null;
    if (id === 'you') time -= this.shift;
    let lo = 0;
    let hi = fr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (fr[mid].t < time) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const f0 = fr[i - 1];
    const f1 = fr[i];
    const span = f1.t - f0.t;
    const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (time - f0.t) / span)) : 0;
    return blendPose(f0.poses[id], f1.poses[id], alpha, this.deps.map);
  }
}

// Catmull-Rom through four consecutive 30 Hz samples (p1→p2 is the span being
// played): position and look angles are C1-continuous, so the first-person
// camera (and actors) glide instead of changing velocity at every sample. Falls
// back to the linear blend across visibility flips, respawn teleports and gaps.
function cubicPose(
  p0: ReplayPose | undefined,
  p1: ReplayPose | undefined,
  p2: ReplayPose | undefined,
  p3: ReplayPose | undefined,
  t: number,
  map: ReplayDeps['map'],
): ReplayPose {
  if (!p0 || !p1 || !p2 || !p3 || !p0.visible || !p1.visible || !p2.visible || !p3.visible) return blendPose(p1, p2, t, map);
  const jump = (a: ReplayPose, b: ReplayPose) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) > 6;
  if (jump(p0, p1) || jump(p1, p2) || jump(p2, p3)) return blendPose(p1, p2, t, map);
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const unwrap = (a: number, ref: number) => {
    let d = a - ref;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return ref + d;
  };
  const y1 = p1.yaw;
  return {
    x: cr(p0.x, p1.x, p2.x, p3.x),
    y: cr(p0.y, p1.y, p2.y, p3.y),
    z: cr(p0.z, p1.z, p2.z, p3.z),
    yaw: cr(unwrap(p0.yaw, y1), y1, unwrap(p2.yaw, y1), unwrap(p3.yaw, y1)),
    pitch: cr(p0.pitch, p1.pitch, p2.pitch, p3.pitch),
    visible: true,
  };
}

function blendPose(a: ReplayPose | undefined, b: ReplayPose | undefined, alpha: number, map: ReplayDeps['map']): ReplayPose {
  // Across a death / respawn (visibility flips; the body teleports to its new
  // spawn while hidden) never slide between the two spots: hold the visible
  // end's place, so a victim dies — and gibs — exactly where they stood.
  if (a && b && a.visible !== b.visible) {
    const p = a.visible ? a : b;
    return { ...p, visible: alpha < 0.5 ? a.visible : b.visible };
  }
  if (a && b) {
    const door = map ? between(map, a, b, alpha) : null; // in one doorway, out of the other
    if (door) return { ...door, pitch: a.pitch + (b.pitch - a.pitch) * alpha, visible: b.visible };
    return {
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      z: a.z + (b.z - a.z) * alpha,
      yaw: lerpAngle(a.yaw, b.yaw, alpha),
      pitch: a.pitch + (b.pitch - a.pitch) * alpha,
      visible: alpha < 0.5 ? a.visible : b.visible,
    };
  }
  const p = b ?? a;
  if (!p) return ZERO_POSE;
  return { ...p };
}

const ZERO_POSE: ReplayPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, visible: false };

// A replay body for `profile`, dressed (hat, gun, colours — one seeding apply)
// and hidden. Exported so a host can build bodies ahead of time, off the death
// frame, and hand them in through ReplayDeps.acquireActor.
export function buildReplayActor(profile: ReplayActorProfile, scene: THREE.Scene, botModel: BotModel | null): RemotePlayer {
  const actor = new RemotePlayer(profile.id, profile.name, scene, botModel);
  actor.apply(seedSnapshot(profile, ZERO_POSE), 0);
  actor.group.visible = false;
  return actor;
}

// Put a (pooled) body into what `profile` wears now.
export function dressReplayActor(actor: RemotePlayer, profile: ReplayActorProfile) {
  actor.team = profile.team;
  actor.setTeamColor(profile.team != null ? TEAM_COLORS[profile.team] ?? null : null, profile.team === 0 || profile.team === 1 ? { team: profile.team, ours: false } : null);
  actor.endTaunt();
  actor.replayFinisher = null;
  actor.setFirstPersonHidden(false);
  actor.apply(seedSnapshot(profile, ZERO_POSE), 0);
}

function seedSnapshot(profile: ReplayActorProfile, pose: ReplayPose): RemotePlayerSnapshot {
  return {
    id: profile.id,
    name: profile.name,
    pos: { x: pose.x, y: pose.y, z: pose.z },
    yaw: pose.yaw,
    pitch: pose.pitch,
    frags: 0,
    deaths: 0,
    invulnMs: 0,
    team: profile.team,
    hat: profile.hat,
    looks: profile.looks,
    unusual: profile.unusual,
    emote: 'emote.cheer',
    nameColor: profile.nameColor,
    spawnEffect: 'spawn.beam',
    title: 'title.none',
    titleText: profile.titleText,
    railColor: 'rail.cyan',
    railgunFinish: 'gun.stock',
    crosshair: '',
    ping: 0,
    admin: false,
    verified: false,
    receivedAt: 0,
  };
}
