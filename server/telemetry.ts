// Player-journey funnel: the client reports a few coarse steps (menu reached,
// match started, practice-bots started) so the staff page can show where new
// players drop off — online matches only reach the audit log once recorded, and
// an abandoned bot match never does. Steps are counts only: they never touch
// stats, XP, or anything another player sees, so they're not trusted beyond an
// allowlist + a rate limit. Logged to the audit table as event 'funnel'.

import { Router } from 'express';
import { FPS_STEPS, LOAD_STEPS, LOOKS } from '../src/game/count-groups';
import { accountId, ownerId } from './auth';
import { noteError } from './browser-errors';
import { count } from './day-totals';
import { logEventLater } from './db';
import { clientIp } from './security';
import { countBrowser } from './visits';

export const FUNNEL_STEPS = ['menu', 'match_start', 'practice_start'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
const MODES = ['online', 'solo', 'training', 'challenge', 'spectate', 'ranked'] as const;
const SOURCES = ['web', 'wavedash'] as const;

export const telemetryRouter = Router();

// A real session emits a handful of steps; this only blunts a spamming client.
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX_POSTS = 60;
const postHits = new Map<string, number[]>();

function allowPost(identity: string, now: number): boolean {
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (postHits.get(identity) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_POSTS) {
    postHits.set(identity, recent);
    return false;
  }
  recent.push(now);
  postHits.set(identity, recent);
  return true;
}

const rateSweep = setInterval(() => {
  const cutoff = Date.now() - RATE_WINDOW_MS;
  for (const [id, hits] of postHits) {
    if (hits.length === 0 || hits[hits.length - 1] <= cutoff) postHits.delete(id);
  }
}, RATE_WINDOW_MS);
rateSweep.unref?.();

function pick<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

// Counted and nothing else, no line in the log: how long the menu took, how smooth a
// match ran and with which graphics, and what broke.
const stepOf = (n: unknown, steps: readonly number[]): number | null => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  const i = steps.findIndex((s) => n < s);
  return i < 0 ? steps.length : i;
};
function counted(body: Record<string, unknown>): boolean {
  if (body.step === 'error') noteError(body.what, body.where);
  else if (body.step === 'ran') {
    const usual = stepOf(body.fps, FPS_STEPS), worst = stepOf(body.low, FPS_STEPS), load = stepOf(body.load, LOAD_STEPS), look = pick(body.look, LOOKS);
    if (usual === null || !look) return false;
    count(`fps.${usual}`);
    if (worst !== null) count(`fpslow.${worst}`);
    if (load !== null) count(`matchload.${load}`);
    count(`look.${look}`);
    if (usual <= 1) count(`look.${look}.slow`);
  } else return false;
  return true;
}

telemetryRouter.post('/telemetry', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.step === 'error' || body.step === 'ran') {
    if (!allowPost(`n${clientIp(req)}`, Date.now())) return void res.status(429).json({ error: 'rate_limited' });
    return void (counted(body) ? res.status(204).end() : res.status(400).json({ error: 'bad_step' }));
  }
  const step = pick(body.step, FUNNEL_STEPS);
  if (!step) {
    res.status(400).json({ error: 'bad_step' });
    return;
  }
  const ip = clientIp(req);
  const id = accountId(req);
  if (!allowPost(id || ip, Date.now())) {
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  logEventLater({
    event: 'funnel',
    actorId: ownerId(req), // a guest's too, so it can be blanked when they are deleted (guests.ts)
    detail: { step, mode: pick(body.mode, MODES), src: pick(body.src, SOURCES) ?? 'web' },
    ip,
  });
  if (step === 'menu') {
    countBrowser(req.get('user-agent') ?? '');
    if (body.src === 'wavedash') count('from.wavedash'); // opened there, so no page of ours was asked for
    const took = stepOf(body.ms, LOAD_STEPS);
    if (took !== null) count(`menuload.${took}`);
  }
  res.status(204).end();
});
