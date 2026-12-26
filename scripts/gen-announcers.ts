// Make the announcer voice packs with ElevenLabs text-to-speech.
//
//   npx tsx scripts/gen-announcers.ts takes <pack|all> --work <dir> [--takes 3] [--clip <clip>]
//   npx tsx scripts/gen-announcers.ts build <pack|all> --work <dir> [--picks <file.json>] [--out <dir>]
//
// `takes` needs ELEVENLABS_API_KEY in the environment (it is never printed). It
// keeps every raw take in the work folder and skips the ones already there, so a
// stopped run carries on for free. It logs what each call cost to <work>/spend.jsonl.
// `build` is offline (ffmpeg): it picks a take per line, trims, finishes and levels
// it, and writes sounds/voice/<pack>/<clip>_<n>.mp3 plus pack.json, which is
// all the game reads: lengths, and where words end (the only places a line may be
// faded early). --picks overrides the choice: { "<pack>/<clip>_<n>": takeNumber }.
//
// Lines: src/game/announcer-lines.ts. Voices and finishing: scripts/announcer-voices.ts.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ANNOUNCER_PACK_LINES } from '../src/game/announcer-lines';
import { ANNOUNCER_CLIPS } from '../src/game/announcer/clips';
import { ANNOUNCER_PACKS, type AnnouncerPackId } from '../src/game/announcer/packs';
import { PACK_VOICES } from './announcer-voices';
import { SR, bounds, decode, encodeMp3, envelope, filter, loudness } from './audio-tools';

const MODEL = 'eleven_v4';
/** Loudest 400 ms of every finished line. */
const TARGET_LUFS = -14;
const PEAK_DB = -1.5;

const [, , cmd, which, ...rest] = process.argv;
const opt = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const work = opt('work');
const packs = which === 'all' ? ANNOUNCER_PACKS.map((p) => p.id) : ANNOUNCER_PACKS.filter((p) => p.id === which).map((p) => p.id);
if (!work || !packs.length || (cmd !== 'takes' && cmd !== 'build')) {
  console.error('Usage: npx tsx scripts/gen-announcers.ts <takes|build> <pack|all> --work <dir>');
  process.exit(1);
}

type Raw = { text: string; ends: number[] }; // word ends in seconds, last one excluded
const lineList = (pack: AnnouncerPackId) =>
  ANNOUNCER_CLIPS.flatMap((clip) => ANNOUNCER_PACK_LINES[pack][clip].map((text, i) => ({ clip, n: i + 1, text })));

// ── takes ────────────────────────────────────────────────────────────────────
async function takeOne(pack: AnnouncerPackId, clip: string, n: number, text: string, take: number) {
  const base = path.join(work!, 'takes', pack, `${clip}_${n}.t${take}`);
  if (existsSync(`${base}.mp3`) && existsSync(`${base}.json`) && (JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Raw).text === text) return;
  const v = PACK_VOICES[pack];
  const body = JSON.stringify({
    text: v.say(text),
    model_id: MODEL,
    seed: 1000 * take + n * 17 + clip.length,
    voice_settings: { use_speaker_boost: true, ...v.settings },
  });
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v.voiceId}/with-timestamps?output_format=mp3_44100_192`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY!, 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) {
      const retry = [409, 429, 500, 502, 503].includes(res.status) && attempt < 6;
      if (!retry) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
      await new Promise((r) => setTimeout(r, 1000 + attempt * 1500));
      continue;
    }
    appendFileSync(path.join(work!, 'spend.jsonl'), JSON.stringify({ what: `${pack}/${clip}_${n}.t${take}`, cost: Number(res.headers.get('character-cost') ?? 0) }) + '\n');
    const j = (await res.json()) as {
      audio_base64: string;
      alignment: { characters: string[]; character_end_times_seconds: number[] } | null;
    };
    // Word ends from the spoken characters (a [direction] in brackets isn't spoken).
    const ends: number[] = [];
    let inTag = false;
    let last = -1;
    j.alignment?.characters.forEach((c, i) => {
      if (c === '[') inTag = true;
      else if (c === ']') inTag = false;
      else if (!inTag && /[\s-]/.test(c)) {
        if (last >= 0) ends.push(last);
        last = -1;
      } else if (!inTag && /[\p{L}\p{N}]/u.test(c)) last = j.alignment!.character_end_times_seconds[i];
    });
    writeFileSync(`${base}.mp3`, Buffer.from(j.audio_base64, 'base64'));
    writeFileSync(`${base}.json`, JSON.stringify({ text, ends } satisfies Raw));
    return;
  }
}

async function makeTakes() {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('Missing ELEVENLABS_API_KEY.');
  const only = opt('clip');
  const jobs: (() => Promise<void>)[] = [];
  for (const pack of packs) {
    mkdirSync(path.join(work!, 'takes', pack), { recursive: true });
    for (const l of lineList(pack)) {
      if (only && l.clip !== only) continue;
      for (let t = 1; t <= Number(opt('takes') ?? 3); t++) jobs.push(() => takeOne(pack, l.clip, l.n, l.text, t));
    }
  }
  let failed = 0;
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      await job().catch((e) => { failed++; console.error(String(e)); });
    }
  }));
  console.log(`${jobs.length} takes, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

// ── build ────────────────────────────────────────────────────────────────────
function finish(pack: AnnouncerPackId, base: string) {
  const v = PACK_VOICES[pack];
  const raw = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Raw;
  let x = decode(`${base}.mp3`);
  const body = v.body ?? 1;
  const [a, b] = bounds(x);
  const from = Math.max(0, a - 0.008);
  x = x.slice(Math.round(from * SR), Math.min(x.length, Math.round((b + 0.03) * SR)));
  x = filter(x, `${body !== 1 ? `asetrate=${Math.round(SR * body)},aresample=${SR},atempo=${(1 / body).toFixed(4)},` : ''}${v.finish}`);
  // The filters may add a little latency or tail: trim once more, then fade the ends.
  const [a2, b2] = bounds(x);
  const from2 = Math.max(0, a2 - 0.006);
  x = x.slice(Math.round(from2 * SR), Math.min(x.length, Math.round((b2 + 0.03) * SR)));
  const dur = x.length / SR;
  x = filter(x, `volume=${(TARGET_LUFS - loudness(x)).toFixed(2)}dB,alimiter=limit=${10 ** (PEAK_DB / 20)}:attack=1:release=40:level=0,afade=t=in:d=0.003,afade=t=out:st=${(dur - 0.03).toFixed(3)}:d=0.03`);
  // Word edges: near each aligned word end, the quietest 5 ms step.
  const e = envelope(x);
  const edges: number[] = [];
  for (const end of raw.ends) {
    const t = end - from - from2;
    let best = -1;
    for (let i = Math.max(0, Math.round((t - 0.06) / 0.005)); i <= Math.min(e.length - 1, Math.round((t + 0.09) / 0.005)); i++) {
      if (best < 0 || e[i] < e[best]) best = i;
    }
    const at = best * 0.005;
    if (best >= 0 && at > 0.12 && at < dur - 0.12 && at - (edges.at(-1) ?? 0) > 0.08) edges.push(Number(at.toFixed(3)));
  }
  return { x, dur, edges, text: raw.text, starts: bounds(x)[0] };
}

function buildPack(pack: AnnouncerPackId, picks: Record<string, number>) {
  const out = path.resolve(opt('out') ?? 'sounds/voice', pack);
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (/^[a-z-]+_\d+\.mp3$/.test(f)) rmSync(path.join(out, f));
  const clips: Record<string, [number, ...number[]][]> = {};
  const hash = createHash('sha256');
  let bytes = 0;
  for (const { clip, n } of lineList(pack)) {
    const dir = path.join(work!, 'takes', pack);
    const pick = picks[`${pack}/${clip}_${n}`] ?? 1;
    const f = finish(pack, path.join(dir, `${clip}_${n}.t${pick}`));
    const file = path.join(out, `${clip}_${n}.mp3`);
    encodeMp3(f.x, file);
    const mp3 = readFileSync(file);
    hash.update(mp3);
    bytes += mp3.length;
    (clips[clip] ??= []).push([Number(f.dur.toFixed(3)), ...f.edges]);
  }
  // clips: per variant [seconds, ...seconds where a word ends].
  writeFileSync(path.join(out, 'pack.json'), JSON.stringify({ v: hash.digest('hex').slice(0, 10), clips }) + '\n');
  console.log(`${pack}: ${Object.values(clips).flat().length} lines, ${(bytes / 1024).toFixed(0)} KB`);
}

if (cmd === 'takes') await makeTakes();
else {
  const picks = opt('picks') ? (JSON.parse(readFileSync(opt('picks')!, 'utf8')) as Record<string, number>) : {};
  for (const p of packs) buildPack(p, picks);
}
