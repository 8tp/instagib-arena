import { meterOf } from './case-meter';
import { clientIp, isPortalOrigin } from './security';
// REST surface of the v3 economy (docs/economy.md §10). Mounted at /api.
// Cookie auth (the account id IS the identity); every write is rate-limited and
// runs in one DB transaction (economy.ts / market.ts / trades.ts).

import { Router, type Request, type Response } from 'express';
import { accountId, ownerId } from './auth';
import { allowPost, rateKeyFor } from './stats';
import {
  buyItem,
  caseLuck,
  casesInfo,
  ensureOnboarded,
  equipSlot,
  nextDailyCaseAt,
  econState,
  getInventory,
  itemHistory,
  openCase,
  publicInventory,
  q,
  salvageItems,
} from './economy';
import type { AchievementEarned } from '../src/game/achievements';
import { checkAccount } from './achievements';
import { switchedOff } from './casino-book';
import { achievementsPage, cardNumbers, cardPrefs, cardSaved, publicCard, setCardPrefs } from './cards';
import { findUserById, findUserByName, levelFor } from './db';
import { netHash } from './addresses';
import { browse, buyListing, lastSale, listItem, myListings, priceHistory, suggestedPrice, unlistItem } from './market';
import { claimMessage, inboxCounts, inboxOf, markRead, redeemCode } from './rewards';
import { buyFromShelf, seeShelf, shelfNews, shelfOf } from './top-shelf';
import { acceptTrade, cancelTrade, createOffer, declineTrade, listTrades, tradeGate } from './trades';
import { openFor } from './where-open';

export const economyRouter = Router();

// Rate-limit + auth guard for writes. Returns the account id, or '' after
// having answered (429 / 401). `identify` = ownerId for the few things a guest
// may do too: open a case and wear what was in it.
function writer(req: Request, res: Response, identify = accountId): string {
  if (!allowPost(rateKeyFor(req), Date.now())) {
    res.status(429).json({ ok: false, error: 'rate_limited' });
    return '';
  }
  const id = identify(req);
  if (!id) {
    res.status(401).json({ ok: false, error: 'guest' });
    return '';
  }
  return id;
}

function reader(req: Request, res: Response): string {
  const id = accountId(req);
  if (!id) {
    res.status(401).json({ ok: false, error: 'guest' });
    return '';
  }
  return id;
}

// Read limiter for the public / expensive GETs (market browse + history, player
// inventories, trades). Fixed 10 s window per IP — plenty for a human flicking
// filters, but a script can't pin the event loop that runs the game tick.
const READ_WINDOW_MS = 10_000;
const READ_MAX = 40;
const readHits = new Map<string, { start: number; n: number }>();
function allowRead(req: Request, res: Response): boolean {
  const key = clientIp(req);
  const now = Date.now();
  const h = readHits.get(key);
  if (!h || now - h.start >= READ_WINDOW_MS) {
    readHits.set(key, { start: now, n: 1 });
    return true;
  }
  if (++h.n <= READ_MAX) return true;
  res.status(429).json({ ok: false, error: 'rate_limited' });
  return false;
}
const readSweep = setInterval(() => {
  const cutoff = Date.now() - READ_WINDOW_MS;
  for (const [k, h] of readHits) if (h.start < cutoff) readHits.delete(k);
}, 60_000);
readSweep.unref?.();

const send = (res: Response, r: { ok: boolean; error?: string }): void => {
  res.status(r.ok ? 200 : r.error === 'guest' ? 401 : r.error === 'not_found' ? 404 : 400).json(r);
};
// A menu action may complete an achievement (first case, three slots worn): say so.
function withFeats<T extends { ok: boolean }>(id: string, r: T): T & { feats?: AchievementEarned[]; credits?: number } {
  if (!r.ok) return r;
  const feats = checkAccount(id);
  return feats.length ? { ...r, feats, ...('credits' in r ? { credits: econState(id).credits } : {}) } : r;
}
// Whether the games hall is open for whoever asks: closed, nothing about it is shown.
const hallOpen = (req: Request): boolean => openFor(isPortalOrigin(req.get('origin'))) && !switchedOff();
const body = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

// ── Inventory ────────────────────────────────────────────────────────────────
economyRouter.get('/inventory', (req, res) => {
  const id = ownerId(req);
  const shelf = shelfNews(id);
  res.json({ ...getInventory(id), ...(shelf === null ? {} : { shelf }), ...(!hallOpen(req) && { hallShut: true }) });
});

economyRouter.post('/inventory/equip', (req, res) => {
  const id = writer(req, res, ownerId);
  if (!id) return;
  const b = body(req);
  if (b.uid != null && typeof b.uid !== 'string') {
    res.status(400).json({ ok: false, error: 'bad_request' });
    return;
  }
  send(res, withFeats(id, equipSlot(id, b.slot, b.uid == null ? null : b.uid)));
});

economyRouter.post('/inventory/salvage', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  const list = body(req).uids;
  send(res, salvageItems(id, Array.isArray(list) ? list.map(str) : []));
});

// ── Achievements + the player card ───────────────────────────────────────────
economyRouter.get('/achievements', (req, res) => {
  if (!allowRead(req, res)) return;
  const id = accountId(req);
  if (id) checkAccount(id);
  res.json(achievementsPage(id, hallOpen(req)));
});
// Your own card: what you picked, the numbers to pick from, and how it looks.
economyRouter.get('/card', (req, res) => {
  const id = reader(req, res);
  if (!id) return;
  const u = findUserById(id);
  const card = u ? publicCard(id, { name: u.username, level: levelFor(id), admin: !!u.isAdmin, verified: !!u.isVerified }) : null;
  res.json({ ok: true, prefs: cardPrefs(id), saved: cardSaved(id), numbers: cardNumbers(id), feats: achievementsPage(id, hallOpen(req)), card });
});
economyRouter.post('/card', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  res.json({ ok: true, prefs: setCardPrefs(id, body(req)) });
});
// Anyone's card, by name (hover cards).
economyRouter.get('/players/:name/card', (req, res) => {
  if (!allowRead(req, res)) return;
  const row = findUserByName(str(req.params.name).toLowerCase());
  const u = row && findUserById(row.id);
  if (!u || u.isGuest) { // a guest's stored name is made of their account ID: nobody looks that up
    res.status(404).json({ ok: false, error: 'not_found' });
    return;
  }
  res.set('Cache-Control', 'private, max-age=30');
  res.json({ ok: true, card: publicCard(u.id, { name: u.username, level: levelFor(u.id), admin: !!u.isAdmin, verified: !!u.isVerified }) });
});

// ── Cases ────────────────────────────────────────────────────────────────────
// Public: tier odds + quality odds are published to every player, guests included.
economyRouter.get('/cases', (req, res) => {
  const id = ownerId(req);
  if (id) ensureOnboarded(id);
  const next = id ? nextDailyCaseAt(id) : 0;
  res.json({
    ...casesInfo(),
    ...(id ? econState(id) : { credits: 0, freeRolls: 0 }),
    ...(id ? { luck: caseLuck(id), meter: meterOf(id) } : {}),
    dailyAvailable: !!id && next === 0, // one free standard-case open per UTC day
    nextDailyAt: next,
  });
});

economyRouter.post('/cases/open', (req, res) => {
  const id = writer(req, res, ownerId);
  if (!id) return;
  const b = body(req);
  // `pay`: 'credits' | 'roll' | 'daily' (legacy clients send useRoll).
  const pay = b.pay === 'daily' || b.pay === 'roll' || b.pay === 'credits' ? b.pay : b.useRoll === true ? 'roll' : 'credits';
  send(res, withFeats(id, openCase(id, str(b.caseId), pay)));
});

// Buy one chosen item with earned credits: { def }.
economyRouter.post('/items/buy', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  send(res, withFeats(id, buyItem(id, str(body(req).def))));
});

// ── The Top Shelf ────────────────────────────────────────────────────────────
// What there is to earn, and how far they are (a guest sees that too; buying takes an
// account).
economyRouter.get('/shelf', (req, res) => {
  if (!allowRead(req, res)) return;
  const id = ownerId(req);
  res.json({ ok: true, ...shelfOf(id) });
});
economyRouter.post('/shelf/seen', (req, res) => {
  const id = writer(req, res, ownerId);
  if (!id) return;
  seeShelf(id);
  res.json({ ok: true });
});
economyRouter.post('/shelf/buy', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  send(res, withFeats(id, buyFromShelf(id, str(body(req).id))));
});

// ── Inbox + redeem codes ─────────────────────────────────────────────────────
economyRouter.get('/inbox', (req, res) => {
  const id = reader(req, res);
  if (!id) return;
  res.json(req.query.summary === '1' ? inboxCounts(id) : inboxOf(id));
});
economyRouter.post('/inbox/:id/read', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  const raw = str(req.params.id);
  send(res, markRead(id, raw === 'all' ? 'all' : parseInt(raw, 10)));
});
economyRouter.post('/inbox/:id/claim', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  try {
    send(res, claimMessage(id, parseInt(str(req.params.id), 10)));
  } catch (err) {
    console.error('[inbox] claim failed', err);
    res.status(400).json({ ok: false, error: 'stale_reward' });
  }
});
economyRouter.post('/codes/redeem', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  try {
    send(res, redeemCode(id, body(req).code, clientIp(req)));
  } catch (err) {
    console.error('[codes] redeem failed', err);
    res.status(400).json({ ok: false, error: 'stale_reward' });
  }
});

// ── Market ───────────────────────────────────────────────────────────────────
economyRouter.get('/market', (req, res) => {
  if (!allowRead(req, res)) return;
  const s = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
  res.json(
    browse({
      slot: s(req.query.slot),
      tier: s(req.query.tier),
      quality: s(req.query.quality),
      effect: s(req.query.effect),
      q: s(req.query.q),
      sort: s(req.query.sort),
      page: parseInt(str(req.query.page), 10) || 0,
    }),
  );
});

economyRouter.get('/market/history/:def', (req, res) => {
  if (!allowRead(req, res)) return;
  res.json(priceHistory(str(req.params.def).slice(0, 60)));
});

economyRouter.get('/market/mine', (req, res) => {
  if (!allowRead(req, res)) return;
  const id = reader(req, res);
  if (!id) return;
  res.json(myListings(id));
});

economyRouter.post('/market/list', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  const b = body(req);
  send(res, listItem(id, str(b.uid), b.price, netHash(clientIp(req))));
});
economyRouter.post('/market/unlist', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  send(res, unlistItem(id, body(req).id));
});
economyRouter.post('/market/buy', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  send(res, buyListing(id, body(req).id, netHash(clientIp(req))));
});

// ── Trades ───────────────────────────────────────────────────────────────────
economyRouter.get('/trades', (req, res) => {
  if (!allowRead(req, res)) return;
  const id = reader(req, res);
  if (!id) return;
  res.json(listTrades(id));
});
economyRouter.post('/trades/offer', (req, res) => {
  const id = writer(req, res);
  if (!id) return;
  const b = body(req);
  send(res, createOffer(id, { to: str(b.to), giveItems: b.giveItems, giveCredits: b.giveCredits, getItems: b.getItems, getCredits: b.getCredits, note: b.note }));
});
for (const [action, fn] of [
  ['accept', acceptTrade],
  ['decline', declineTrade],
  ['cancel', cancelTrade],
] as const) {
  economyRouter.post(`/trades/:id/${action}`, (req, res) => {
    const id = writer(req, res);
    if (!id) return;
    const done = fn(id, parseInt(str(req.params.id), 10));
    send(res, action === 'accept' ? withFeats(id, done) : done);
  });
}

// The large card of a thing in a trade (docs/hub.md): how old it is, how often it has
// changed hands, what it last sold for. Never whose it was.
economyRouter.get('/hub/item/:uid', (req, res) => {
  if (!allowRead(req, res)) return;
  const h = itemHistory(str(req.params.uid).slice(0, 40));
  if (!h || !h.item.tradable) {
    res.status(404).json({ ok: false, error: 'not_found' });
    return;
  }
  const n = (kind: string): number => h.events.filter((e) => e.kind === kind).length;
  res.json({ ok: true, made: h.item.createdAt, trades: n('trade'), sales: n('sale'), last: lastSale(h.item.uid), usual: suggestedPrice(h.item.def, JSON.stringify(h.item.quality)) });
});

// Public: another player's tradable, unlisted instances (for building an offer)
// plus whether they pass the trade gates.
economyRouter.get('/players/:name/inventory', (req, res) => {
  if (!allowRead(req, res)) return;
  const row = q(`SELECT id, username FROM instagib_users WHERE username_lower = ? AND is_guest = 0`).get(str(req.params.name).toLowerCase()) as
    | { id: string; username: string }
    | undefined;
  if (!row) {
    res.status(404).json({ ok: false, error: 'not_found' });
    return;
  }
  ensureOnboarded(row.id);
  res.json({ name: row.username, items: publicInventory(row.id), canTrade: tradeGate(row.id).ok });
});
