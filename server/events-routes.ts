// /api/admin/events: the calendar, a new one, and stopping one. admin.ts mounts them
// behind its own check.

import type { Request, Response, Router } from 'express';
import { addEvent, eventsNow, eventsPast, stopEvent } from './events';

type Admin = {
  adminId: (req: Request) => string;
  denyToken: (req: Request, res: Response) => boolean; // a token can only read
};
export function addEventRoutes(router: Router, { adminId, denyToken }: Admin): void {
  router.get('/events', (_req, res) => {
    res.json({ ok: true, ...eventsNow(), past: eventsPast() });
  });
  router.post('/events', (req, res) => {
    if (denyToken(req, res)) return;
    const r = addEvent(adminId(req), (req.body ?? {}) as Record<string, unknown>);
    res.status(r.ok ? 200 : 400).json(r);
  });
  router.post('/events/:id/stop', (req, res) => {
    if (denyToken(req, res)) return;
    const r = stopEvent(adminId(req), req.params.id);
    res.status(r.ok ? 200 : 404).json(r);
  });
}
