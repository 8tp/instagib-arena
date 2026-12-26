// REST of the games corner (docs/casino.md): what makes a round checkable. Playing itself
// goes over the game's socket (casino-floor.ts). Mounted at /api/casino.
import { Router, type Response } from 'express';
import { accountId } from './auth';
import { changeSecret, fairOf, pastRound, pastRounds } from './casino-book';
import { allowPost, rateKeyFor } from './stats';

export const casinoRouter = Router();
const no = (res: Response, status: number, error: string): void => { res.status(status).json({ ok: false, error }); };

casinoRouter.use((req, res, next) => {
  if (accountId(req)) next();
  else no(res, 401, 'guest');
});
casinoRouter.get('/fair', (req, res) => { res.json(fairOf(accountId(req))); });
casinoRouter.post('/fair', (req, res) => {
  if (!allowPost(rateKeyFor(req), Date.now())) return no(res, 429, 'rate_limited');
  const r = changeSecret(accountId(req), (req.body as { yours?: unknown } | undefined)?.yours);
  if ('error' in r) no(res, r.error === 'open' ? 409 : 400, r.error);
  else res.json(r);
});
casinoRouter.get('/rounds', (req, res) => {
  const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(before)) return no(res, 400, 'bad_request');
  res.json({ rounds: pastRounds(accountId(req), before) });
});
casinoRouter.get('/rounds/:n', (req, res) => {
  const n = Number(req.params.n);
  const round = Number.isSafeInteger(n) ? pastRound(accountId(req), n) : null;
  if (round) res.json(round);
  else no(res, 404, 'not_found');
});
