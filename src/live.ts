import { apiFetch } from './backend';
import type { AppSizes } from './game/app-release';
import { useEffect, useState } from 'react';

// Run `fn` now and every `ms` while the tab is in front. A background tab stops
// asking; coming back runs it at once if a turn was missed. Returns a stop.
export function pollWhileVisible(fn: () => void, ms: number): () => void {
  let last = 0;
  const run = () => {
    if (document.hidden) return;
    last = Date.now();
    fn();
  };
  const onVisible = () => { if (Date.now() - last >= ms) run(); };
  run();
  const timer = window.setInterval(run, ms);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

// Live concurrency for the "N playing now" social-proof readout. Polled gently
// (once a minute) — it makes an empty alpha feel alive and tells returning
// players the game has a pulse. Fails closed (null) if the API is unreachable.
export type LiveCounts = { online: number; inMatch: number; rooms: number; hall?: false; app?: AppSizes };
const LIVE_POLL_MS = 60_000;

// Whether the games hall is open where we play (server/where-open.ts), as last heard.
let hall = true;
export const hallOpen = (): boolean => hall;

export function useLiveCount(): LiveCounts | null {
  const [counts, setCounts] = useState<LiveCounts | null>(null);
  useEffect(() => {
    let active = true;
    const stop = pollWhileVisible(() => {
      void apiFetch('/api/live', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: LiveCounts | null) => {
          if (!d || typeof d.online !== 'number') return;
          hall = d.hall !== false;
          if (active) setCounts(d);
        })
        .catch(() => {});
    }, LIVE_POLL_MS);
    return () => {
      active = false;
      stop();
    };
  }, []);
  return counts;
}
