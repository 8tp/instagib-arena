// What the music plays on: two <audio> elements, which stream, on the menu's audio
// context, which no match closes. deck → its own fade → filters → level → out. The
// tunes go there by themselves: they are as loud as the effects are.
import { menuContext } from '../game/audio';
import { decodeSound } from '../game/sfx/files';
import type { Deck, Desk, Room } from './player';
import type { TuneDesk } from './tunes';

const OPEN_HZ = 20_000;
const FAR_HZ = 650;
// In a match the music makes room where footsteps are, always and for everybody.
const STEPS_HZ = 300;
const STEPS_DB = -18;
const POINTS = 32; // of a fade

function makeDeck(ctx: AudioContext, out: AudioNode): Deck & { unlock(): void } {
  const el = new Audio();
  el.preload = 'auto';
  const g = ctx.createGain();
  g.gain.value = 0;
  ctx.createMediaElementSource(el).connect(g).connect(out);
  // Where the fade is, 0 to 1: the sine of it is what you hear. Two songs changing over
  // are then as loud together as each is alone. (Not every browser says what a gain is.)
  let from = 0, to = 0, t0 = 0, dur = 0;
  const where = (t: number) => (t >= t0 + dur ? to : from + ((to - from) * (t - t0)) / dur);
  const deck: ReturnType<typeof makeDeck> = {
    on: { time() {}, end() {}, fail() {} },
    // Safari plays an element by itself only after it was touched in a press.
    unlock() { if (!el.src) el.load(); },
    load(url, at) {
      g.gain.cancelScheduledValues(0);
      g.gain.value = 0;
      from = to = dur = 0;
      el.src = at > 0 ? `${url}#t=${at.toFixed(2)}` : url;
    },
    play: () => el.play(),
    pause: () => el.pause(),
    drop() {
      el.pause();
      if (!el.src) return;
      el.removeAttribute('src');
      el.load();
    },
    fade(goal, seconds) {
      const t = ctx.currentTime;
      from = where(t);
      to = goal;
      t0 = t;
      dur = Math.max(0.01, seconds);
      // In small steps, not as one curve: Firefox won't take a running curve back.
      const heard = (k: number) => Math.sin((from + ((to - from) * k) / POINTS) * (Math.PI / 2));
      g.gain.cancelScheduledValues(0);
      g.gain.setValueAtTime(heard(0), t);
      for (let k = 1; k <= POINTS; k++) g.gain.linearRampToValueAtTime(heard(k), t + (dur * k) / POINTS);
    },
    get at() { return el.currentTime; },
    get long() { return el.duration > 0 ? el.duration : Infinity; },
  };
  el.addEventListener('timeupdate', () => deck.on.time());
  el.addEventListener('ended', () => deck.on.end());
  el.addEventListener('error', () => el.src && deck.on.fail());
  return deck;
}

export function makeDesk(woke: () => void): Desk {
  let made: { ctx: AudioContext; decks: [ReturnType<typeof makeDeck>, ReturnType<typeof makeDeck>]; level: GainNode; filter: BiquadFilterNode; steps: BiquadFilterNode } | null = null;
  let level = 0;
  let room: Room = 'menu';
  const make = () => {
    const ctx = menuContext();
    if (!ctx || made) return made;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = OPEN_HZ;
    const gain = ctx.createGain();
    gain.gain.value = level;
    const steps = ctx.createBiquadFilter();
    steps.type = 'peaking';
    steps.frequency.value = STEPS_HZ;
    steps.Q.value = 0.35;
    steps.gain.value = 0;
    filter.connect(steps).connect(gain).connect(ctx.destination);
    made = { ctx, filter, steps, level: gain, decks: [makeDeck(ctx, filter), makeDeck(ctx, filter)] };
    ctx.addEventListener('statechange', woke);
    return made;
  };
  return {
    get decks() { return make()!.decks; },
    press() { make()?.decks.forEach((d) => d.unlock()); },
    awake: () => make()?.ctx.state === 'running',
    level(v) {
      if (v === level || !made) return;
      // Down at once, for a word; back up without anybody noticing.
      made.level.gain.setTargetAtTime(v, made.ctx.currentTime, v < level ? 0.06 : 0.35);
      level = v;
    },
    room(place) {
      if (!made || place === room) return;
      room = place;
      made.filter.frequency.setTargetAtTime(place === 'after' ? FAR_HZ : OPEN_HZ, made.ctx.currentTime, 0.25);
      made.steps.gain.setTargetAtTime(place === 'match' ? STEPS_DB : 0, made.ctx.currentTime, 0.25);
    },
  };
}

export const tuneDesk: TuneDesk = {
  get: (url) => {
    const ctx = menuContext();
    return ctx ? decodeSound(ctx, url) : Promise.resolve(null);
  },
  start(buffer, at, over) {
    const ctx = menuContext()!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const loud = ctx.createGain();
    const end = ctx.createGain();
    src.connect(loud).connect(end).connect(ctx.destination);
    src.onended = over;
    src.start(0, at);
    let level = -1;
    return {
      level(v) {
        if (level < 0) loud.gain.value = v;
        else if (v !== level) loud.gain.setTargetAtTime(v, ctx.currentTime, v < level ? 0.06 : 0.35);
        level = v;
      },
      stop(seconds) {
        end.gain.setTargetAtTime(0, ctx.currentTime, seconds / 4);
        src.stop(ctx.currentTime + seconds);
      },
    };
  },
};
