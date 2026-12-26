import { Announcer, realClock, type SayOptions } from './announcer/announcer';
import { DEFAULT_ANNOUNCER_PACK, announcerPackId, type AnnouncerPackId } from './announcer/packs';
import { WebVoiceOut, downloadPack } from './announcer/voice-out';
import type { AnnouncerClip } from './announcer/clips';
import type { PartingKind } from './parting';
import { partingShot } from './sfx/parting-sfx';
import { SfxEngine, type Ears, type KillcamCue, type LocalMoveKind, type LoopHandle } from './sfx/engine';
import { playTitleSting } from './replay-sting';
import { NoiseBank, Voice } from './sfx/core';
import type { MotionEventKind } from './sfx/motion-tracker';
import type { Stuff } from './fx/surfaces';
import type { CarCue, CaseCue } from './sfx/case-at';
import { SampleBank, downloadSamples, sampleOf, type SampleName, type SampleSet } from './sfx/samples';
import type { StingKind, StingName } from './sfx/stings';
import { gib, hitTick } from './sfx/weapon-sfx';
import { IntroSound, type IntroFiles } from './sfx/intro-sound';
import type { HitSound } from '../settings/play';
import { duckMusic, musicMayCome, musicNow, quietMusic } from '../music/signals';

export type { AnnouncerClip } from './announcer/clips';
export type { AnnouncerPackId } from './announcer/packs';
export { ANNOUNCER_PACKS, DEFAULT_ANNOUNCER_PACK, announcerPackId } from './announcer/packs';
export type { LoopHandle } from './sfx/engine';
export type { SampleName } from './sfx/samples';

/** The rail's own sounds; everything else has a method. */
export type SoundClipName = 'fire' | 'hit' | 'kill' | 'reload-ready';

/** A sound asked for while the audio device sleeps longer than this is dropped, not saved up. */
const ASLEEP_MS = 250;

// Game audio for one match. Effects live in ./sfx (SfxEngine: synthesis, a few
// samples, buses, reverb, limiter, voice pool, per-map ambience); the announcer in
// ./announcer (the queue, and the voice packs that play through the engine's mixer).
// This class owns the AudioContext and decides what may start on it.
export class SoundManager {
  private ctx: AudioContext | null = null;
  private engine: SfxEngine | null = null;
  private voice: WebVoiceOut | null = null;
  private announcer: Announcer | null = null;
  private volume = 0.7;
  private sfxVolume = 1;
  private announcerVolume = 1;
  private announcerEnabled = true;
  private pack: AnnouncerPackId = DEFAULT_ANNOUNCER_PACK;
  private mapId = '';
  private ears: ((e: SfxEngine) => Ears) | null = null;
  private lowSpec = false;
  private asleepSince = 0;
  private hitSound: HitSound = 'tick';
  private killVolume = 1;
  private intro: IntroSound | null = null;

  async init() {
    if (this.ctx) return;
    try {
      const AC = audioContextClass();
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      // The engine builds the whole mix graph synchronously, so sounds work at once.
      const engine = new SfxEngine(ctx);
      this.engine = engine;
      engine.setMasterVolume(this.volume);
      engine.setSfxVolume(this.sfxVolume);
      engine.setAnnouncerVolume(this.announcerVolume);
      engine.setLowSpec(this.lowSpec);
      if (this.mapId) engine.setMap(this.mapId);
      engine.setEars(this.ears);
      const voice = new WebVoiceOut(ctx, engine.mixer.voiceIn, this.pack, () => this.announcer?.kick(), (sec) => {
        engine.duck(sec);
        duckMusic(sec);
        this.intro?.duck(sec);
      });
      this.voice = voice;
      voice.setLowSpec(this.lowSpec);
      this.announcer = new Announcer(voice, realClock);
      ctx.onstatechange = () => this.announcer?.kick(); // woke up: say what is still worth saying
      this.updateAnnouncer();
      void engine.samples.load('match');
      void engine.samples.load('feat');
      void engine.samples.load('parting');
      setLive(this);
    } catch {
      // No audio context available — manager becomes a no-op
    }
  }

  /** The announcer speaks only when it can be heard; muted, nothing queues and nothing downloads. */
  private updateAnnouncer() {
    const on = this.announcerEnabled && this.volume > 0 && this.announcerVolume > 0;
    this.announcer?.setEnabled(on);
    if (on) void this.voice?.load();
  }

  // Switch announcer voice pack (Settings → Audio). The line being said finishes in the old voice.
  setAnnouncerPack(id: AnnouncerPackId) {
    this.pack = announcerPackId(id);
    this.voice?.setPack(this.pack);
    this.updateAnnouncer();
  }

  resume() {
    // Anything but running: 'suspended', or iOS's 'interrupted' after a call.
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  /**
   * May a sound of yours start now? Wakes the device if it sleeps. Whatever is
   * started on a sleeping context piles up and goes off at once when it wakes, so
   * after a moment of sleep the answer is no.
   */
  private awake(): boolean {
    if (!this.ctx || !this.engine) return false;
    if (this.ctx.state === 'running') {
      this.asleepSince = 0;
      return true;
    }
    this.asleepSince ||= performance.now();
    this.resume();
    return performance.now() - this.asleepSince < ASLEEP_MS;
  }

  play(name: SoundClipName, volume = 1) {
    if (!this.awake()) return;
    switch (name) {
      case 'fire': this.engine!.railShot(volume); return;
      case 'hit': this.engine!.hitTick(false, volume); return;
      case 'kill': this.engine!.kill(false, volume); return;
      case 'reload-ready': this.engine!.ready(volume); return;
    }
  }

  // ── Announcer ──────────────────────────────────────────────────────────────

  /**
   * Ask the announcer for a line. It decides when (announcer.ts). `onShow` runs on
   * the frame the voice starts, or on its own when there is no voice to wait for:
   * put the banner in it. False = the announcer is off.
   */
  say(clip: AnnouncerClip, opts: SayOptions = {}): boolean {
    this.resume();
    return this.announcer ? this.announcer.say(clip, opts) : showUnvoiced(opts);
  }

  /** The rising multi-kill ladder (`level` = kills in the chain) or a streak milestone (1..5). */
  medalSting(kind: StingKind, level: number) {
    if (this.awake()) this.engine!.medalSting(kind, level);
  }

  sting(name: StingName) {
    if (this.awake()) this.engine!.sting(name);
  }

  // ── Named sounds (the `audio` object below is the way in for other modules) ──

  world(name: SampleName, x: number, y: number, z: number, volume = 1) {
    if (this.ctx?.state !== 'running') return; // see playAt
    this.engine?.sampleAt(name, x, y, z, volume);
  }

  /** A rail striking the map. */
  wallHit(stuff: Stuff, x: number, y: number, z: number, volume = 1) {
    if (this.ctx?.state !== 'running') return; // see playAt
    this.engine?.wallAt(stuff, x, y, z, volume);
  }

  ui(name: SampleName, volume = 1) {
    if (this.awake()) this.engine!.sample(name, volume);
  }

  /** A mode's sounds, before the first of them is needed. */
  prepare(set: SampleSet) {
    void this.engine?.samples.load(set);
  }

  loop(name: SampleName, volume = 1, place?: { x: number; y: number; z: number }): LoopHandle | null {
    return this.engine?.loop(name, volume, place) ?? null;
  }

  underwater(on: boolean) {
    this.engine?.underwater(on);
  }

  // Position + orient the HRTF listener at the camera each frame so spatialized
  // sounds (playAt) pan correctly — `forward` is the look direction, `up` the
  // world up. Call once per render frame from the Game with the live camera pose.
  setListenerPose(
    px: number, py: number, pz: number,
    fx: number, fy: number, fz: number,
    ux: number, uy: number, uz: number,
  ) {
    if (!this.ctx) return;
    this.engine?.setListenerPos(px, py, pz); // distance low-pass + culling
    const L = this.ctx.listener;
    // Modern AudioParam API where available; deprecated setters as a fallback.
    if ('positionX' in L && L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(px, t);
      L.positionY.setValueAtTime(py, t);
      L.positionZ.setValueAtTime(pz, t);
      L.forwardX.setValueAtTime(fx, t);
      L.forwardY.setValueAtTime(fy, t);
      L.forwardZ.setValueAtTime(fz, t);
      L.upX.setValueAtTime(ux, t);
      L.upY.setValueAtTime(uy, t);
      L.upZ.setValueAtTime(uz, t);
    } else {
      const legacy = L as unknown as {
        setPosition: (x: number, y: number, z: number) => void;
        setOrientation: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
      };
      legacy.setPosition(px, py, pz);
      legacy.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  // Spatialized one-shot: same clips as play(), but at a world position (HRTF
  // panned, distance-attenuated + low-passed) so you can HEAR where another
  // player is (their rail fire, a nearby frag). `volume` is the at-source
  // level. Case battles and cars in the Drive-in (sfx/case-at.ts): `detail` is the tier of
  // 'reveal', or which car.
  playAt(name: 'fire' | 'kill' | CaseCue | CarCue, x: number, y: number, z: number, volume = 1, detail = 0) {
    // Passive (other players') sounds need a running context: built while it's
    // suspended (no user gesture yet — e.g. a fresh spectate link) they'd all
    // fire at once on resume.
    if (this.ctx?.state !== 'running' || !this.engine) return;
    if (name === 'fire') this.engine.railAt(x, y, z, volume);
    else if (name === 'kill') this.engine.gibAt(x, y, z, volume);
    else this.engine.lotAt(name, x, y, z, detail, volume);
  }

  // Crisp confirm tick for landing a rail — a higher double tick for headshots.
  hitConfirm(headshot: boolean, volume = 1) {
    if (this.hitSound !== 'off' && this.awake()) this.engine!.hitTick(headshot, volume, undefined, this.hitSound);
  }

  // The player's pick for the two sounds of a hit of theirs.
  setHitSounds(hit: HitSound, kill: number) {
    this.hitSound = hit;
    this.killVolume = clamp01(kill);
  }

  // Kill confirm (your frag): the gib burst.
  killConfirm(headshot: boolean, volume = 1) {
    if (this.killVolume > 0 && this.awake()) this.engine!.kill(headshot, volume * this.killVolume);
  }

  // Someone else's frag, heard at the body (bystander awareness).
  gibAt(x: number, y: number, z: number, volume = 1) {
    if (this.ctx?.state !== 'running') return; // see playAt
    this.engine?.gibAt(x, y, z, volume);
  }

  // You got fragged (also cuts the recharge hum). It turns the match and the music down under
  // itself. `wet`: your head was under water (left out: it is now).
  death(volume = 1, wet?: boolean) {
    if (!this.awake()) return;
    this.engine!.death(volume, wet);
    setTimeout(quietMusic(1 - 0.8 * clamp01(volume)), 600);
  }

  // What the camera does after that: the flight to your killer ('zoom', arriving in `sec`
  // seconds), your robot bursting, and 'end' when you are back or it is cut short.
  killcam(what: KillcamCue, sec?: number) {
    if (what === 'end') this.engine?.killcam('end');
    else if (this.awake()) this.engine!.killcam(what, sec);
  }

  // What your killer put on your screen, with its first picture.
  parting(kind: PartingKind) {
    if (this.awake()) this.engine!.parting(kind);
  }

  // Rail recharge hum over `seconds` (the cooldown just set by a shot).
  chargeStart(seconds: number) {
    this.engine?.chargeStart(seconds);
  }

  chargeStop() {
    this.engine?.chargeStop();
  }

  // Local movement sounds (footsteps, jump, landing, dash, wall-jump, boost).
  localMove(kind: LocalMoveKind, a = 0) {
    if (this.awake()) this.engine!.localMove(kind, a);
  }

  // Other players' / bots' movement sounds, positional at their feet.
  remoteMove(kind: MotionEventKind, x: number, y: number, z: number, strength: number) {
    if (this.ctx?.state !== 'running') return; // see playAt
    this.engine?.remoteMove(kind, x, y, z, strength);
  }

  // ── Replay audio (killcam / Play of the Match / rewatch) ───────────────────
  // The replay's own sound set, spatialised from the replay camera (the listener
  // pose follows it). Everything routes through the same SFX bus, so master /
  // SFX volume + mute apply; the treatment (soft low-pass, extra room, boundary
  // fade, slow-mo pitch) is one switch on the mixer.
  replayBegin(timeScale = 1, fade = 0.4) {
    if (!this.engine) return;
    this.resume();
    this.engine.setReplay(true, timeScale, fade);
  }

  replayEnd(fade = 0.4) {
    this.engine?.setReplay(false, 1, fade);
  }

  // The play-of-the-game title: the recorded one, or replay-sting.ts until its file is in.
  // Half as loud (as an intro is) where the announcer says it at the same time.
  replayTitle() {
    if (!this.engine || this.ctx?.state !== 'running') return;
    const said = this.announcerEnabled && this.announcerVolume > 0 && (this.voice?.length('play-of-the-game') ?? 0) > 0;
    if (this.engine.samples.pick('potg')) this.ui('potg', said ? 0.4 : 0.8);
    else playTitleSting(this.ctx, this.engine.mixer.hud);
  }

  // An intro's own sound (src/game/intros), in place of that title.
  introLoad(f: IntroFiles) {
    if (!this.ctx || !this.engine || !(f.sfx || f.music)) return;
    this.intro ??= new IntroSound(this.ctx, this.engine.mixer.hud);
    void this.intro.load(f);
  }
  introBegin(f: IntroFiles) {
    if (this.ctx?.state !== 'running' || !this.intro) return;
    this.intro.play(f, musicNow().tunes > 0);
    const talking = this.announcer?.left ?? 0; // (the result, still)
    if (talking > 0) this.intro.duck(talking);
  }
  introEnd(fade: number) {
    this.intro?.stop(fade);
  }

  replayShot(x: number, y: number, z: number, star: boolean, vol = 1) {
    if (this.ctx?.state !== 'running') return;
    this.engine?.replayShot(x, y, z, star, vol);
  }

  replayImpact(x: number, y: number, z: number, vol = 1) {
    if (this.ctx?.state !== 'running') return;
    this.engine?.sampleAt('impact', x, y, z, vol);
  }

  replayGib(x: number, y: number, z: number, style: string, headshot: boolean, star: boolean, vol = 1) {
    if (this.ctx?.state !== 'running') return;
    this.engine?.replayGib(x, y, z, style, headshot, star, vol);
  }

  // A replayed movement event: the star's own body is centred (as in live play),
  // everyone else's is positional at their feet.
  replayMove(kind: MotionEventKind, x: number, y: number, z: number, strength: number, star: boolean) {
    if (this.ctx?.state !== 'running' || !this.engine) return;
    if (star) this.engine.localMove(kind, kind === 'dash' ? 0 : strength);
    else this.engine.remoteMove(kind, x, y, z, strength);
  }

  // Map id (map.ts registry) → room reverb, floor surface, ambience flavour.
  // Crossfades the ambience if it's already running.
  setMap(id: string) {
    this.mapId = id;
    this.engine?.setMap(id);
  }

  setEars(make: ((e: SfxEngine) => Ears) | null) {
    this.ears = make;
    this.engine?.setEars(make);
  }

  // Start the per-map ambience bed (call when the match starts).
  startAmbience() {
    this.engine?.startAmbience();
  }

  // Fade the ambience bed out (match over / results / map vote).
  stopAmbience(fade = 1.5) {
    this.engine?.stopAmbience(fade);
  }

  // Low-spec: shorter reverb, equal-power panning, fewer concurrent voices.
  setLowSpec(on: boolean) {
    this.lowSpec = on;
    this.engine?.setLowSpec(on);
    this.voice?.setLowSpec(on);
  }

  setVolume(v: number) {
    this.volume = clamp01(v);
    this.engine?.setMasterVolume(this.volume);
    this.updateAnnouncer();
  }

  setSfxVolume(v: number) {
    this.sfxVolume = clamp01(v);
    this.engine?.setSfxVolume(this.sfxVolume);
  }

  setAnnouncerVolume(v: number) {
    this.announcerVolume = clamp01(v);
    this.engine?.setAnnouncerVolume(this.announcerVolume);
    this.updateAnnouncer();
  }

  setAnnouncerEnabled(on: boolean) {
    this.announcerEnabled = on;
    this.updateAnnouncer();
  }

  dispose() {
    if (live === this) live = null;
    this.announcer?.dispose();
    this.voice?.dispose();
    this.announcer = null;
    this.voice = null;
    const { ctx, engine } = this;
    this.ctx = null;
    this.engine = null;
    if (!ctx) return;
    ctx.onstatechange = null;
    // Closing the context cuts whatever is playing mid-wave: fade it first.
    engine?.fadeOut(0.05);
    setTimeout(() => {
      engine?.dispose();
      void ctx.close().catch(() => {});
    }, 80);
  }
}

/** No announcer to ask: the banner comes up on its own. */
function showUnvoiced({ onShow, showOnlyVoiced }: SayOptions): false {
  if (onShow && !showOnlyVoiced) queueMicrotask(() => onShow(false));
  return false;
}

/** The match that is running, if one is. */
let live: SoundManager | null = null;
function setLive(m: SoundManager) {
  live = m;
}

function audioContextClass(): typeof AudioContext | undefined {
  return window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
}

/**
 * Sound for modules that aren't the Game (hill, water, progress…). Safe to call at
 * any time: with no match running, `ui` and `say` play through the menu's context
 * and the rest does nothing. Names: SAMPLES in sfx/samples.ts, clips in announcer/clips.ts.
 */
export const audio = {
  /** At a place in the world. */
  world(name: SampleName, x: number, y: number, z: number, volume = 1) {
    live?.world(name, x, y, z, volume);
  },
  /** Not at a place: your own body or the interface. */
  ui(name: SampleName, volume = 1) {
    if (live) live.ui(name, volume);
    else uiSounds.sample(name, volume);
  },
  /** A looped sound at a place (a pump). Stop it when you're done; null = no match running. */
  loop(name: SampleName, volume = 1, place?: { x: number; y: number; z: number }): LoopHandle | null {
    return live?.loop(name, volume, place) ?? null;
  },
  /** Is the camera under water? Call on change. */
  underwater(on: boolean) {
    live?.underwater(on);
  },
  /** An announcer line; see SoundManager.say. */
  say(clip: AnnouncerClip, opts?: SayOptions): boolean {
    return live ? live.say(clip, opts) : menuVoice.say(clip, opts);
  },
};

function clamp01(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

/* ── Menu / UI sounds ───────────────────────────────────────────────────────
   The synthesized cue set for the deck chrome and the rewards reveal (buttons,
   tabs, toggles, modals, toasts, XP ticks, unlock stings…). How each cue sounds
   lives in src/game/sfx/ui-sounds.ts; this bank owns the live context + level.

   It lives on its own AudioContext (there is no Game — and so no SoundManager
   — in the lobby), but follows the same rules as gameplay audio: the context
   is only created/resumed inside a user gesture (unlockUiAudio, wired to the
   first pointerdown/keydown in src/deck-core.ts; or a click-type cue fired
   while the browser reports transient user activation), and its level is
   master × SFX from Settings (setUiVolume), so muting SFX mutes the UI too.
   Timer-driven cues (hover, the rewards reveal, case spins, modal mounts) are
   dropped until the context is actually running, so a page load never queues
   a burst of sounds that fires on the first click. */
import { UI_MIN_GAP, UI_SAMPLES, isGestureUiSound, noiseBuffer, playUiCue, stampColour, type UiSoundName } from './sfx/ui-sounds';

export type { UiSoundName } from './sfx/ui-sounds';

// The UI set is mixed well below the weapon SFX so it never competes with a
// match (the same settings sliders scale both).
const UI_TRIM = 0.55;

// True while the page holds transient user activation (inside a click / key
// handler). Browsers without the API answer "no": the first pointerdown/keydown
// still unlocks the bank (unlockUiAudio, wired in deck-core), so they lose nothing.
function inUserGesture(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return ua ? ua.isActive : false;
}

export type UiLoop = { set(progress: number): void; stop(): void };
/** Speed (and so pitch) of a held sound at 0 and at 1, and the longest it may run. */
const LOOP_FROM = 0.8;
const LOOP_TO = 1.5;
const LOOP_MAX_S = 12;

class UiSoundBank {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private out: AudioNode | null = null; // where the bus goes
  private bank: SampleBank | null = null;
  private noise: NoiseBank | null = null;
  private lastAt = new Map<UiSoundName, number>();
  private master = 0.7;
  private sfx = 1;
  private always = 0.7; // the volume, also with the menu's sounds switched off

  // Create the context (only call from inside a user gesture) and resume it.
  unlock() {
    if (!this.ctx) {
      try {
        const AC = audioContextClass();
        if (!AC) return;
        this.ctx = new AC();
        this.bus = this.ctx.createGain();
        this.bus.gain.value = this.level();
        // A gentle bus compressor: a fast run of cues (XP ticks over a fanfare)
        // can never stack into a spike.
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 8;
        comp.ratio.value = 6;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        this.bus.connect(comp).connect(this.ctx.destination);
        this.out = comp;
        this.bank = new SampleBank(this.ctx);
        void this.bank.load('menu');
        void this.bank.load('feat');
      } catch {
        this.ctx = null;
        this.bus = null;
        return;
      }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  /** The menu's context, once a gesture has made one. */
  get context(): AudioContext | null {
    return this.ctx;
  }

  private films: { sound: IntroSound; gain: GainNode } | null = null;
  /** What is heard in an intro, as loud as in a match. */
  get film(): IntroSound | null {
    if (!this.ctx) return null;
    if (!this.films) {
      const gain = this.ctx.createGain();
      gain.connect(this.ctx.destination);
      this.films = { sound: new IntroSound(this.ctx, gain), gain };
    }
    this.films.gain.gain.value = this.master * this.sfx;
    return this.films.sound;
  }

  setVolume(master: number, sfx: number, always = master) {
    this.master = clamp01(master);
    this.sfx = clamp01(sfx);
    this.always = clamp01(always);
    if (this.bus) this.bus.gain.value = this.level();
  }

  private level(): number {
    return this.master * this.sfx * UI_TRIM;
  }

  play(name: UiSoundName, detail = 0) {
    if (typeof window === 'undefined') return;
    if (this.level() <= 0) return;
    // Only a click-type cue fired inside a gesture may create / resume the
    // context; everything else plays only once it is already running.
    if (isGestureUiSound(name) && inUserGesture()) this.unlock();
    if (!this.ctx || !this.bus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const gap = UI_MIN_GAP[name];
    if (gap) {
      if (now - (this.lastAt.get(name) ?? -1) < gap) return;
      this.lastAt.set(name, now);
    }
    const s = UI_SAMPLES[name];
    if (s && this.sample(s.file, s.vol?.(detail), s.st?.(detail), s.which?.(detail))) {
      if (name === 'stamp') stampColour(this.ctx, this.bus, now, detail);
      return;
    }
    playUiCue(this.ctx, this.bus, name, now, detail);
  }

  /** For somebody who may be looking elsewhere: it doesn't care whether the menu's clicks are on. */
  call(name: UiSoundName) {
    if (this.level() > 0 || !this.ctx || !this.bus || !this.out) return this.play(name);
    const { master, bus } = this;
    this.master = this.always;
    this.bus = this.ctx.createGain(); // not the switched off one
    this.bus.gain.value = this.level();
    this.bus.connect(this.out); // as loud as with the clicks on
    this.play(name);
    Object.assign(this, { master, bus });
  }

  /** Get a set ready before it is needed: only its files while there is no context yet. */
  prepare(set: SampleSet) {
    void (this.bank ? this.bank.load(set) : downloadSamples(set));
  }

  /** A held sound that rises as `set` goes 0 → 1. Always returns a handle, silent when nothing can play. */
  loop(name: SampleName): UiLoop {
    const { ctx, bus, bank } = this;
    if (!ctx || !bus || !bank || ctx.state !== 'running' || this.level() <= 0) return { set: () => {}, stop: () => {} };
    const buf = bank.pick(name);
    const src = ctx.createBufferSource();
    src.buffer = buf ?? noiseBuffer(ctx);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = buf ? 9000 : 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(buf ? sampleOf(name).gain : 0.05, ctx.currentTime + 0.05);
    src.playbackRate.value = LOOP_FROM;
    src.connect(lp).connect(g).connect(bus);
    src.start();
    src.stop(ctx.currentTime + LOOP_MAX_S); // whoever started it may be gone
    let done = false;
    return {
      set: (p) => {
        if (!done) src.playbackRate.setTargetAtTime(LOOP_FROM * (LOOP_TO / LOOP_FROM) ** clamp01(p), ctx.currentTime, 0.04);
      },
      stop: () => {
        if (done) return;
        done = true;
        g.gain.cancelScheduledValues(ctx.currentTime);
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
        src.stop(ctx.currentTime + 0.15);
      },
    };
  }

  /** How loud effects are, also with the menu's own switched off. */
  get loud(): number {
    return this.always * this.sfx;
  }

  /** A Parting Shot alone, as in the killcam. */
  parting(kind: PartingKind): () => void {
    const { ctx, out, loud } = this;
    if (!ctx || !out || kind === 'red' || loud <= 0) return () => {};
    this.noise ??= new NoiseBank(ctx);
    const v = new Voice(ctx, ctx.currentTime + 0.02, 0.5 * loud);
    const name = `parting-${kind}` as const;
    const buf = this.bank?.pick(name);
    partingShot(v, this.noise, kind, buf ? { buf, gain: sampleOf(name).gain, rate: 1 } : undefined);
    v.out.connect(out);
    return () => v.out.disconnect();
  }

  /** The title of the play of the game, as loud as in a match. The result ends it. */
  title(): () => void {
    const { ctx, out, loud } = this;
    if (!ctx || !out || loud <= 0) return () => {};
    const g = ctx.createGain();
    const buf = this.bank?.pick('potg');
    g.gain.value = loud * (buf ? sampleOf('potg').gain * 0.8 : 1);
    g.connect(out);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(g);
      src.start();
    } else playTitleSting(ctx, g);
    return () => g.disconnect();
  }

  /** One hit or kill (settings page). Also with the menu's own sounds switched off. */
  hit(kind: HitSound | 'kill', kill: number) {
    const { ctx, out } = this;
    if (!ctx || !out || kind === 'off') return;
    this.noise ??= new NoiseBank(ctx);
    const { loud } = this;
    const v = new Voice(ctx, ctx.currentTime + 0.02, kind === 'kill' ? 0.7 * kill * loud : 0.5 * loud);
    if (kind === 'kill') gib(v, this.noise, false, 1);
    else hitTick(v, this.noise, false, kind);
    v.out.connect(out);
  }

  /** False when it can't be played right now (asleep, muted, or its file isn't here yet). */
  sample(name: SampleName, volume = 1, semitones = 0, which?: number): boolean {
    if (!this.ctx || !this.bus || !this.bank || this.ctx.state !== 'running' || this.level() <= 0) return false;
    const buf = this.bank.pick(name, which);
    if (!buf) return false;
    const { gain, vary } = sampleOf(name);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 2 ** (semitones / 12) * (1 + (Math.random() * 2 - 1) * vary);
    const g = this.ctx.createGain();
    g.gain.value = gain * volume;
    src.connect(g).connect(this.bus);
    src.start();
    return true;
  }
}

const uiSounds = new UiSoundBank();

// `detail` is a per-cue parameter: the xpTick line index, the uiToggle new
// state, the countdownTick seconds left, the unlock rarity index… (see
// UiSoundName in src/game/sfx/ui-sounds.ts).
export function playUi(name: UiSoundName, detail?: number) {
  uiSounds.play(name, detail);
}

export function playCall(name: UiSoundName) {
  uiSounds.call(name);
}

/** The XP bar's sound: `set(0..1)` as it fills, `stop()` at the end. */
export function playXpFill(): UiLoop {
  return uiSounds.loop('xp-fill');
}

/** The menu's context, which outlives every match; null before the first press. */
export const menuContext = (): AudioContext | null => uiSounds.context;

/** For an intro shown in the menu; null before the first press. */
export const menuFilm = (): IntroSound | null => uiSounds.film;
/** For a Parting Shot shown in the menu. Call the result to end it. */
export const hearParting = (kind: PartingKind): (() => void) => uiSounds.parting(kind);
/** For the opening everybody has, shown in the menu. Call the result to end it. */
export const hearTitle = (): (() => void) => uiSounds.title();
/** Call where one can be picked, so its sound is there with the first picture. */
export const preparePartingSounds = (): void => uiSounds.prepare('parting');
export const effectsLevel = (): number => uiSounds.loud;

/** Call when the Locker or a case screen opens, so its sounds are there for the first click. */
export function prepareCaseSounds() {
  uiSounds.prepare('case');
}

// Mirror the Settings sliders (master + SFX) onto the UI bank.
export function setUiVolume(master: number, sfx: number, always = master) {
  uiSounds.setVolume(master, sfx, always);
}

// Call from a user gesture (pointerdown / keydown) so the UI context exists
// and is running before the first cue is needed.
export function unlockUiAudio() {
  uiSounds.unlock();
}

/* ── The announcer outside a match ──────────────────────────────────────────
   The play button in Settings, and lines like "achievement unlocked" on the
   menu. Same packs and same queue as in a match, on the menu's context. */

/** What the play button runs through: short, long, then how it wins and loses. */
const PREVIEW: readonly AnnouncerClip[] = ['double-kill', 'godlike', 'victory', 'headshot', 'overload', 'defeat'];

class MenuVoice {
  private out: WebVoiceOut | null = null;
  private announcer: Announcer | null = null;
  private g: GainNode | null = null;
  private pack: AnnouncerPackId = DEFAULT_ANNOUNCER_PACK;
  private volume = 0.7;
  private step = 0;
  private warmed = '';

  set(pack: AnnouncerPackId, volume: number) {
    this.pack = announcerPackId(pack);
    this.volume = clamp01(volume);
    if (this.g) this.g.gain.value = this.volume;
  }

  private ensure(pack: AnnouncerPackId): Announcer | null {
    const ctx = uiSounds.context;
    if (!ctx) return null;
    if (!this.out || !this.announcer) {
      this.g = ctx.createGain();
      this.g.gain.value = this.volume;
      this.g.connect(ctx.destination);
      const out = new WebVoiceOut(ctx, this.g, pack, () => this.announcer?.kick(), duckMusic);
      this.out = out;
      this.announcer = new Announcer(out, realClock);
    }
    this.out.setPack(pack);
    void this.out.load(false);
    return this.announcer;
  }

  say(clip: AnnouncerClip, opts: SayOptions = {}): boolean {
    const a = this.volume > 0 && uiSounds.context?.state === 'running' ? this.ensure(this.pack) : null;
    return a ? a.say(clip, opts) : showUnvoiced(opts);
  }

  /** From the play button, so inside a click. Each press is the next line. */
  preview(pack: AnnouncerPackId) {
    uiSounds.unlock();
    const a = this.ensure(pack);
    if (!a) return;
    a.hush();
    a.say(PREVIEW[this.step++ % PREVIEW.length], { patient: true });
  }

  /** Fetch what the first match needs while the player reads the menu. */
  warm() {
    if (this.warmed === this.pack) return;
    const pack = this.pack;
    this.warmed = pack;
    const go = () => {
      if (this.pack !== pack) return;
      void Promise.allSettled([downloadSamples('match'), downloadSamples('feat'), this.volume > 0 && downloadPack(pack)]).then(() => musicMayCome());
    };
    // Behind everything the menu itself still has to load and draw.
    const idle = () => setTimeout(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 3000 });
      else go();
    }, 1500);
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  }
}

const menuVoice = new MenuVoice();

/** Follow the announcer settings (`volume` = master × announcer, 0 when it is off) and get the pack ready. */
export function setMenuVoice(pack: AnnouncerPackId, volume: number) {
  menuVoice.set(pack, volume);
  const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!net?.saveData) menuVoice.warm(); // on a metered line it loads with the match instead
  else musicMayCome(true); // and music only when asked for
}

/** The settings page: how a hit, or a kill, sounds. As loud as in a match; from a click. */
export function previewHit(kind: HitSound | 'kill', kill = 1) {
  uiSounds.unlock();
  uiSounds.hit(kind, kill);
}

/** The play button beside a pack. */
export function previewAnnouncerPack(pack: AnnouncerPackId) {
  menuVoice.preview(pack);
}
