// ── Mixer: buses, reverb, master limiter, voice pool, 3D routing ─────────────
//
//   own (dry) → ownDuck ─┐
//   others (dry, 3D)  ───┤
//   reverb wet ──────────┼─ medium (water) ─┬─ sfxBus (SFX vol) ─┬─ mix → limiter → safety clip → out (master vol) → destination
//   ambience → duck ─────┘                  │                    │
//   hud (dry)  ─────────────────────────────┘                    │
//   blow (SFX vol): your own death and the killcam ──────────────┤
//   voiceIn → dry + short arena tail → announcerBus ─────────────┘
//   sends (lo/mid/hi, per-voice for 3D) → reverbIn → convolver → wet
//
// The announcer ducks the ambience and your own gun and body, never `others` or
// `hud`: another player's rail or footsteps carry exactly as far with it on or off.
//
// Your own death goes straight to the mix: no water, no replay filter, no duck. For
// that moment `drop` turns down everything that passes `medium`.
//
// The limiter + soft safety clip sit BEFORE the master volume, so the mix never
// exceeds -1 dBFS at any volume and the balance doesn't change with the slider.
// Every sound event is a Voice registered in a per-category pool; over the cap
// the oldest voice in that category is stolen (12 ms fade + stop), so a busy
// 8-player FFA can't pile up nodes.
import { clamp, rnd, type AC, type Voice, type VoiceCat } from './core';

// Announcer level into its bus, and how much of it reaches the arena tail.
const VOICE_TRIM = 0.88;
const VOICE_TAIL = 0.16;

// Max concurrent voices per category (worst case ≈ 30 voices, ~350 nodes).
const CAPS: Record<VoiceCat, number> = {
  // Your own shot / kill confirm — their own pool, so movement or
  // other players' frags can never steal them (oldest-first stealing would
  // otherwise pick your 1.2 s rail tail first).
  self: 3,
  death: 4, // your death, a Parting Shot, the killcam's burst and flight: nothing may cut them short
  local: 7, // own movement
  hud: 5, // hit tick, ready cue, charge hum, medal stings
  rail: 5, // other players' rail shots (3D)
  impact: 5, // kill confirm / gibs / death
  remote: 8, // other players' + bots' footsteps / jumps / landings (3D)
};
const CAPS_LOW: Record<VoiceCat, number> = { self: 2, death: 4, local: 4, hud: 4, rail: 3, impact: 3, remote: 4 };

export type RoomProfile = {
  /** RT60 of the generated impulse response, seconds. */
  seconds: number;
  /** Pre-delay before the diffuse tail, seconds. */
  predelay: number;
  /** 0 = bright (metal/concrete) … 1 = dark (fabric/wood/open air). */
  damp: number;
  /** Wet return level. */
  wet: number;
};

export type SpatialOpts = {
  /** Distance (m) inside which the sound is at full level. */
  ref: number;
  rolloff: number;
  /** Culled beyond this distance (m). */
  max: number;
  /** Reverb send at the reference distance (the send falls off slower than the dry). */
  send: number;
};

export class Mixer {
  readonly out: GainNode; // master volume
  readonly sfxBus: GainNode;
  readonly announcerBus: GainNode;
  readonly world: GainNode; // dry, non-positional: your own gun and body
  readonly others: GainNode; // dry, 3D: everything at a place in the world. Never ducked.
  readonly voiceIn: GainNode; // announcer lines go in here
  readonly hud: GainNode; // dry interface-like SFX (tick, ready, stings) — never reverbed
  readonly ambience: GainNode;
  readonly blow: GainNode; // your own death and the killcam: past the medium, the ducks and the replay
  readonly sendLo: GainNode;
  readonly sendMid: GainNode;
  readonly sendHi: GainNode;
  readonly reverbIn: GainNode;
  readonly convolver: ConvolverNode;
  readonly wet: GainNode;
  private readonly duckGain: GainNode;
  private readonly ownDuck: GainNode;
  private readonly voiceTail: GainNode;
  // The air (or water) between you and the world: the interface and the announcer
  // don't pass through it. Wide open it changes nothing at all.
  private readonly medium: BiquadFilterNode;
  private readonly dropGain: GainNode; // the world falling away as you die
  private readonly mix: GainNode;
  // Replay treatment (killcam / Play of the Match): SFX only (the announcer stays
  // clean) → a fade gain + a low-pass that is transparent (20 kHz) until a replay
  // begins, then closes to a slightly "played-back" tone.
  private readonly replayGain: GainNode;
  private readonly replayLP: BiquadFilterNode;
  private live: Voice[] = [];
  private room: RoomProfile | null = null;
  lowSpec = false;
  // Listener position (for distance low-pass + culling). Orientation lives on
  // ctx.listener, set by the SoundManager each frame.
  lx = 0;
  ly = 0;
  lz = 0;
  /** High-water mark of concurrent voices (diagnostics / preview). */
  peakVoices = 0;

  constructor(readonly ctx: AC, dest: AudioNode = ctx.destination) {
    const g = (v: number) => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    };
    this.out = g(0.7);
    this.mix = g(1);
    this.sfxBus = g(1);
    this.announcerBus = g(1);
    this.world = g(1);
    this.others = g(1);
    this.voiceIn = g(VOICE_TRIM);
    this.hud = g(1);
    this.ambience = g(1);
    this.blow = g(1);
    this.dropGain = g(1);
    this.duckGain = g(1);
    this.ownDuck = g(1);
    this.voiceTail = g(VOICE_TAIL);
    this.reverbIn = g(1);
    this.wet = g(0.25);
    this.sendLo = g(0.08);
    this.sendMid = g(0.2);
    this.sendHi = g(0.38);
    this.convolver = ctx.createConvolver();
    this.replayGain = g(1);
    this.replayLP = ctx.createBiquadFilter();
    this.replayLP.type = 'lowpass';
    this.replayLP.frequency.value = 20000;
    this.replayLP.Q.value = 0.5;

    // Limiter: fast, high ratio. (Chrome's compressor applies its own makeup
    // gain of ~+3 dB with these settings — the preview measures through it.)
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -6;
    lim.knee.value = 3;
    lim.ratio.value = 16;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    // Safety clip: linear below 0.7, soft-knees to a hard ceiling of 0.89
    // (-1 dBFS) — catches any transient the limiter's attack lets through.
    const clip = ctx.createWaveShaper();
    clip.curve = safetyCurve();
    clip.oversample = 'none';

    this.medium = ctx.createBiquadFilter();
    this.medium.type = 'lowpass';
    this.medium.frequency.value = ctx.sampleRate / 2; // at Nyquist the filter is an exact pass-through
    this.medium.connect(this.dropGain).connect(this.sfxBus);
    this.world.connect(this.ownDuck).connect(this.medium);
    this.others.connect(this.medium);
    // The voice: dry and up front, plus a short tail that puts it in an arena.
    this.voiceIn.connect(this.announcerBus);
    const hall = ctx.createConvolver();
    hall.buffer = makeImpulse(ctx, 0.9, 0.035, 0.5);
    this.voiceTail.connect(hall).connect(this.announcerBus);
    this.voiceIn.connect(this.voiceTail);
    this.hud.connect(this.sfxBus);
    this.ambience.connect(this.duckGain).connect(this.medium);
    this.sendLo.connect(this.reverbIn);
    this.sendMid.connect(this.reverbIn);
    this.sendHi.connect(this.reverbIn);
    this.reverbIn.connect(this.convolver).connect(this.wet).connect(this.medium);
    this.sfxBus.connect(this.replayGain).connect(this.replayLP).connect(this.mix);
    this.announcerBus.connect(this.mix);
    this.blow.connect(this.mix);
    this.mix.connect(lim).connect(clip).connect(this.out).connect(dest);
  }

  // ── Voice pool ─────────────────────────────────────────────────────────────

  /** Register a fully-built voice; steals the oldest in its category if over cap. */
  add(v: Voice, cat: VoiceCat) {
    const now = this.ctx.currentTime;
    const cap = (this.lowSpec ? CAPS_LOW : CAPS)[cat];
    let n = 0;
    let oldest: Voice | null = null;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const x = this.live[i];
      if (x.end < now) {
        // Finished — swap-remove (order doesn't matter).
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        continue;
      }
      if (x.cat === cat) {
        n++;
        if (!oldest || x.t < oldest.t) oldest = x;
      }
    }
    if (n >= cap && oldest) {
      this.stop(oldest);
      const j = this.live.indexOf(oldest);
      if (j >= 0) {
        this.live[j] = this.live[this.live.length - 1];
        this.live.pop();
      }
    }
    v.cat = cat;
    this.live.push(v);
    if (this.live.length > this.peakVoices) this.peakVoices = this.live.length;
  }

  /** Fade a voice out (~12 ms: steal / cancel) and stop its sources. */
  stop(v: Voice, sec = 0.012) {
    const now = this.ctx.currentTime;
    const p = v.out.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(0, now + sec);
    for (const s of v.srcs) {
      try {
        s.stop(now + sec + 0.003);
      } catch {
        // already stopped
      }
    }
    v.end = Math.min(v.end, now + sec + 0.003);
  }

  get voiceCount(): number {
    const now = this.ctx.currentTime;
    let n = 0;
    for (const v of this.live) if (v.end >= now) n++;
    return n;
  }

  // ── Routing ────────────────────────────────────────────────────────────────

  /** Non-positional world sound (your own gun / body): dry + a reverb send. */
  toWorld(v: Voice, send: GainNode | null) {
    v.out.connect(this.world);
    if (send) v.out.connect(send);
  }

  /** Distance from the listener, or -1 when beyond `max` (cull — build nothing). */
  audible(x: number, y: number, z: number, max: number): number {
    const d = Math.hypot(x - this.lx, y - this.ly, z - this.lz);
    return d <= max ? d : -1; // NaN (a bad position) is culled, never routed

  }

  /**
   * 3D sound at (x,y,z), `dist` metres away: air-absorption low-pass (darker
   * with distance) → HRTF panner (equal-power on low-spec) → others, plus a
   * reverb send that falls off slower than the dry signal, so far sounds read
   * as more reverberant.
   */
  spatial(v: Voice, x: number, y: number, z: number, dist: number, o: SpatialOpts) {
    this.place(v.out, x, y, z, dist, o);
  }

  /** The same for any node (loops); returns the panner so it can move. */
  place(from: AudioNode, x: number, y: number, z: number, dist: number, o: SpatialOpts): PannerNode {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = clamp(19000 * Math.exp(-dist / 24), 1100, 19000);
    lp.Q.value = 0.5;
    const p = ctx.createPanner();
    p.panningModel = this.lowSpec ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = o.ref;
    p.rolloffFactor = o.rolloff;
    p.maxDistance = Math.max(o.max, o.ref + 1);
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else {
      (p as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(x, y, z);
    }
    from.connect(lp).connect(p).connect(this.others);
    if (o.send > 0) {
      const s = ctx.createGain();
      s.gain.value = o.send * clamp(Math.sqrt(o.ref / Math.max(dist, o.ref)), 0.3, 1);
      from.connect(s).connect(this.reverbIn);
    }
    return p;
  }

  // ── Room / ducking ─────────────────────────────────────────────────────────

  /** Swap the reverb for a map's room (regenerates the impulse response once). */
  setRoom(room: RoomProfile) {
    this.room = room;
    const secs = this.lowSpec ? Math.min(room.seconds, 0.7) : room.seconds;
    this.convolver.buffer = makeImpulse(this.ctx, secs, room.predelay, room.damp);
    this.wet.gain.value = room.wet;
  }

  setLowSpec(on: boolean) {
    if (on === this.lowSpec) return;
    this.lowSpec = on;
    // No announcer tail on low-spec: an unconnected convolver costs nothing.
    if (on) this.voiceIn.disconnect(this.voiceTail);
    else this.voiceIn.connect(this.voiceTail);
    if (this.room) this.setRoom(this.room); // shorter IR on low-spec
  }

  /**
   * Replay treatment on/off. On: the SFX bus fades in through a gentle low-pass
   * and a touch more room; off: fades out, then the chain returns to fully
   * transparent. `fade` is the boundary fade in seconds. Cosmetic only.
   */
  setReplay(on: boolean, fade = 0.4) {
    const now = this.ctx.currentTime;
    const gp = this.replayGain.gain;
    const fp = this.replayLP.frequency;
    const wp = this.wet.gain;
    for (const p of [gp, fp, wp]) {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
    }
    const wet = this.room?.wet ?? 0.25;
    if (on) {
      gp.setValueAtTime(0, now);
      gp.linearRampToValueAtTime(1, now + fade);
      fp.setTargetAtTime(6800, now, 0.15);
      wp.setTargetAtTime(wet * 1.35, now, 0.2);
    } else {
      // Ease everything back to the transparent live chain: the replay gain returns to
      // 1 (never to 0 — live SFX must be audible the instant the replay ends).
      const t = Math.max(0.05, fade) / 3;
      gp.setTargetAtTime(1, now, t);
      fp.setTargetAtTime(20000, now, t);
      wp.setTargetAtTime(wet, now, t);
    }
  }

  /** Head under water: the world goes dull. The interface and the announcer stay clear. */
  setUnderwater(on: boolean) {
    const now = this.ctx.currentTime;
    const f = this.medium.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.exponentialRampToValueAtTime(on ? 850 : this.ctx.sampleRate / 2, now + (on ? 0.09 : 0.14));
  }

  setSfx(v: number) {
    this.sfxBus.gain.value = v;
    this.blow.gain.value = v;
  }

  /**
   * You died: the world is gone for half a second, comes back soft, and is whole again
   * after `sec` by itself. `much` 0..1.
   */
  drop(much: number, sec: number) {
    const now = this.ctx.currentTime;
    const p = this.dropGain.gain;
    const to = (part: number) => 1 - part * clamp(much, 0, 1);
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.setTargetAtTime(to(0.93), now, 0.006);
    p.setTargetAtTime(to(0.4), now + 0.45, 0.13);
    p.setTargetAtTime(1, now + sec, 0.06);
  }

  /** …or now: you are back. */
  undrop() {
    const now = this.ctx.currentTime;
    const p = this.dropGain.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(1, now + 0.1);
  }

  /** Make room for an announcer line of `sec` seconds. */
  duck(sec: number) {
    const now = this.ctx.currentTime;
    const dip = (p: AudioParam, to: number, back: number) => {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(to, now, 0.03);
      p.setTargetAtTime(1, now + sec, back);
    };
    dip(this.duckGain.gain, 0.25, 0.35);
    dip(this.ownDuck.gain, 0.62, 0.12); // about −4 dB
  }
}

function safetyCurve(): Float32Array<ArrayBuffer> {
  const n = 4096;
  const c = new Float32Array(n);
  const knee = 0.7;
  const room = 0.19; // knee + room = 0.89 = -1.01 dBFS
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + room * Math.tanh((a - knee) / room);
    c[i] = x < 0 ? -y : y;
  }
  return c;
}

// Stereo impulse response: sparse early reflections (different per ear →
// width) then an exponentially decaying noise tail whose high end dies faster
// than its low end (a one-pole low-pass that closes over the decay).
export function makeImpulse(ctx: AC, seconds: number, predelay: number, damp: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * (predelay + seconds)));
  const buf = ctx.createBuffer(2, len, sr);
  const pre = Math.floor(sr * predelay);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // Early reflections within the first ~45 ms of the tail.
    for (let k = 0; k < 7; k++) {
      const at = pre + Math.floor(sr * (0.004 + rnd() * 0.04));
      if (at < len) d[at] += (rnd() < 0.5 ? -1 : 1) * (0.7 - k * 0.08);
    }
    let y = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.9 * t) / seconds);
      // Low-pass coefficient: bright at the onset, darker as it decays.
      const a = clamp(0.9 - damp * 0.55 - (t / seconds) * (0.35 + damp * 0.3), 0.04, 0.95);
      y += a * (rnd() * 2 - 1 - y);
      d[i] += y * env;
    }
  }
  return buf;
}
