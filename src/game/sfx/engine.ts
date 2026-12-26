// ── SfxEngine: the procedural game-audio front end ───────────────────────────
//
// Owns the Mixer (buses / reverb / limiter / voice pool), the NoiseBank, the
// current map's room + surface + ambience bed, and one method per game sound.
// Works on any BaseAudioContext: the SoundManager (audio.ts) drives it live,
// preview.ts renders it offline to measure levels. Every method takes an
// optional `at` (context time) so sequences can be scheduled offline.
import { NoiseBank, Voice, clamp, vary, type AC, type VoiceCat } from './core';
import { CAR_CUES, CASE_CUES, NearestBattles, type CarCue, type CaseCue } from './case-at';
import { AmbienceBed, mapAudio, type AmbLayer } from './map-audio';
import { Mixer, type SpatialOpts } from './mixer';
import type { MotionEventKind } from './motion-tracker';
import {
  airJump,
  boost,
  dash,
  footstep,
  jump,
  land,
  wallKick,
  type SurfaceProfile,
} from './movement-sfx';
import { multiSting, sting, streakSting, type StingKind, type StingName } from './stings';
import { finisherAccent } from './finisher-sfx';
import type { HitSound } from '../../settings/play';
import { SampleBank, sampleOf, type SampleName } from './samples';
import { standIn } from './stand-ins';
import type { Stuff } from '../fx/surfaces';
import { camBurst, camZoom, deathHit } from './death-sfx';
import { partingShot } from './parting-sfx';
import type { PartingKind } from '../parting';
import { robotBreak, wallHit } from './hit-sfx';
import { chargeHum, hitTick, railShot, readyCue } from './weapon-sfx';

export type KillcamCue = 'zoom' | 'burst' | 'end';
export type LocalMoveKind = 'step' | 'jump' | 'airjump' | 'walljump' | 'land' | 'dash' | 'boost';

// 3D profiles. Rails carry across the arena; footsteps are close-range
// awareness (quieter than your own, culled beyond ~30 m).
const RAIL_3D: SpatialOpts = { ref: 6, rolloff: 0.85, max: 140, send: 0.38 };
const GIB_3D: SpatialOpts = { ref: 5, rolloff: 1.2, max: 70, send: 0.3 };
const STEP_3D: SpatialOpts = { ref: 2.5, rolloff: 1.5, max: 30, send: 0.08 };
const MOVE_3D: SpatialOpts = { ref: 3, rolloff: 1.3, max: 45, send: 0.15 };

// The world is whole again this long after your death, whatever the killcam does (its own length).
const DROP_SEC = 2.4;
// Your death against your own shot: about twice as loud, and no more (sfx/preview.ts measures
// it): it has to be bearable the tenth time. The killcam's own sounds stay under it.
const DEATH = 0.44;
const ZOOM = 0.55;
const BURST = 0.3;
const PARTING = 0.3; // under DEATH, always
// A death still hits this long: 'end' leaves it alone until then.
const HIT_SEC = 1.2;

// Minimum gap between the local "hup" grunts — bunny-hopping re-jumps every
// ~0.7 s, and a grunt on every hop is grating.
const HUP_GAP_SEC = 1.6;
// Same idea across ALL other combatants (bots hop several times a second between them).
const REMOTE_HUP_GAP_SEC = 0.6;

/** A running loop: a pump, the inside of a tank. */
export type LoopHandle = {
  /** 0..1, eased. */
  volume(v: number): void;
  move(x: number, y: number, z: number): void;
  stop(fade?: number): void;
};

/** A map whose rooms sound different brings its own ears (rooms.ts, fetched with the map). */
export interface Ears {
  hear(x: number, y: number, z: number): void;
  floor(x: number, y: number, z: number): SurfaceProfile;
  /** How far a step made there carries, against the usual 1 (floors.ts). */
  reach?(x: number, y: number, z: number): number;
  bed(): AmbLayer[];
  leave(): void;
}

export class SfxEngine {
  readonly mixer: Mixer;
  readonly bank: NoiseBank;
  readonly samples: SampleBank;
  private under: LoopHandle | null = null;
  private loops = new Set<LoopHandle>();
  private surface: SurfaceProfile;
  private ears: Ears | null = null;
  private mapId = '';
  private bed: AmbienceBed | null = null;
  private ambienceOn = false;
  private charge: Voice | null = null;
  private fallen: Voice | null = null;
  private cam: Voice[] = [];
  private stepSide = 1;
  private lastHup = -99;
  private lastRemoteHup = -99;
  // Replay slow-mo: cents applied to every new voice's sources while a slowed
  // clip plays (0 = off).
  private replayCents = 0;
  private readonly battles = new NearestBattles();

  constructor(readonly ctx: AC, dest?: AudioNode) {
    this.bank = new NoiseBank(ctx);
    this.samples = new SampleBank(ctx);
    this.mixer = new Mixer(ctx, dest);
    const a = mapAudio('');
    this.surface = a.surface;
    this.mixer.setRoom(a.room);
  }

  // ── Mix controls ───────────────────────────────────────────────────────────
  setMasterVolume(v: number) {
    this.mixer.out.gain.value = v;
  }
  setSfxVolume(v: number) {
    this.mixer.setSfx(v);
  }
  setAnnouncerVolume(v: number) {
    this.mixer.announcerBus.gain.value = v;
  }
  setLowSpec(on: boolean) {
    this.mixer.setLowSpec(on);
  }
  setListenerPos(x: number, y: number, z: number) {
    this.mixer.lx = x;
    this.mixer.ly = y;
    this.mixer.lz = z;
    this.ears?.hear(x, y, z);
  }
  /** Duck the ambience under an announcer line. */
  duck(sec: number) {
    this.mixer.duck(sec);
  }

  // ── Map: room + surface + ambience ─────────────────────────────────────────
  setMap(id: string) {
    if (id === this.mapId) return;
    this.mapId = id;
    const a = mapAudio(id);
    this.surface = a.surface;
    this.mixer.setRoom(a.room);
    if (a.samples) void this.samples.load(a.samples);
    if (this.ambienceOn) this.swapBed(2.0);
  }

  setEars(make: ((e: SfxEngine) => Ears) | null) {
    this.ears?.leave();
    this.ears = make?.(this) ?? null;
    this.rebed(2);
  }
  /** The bed changed under a running one: crossfade. */
  rebed(sec: number) {
    if (this.ambienceOn) this.swapBed(sec);
  }

  startAmbience() {
    if (this.ambienceOn) return;
    this.ambienceOn = true;
    this.swapBed(2.5);
  }

  stopAmbience(fade = 0.6) {
    this.ambienceOn = false;
    this.bed?.stop(fade);
    this.bed = null;
  }

  // Crossfade: the old bed fades out while the new one fades in.
  private swapBed(fadeIn: number) {
    this.bed?.stop(1.5);
    this.bed = new AmbienceBed(this.ctx, this.bank, this.ears?.bed() ?? mapAudio(this.mapId).bed, this.mixer.ambience, fadeIn);
  }

  // ── Voice plumbing ─────────────────────────────────────────────────────────
  private voice(gain: number, at?: number): Voice {
    return new Voice(this.ctx, at ?? this.ctx.currentTime, gain);
  }

  commit(v: Voice, cat: VoiceCat): Voice {
    if (this.replayCents !== 0) {
      for (const s of v.srcs) {
        const d = (s as unknown as { detune?: AudioParam }).detune;
        if (d) d.value = this.replayCents;
      }
    }
    this.mixer.add(v, cat);
    return v;
  }

  // ── Samples ────────────────────────────────────────────────────────────────
  /** A sample to lay over a synthesised sound; undefined while it isn't loaded. */
  private layer(name: SampleName, which?: number) {
    const buf = this.samples.pick(name, which);
    const s = sampleOf(name);
    return buf ? { buf, gain: s.gain, rate: vary(1, s.vary) } : undefined;
  }

  private sampleVoice(name: SampleName, vol: number, at?: number, which?: number): Voice {
    const v = this.voice(vol, at);
    const l = this.layer(name, which);
    if (l) v.sample(l.buf, v.t, l.rate).connect(v.gain(l.gain, v.out));
    else standIn(v, this.bank, name);
    return v;
  }

  /** A named sample at a place in the world. */
  sampleAt(name: SampleName, x: number, y: number, z: number, vol = 1, at?: number) {
    const { space, cat } = sampleOf(name);
    const d = this.mixer.audible(x, y, z, space.max);
    if (d < 0) return null;
    const v = this.sampleVoice(name, vol, at);
    this.mixer.spatial(v, x, y, z, d, space);
    return this.commit(v, cat);
  }

  /** Somebody's case or car in the Drive-in: softer with every meter until nothing is left. */
  lotAt(cue: CaseCue | CarCue, x: number, y: number, z: number, detail = 0, vol = 1, at?: number) {
    const battle = cue in CASE_CUES;
    const { file, which, level } = battle ? CASE_CUES[cue as CaseCue] : CAR_CUES[cue as CarCue];
    const { space } = sampleOf(file);
    const d = this.mixer.audible(x, y, z, space.max);
    if (d < 0 || battle && !this.battles.near(x, z, d, this.ctx.currentTime)) return null;
    const v = this.sampleVoice(file, vol * (level?.(detail) ?? 1) * Math.min(1, (space.max - d) / 10), at, which?.(detail));
    this.mixer.spatial(v, x, y, z, d, space);
    return this.commit(v, 'remote');
  }

  /** A rail striking the map: the recorded crack, and what the wall is made of. */
  wallAt(stuff: Stuff, x: number, y: number, z: number, vol = 1, at?: number) {
    const { space, cat } = sampleOf('impact');
    const d = this.mixer.audible(x, y, z, space.max);
    if (d < 0) return null;
    const v = this.voice(vol, at);
    const l = this.layer('impact');
    if (l) v.sample(l.buf, v.t, l.rate).connect(v.gain(l.gain * 0.45, v.out));
    wallHit(v, this.bank, stuff);
    this.mixer.spatial(v, x, y, z, d, space);
    return this.commit(v, cat);
  }

  /** …or without one: your own body, or the interface. */
  sample(name: SampleName, vol = 1, at?: number) {
    const v = this.sampleVoice(name, vol, at);
    if (sampleOf(name).bus === 'hud') {
      v.out.connect(this.mixer.hud);
      return this.commit(v, 'hud');
    }
    this.mixer.toWorld(v, this.mixer.sendLo);
    return this.commit(v, 'local');
  }

  /** Start a looped sample (at a place, or all around you). It fades in once its file is here. */
  loop(name: SampleName, vol = 1, place?: { x: number; y: number; z: number }): LoopHandle {
    const { set, gain, space } = sampleOf(name);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const pan = place ? this.mixer.place(g, place.x, place.y, place.z, 0, space) : null;
    if (!pan) g.connect(this.mixer.ambience);
    let src: AudioBufferSourceNode | null = null;
    let want = vol;
    let stopped = false;
    const ease = (v: number, sec: number) => {
      const now = this.ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(v * gain, now + sec);
    };
    void this.samples.load(set).then(() => {
      const buf = this.samples.pick(name);
      if (stopped || !buf) return;
      src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
      src.start();
      ease(want, 0.4);
    });
    const handle: LoopHandle = {
      volume: (v) => {
        want = clamp(v, 0, 1);
        if (src && !stopped) ease(want, 0.15);
      },
      move: (x, y, z) => {
        if (!pan?.positionX) return;
        pan.positionX.value = x;
        pan.positionY.value = y;
        pan.positionZ.value = z;
      },
      stop: (fade = 0.4) => {
        if (stopped) return;
        stopped = true;
        this.loops.delete(handle);
        ease(0, fade);
        src?.stop(this.ctx.currentTime + fade + 0.02);
      },
    };
    this.loops.add(handle);
    return handle;
  }

  /** Your head is under water: the world goes dull and the tank hums. */
  underwater(on: boolean) {
    if (on === (this.under !== null)) return;
    this.mixer.setUnderwater(on);
    if (on) this.under = this.loop('water-under');
    else {
      this.under?.stop(0.25);
      this.under = null;
    }
  }

  // ── Weapon ─────────────────────────────────────────────────────────────────
  /** Your own rail shot: full layered stereo discharge + room reverb. */
  railShot(vol = 1, at?: number) {
    const v = this.voice(vol, at);
    railShot(v, this.bank, true, 1, this.layer('rail'));
    this.mixer.toWorld(v, this.mixer.sendMid);
    return this.commit(v, 'self');
  }

  /** Another player's / bot's rail shot at its muzzle (3D). */
  railAt(x: number, y: number, z: number, vol = 1, at?: number) {
    const d = this.mixer.audible(x, y, z, RAIL_3D.max);
    if (d < 0) return null;
    // Others' shots sit ~6 dB under your own at the same distance.
    const v = this.voice(vol * 0.5, at);
    railShot(v, this.bank, false, 0.5);
    this.mixer.spatial(v, x, y, z, d, RAIL_3D);
    return this.commit(v, 'rail');
  }

  /** Recharge hum for `dur` seconds (quiet). Replaces any hum in flight. */
  chargeStart(dur: number, at?: number) {
    this.chargeStop();
    if (!(dur > 0.1)) return;
    const v = this.voice(1, at);
    chargeHum(v, dur);
    v.out.connect(this.mixer.hud);
    this.charge = this.commit(v, 'hud');
  }

  chargeStop() {
    if (this.charge && this.charge.end > this.ctx.currentTime) this.mixer.stop(this.charge);
    this.charge = null;
  }

  ready(vol = 1, at?: number) {
    const v = this.voice(vol, at);
    readyCue(v, this.bank);
    v.out.connect(this.mixer.hud);
    return this.commit(v, 'hud');
  }

  // ── Hit / kill ─────────────────────────────────────────────────────────────
  hitTick(headshot: boolean, vol = 1, at?: number, kind?: HitSound) {
    const v = this.voice(vol, at);
    hitTick(v, this.bank, headshot, kind);
    v.out.connect(this.mixer.hud);
    return this.commit(v, 'hud');
  }

  /** Kill confirm: the victim bursting (non-positional — it's your frag). */
  kill(headshot: boolean, vol = 1, at?: number) {
    const v = this.voice(vol, at);
    robotBreak(v, this.bank, headshot, 1, this.layer('kill'));
    this.mixer.toWorld(v, this.mixer.sendLo);
    return this.commit(v, 'self');
  }

  /** Someone else's frag, heard where the body burst (3D, thinner). */
  gibAt(x: number, y: number, z: number, vol = 1, at?: number) {
    const d = this.mixer.audible(x, y, z, GIB_3D.max);
    if (d < 0) return null;
    const v = this.voice(vol, at);
    robotBreak(v, this.bank, false, 0.5);
    this.mixer.spatial(v, x, y, z, d, GIB_3D);
    return this.commit(v, 'impact');
  }

  /** You got fragged: the loudest thing in the game, and the rest of it falls away. `wet`: your head was under water. */
  death(vol = 1, wet = this.under !== null, at?: number) {
    this.chargeStop();
    const v = this.voice(vol * DEATH, at);
    deathHit(v, this.bank, wet, this.layer('death'), this.layer('death-parts'), wet ? this.layer('death-water') : undefined);
    v.out.connect(this.mixer.blow);
    this.mixer.drop(vol, DROP_SEC);
    return (this.fallen = this.commit(v, 'death'));
  }

  /**
   * The killcam's own sounds: 'zoom' is the flight to the killer, which arrives after `sec`;
   * 'burst' your robot in front of the camera; 'end' ends it all, at any moment.
   */
  killcam(what: KillcamCue, sec = 0.6, at?: number) {
    if (what === 'end') {
      this.mixer.undrop();
      const now = this.ctx.currentTime;
      const old = this.fallen && now - this.fallen.t >= HIT_SEC ? [this.fallen] : [];
      for (const v of [...this.cam, ...old]) if (v.end > now) this.mixer.stop(v, 0.1);
      this.cam = [];
      return;
    }
    const v = this.voice(what === 'zoom' ? ZOOM : BURST, at);
    if (what === 'zoom') camZoom(v, this.bank, sec);
    else camBurst(v, this.bank, this.layer('cam-burst'));
    v.out.connect(this.mixer.blow);
    this.cam = [...this.cam.filter((x) => x.end > v.t), this.commit(v, 'death')];
  }

  /** The Parting Shot of whoever got you. It is one of the killcam's sounds: 'end' ends it. */
  parting(kind: PartingKind, at?: number) {
    if (kind === 'red') return;
    const v = this.voice(PARTING, at);
    partingShot(v, this.bank, kind, this.layer(`parting-${kind}`));
    v.out.connect(this.mixer.blow);
    this.cam = [...this.cam.filter((x) => x.end > v.t), this.commit(v, 'death')];
  }

  /** The multi-kill ladder (`level` = kills in the chain) or a streak milestone (1..5). */
  medalSting(kind: StingKind, level: number, vol = 1, at?: number) {
    const v = this.voice(vol, at);
    if (kind === 'multi') multiSting(v, this.bank, level);
    else streakSting(v, level);
    v.out.connect(this.mixer.hud);
    return this.commit(v, 'hud');
  }

  sting(name: StingName, vol = 1, at?: number) {
    const v = this.voice(vol, at);
    sting(v, this.bank, name);
    v.out.connect(this.mixer.hud);
    return this.commit(v, 'hud');
  }

  // ── Replay (killcam / Play of the Match / rewatch) ─────────────────────────
  /** Begin/end the replay audio treatment; `timeScale` < 1 also drops pitch a little. */
  setReplay(on: boolean, timeScale = 1, fade = 0.4) {
    this.mixer.setReplay(on, fade);
    this.replayCents = on && timeScale > 0 && timeScale < 1 ? Math.round(1200 * Math.log2(timeScale) * 0.4) : 0;
  }

  /** A replayed rail shot: the star's own (layered, centred) or someone's at the muzzle (3D). */
  replayShot(x: number, y: number, z: number, star: boolean, vol = 1) {
    return star ? this.railShot(vol) : this.railAt(x, y, z, vol);
  }

  /** A replayed frag: the gib + the killer's finisher accent (centred for the star, else 3D). */
  replayGib(x: number, y: number, z: number, style: string, headshot: boolean, star: boolean, vol = 1) {
    if (star) {
      const v = this.voice(vol);
      robotBreak(v, this.bank, headshot, 1, this.layer('kill'));
      finisherAccent(v, this.bank, style);
      this.mixer.toWorld(v, this.mixer.sendLo);
      return this.commit(v, 'self');
    }
    const d = this.mixer.audible(x, y, z, GIB_3D.max);
    if (d < 0) return null;
    const v = this.voice(vol);
    robotBreak(v, this.bank, false, 0.5);
    finisherAccent(v, this.bank, style);
    this.mixer.spatial(v, x, y, z, d, GIB_3D);
    return this.commit(v, 'impact');
  }

  // ── Local movement ─────────────────────────────────────────────────────────
  /**
   * Your own movement. `a` = horizontal speed (step), impact speed (land) or
   * lateral dash direction -1..1 (dash).
   */
  localMove(kind: LocalMoveKind, a = 0, at?: number) {
    if (!Number.isFinite(a)) a = 0; // strengths feed AudioParams (non-finite throws)
    const t = at ?? this.ctx.currentTime;
    const s = this.ears?.floor(this.mixer.lx, this.mixer.ly, this.mixer.lz) ?? this.surface;
    let v: Voice;
    let send: GainNode | null = this.mixer.sendLo;
    switch (kind) {
      case 'step': {
        const k = clamp(a / 10, 0, 1);
        v = this.voice(0.16 * (0.75 + 0.25 * k), t);
        footstep(v, this.bank, s, k);
        // Alternate feet: a slight L/R offset.
        this.stepSide = -this.stepSide;
        const p = v.pan(0.12 * this.stepSide);
        v.out.connect(p).connect(this.mixer.world);
        p.connect(this.mixer.sendLo);
        return this.commit(v, 'local');
      }
      case 'jump': {
        const hup = t - this.lastHup >= HUP_GAP_SEC;
        if (hup) this.lastHup = t;
        v = this.voice(0.42, t);
        jump(v, this.bank, s, hup);
        break;
      }
      case 'airjump':
        v = this.voice(0.36, t);
        airJump(v, this.bank);
        break;
      case 'walljump':
        v = this.voice(0.4, t);
        wallKick(v, this.bank, s);
        break;
      case 'land': {
        if (a < 2.5) return null; // stepping off a kerb
        const k = clamp((a - 3) / 17, 0, 1);
        v = this.voice(0.28 + 0.22 * k, t);
        land(v, this.bank, s, a);
        send = k > 0.5 ? this.mixer.sendMid : this.mixer.sendLo;
        break;
      }
      case 'dash':
        v = this.voice(0.4, t);
        dash(v, this.bank, clamp(a, -1, 1), true);
        break;
      case 'boost':
        v = this.voice(0.42, t);
        boost(v, this.bank, 1);
        send = this.mixer.sendMid;
        break;
    }
    this.mixer.toWorld(v, send);
    return this.commit(v, 'local');
  }

  // ── Other combatants' movement (3D) ─────────────────────────────────────────
  /** Remote player / bot movement event at their feet. `strength` = speed m/s. */
  remoteMove(kind: MotionEventKind, x: number, y: number, z: number, strength: number, at?: number) {
    if (!Number.isFinite(strength)) return null;
    const reach = kind === 'step' ? this.ears?.reach?.(x, y, z) ?? 1 : 1;
    const opts = kind !== 'step' ? MOVE_3D : reach === 1 ? STEP_3D : { ...STEP_3D, ref: STEP_3D.ref! * reach, max: STEP_3D.max! * reach };
    const d = this.mixer.audible(x, y, z, opts.max);
    if (d < 0) return null;
    const s = this.ears?.floor(x, y, z) ?? this.surface;
    const t = at ?? this.ctx.currentTime;
    let v: Voice;
    switch (kind) {
      case 'step': {
        const k = clamp(strength / 10, 0, 1);
        v = this.voice(0.13 * (0.75 + 0.25 * k), t);
        footstep(v, this.bank, s, k);
        break;
      }
      case 'jump': {
        // Everyone hops constantly — cap the grunt chorus across all remotes.
        const hup = t - this.lastRemoteHup >= REMOTE_HUP_GAP_SEC;
        if (hup) this.lastRemoteHup = t;
        v = this.voice(0.36, t);
        jump(v, this.bank, s, hup);
        break;
      }
      case 'airjump':
        v = this.voice(0.32, t);
        airJump(v, this.bank);
        break;
      case 'land': {
        if (strength < 3) return null;
        const k = clamp((strength - 3) / 17, 0, 1);
        v = this.voice(0.2 + 0.16 * k, t);
        land(v, this.bank, s, strength);
        break;
      }
      case 'dash':
        v = this.voice(0.34, t);
        dash(v, this.bank, 0, false);
        break;
      case 'boost':
        v = this.voice(0.45, t);
        boost(v, this.bank, 0.5);
        break;
    }
    this.mixer.spatial(v, x, y, z, d, opts);
    return this.commit(v, 'remote');
  }

  /** Everything to silence, before the context closes. */
  fadeOut(sec: number) {
    const now = this.ctx.currentTime;
    const p = this.mixer.out.gain;
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(0, now + sec);
  }

  dispose() {
    this.stopAmbience(0.05);
    for (const l of [...this.loops]) l.stop(0.03);
    this.under = null;
    this.charge = null;
    this.samples.clear();
  }
}
