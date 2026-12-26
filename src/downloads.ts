import { useEffect } from 'react';

// Who gets the line. A match that is loading (its code, its arena) comes first:
// sounds, menu scenery and pictures stop and go on once it stands. On a school
// Wi-Fi the match would otherwise share the line with half a megabyte of sound.

let first = 0;
const waiting = new Set<() => void>();
const running = new Set<AbortController>();

// The button that starts a match lets go just before the match itself takes over.
const HANDOVER_MS = 250;

/** Everything that can wait stops now, until the returned function is called. */
export function goFirst(): () => void {
  first++;
  for (const r of running) r.abort();
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    setTimeout(() => {
      if (--first > 0) return;
      for (const go of waiting) go();
      waiting.clear();
    }, HANDOVER_MS);
  };
}

/** A download that goes first while it runs. */
export function comesFirst<T>(job: Promise<T>): Promise<T> {
  const done = goFirst();
  job.then(done, done);
  return job;
}

/** Runs `job` while nothing goes first. Cut short by a match, it starts again afterwards. */
export async function whenQuiet<T>(job: (stop: AbortSignal) => Promise<T>): Promise<T> {
  for (;;) {
    while (first > 0) await new Promise<void>((go) => waiting.add(go));
    const cut = new AbortController();
    running.add(cut);
    try {
      return await job(cut.signal);
    } catch (e) {
      if (!cut.signal.aborted) throw e;
    } finally {
      running.delete(cut);
    }
  }
}

/** Goes first for as long as `on` is true and the component is there. */
export function useGoFirst(on: boolean) {
  useEffect(() => (on ? goFirst() : undefined), [on]);
}
