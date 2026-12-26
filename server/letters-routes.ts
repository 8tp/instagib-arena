// /api/admin/letters: writing to the players and seeing what became of it, and
// /api/admin/now: the line for right now. admin.ts mounts them behind its own check.

import type { Request, Response, Router } from 'express';
import type { LetterTo } from '../src/game/letters';
import { countPlayers, readAudience, sendLetter, sentLetters, stopLetter, type AudienceInput } from './letters';
import { nowLine, sayNow } from './letters-live';

type Admin = {
  adminId: (req: Request) => string;
  denyToken: (req: Request, res: Response) => boolean; // a token can only read
  resolvePlayer: (who: unknown) => { id: string } | undefined;
};
const body = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>;
const isTo = (v: unknown): v is LetterTo => v === 'all' || v === 'active' || v === 'one';

export function addLetterRoutes(router: Router, { adminId, denyToken, resolvePlayer }: Admin): void {
  // Who it is for, as the form says it. 'me': only the one who writes it.
  const audienceOf = (req: Request): AudienceInput => {
    const b = body(req);
    if (b.to === 'me') return { to: 'one', playerId: adminId(req) };
    return { to: isTo(b.to) ? b.to : undefined, playerId: b.to === 'one' ? resolvePlayer(b.player)?.id : undefined, days: b.days };
  };
  router.get('/letters', (_req, res) => {
    res.json({ ok: true, letters: sentLetters(), now: nowLine() });
  });
  router.post('/letters/count', (req, res) => {
    const r = readAudience(audienceOf(req));
    res.status(r.ok ? 200 : 400).json(r.ok ? { ok: true, players: countPlayers(r.to) } : r);
  });
  router.post('/letters', (req, res) => {
    if (denyToken(req, res)) return;
    const b = body(req);
    const r = sendLetter(adminId(req), { ...audienceOf(req), title: b.title, body: b.body, pic: b.pic, go: b.go, reward: b.reward, expiresAt: b.expiresAt });
    res.status(r.ok ? 200 : 400).json(r);
  });
  router.post('/letters/:id/stop', (req, res) => {
    if (denyToken(req, res)) return;
    const r = stopLetter(adminId(req), Number(req.params.id));
    res.status(r.ok ? 200 : r.error === 'not_found' ? 404 : 400).json(r);
  });
  router.post('/now', (req, res) => {
    if (denyToken(req, res)) return;
    const b = body(req);
    const r = sayNow(adminId(req), b.text, b.minutes);
    res.status(r.ok ? 200 : 400).json(r);
  });
}
