// Fetches the lightmap a production build baked for one map (see
// scripts/baked-maps.ts), so starting a match doesn't ray-cast it on the
// player's machine. Without a file (dev server, failed or slow download) the
// map bakes itself as before; the result looks the same.

import BAKED from 'virtual:baked-maps';
import { comesFirst, whenQuiet } from '../../downloads';
import { groundwork, hasLightmap, mapById, setPrebakedLightmap } from '../map';
import { inTurns } from '../warm';
import { unpackLightmap } from './lightmap-file';

const GIVE_UP_MS = 6000;
const jobs = new Map<string, Promise<void>>();
const settled = new Set<string>();

// True when building the map now would not wait for, or duplicate, a download.
export function lightmapReady(id: string): boolean {
  return !BAKED.lightmaps[id] || settled.has(id) || hasLightmap(id);
}

// For a match: other downloads wait for it. Never rejects. Asking twice shares one download.
export function loadLightmap(id: string): Promise<void> {
  const url = BAKED.lightmaps[id];
  if (!url || lightmapReady(id)) return Promise.resolve();
  let job = jobs.get(id);
  if (!job) {
    job = comesFirst(fetchLightmap(id, url))
      .catch(() => {})
      .then(() => {
        settled.add(id);
        jobs.delete(id);
      });
    jobs.set(id, job);
  }
  return job;
}

// The same for the arena behind the menu, which makes way for a match. `wanted`
// is asked before each start: nobody needs it once the menu is gone.
const scenery = new Map<string, { wanted: () => boolean; job: Promise<void> }>();
export function loadScenery(id: string, wanted: () => boolean): Promise<void> {
  const url = BAKED.lightmaps[id];
  if (!url || lightmapReady(id)) return Promise.resolve();
  const same = jobs.get(id);
  if (same) return same;
  const known = scenery.get(id);
  if (known) {
    known.wanted = wanted;
    return known.job;
  }
  const mine = { wanted, job: Promise.resolve() };
  mine.job = whenQuiet(async (stop) => {
    if (!mine.wanted() || lightmapReady(id)) return;
    await fetchLightmap(id, url, stop);
    settled.add(id);
  })
    .catch(() => void settled.add(id))
    .then(() => void scenery.delete(id));
  scenery.set(id, mine);
  return mine.job;
}

// Downloaded, and what takes long about building it done a few milliseconds at a time, so
// that putting it up stops nothing. `gently` (see inTurns) not without the file: working
// out the light here is one long stop.
export async function prepareScenery(id: string, wanted: () => boolean, gently = false): Promise<void> {
  await loadScenery(id, wanted);
  if (gently && !hasLightmap(id)) return;
  await inTurns(groundwork(mapById(id)), wanted, gently);
}

async function fetchLightmap(id: string, url: string, cut?: AbortSignal): Promise<void> {
  const stop = new AbortController();
  cut?.addEventListener('abort', () => stop.abort());
  const timer = window.setTimeout(() => stop.abort(), GIVE_UP_MS);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok || !res.body) return;
    const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    setPrebakedLightmap(id, unpackLightmap(new Uint8Array(raw)));
  } finally {
    window.clearTimeout(timer);
  }
}
