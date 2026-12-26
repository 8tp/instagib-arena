import { apiFetch } from './backend';
import { wavedashBuild } from './wavedash';

// Coarse player-journey steps for the staff page (server/telemetry.ts).
// Fire-and-forget: a failed report never touches gameplay.
export type FunnelStep = 'menu' | 'match_start' | 'practice_start';
export type FunnelMode = 'online' | 'solo' | 'training' | 'challenge' | 'spectate';

export function sendCount(body: object): void {
  apiFetch('/api/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

let menuReported = false;

export function trackStep(step: FunnelStep, mode?: FunnelMode): void {
  if (step === 'menu') {
    if (menuReported) return; // once per page load
    menuReported = true;
  }
  sendCount({ step, mode, src: wavedashBuild ? 'wavedash' : 'web', ms: step === 'menu' ? Math.round(performance.now()) : undefined });
}

// Something broke in our own code: the words and the file, at most three times a page.
let told = 0;
export function watchErrors(): void {
  const tell = (e: ErrorEvent | PromiseRejectionEvent) => {
    const x = ('reason' in e ? e.reason : e.error) as Error | undefined;
    const where = /\/assets\/([\w-]+)\.js/.exec(x?.stack ?? '')?.[1]; // an extension's has none
    if (where && ++told <= 3) sendCount({ step: 'error', what: String(x), where });
  };
  window.addEventListener('error', tell);
  window.addEventListener('unhandledrejection', tell);
}
