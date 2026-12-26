// Sound files, downloaded once per page and kept compressed, so a new match
// (a new AudioContext) decodes them again without another request.
import { whenQuiet } from '../../downloads';

const files = new Map<string, Promise<ArrayBuffer | null>>();

/** Built without the recorded clips (docs/audio.md): ask the server for none. */
export const NO_CLIPS = import.meta.env?.HAS_SOUNDS === false;

/** The file's bytes, or null when it isn't there. Waits while a match is loading. A failure is retried on the next call. */
export function soundFile(url: string): Promise<ArrayBuffer | null> {
  if (NO_CLIPS) return Promise.resolve(null);
  let f = files.get(url);
  if (!f) {
    f = whenQuiet((signal) => fetch(url, { priority: 'low', signal } as RequestInit).then((r) => (r.ok ? r.arrayBuffer() : null)))
      .catch(() => null);
    files.set(url, f);
    void f.then((x) => { if (!x) files.delete(url); });
  }
  return f;
}

/** Forget files whose address starts with `prefix`, except those starting with `keep`. */
export function forgetSoundFiles(prefix: string, keep: string) {
  for (const url of files.keys()) if (url.startsWith(prefix) && !url.startsWith(keep)) files.delete(url);
}

/** Decode without emptying the kept bytes. */
export async function decodeSound(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  const bytes = await soundFile(url);
  if (!bytes) return null;
  try {
    return await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    return null;
  }
}

/** Run jobs a few at a time. */
export async function inParallel(limit: number, jobs: (() => Promise<unknown>)[]) {
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < jobs.length) await jobs[next++]();
  }));
}
