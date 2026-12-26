// How the first match of this page ran: the usual frames a second and the slow ones, how
// long it took to load, and with which graphics. Four values, sent once. They are only
// counted (server/telemetry.ts): the staff page shows how many run it smoothly.
import { useEffect, useRef } from 'react';
import type { Settings } from './app-types';
import { graphicsOf } from './settings/gfx-auto';
import { DEFAULT_SETTINGS } from './settings/codec';
import { sendCount } from './telemetry';

const SECONDS = 45; // of play
let sent = false;

export function useRunReport(now: () => { fps: number; locked: boolean; matchOver: unknown }, loaded: boolean, settings: Settings): void {
  const load = useRef({ from: 0, ms: 0 });
  const latest = useRef({ now, settings });
  useEffect(() => { latest.current = { now, settings }; });
  useEffect(() => {
    load.current.from ||= performance.now();
    if (loaded && !load.current.ms) load.current.ms = Math.round(performance.now() - load.current.from);
  }, [loaded]);
  useEffect(() => {
    if (sent || !loaded) return;
    const seen: number[] = [];
    const t = window.setInterval(() => {
      const { now, settings } = latest.current;
      const s = now();
      if (!s.locked || s.matchOver || document.hidden || seen.push(s.fps) < SECONDS) return;
      window.clearInterval(t);
      if (sent) return;
      sent = true;
      seen.sort((a, b) => a - b);
      const all = JSON.stringify(graphicsOf(settings)) === JSON.stringify(graphicsOf(DEFAULT_SETTINGS));
      sendCount({ step: 'ran', fps: seen[SECONDS >> 1], low: seen[2], load: load.current.ms, look: settings.lowSpec ? 'fast' : all ? 'full' : 'own' });
    }, 1000);
    return () => window.clearInterval(t);
  }, [loaded]);
}
