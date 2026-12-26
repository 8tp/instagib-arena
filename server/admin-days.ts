// Several days at a time for the staff page: Growth, Game, Economy and Tech. The days
// come from the small table of totals (day-totals.ts); the rest is read a slice at a
// time, because the database runs on the game's thread, and kept for a while.
import fs from 'node:fs';
import path from 'node:path';
import { gzip } from 'node:zlib';
import type { Days, Economy, OddSale, Price, Span, Tech, Totals } from '../src/admin/desk';
import { itemDef } from '../src/game/items/catalog';
import type { Tier } from '../src/game/items/types';
import { liveNow, soFarToday } from './admin-desk';
import { errorsSince } from './browser-errors';
import { countedSince, DAY, dayOf, daysBetween, haveDays, isFilling, onlyKnown } from './day-totals';
import { pluck, q } from './economy';
import { nameOf } from './gone';
import { databasePath, sqlite } from './sqlite';

const breath = (): Promise<void> => new Promise((r) => setImmediate(r));

// What a chart needs day by day, and what a share must be worked out from day by day.
const BY_DAY = /^(players|guests|accounts|played|played\.\w+|ms|cases|peak|first\.\w+|in\.\w+|out\.\w+|sales|sales\.coins|tech\.\w+|step\.new\.\w+)$/;

export async function severalDays(back: number, now = Date.now()): Promise<Days> {
  const today = dayOf(now);
  await haveDays(now, 14);
  const since = countedSince(now);
  const spans: Span[] = [{ sum: {}, known: 0, counted: 0 }, { sum: {}, known: 0, counted: 0 }]; // these days, and the ones before
  const days: Days['days'] = [];
  for (let from = today - 2 * back; from < today; from += 10) {
    for (const { day, totals: all } of daysBetween(from, Math.min(today, from + 10))) {
      const totals = all && onlyKnown(day, all, since);
      const span = spans[day >= today - back ? 0 : 1];
      const some: Totals = {};
      if (totals) span.known++;
      if (totals && day >= since) span.counted++;
      for (const [key, n] of Object.entries(totals ?? {})) {
        if (key === 'peak') span.sum[key] = Math.max(span.sum[key] ?? 0, n);
        else span.sum[key] = (span.sum[key] ?? 0) + n;
        if (BY_DAY.test(key)) some[key] = n;
      }
      days.push({ day, totals: totals && some });
    }
    await breath();
  }
  return { at: now, back, since, filling: isFilling(), now: spans[0], before: spans[1], days, soFar: await soFarToday(now) };
}

// ── Economy ──────────────────────────────────────────────────────────────────
const SLICE = 500;
const PRICE_DAYS = 30;
const ODD = 5; // times what the item usually goes for, or a fifth of it
const middle = (sorted: number[]): number => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2));

async function heldNow(): Promise<Economy['held']> {
  const tiers: Record<string, number> = {}, defs = new Map<string, number>();
  let items = 0, listed = 0, at = 0;
  for (;;) {
    const rows = q(`SELECT rowid AS at, def, state, CASE WHEN attrs LIKE '%"tier"%' THEN json_extract(attrs, '$.tier') END AS tier FROM instagib_items WHERE rowid > ? ORDER BY rowid LIMIT ${SLICE}`).all(at) as { at: number; def: string; state: string; tier: Tier | null }[];
    for (const r of rows) {
      if (r.state !== 'owned' && r.state !== 'listed') continue;
      items++;
      if (r.state === 'listed') listed++;
      const tier = r.tier ?? itemDef(r.def)?.tier ?? 'common';
      tiers[tier] = (tiers[tier] ?? 0) + 1;
      defs.set(r.def, (defs.get(r.def) ?? 0) + 1);
    }
    await breath();
    if (rows.length < SLICE) break;
    at = rows[rows.length - 1].at;
  }
  return { items, listed, tiers, top: [...defs].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([def, n]) => ({ def, n })) };
}

type Sale = { ts: number; actor_id: string; target_id: string; detail: string };
async function pricesNow(now: number): Promise<{ prices: Price[]; odd: OddSale[] }> {
  const sales: { at: number; def: string; price: number; buyer: string; seller: string }[] = [];
  for (let ts = now - PRICE_DAYS * DAY, id = 0; ;) {
    const rows = q(`SELECT id, ts, actor_id, target_id, detail FROM instagib_audit WHERE event = 'market.sale' AND (ts > @ts OR (ts = @ts AND id > @id)) ORDER BY ts, id LIMIT ${SLICE}`).all({ ts, id }) as (Sale & { id: number })[];
    for (const r of rows) {
      try {
        const d = JSON.parse(r.detail) as { def?: string; price?: number };
        if (d.def && typeof d.price === 'number') sales.push({ at: r.ts, def: d.def, price: d.price, buyer: r.actor_id, seller: r.target_id });
      } catch { /* cut off */ }
    }
    await breath();
    if (rows.length < SLICE) break;
    ({ ts, id } = rows[rows.length - 1]);
  }
  const by = new Map<string, number[]>();
  for (const s of sales) by.set(s.def, [...(by.get(s.def) ?? []), s.price]);
  for (const list of by.values()) list.sort((a, b) => a - b);
  const offers = new Map((q(`SELECT i.def, MIN(m.price) AS low, COUNT(*) AS n FROM instagib_market m JOIN instagib_items i ON i.uid = m.uid WHERE m.state = 'active' GROUP BY i.def`).all() as { def: string; low: number; n: number }[]).map((o) => [o.def, o]));
  const prices = [...by].map(([def, list]): Price => ({ def, sold: list.length, middle: middle(list), low: list[0], high: list[list.length - 1], offer: offers.get(def)?.low ?? null, offers: offers.get(def)?.n ?? 0 }));
  const odd = sales.flatMap((s): OddSale[] => {
    const list = by.get(s.def)!, usual = middle(list);
    if (list.length < 3 || (s.price < usual * ODD && s.price * ODD > usual)) return [];
    return [{ at: s.at, def: s.def, price: s.price, usual, from: { id: s.seller, name: nameOf(s.seller) }, to: { id: s.buyer, name: nameOf(s.buyer) } }];
  });
  return { prices: prices.sort((a, b) => b.sold - a.sold || b.middle - a.middle).slice(0, 60), odd: odd.sort((a, b) => Math.abs(b.price - b.usual) - Math.abs(a.price - a.usual)).slice(0, 12) };
}

export async function economyNow(now = Date.now()): Promise<Economy> {
  const all = q('SELECT COALESCE(SUM(credits), 0) AS coins, COALESCE(SUM(free_rolls), 0) AS cases, COALESCE(SUM(credits > 0), 0) AS holders FROM instagib_stats').get() as Pick<Economy, 'coins' | 'cases' | 'holders'>;
  await breath();
  const richest = (q('SELECT player_id AS id, credits AS coins FROM instagib_stats ORDER BY credits DESC LIMIT 10').all() as { id: string; coins: number }[]).map((r) => ({
    ...r, name: nameOf(r.id),
    items: pluck(`SELECT COUNT(*) FROM instagib_items WHERE owner_id = ? AND state IN ('owned', 'listed')`).get(r.id) as number,
    made: (pluck('SELECT created_at FROM instagib_users WHERE id = ?').get(r.id) as number | undefined) ?? 0,
  }));
  await breath();
  const held = await heldNow();
  return { ...all, richest, held, ...(await pricesNow(now)) };
}

// ── Tech ─────────────────────────────────────────────────────────────────────
const dist = path.resolve('dist');
let packed: Promise<Tech['download']> | null = null;
// What the page asks for before the menu can show: the files its HTML names.
async function download(): Promise<Tech['download']> {
  const html = await fs.promises.readFile(path.join(dist, 'index.html')).catch(() => null);
  if (!html) return [];
  const size = (b: Buffer): Promise<number> => new Promise((ok, no) => { gzip(b, (err, out) => (err ? no(err) : ok(out.length))); });
  const files = [...new Set([...html.toString().matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.(?:js|css))"/g)].map((m) => m[1]))];
  const sizes = await Promise.all(files.map(async (f) => ({ name: f.slice(7).replace(/-[\w-]{8}\./, '.'), bytes: await size(await fs.promises.readFile(path.join(dist, f))) })));
  return [{ name: 'index.html', bytes: await size(html) }, ...sizes].sort((a, b) => b.bytes - a.bytes);
}
let most = 0;
const watch = setInterval(() => { most = Math.max(most, process.memoryUsage.rss()); }, 60_000);
watch.unref();

export async function techNow(back: number, now = Date.now()): Promise<Tech> {
  const rss = process.memoryUsage.rss();
  most = Math.max(most, rss);
  packed ??= download().catch(() => []);
  const disk = await fs.promises.statfs(path.dirname(databasePath)).catch(() => null);
  const pages = sqlite.pragma('page_count', { simple: true }) as number, page = sqlite.pragma('page_size', { simple: true }) as number;
  const { online, rooms, loopLagMs, loopLagMaxMs } = liveNow();
  return {
    up: Math.round(process.uptime() * 1000), memory: { now: rss, most }, database: pages * page,
    disk: disk && { free: disk.bavail * disk.bsize, all: disk.blocks * disk.bsize },
    download: await packed, live: { online, rooms, loopLagMs, loopLagMaxMs }, errors: errorsSince(back, now),
  };
}
