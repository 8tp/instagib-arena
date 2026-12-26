// Small ffmpeg helpers shared by the sound scripts. Mono 32-bit float in and out.
import { spawnSync } from 'node:child_process';

export const SR = 44100;

export function ff(args: string[], input?: Float32Array): Buffer {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'error', ...args], {
    input: input ? Buffer.from(input.buffer, input.byteOffset, input.byteLength) : undefined,
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr.toString().slice(0, 300)}`);
  return r.stdout;
}
export const F32 = ['-f', 'f32le', '-ar', String(SR), '-ac', '1'];
const toF32 = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
export const filter = (x: Float32Array, af: string) => toF32(ff([...F32, '-i', '-', '-af', af, ...F32, '-'], x));

/** RMS in 5 ms steps. */
export function envelope(x: Float32Array): Float32Array {
  const w = Math.round(SR * 0.005);
  const e = new Float32Array(Math.ceil(x.length / w));
  for (let i = 0; i < e.length; i++) {
    let s = 0;
    const end = Math.min(x.length, (i + 1) * w);
    for (let k = i * w; k < end; k++) s += x[k] * x[k];
    e[i] = Math.sqrt(s / Math.max(1, end - i * w));
  }
  return e;
}
/** First and last sound, in seconds. */
export function bounds(x: Float32Array): [number, number] {
  const e = envelope(x);
  const top = e.reduce((m, v) => Math.max(m, v), 0);
  let a = 0;
  let b = e.length - 1;
  while (a < b && e[a] < top * 0.035) a++;
  while (b > a && e[b] < top * 0.02) b--;
  return [a * 0.005, (b + 1) * 0.005];
}
/** Loudest 400 ms, K-weighted (LUFS). */
export function loudness(x: Float32Array): number {
  const padded = new Float32Array(x.length + SR);
  padded.set(x, SR / 2);
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...F32, '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], {
    input: Buffer.from(padded.buffer), maxBuffer: 1 << 26,
  });
  const m = [...r.stderr.toString().matchAll(/M:\s*(-?[\d.]+)/g)].map((q) => Number(q[1]));
  return Math.max(...m);
}

export const decode = (file: string) => toF32(ff(['-i', file, ...F32, '-']));

/** 64 kbit/s mono with no metadata: small, and every browser decodes it. */
export function encodeMp3(x: Float32Array, file: string) {
  ff(['-y', ...F32, '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-id3v2_version', '0', file], x);
}
