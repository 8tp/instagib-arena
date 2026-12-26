// Make the recorded-style effects with ElevenLabs sound generation.
//
//   npx tsx scripts/gen-sfx.ts takes --work <dir>    needs ELEVENLABS_API_KEY; keeps raw takes in <dir>
//   npx tsx scripts/gen-sfx.ts build --work <dir> [--only <regex>]    offline (ffmpeg) → sounds/sfx/<name>_<n>.mp3
//
// PROMPTS are what was asked for (each `copies` times: -1a, -1b, …). RECIPES say
// which takes were kept and how they are finished; docs/audio.md says why.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SR, decode, encodeMp3, envelope, filter, loudness } from './audio-tools';

const PROMPTS: Record<string, { sec: number; copies: number; loop?: boolean; text: string[] }> = {
  rail: { sec: 1.2, copies: 2, text: [
    'Futuristic railgun single shot, extremely sharp hard crack transient, supersonic snap, short electric discharge tail, dry, close, punchy',
    'Sci-fi rail cannon fire, one shot, tight electric crack with a deep short thump and a fast descending zap, no reverb',
    'Electromagnetic coil gun single shot, hard metallic snap and lightning crack, quick decay, game weapon sound',
    'One huge lightning whip crack fused with a heavy gunshot, dry, instant attack, half a second',
    'High powered energy sniper rifle shot, crisp bright attack, sub bass kick, brief sizzling ring out'] },
  kill: { sec: 0.8, copies: 3, text: ['Wet explosive gore burst, body gibbing, meaty splat with a punchy low mid impact, short, game sound'] },
  impact: { sec: 0.7, copies: 3, text: ['Energy beam striking a concrete wall, sharp crack, debris crumble and a brief electric sizzle, short'] },
  nearmiss: { sec: 0.6, copies: 3, text: ['Supersonic bullet cracking past the ear, sharp snap and fast whizz by, very close, dry'] },
  case: { sec: 1.6, copies: 3, text: ['Heavy sci-fi loot crate unlocking, latch clunk, hydraulic hiss, lid opening, satisfying'] },
  levelup: { sec: 1.6, copies: 3, text: ['Triumphant short level up fanfare, bright synth brass and bell, rising three notes, polished arcade game sound'] },
  achievement: { sec: 1.4, copies: 3, text: ['Achievement unlocked chime, warm two note bell with a soft low hit, elegant, short'] },
  hillcap: { sec: 1.2, copies: 3, text: ['Control point captured, bold low horn hit and rising synth chord, short game sting'] },
  hillfight: { sec: 1, copies: 3, text: [
    'Contested alert, two tense low electronic pulses, urgent, sci-fi game',
    'Warning buzz, short harsh double pulse, control zone contested'] },
  hilltick: { sec: 0.5, copies: 3, text: ['Single short soft digital scoring tick, muted, dry'] },
  splash: { sec: 0.9, copies: 3, text: [
    'Person jumping into deep water, big splash with a deep plunge, single, close',
    'Body falling into a swimming pool, heavy splash, short'] },
  surface: { sec: 0.9, copies: 3, text: ['Person bursting up out of water, water pouring off, gasp free, splash, short'] },
  swim: { sec: 0.8, copies: 3, text: [
    'Single strong underwater swimming stroke, muffled swoosh with bubbles',
    'One swimming stroke at the surface, soft water swirl'] },
  pump: { sec: 4, copies: 1, loop: true, text: ['Large industrial water pumps running, steady deep mechanical throb with water flowing through pipes, seamless loop'] },
  under: { sec: 4, copies: 1, loop: true, text: ['Underwater ambience inside a deep tank, low muffled rumble and slow bubbles, seamless loop'] },
  alarm: { sec: 2.4, copies: 3, text: ['Flood warning alarm in a metal facility, two low klaxon blasts, distant echo'] },
  potg: { sec: 3, copies: 3, text: [
    'Stadium crowd erupts in a huge cheer with a deep impact at the start, short swell',
    'Epic arena highlight sting, sub drop, big brass hit and a roaring crowd, short'] },
  // Menu, coins and cases: things you could pick up. Wood, brass, leather, cloth. No bells, no chimes, nothing from a casino.
  coin: { sec: 0.5, copies: 4, text: [
    'One heavy old coin dropped onto a small pile of coins, single short clink, dry, close, warm, no reverb',
    'A single brass token landing on a wooden table, one short tap, dry, close'] },
  coinout: { sec: 0.6, copies: 4, text: ['A few coins pushed across a wooden counter, short quiet slide and clink, dry, close'] },
  coinno: { sec: 0.6, copies: 3, text: [
    'Knuckles knocking twice on an empty wooden drawer, soft dull hollow knocks, dry',
    'Empty leather purse dropped on a table, dull and short, dry'] },
  pip: { sec: 0.5, copies: 4, text: ['Wooden peg pushed into a snug hole, single soft pop, dry, close'] },
  pipfull: { sec: 0.7, copies: 4, text: ['Heavy wooden latch dropping into place with a brass clunk, short, dry, satisfying'] },
  xpfill: { sec: 2, copies: 2, loop: true, text: [
    'Small metal ball rolling steadily along a wooden groove, soft, dry, seamless loop',
    'Fast soft winding of a wooden clockwork, gentle even ticking, dry, seamless loop'] },
  levelnew: { sec: 1.5, copies: 4, text: [
    'Three warm rising notes on a wooden marimba ending with a soft low drum, short, acoustic, dry',
    'Small brass band, two proud rising notes with a drum hit, short, warm, acoustic, dry'] },
  cratedrop: { sec: 1, copies: 4, text: ['Heavy wooden crate dropped onto concrete, one solid thud with a wood creak and a tiny bounce, dry'] },
  craterattle: { sec: 0.8, copies: 4, text: ['Something heavy knocking inside a closed wooden crate, short shake, two or three knocks, dry, close'] },
  crateshot: { sec: 1.8, copies: 4, text: ['Wooden crate blasted apart, sharp crack, splintering planks falling and clattering on concrete, dry'] },
  reeltick: { sec: 0.5, copies: 4, text: [
    'Single click of a big wooden ratchet wheel, very short, dry, close',
    'One leather flap hitting a wooden peg, soft short tap, dry, close'] },
  reelland: { sec: 0.8, copies: 4, text: ['Heavy wooden wheel locking into place, solid clunk with a low thump, dry'] },
  hat: { sec: 0.5, copies: 4, text: ['Felt hat pulled onto a head, soft cloth pat, short, close, dry'] },
  gun: { sec: 0.7, copies: 4, text: ['Rifle picked up and shouldered, solid clack of metal and wood, short, no shot, dry'] },
  name: { sec: 0.5, copies: 4, text: ['Small metal name plate snapped onto leather, one short snap, dry, close'] },
  stamp: { sec: 0.6, copies: 4, text: ['Heavy rubber stamp slammed onto paper on a wooden desk, one solid thump, dry, close'] },
  press: { sec: 0.5, copies: 4, text: [
    'Large heavy stone key pressed down, single deep soft thock, very short, dry',
    'Thick wooden block pressed down onto felt, single muted thock, very short, dry'] },
  whoosh: { sec: 0.6, copies: 4, text: [
    'Thick cloth banner swept past once, soft low whoosh, short, dry',
    'Quick breathy air whoosh, a coat swung past the listener, soft, no impact, no bass'] },
  marimba: { sec: 1.2, copies: 4, text: ['One single low note on a wooden marimba, soft mallet, warm, dry, no melody'] },
  drum: { sec: 1.6, copies: 3, text: ['Single deep concert bass drum hit with a soft mallet, warm, dry'] },
  brass: { sec: 2.6, copies: 4, text: ['Orchestral brass section playing one long warm major chord that swells and fades, no drums'] },
  choir: { sec: 2.6, copies: 3, text: ['Low choir humming one long major chord, warm, soft swell, no words'] },
  strange: { sec: 1.8, copies: 4, text: ['Uncanny warm swell of bowed metal and breath played backwards, rising then stopping, no melody'] },
};

/** `at` = starts this late; `hard` = skip a soft lead-in and start on the hit; `fade` = fade in, `ring` = then out by. Seconds. */
type Place = { at?: number; hard?: boolean; fade?: number; ring?: number };
/** One output file: layers of [take, gain dB, ffmpeg filters, place], cut to `sec`. */
type Layer = [take: string, db: number, af?: string, place?: Place];
type Mix = { sec: number; layers: Layer[]; loop?: boolean };
const one = (sec: number, ...takes: string[]): Mix[] => takes.map((t) => ({ sec, layers: [[t, 0]] }));

/** Play a take higher or lower. */
const tune = (semitones: number) => `asetrate=${Math.round(SR * 2 ** (semitones / 12))},aresample=${SR}`;
/** Notes on the one marimba take (middle C), in semitones from it. */
const notes = (db: number, from: number, step: number, ...semis: number[]): Layer[] =>
  semis.map((n, i) => ['marimba-1d', db + (i === semis.length - 1 ? 2 : 0), tune(n - 0.1), { at: from + i * step }]);
const brass = (db: number, at: number, ring: number, semis = 0): Layer =>
  ['brass-1c', db, `${tune(semis)},lowpass=f=2600`, { at, hard: true, fade: 0.05, ring }];
const wood = (db: number, at = 0): Layer => ['reelland-1c', db, undefined, { at, hard: true, ring: 0.3 }];
const drum = (db: number, at = 0): Layer => ['drum-1a', db, 'highpass=f=45', { at }];

const RECIPES: Record<string, Mix[]> = {
  // Only the first 0.24 s: the crack and the shove. The synth adds the zap and the ring.
  rail: [
    { sec: 0.24, layers: [['rail-3a', 0, 'lowpass=f=9000'], ['rail-5a', -2, 'lowpass=f=1500']] },
    { sec: 0.24, layers: [['rail-3b', 0, 'lowpass=f=9000'], ['rail-5a', -2, 'lowpass=f=1500']] },
    { sec: 0.24, layers: [['rail-3a', -1, 'asetrate=42600,aresample=44100,lowpass=f=9000'], ['rail-1a', -3, 'lowpass=f=1500']] },
  ],
  kill: one(0.42, 'kill-1a', 'kill-1b', 'kill-1c').map((m) => ({ ...m, layers: [[m.layers[0][0], 0, 'highpass=f=160,lowpass=f=7000']] })),
  impact: one(0.5, 'impact-1b', 'impact-1c', 'impact-1a'),
  'near-miss': one(0.32, 'nearmiss-1b', 'nearmiss-1a', 'nearmiss-1c'),
  potg: [{ sec: 2.9, layers: [['potg-2b', 0], ['potg-1c', 4, 'highpass=f=180']] }],
  'case-open': one(1.2, 'case-1b'),
  achievement: one(1.0, 'achievement-1a'),
  'hill-capture': one(1.05, 'hillcap-1c'),
  'hill-contested': one(0.9, 'hillfight-2a'),
  'hill-tick': one(0.2, 'hilltick-1c'),
  'water-in': one(0.88, 'splash-1b', 'splash-2a', 'splash-2b'),
  'water-out': one(0.85, 'surface-1a', 'surface-1c'),
  'water-swim': one(0.6, 'swim-2a', 'swim-2b', 'swim-2c'),
  'water-pump': [{ sec: 4, loop: true, layers: [['pump-1a', 0]] }],
  'water-under': [{ sec: 4, loop: true, layers: [['under-1a', 0]] }],
  'water-alarm': one(2.1, 'alarm-1a'),

  // A coin's ring with the hiss taken off, on a wooden table.
  'coin-in': (['a', 'b', 'c', 'd'] as const).map((c, i) => ({
    sec: 0.2, layers: [[`coin-1${c}`, 0, 'highpass=f=1200,lowpass=f=7000', { hard: true }], [`coin-2${'acda'[i]}`, -3, undefined, { hard: true }]] })),
  'coin-out': one(0.36, 'coinout-1b', 'coinout-1a', 'coinout-1d'),
  'coin-no': one(0.36, 'coinno-1a', 'coinno-1c'),
  pip: one(0.12, 'pip-1b', 'pip-1c', 'pip-1d'),
  'pip-full': [{ sec: 0.5, layers: [['pipfull-1a', 0], drum(-6, 0.03), ...notes(-18, 0.07, 0.07, 0, 7)] }],
  'xp-fill': [{ sec: 2, loop: true, layers: [['xpfill-1b', 0]] }],
  'level-up': [{ sec: 1.4, layers: [drum(-5), ...notes(-12, 0, 0.1, -5, 0, 4, 7), drum(-5, 0.2), drum(0, 0.4), brass(-1, 0.37, 1), brass(-5, 0.37, 1, -12)] }],
  'equip-hat': one(0.16, 'hat-1b', 'hat-1c'),
  'equip-gun': [0, -1].map((n) => ({ sec: 0.32, layers: [['gun-1c', 0, tune(n)]] })),
  'equip-name': one(0.14, 'name-1c', 'name-1b'),
  stamp: one(0.24, 'stamp-1a', 'stamp-1b'),
  'slab-press': one(0.12, 'press-2a', 'press-2b', 'press-2c', 'press-2d'),
  // The same block, barely touched.
  'slab-hover': (['a', 'b', 'c', 'd'] as const).map((c) => ({ sec: 0.07, layers: [[`press-2${c}`, 0, `${tune(7)},highpass=f=200,lowpass=f=2500`]] })),
  'menu-whoosh': one(0.34, 'whoosh-2a', 'whoosh-2c', 'whoosh-2d').map((m) => ({ ...m, layers: [[m.layers[0][0], 0, 'highpass=f=180']] })),
  'crate-drop': one(0.55, 'cratedrop-1d', 'cratedrop-1b'),
  'crate-rattle': one(0.42, 'craterattle-1b', 'craterattle-1d', 'craterattle-1a'),
  'crate-shot': [{ sec: 1.3, layers: [['rail-3a', 0, 'lowpass=f=9000', { ring: 0.3 }], ['crateshot-1c', 0, undefined, { at: 0.03 }]] }],
  'reel-tick': (['a', 'b', 'c', 'd'] as const).map((c) => ({
    sec: 0.08, layers: [[`reeltick-1${c}`, 0, 'lowpass=f=6500', { hard: true }], [`press-2${c}`, -5]] })),
  'reel-land': [{ sec: 0.45, layers: [['reelland-1c', 0, undefined, { hard: true }], drum(-7)] }],
  // Common to Unobtainable, then Anomalous. All in C: each tier adds a note, then a drum, brass, voices.
  reveal: [
    { sec: 0.4, layers: [wood(0), ...notes(-13, 0.02, 0, 0)] },
    { sec: 0.55, layers: [wood(0), wood(-2, 0.11), ...notes(-13, 0.02, 0.11, 0, 7)] },
    { sec: 0.8, layers: [wood(-2), drum(-5), wood(-4, 0.2), ...notes(-11, 0.02, 0.1, 0, 4, 7)] },
    { sec: 1.15, layers: [drum(-1), wood(-6), ...notes(-12, 0.02, 0.09, 0, 4, 7), drum(-3, 0.3), brass(-7, 0.27, 0.85)] },
    { sec: 1.7, layers: [drum(0), wood(-5), ...notes(-13, 0.02, 0.09, -5, 0, 4, 7), drum(0, 0.4), brass(-1, 0.36, 1.3), brass(-6, 0.36, 1.3, -12)] },
    { sec: 2.1, layers: [drum(0), wood(-5), drum(-2, 0.17), drum(1, 0.5), brass(0, 0.46, 1.6), brass(-2, 0.46, 1.6, -12)] },
    { sec: 2.7, layers: [drum(-1), wood(-5), drum(-1, 0.16), drum(0, 0.32), drum(2, 0.7), brass(0, 0.66, 2), brass(-1, 0.66, 2, -12), ['choir-1c', -2, tune(5.15), { at: 0.6, hard: true, fade: 0.15, ring: 2.1 }]] },
    // The breath runs backwards into the hit; the notes lean a quarter-tone off and sway.
    { sec: 2, layers: [['strange-1c', 0, 'lowpass=f=5000', { ring: 1.2 }], drum(1, 0.98), wood(-5, 0.98), ...([0, 6.5] as const).map((n, i): Layer => ['marimba-1d', -12, `${tune(n)},vibrato=f=5:d=0.5`, { at: 0.98 + i * 0.14 }]), brass(-4, 1.0, 0.95, -5.5)] },
  ],
};

/** Loudest 400 ms of one-shots; loops are beds and sit lower. */
const LUFS = -16;
const LUFS_LOOP = -26;

const [, , cmd, ...rest] = process.argv;
const work = rest[rest.indexOf('--work') + 1];
if (!rest.includes('--work') || !work || (cmd !== 'takes' && cmd !== 'build')) {
  console.error('Usage: npx tsx scripts/gen-sfx.ts <takes|build> --work <dir>');
  process.exit(1);
}
const only = rest.includes('--only') ? new RegExp(rest[rest.indexOf('--only') + 1]) : null;
const rawDir = path.join(work, 'raw');

async function takes() {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('Missing ELEVENLABS_API_KEY.');
  mkdirSync(rawDir, { recursive: true });
  const jobs = Object.entries(PROMPTS).flatMap(([name, p]) =>
    p.text.flatMap((text, i) => Array.from({ length: p.copies }, (_, c) => ({ p, text, file: path.join(rawDir, `${name}-${i + 1}${'abcdef'[c]}.mp3`) }))),
  ).filter((j) => !existsSync(j.file));
  let failed = 0;
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY!, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: j.text, duration_seconds: j.p.sec, prompt_influence: 0.45, loop: j.p.loop ?? false, model_id: 'eleven_text_to_sound_v3' }),
      });
      if (res.ok) writeFileSync(j.file, Buffer.from(await res.arrayBuffer()));
      else {
        failed++;
        console.error(`${path.basename(j.file)}: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
      }
    }
  }));
  if (failed) console.error(`${failed} failed: run again to fill the gaps`);
}

/** Cut the lead-in so the sound starts at once (first 5 ms step above 6% of its peak, or 35% to skip a soft lead-in). */
function fromOnset(x: Float32Array, hard = false): Float32Array {
  const e = envelope(x);
  const top = e.reduce((m, v) => Math.max(m, v), 0);
  const i = e.findIndex((v) => v > top * (hard ? 0.35 : 0.06));
  return x.slice(Math.max(0, i - 1) * Math.round(SR * 0.005));
}

function build() {
  const out = path.resolve('sounds/sfx');
  mkdirSync(out, { recursive: true });
  if (!only) for (const f of readdirSync(out)) if (f.endsWith('.mp3')) rmSync(path.join(out, f));
  let total = 0;
  for (const [name, mixes] of Object.entries(RECIPES)) {
    if (only && !only.test(name)) continue;
    mixes.forEach((m, k) => {
      const n = Math.round(m.sec * SR);
      let x = new Float32Array(n);
      for (const [take, db, af, { at = 0, hard = false, fade = 0, ring = 0 } = {}] of m.layers) {
        const raw = decode(path.join(rawDir, `${take}.mp3`));
        const layer = m.loop ? raw : fromOnset(af ? filter(raw, af) : raw, hard);
        const top = layer.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9);
        const g = m.layers.length > 1 ? 10 ** (db / 20) / top : 1;
        const start = Math.round(at * SR);
        for (let i = 0; i + start < n && i < layer.length; i++) {
          const t = i / SR;
          const up = fade && t < fade ? t / fade : 1;
          const down = ring ? Math.cos(Math.min(1, t / ring) * (Math.PI / 2)) : 1;
          x[i + start] += layer[i] * g * up * down;
        }
      }
      const level = `volume=${((m.loop ? LUFS_LOOP : LUFS) - loudness(x)).toFixed(2)}dB,alimiter=limit=0.89:attack=0.2:release=30:level=0`;
      // Half of a one-shot is its fade, so the cut is never heard.
      x = new Float32Array(filter(x, m.loop ? level : `${level},afade=t=out:st=${(m.sec * 0.5).toFixed(3)}:d=${(m.sec * 0.5).toFixed(3)}:curve=qsin`));
      const file = path.join(out, `${name}_${k + 1}.mp3`);
      encodeMp3(x, file);
      total++;
    });
  }
  console.log(`${total} files → ${out}`);
}

if (cmd === 'takes') await takes();
else build();
