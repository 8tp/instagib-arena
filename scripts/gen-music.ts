// Make our songs with ElevenLabs Music (music_v2_5).
//
//   npx tsx scripts/gen-music.ts ideas --work <dir> [--only <regex>]   free: what the model would plan from BRIEFS
//   npx tsx scripts/gen-music.ts takes --work <dir> [--only <regex>] [--takes 2]   13.75 credits a second
//   npx tsx scripts/gen-music.ts build --work <dir> [--out <dir>] [--every]   offline (ffmpeg) → sounds/music/<id>.mp3
//
// The first two need ELEVENLABS_API_KEY (never printed). A song is a plan of parts,
// cut on bar lines: the model keeps their lengths to the millisecond and changes what
// each asks for (instruments, drum feel, register), much less so the key. Every part
// says "instrumental" and bans voices, because a plan has no switch for it. A song
// starts on the beat and ends on a hit, so it can follow any other, or itself.
// Raw takes: <dir>/<plan>.t<n>.mp3; FROM says which one became which file.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SONGS, TUNES } from '../src/music/songs';
import { ff, SR } from './audio-tools';

type Part = { text: string; duration_ms: number; positive_styles: string[]; negative_styles: string[]; context_adherence?: 'low' | 'medium' | 'high' };

const NO_VOICE = ['vocals', 'singing', 'lyrics', 'rap', 'spoken word', 'vocal samples', 'vocal chops', 'choir', 'humming', 'shouting', 'crowd'];
const NOT_US = ['dark', 'gloomy', 'aggressive', 'dubstep', 'growl bass', 'trap', 'EDM festival drop', 'supersaw lead', 'lo-fi hiss', 'heavy metal', 'orchestral', 'cinematic'];
const NO_GAPS = ['silence', 'fade in', 'fade out', 'ambient intro', 'drums stopping'];

/** `song(bpm, sound, parts)`: the first part carries the whole sound, the rest only what changes. */
function song(bpm: number, sound: string[], parts: [name: string, bars: number, styles: string[], more?: { no?: string[]; loose?: boolean }][]): Part[] {
  return parts.map(([name, bars, styles, { no = [], loose } = {}], i) => ({
    text: `[${name}]\n{instrumental}`,
    duration_ms: Math.round((bars * 4 * 60_000) / bpm),
    positive_styles: [...(i ? styles : [...sound, ...styles]), `${bpm} BPM`, 'instrumental'],
    negative_styles: [...NO_VOICE, ...(i ? [] : NOT_US), ...NO_GAPS, ...no],
    ...(loose ? { context_adherence: 'medium' as const } : {}),
  }));
}

const END = ['the main groove for the last time', 'the last bar is one tight unison stab from the whole band, exactly on the beat, that rings out briefly', 'a clean ending'];

const PLANS: Record<string, Part[]> = {
  // Home. Two people talk over it, it never hurries them.
  'wind-up': song(100, [
    'laid-back instrumental breakbeat funk', 'late 1990s trip-hop and funk production', 'warm, sunny, golden hour, a little cheeky', 'dusty live drum break with ghost notes', 'round fingered bass guitar', 'warm Wurlitzer electric piano chords', 'F major', 'small wind-up toy clicks as percussion', 'warm analog tape mix, soft highs, polished',
  ], [
    ['Intro', 4, ['drum break and bass from the first beat', 'a toy music-box winds up over the first bar']],
    ['Theme A', 8, ['warm Wurlitzer plays a simple catchy whistleable melody', 'muted wah guitar answers', 'relaxed groove']],
    ['Theme B', 8, ['a clavinet joins with a bouncing riff', 'the bass gets busier', 'two soft trumpets with mutes play short cheeky answers']],
    ['Breather', 6, ['lighter: rimshot, shaker and bass only', 'dreamy vibraphone chords', 'a lazy slide guitar line'], { no: ['full band'], loose: true }],
    ['Theme A again', 8, ['the melody returns on a Hammond organ', 'handclaps on two and four', 'full warm groove']],
    ['Solo', 6, ['playful Moog synthesizer solo, round and soft, like a small robot whistling', 'drums and bass keep the groove']],
    ['Last round', 8, END],
  ]),
  'big-yellow': song(130, [
    'instrumental big beat', '1997 big beat production', 'sunny, bold, cheeky, party mood', 'huge crunchy breakbeat with tambourine', 'dirty overdriven bass guitar riff', 'fat brass section stabs', 'E minor pentatonic riff over a major-key groove', 'funky wah guitar', 'loud punchy vintage-sampler mix, warm not harsh',
  ], [
    ['Intro', 4, ['the breakbeat and the dirty bass riff start on the first beat', 'one brass stab every other bar']],
    ['Riff', 12, ['full groove', 'call and response between brass stabs and wah guitar', 'cowbell']],
    ['Organ Break', 8, ['the bass drops to long notes', 'greasy Hammond organ riff takes over', 'congas and the breakbeat keep driving']],
    ['Riff 2', 12, ['the dirty bass riff is back, an octave jump in every second bar', 'full brass section plays a fanfare-like hook', 'turntable scratches as percussion']],
    ['Strip Down', 6, ['only bass drum, handclaps and bass guitar', 'a tiny toy keyboard plays the hook', 'cheeky and small'], { no: ['full band', 'loud'], loose: true }],
    ['Build', 2, ['snare roll and rising brass']],
    ['Big Finish', 20, ['everything together: breakbeat, dirty bass, brass hook, wah guitar and organ', 'the happiest and biggest part', ...END]],
  ]),
  'double-jump': song(172, [
    'instrumental liquid drum and bass', 'late 1990s jazzy drum and bass production', 'sunny, warm, weightless, playful', 'crisp fast rolling two-step breakbeat', 'deep round sub bass', 'bright Rhodes electric piano melody', 'D major with jazzy seventh chords', 'light percussion', 'clean, warm, polished mix',
  ], [
    ['Intro', 8, ['the rolling breakbeat starts on the first beat', 'filtered Rhodes chords open up', 'sub bass enters in bar five']],
    ['Theme', 16, ['the Rhodes plays a sunny, hopping, catchy melody', 'rolling sub bass', 'soft string pad behind']],
    ['Answer', 16, ['a flute takes a new higher melody', 'the Rhodes comps short chords', 'busier drums with ghost snares and rides']],
    ['Half-Time', 8, ['half-time drum feel at the same tempo, drums keep playing', 'warm fretless bass melody', 'glittering Rhodes arpeggios'], { loose: true }],
    ['Lift', 8, ['the breakbeat returns, snare fills get busier', 'chords climb', 'rising and excited']],
    ['Theme 2', 16, ['the sunny Rhodes melody returns with the flute in harmony', 'the bass jumps in octaves', 'the happiest part']],
    ['Last Theme', 16, END],
  ]),
  'near-miss': song(160, [
    'instrumental surf rock over breakbeats', '1960s surf guitar meets 1990s breakbeat production', 'sunny, fast, cheeky, beach chase', 'twangy electric guitar with spring reverb and tremolo picking', 'driving chopped breakbeat and surf tom rolls', 'galloping picked bass guitar', 'E major with a cheeky minor turn', 'handclaps', 'bright vintage mix, punchy, not harsh',
  ], [
    ['Intro', 4, ['a surf guitar glissando drops into the full beat on the first bar', 'tom roll']],
    ['Riff A', 12, ['fast tremolo-picked surf guitar main riff, catchy', 'galloping bass', 'breakbeat with tambourine']],
    ['Riff B', 12, ['a combo organ plays the answer melody', 'baritone guitar twang underneath', 'stop-and-go accents that never lose the beat']],
    ['Drum Break', 8, ['breakbeat and surf toms battle', 'bass holds a one-note groove', 'short reverb guitar hits'], { loose: true }],
    ['Riff A 2', 12, ['the main surf riff returns, two guitars in harmony', 'handclaps on the off-beat']],
    ['Slow Wave', 8, ['the guitar plays long whammy-bar chords over the same fast beat', 'a warm trumpet melody, sunset mood', 'drums keep driving, lighter'], { loose: true }],
    ['Chase', 24, ['fastest and busiest part: tremolo guitar, organ, tom rolls and breakbeat together', ...END]],
  ]),
  'loose-bolts': song(126, [
    'instrumental funky house', 'late 1990s filtered disco house production', 'warm, sunny, cheeky, dancing toy robots', 'four-on-the-floor kick with crisp hi-hats and claps', 'slap bass guitar riff', 'funky clavinet', 'A minor to C major disco chords', 'sidechained warm string stabs', 'tight, warm, polished club mix',
  ], [
    ['Intro', 4, ['kick, hats and the slap bass riff from the first beat', 'small metal clinks as percussion, like loose bolts']],
    ['Groove', 12, ['the clavinet riff locks with the slap bass', 'short chopped guitar chords', 'bouncing and tight']],
    ['Strings', 8, ['sweeping disco strings play a happy melody', 'open hi-hats', 'the bass walks']],
    ['Robot Break', 8, ['a soft talk-box-like synthesizer lead without words, playful, like a toy robot dancing', 'congas, kick and bass keep going', 'filtered chords'], { no: ['vocoder voice', 'talk box words'], loose: true }],
    ['Groove 2', 12, ['clavinet and slap bass trade solos', 'claps and tambourine', 'brass section stabs']],
    ['Filter Up', 4, ['the whole groove goes through a filter that slowly opens', 'rising snare']],
    ['Disco', 16, ['strings, brass, clavinet and slap bass all together', 'the brightest and happiest part', ...END]],
  ]),
  respawn: song(165, [
    'instrumental jazzy jungle', 'mid 1990s jungle production', 'warm, quick, clever, cheeky', 'chopped fast breakbeats with rolling snares', 'woody upright double bass riff', 'cool vibraphone melody', 'G minor jazz chords with a bright turn to B flat major', 'brushed cymbals', 'warm vinyl-era mix, clean and punchy',
  ], [
    ['Intro', 4, ['the upright bass riff alone with ride cymbal for one bar, then the chopped breakbeat drops in']],
    ['Head', 16, ['the vibraphone plays a catchy bouncing melody', 'upright bass walks', 'chopped breakbeats']],
    ['Brass Answer', 12, ['a muted trumpet answers the vibraphone', 'the breaks are re-cut with quick fills', 'short piano chords']],
    ['Bass Solo', 8, ['upright bass solo over light brushed breakbeats', 'finger snaps'], { no: ['full band', 'loud'], loose: true }],
    ['Head 2', 16, ['the vibraphone melody returns, faster rolls in the drums', 'warm organ chords behind', 'more energy']],
    ['Vibes Solo', 12, ['fast playful vibraphone solo', 'busy chopped breaks', 'the bass jumps in octaves']],
    ['Last Head', 16, END],
  ]),
};

// The end of a match: a burst on the first beat, one hook, a turn, and a last hit that
// rings for less than a second. Two parts, because the model keeps to a part's length:
// that is where the hit lands.
function tune(bpm: number, bars: number, sound: string[], hit: string): Part[] {
  const ban = [...NO_VOICE, ...NO_GAPS, 'dark', 'sad', 'aggressive', 'slow build up', 'long intro', 'cinematic', 'sound effects', 'applause'];
  const ms = (n: number) => Math.round((n * 4 * 60_000) / bpm);
  return [
    { text: '[Fanfare]\n{instrumental}', duration_ms: Math.max(3000, ms(bars)), positive_styles: [...sound, `${bpm} BPM`, 'instrumental', 'clean punchy polished mix'], negative_styles: ban },
    { text: '[Final Hit]\n{instrumental}', duration_ms: Math.max(3000, ms(2)), positive_styles: [hit, 'the hit rings for less than a second, then nothing', `${bpm} BPM`, 'instrumental'], negative_styles: [...NO_VOICE, 'fade out', 'new melody', 'drums going on', 'long tail'] },
  ];
}

const TUNE_PLANS: Record<string, Part[]> = {
  'win-brass': tune(132, 3, ['instrumental big beat victory jingle', 'fat brass section, crunchy drums and a cymbal crash land together on the very first beat', 'a bold cheeky brass hook, call and response with a dirty bass guitar', 'crunchy breakbeat with tambourine', 'a rising brass run in the last bar', 'B flat major', 'proud, sunny, flashy, like a goal celebration'], 'one last big brass section stab with crash and kick, exactly on the first beat'),
  'win-slap': tune(120, 3, ['instrumental funk victory jingle', 'slap bass, clavinet, claps and a horn stab land together on the very first beat', 'a strutting slap bass hook with popped octaves', 'tight funky drums and handclaps', 'clavinet answers', 'a quick climbing bass run in the last bar', 'E flat major', 'swaggering, proud, grinning'], 'one last tight funk stab: slap bass pop, clavinet, horns and clap together on the first beat'),
  'win-surf': tune(160, 4, ['instrumental surf rock victory jingle', 'a big twangy surf guitar chord with crash and tom hit lands on the very first beat', 'a bright tremolo-picked surf guitar hook', 'driving breakbeat with surf toms', 'galloping bass guitar', 'handclaps', 'a climbing guitar run and tom roll in the last bar', 'E major', 'sunny, fast, triumphant'], 'one last big ringing surf guitar chord with crash and tom hit on the first beat'),
  'win-vibes': tune(165, 4, ['instrumental jazzy jungle victory jingle', 'a bright vibraphone chord, upright bass and crash land together on the very first beat', 'a joyful bouncing vibraphone hook', 'chopped fast breakbeat', 'walking upright bass', 'muted trumpet doubles the hook', 'a glittering vibraphone run upward in the last bar', 'B flat major', 'clever, proud, sparkling'], 'one last bright vibraphone and brass chord with crash and bass on the first beat'),
  'lose-stumble': tune(112, 2, ['short cheeky instrumental funk ending', 'a muted trumpet and pizzicato bass land together on the very first beat', 'a playful tune that trips down a few steps, wobbles, and catches itself', 'round bass guitar', 'light brushed drums with a tiny drum fill like a stumble', 'warm electric piano', 'F major', 'friendly, warm, funny in a kind way', 'like a small toy robot tripping and getting up again'], 'one last soft warm chord with a small bright bell on top, exactly on the first beat, friendly and hopeful'),
  'lose-shrug': tune(104, 2, ['short laid-back instrumental soul ending', 'warm Wurlitzer chord and rimshot on the very first beat', 'an easygoing two-phrase whistleable melody on a clavinet that ends like a shrug', 'round fingered bass', 'finger snaps', 'relaxed drum groove', 'D flat major', 'easygoing, smiling, no big deal'], 'one last short warm electric piano chord with a finger snap on the first beat, relaxed'),
  'lose-next': tune(126, 3, ['short upbeat instrumental funk ending', 'a slap bass note, warm organ chord and clap on the very first beat', 'an encouraging little hook that starts low and climbs, like getting back on your feet', 'handclaps', 'light four on the floor drums', 'clavinet and Hammond organ', 'G major', 'encouraging, warm, ready to go again'], 'one last bright open organ and guitar chord with a clap on the first beat, hopeful, as if more is to come'),
};

/** The same songs told in order, for the free plan check. */
const BRIEFS: Record<string, string> = Object.fromEntries(Object.entries(PLANS).map(([id, parts]) => [id,
  `${parts[0].positive_styles.slice(0, 9).join(', ')}. Instrumental. Arrangement: ${parts.map((p) => `${p.text.slice(1, p.text.indexOf(']'))}: ${p.positive_styles.filter((s) => !/BPM|instrumental$/.test(s)).slice(p === parts[0] ? 9 : 0).join(', ')}`).join('. Then ')}. The drums never stop for more than a bar.`]));

const [, , cmd, ...rest] = process.argv;
const opt = (name: string) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : undefined);
const work = opt('work');
/** Which take of which plan became which file. Both takes of a song are in the game, of a tune the one that ends best. */
const FROM: Record<string, string> = {
  'wind-up': 'wind-up.t2', 'spare-key': 'wind-up.t1',
  'big-yellow': 'big-yellow.t2', 'play-button': 'big-yellow.t1',
  'double-jump': 'double-jump.t2', 'wall-jump': 'double-jump.t1',
  'near-miss': 'near-miss.t2', 'close-call': 'near-miss.t1',
  'loose-bolts': 'loose-bolts.t1', 'spare-parts': 'loose-bolts.t2',
  respawn: 'respawn.t2', overtime: 'respawn.t1',
  'win-brass': 'win-brass.t1', 'win-slap': 'win-slap.t2', 'win-surf': 'win-surf.t1', 'win-vibes': 'win-vibes.t1',
  'lose-stumble': 'lose-stumble.t2', 'lose-shrug': 'lose-shrug.t2', 'lose-next': 'lose-next.t1',
};
const ALL = { ...PLANS, ...TUNE_PLANS };
const ids = Object.keys(ALL).filter((id) => !opt('only') || new RegExp(opt('only')!).test(id));
if (!work || !['ideas', 'takes', 'build', 'lengths'].includes(cmd)) {
  console.error('Usage: npx tsx scripts/gen-music.ts <ideas|takes|build> --work <dir>');
  process.exit(1);
}
mkdirSync(work, { recursive: true });
const seconds = (id: string) => ALL[id].reduce((ms, p) => ms + p.duration_ms, 0) / 1000;

async function ask(url: string, body: unknown): Promise<Response> {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('Missing ELEVENLABS_API_KEY.');
  for (let again = 0; ; again++) {
    const res = await fetch(`https://api.elevenlabs.io${url}`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status !== 429 || again > 5) return res;
    await new Promise((r) => setTimeout(r, 4000 * (again + 1)));
  }
}

async function ideas() {
  await Promise.all(ids.filter((id) => BRIEFS[id]).map(async (id) => {
    const res = await ask('/v1/music/plan', { prompt: BRIEFS[id], music_length_ms: Math.round(seconds(id) * 1000), model_id: 'music_v2_5' });
    writeFileSync(path.join(work!, `${id}.idea.json`), JSON.stringify(await res.json(), null, 1));
    console.log(id, res.status);
  }));
}

async function takes() {
  const jobs = Array.from({ length: Number(opt('takes') ?? 2) }, (_, k) => ids.map((id) => ({ id, n: k + 1 }))).flat()
    .filter((j) => !existsSync(path.join(work!, `${j.id}.t${j.n}.mp3`)));
  console.log(`${jobs.length} takes, about ${Math.round(jobs.reduce((s, j) => s + seconds(j.id) * 13.75, 0))} credits`);
  await Promise.all([1, 2].map(async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const res = await ask('/v1/music?output_format=mp3_48000_192', { composition_plan: { chunks: ALL[j.id] }, model_id: 'music_v2_5', seed: 7000 + j.n * 131 });
      if (res.ok) writeFileSync(path.join(work!, `${j.id}.t${j.n}.mp3`), Buffer.from(await res.arrayBuffer()));
      console.log(j.id, `take ${j.n}`, res.ok ? 'ok' : `HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
    }
  }));
}

// ── Raw take → the file that is served ───────────────────────────────────────
const LUFS = -16; // every song, over its whole length
const KBPS = '112k'; // 1.7 MB for two minutes
const STEREO = ['-f', 'f32le', '-ar', String(SR), '-ac', '2'];

/** A few echoes and all-pass filters: the room the last hit rings out in. */
function ring(x: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  for (const ch of [0, 1]) {
    for (const [ms, g] of [[29.7, 0.78], [37.1, 0.75], [41.1, 0.73], [43.7, 0.71]]) {
      const d = 2 * Math.round(((ms + ch * 0.7) * SR) / 1000);
      const y = new Float32Array(x.length);
      for (let i = ch; i < x.length; i += 2) {
        y[i] = x[i] + (i >= d ? g * (0.7 * y[i - d] + 0.3 * (i >= d + 2 ? y[i - d - 2] : 0)) : 0);
        out[i] += y[i] / 4;
      }
    }
    for (const ms of [5, 1.7]) {
      const d = 2 * Math.round((ms * SR) / 1000);
      const was = out.slice();
      for (let i = ch; i < x.length; i += 2) out[i] = -0.7 * was[i] + (i >= d ? was[i - d] + 0.7 * out[i - d] : 0);
    }
  }
  return out;
}

/** One bar, in samples (left and right are two). */
const barOf = (id: string) => 2 * Math.round((SR * 240) / Number(ALL[id][0].positive_styles.find((s) => / BPM$/.test(s))!.split(' ')[0]));
/** Where it stops being louder than its middle level divided by `by`. */
function lastLoud(x: Float32Array, by: number): number {
  const step = 2 * Math.round(SR * 0.05);
  const level: number[] = [];
  for (let i = 0; i + step <= x.length; i += step) level.push(Math.sqrt(x.subarray(i, i + step).reduce((a, v) => a + v * v, 0) / step));
  const least = [...level].sort((a, b) => a - b)[level.length >> 1] / by;
  return (level.findLastIndex((l) => l > least) + 1) * step;
}
/** The beat at `from` once more at `at`, ringing out. */
function addHit(out: Float32Array, at: number, x: Float32Array, from: number, beat: number) {
  const hit = new Float32Array(out.length - at);
  for (let i = 0; i < Math.min(beat, hit.length); i++) hit[i] = x[from + i] * Math.min(1, (beat - i) / 2000) * Math.exp(-(i >> 1) / (0.3 * SR));
  const room = ring(hit);
  for (let i = 0; i < hit.length; i++) out[at + i] = 0.9 * hit[i] + 0.5 * room[i];
}
function fadeOut(x: Float32Array, seconds: number) {
  const n = Math.min(x.length, 2 * Math.round(seconds * SR));
  for (let i = 0; i < n; i++) x[x.length - n + i] *= (1 - i / n) ** 2;
}

/** A tune begins with its burst; its last hit rings for a second. One that runs on gets the burst again as its last hit. */
function finishTune(x: Float32Array, id: string): Float32Array {
  const top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const start = Math.max(0, (x.findIndex((v) => Math.abs(v) > top * 0.1) & ~1) - 2 * Math.round(0.004 * SR));
  const y = x.subarray(start);
  const last = lastLoud(y, 6);
  const stops = last < y.length - 0.35 * 2 * SR;
  const body = stops ? last : Math.floor((8 * 2 * SR) / barOf(id)) * barOf(id);
  const out = new Float32Array(body + 2 * Math.round((stops ? 0.5 : 1.2) * SR));
  out.set(y.subarray(0, Math.min(out.length, stops ? out.length : body)));
  if (!stops) addHit(out, body, y, 0, barOf(id) / 4);
  fadeOut(out, stops ? 0.5 : 0.3);
  console.log(id, stops ? 'stops by itself' : 'gets its burst as an ending', `${(out.length / 2 / SR).toFixed(2)} s`);
  return out;
}

/**
 * Whole bars, with an end: a take that stops by itself is cut a bar or so after its
 * last hit; one that runs on to the last bar line gets the hit its last part began
 * with, ringing out. So a song can follow any other, or itself, on the beat.
 */
function finish(x: Float32Array, id: string): Float32Array {
  const bar = barOf(id);
  const last = lastLoud(x, 4);
  const stops = last < x.length - 0.4 * 2 * SR;
  const body = stops ? last : 2 * Math.round(seconds(id) * SR);
  const bars = stops ? Math.ceil((body + 0.9 * 2 * SR) / bar) : Math.round(body / bar) + Math.ceil((1.5 * 2 * SR) / bar);
  const out = new Float32Array(bars * bar);
  out.set(x.subarray(0, Math.min(x.length, stops ? out.length : body)));
  if (!stops) addHit(out, body, x, body - 2 * Math.round((PLANS[id].at(-1)!.duration_ms * SR) / 1000), bar / 4);
  fadeOut(out, 0.6);
  console.log(id, stops ? `stops at ${(body / 2 / SR).toFixed(1)} s` : 'gets an ending', `→ ${(out.length / 2 / SR).toFixed(1)} s, ${bars} bars`);
  return out;
}

/** `--every`: every raw take under its own name, to listen to. */
function build() {
  const dir = opt('out') ?? 'sounds/music';
  mkdirSync(dir, { recursive: true });
  const jobs = rest.includes('--every') ? ids.flatMap((id) => [1, 2].map((n) => [`${id}.t${n}`, `${id}.t${n}`]))
    : [...SONGS, ...TUNES].map((s) => [s.id, FROM[s.id]]).filter(([id]) => !opt('only') || new RegExp(opt('only')!).test(id));
  for (const [name, take] of jobs) {
    const id = take.split('.')[0];
    const raw = ff(['-i', path.join(work!, `${take}.mp3`), ...STEREO, '-']);
    const all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~7)));
    const x = TUNE_PLANS[id] ? finishTune(all, id) : finish(all, id);
    const input = Buffer.from(x.buffer, x.byteOffset, x.byteLength);
    const said = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...STEREO, '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], { input, maxBuffer: 1 << 26 }).stderr.toString();
    const lufs = Number(said.slice(said.lastIndexOf('Integrated')).match(/I:\s*(-?[\d.]+)/)![1]);
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...STEREO, '-i', '-', '-af', `volume=${(LUFS - lufs).toFixed(2)}dB,alimiter=limit=0.84:level=false`, '-c:a', 'libmp3lame', '-b:a', KBPS, '-map_metadata', '-1', '-id3v2_version', '0', path.join(dir, `${name}.mp3`)], { input });
  }
}

if (cmd === 'lengths') for (const id of ids) console.log(id, seconds(id), ALL[id].length, 'parts');
else if (cmd === 'ideas') await ideas();
else if (cmd === 'takes') await takes();
else build();
