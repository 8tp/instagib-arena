#!/usr/bin/env -S npx tsx
// Demo data for the admin dashboard (dev tooling — never point it at a real DB).
//
// Fills a THROWAWAY database with ~90 days of a plausible arena: signups that
// grow over time, players who churn, prime-time peaks, per-mode match lengths,
// credits in/out (matches, cases, market, trades, salvage, codes), minted items
// with slot-correct qualities, feedback, redeem codes, reports and what staff did
// about them, names that need a look, stopped mail, nine days of per-minute
// concurrency samples, and what is only counted: maps, votes, ranked searches, where
// visits come from, how fast it runs, what broke in browsers. Deterministic (fixed PRNG seed).
//
//   PORT=8795 DATA_DIR=/tmp/ig-demo ADMIN_USERNAMES=opsdeck npx tsx server/index.ts   # creates the schema
//   npx tsx scripts/seed-admin-demo.ts /tmp/ig-demo/instagib.sqlite [days since the release that counts guests, maps … = 190]
//
// Refuses any path under the repo's ./data directory.

import path from 'node:path';
import Database from 'better-sqlite3';
import { ITEM_DEFS, casePoolFor, vaultUnobtainables, type ItemDef } from '../src/game/items/catalog';
import { CASES, KS_EFFECTS, KS_SHEENS, QUALITY_ODDS, TIERS, UNUSUAL_EFFECTS, slotAllows, type Quality, type Tier } from '../src/game/items/types';
import { weekOf, weekStart } from '../src/game/training/weekly';
import { CREDITS_PER_XP, levelForXp } from '../src/game/progression';

const file = process.argv[2];
if (!file) {
  console.error('usage: npx tsx scripts/seed-admin-demo.ts <path/to/throwaway.sqlite>');
  process.exit(1);
}
const abs = path.resolve(file);
const COUNTED = Number(process.argv[3] ?? 190);
if (abs.startsWith(path.resolve('data') + path.sep)) {
  console.error('refusing to seed the repo data/ directory — use a throwaway DATA_DIR');
  process.exit(1);
}
const db = new Database(abs);
db.pragma('journal_mode = WAL');
if (!db.prepare(`SELECT 1 FROM sqlite_master WHERE name = 'instagib_items'`).get()) {
  console.error('no schema yet — boot the server once with DATA_DIR pointing here first');
  process.exit(1);
}

const DAY = 86_400_000;
const MIN = 60_000;
const now = Date.now();
let seed = 20260930;
const r = (): number => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x1_0000_0000;
};
const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
const weighted = <T>(pairs: readonly (readonly [T, number])[]): T => {
  let x = r() * pairs.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of pairs) if ((x -= w) <= 0) return v;
  return pairs[pairs.length - 1][0];
};
const gauss = (): number => (r() + r() + r() + r() - 2) / 0.577; // ~N(0,1)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Prime time: evening UTC (EU evening / US afternoon), trough early morning.
const HOUR_W = [3, 2, 1.5, 1, 0.8, 0.7, 0.8, 1.1, 1.5, 2, 2.4, 2.8, 3.2, 3.6, 4, 4.6, 5.4, 6.4, 7.4, 8, 8.2, 7.6, 6.2, 4.6];
const hourPairs = HOUR_W.map((w, h) => [h, w] as const);
const atHour = (dayStart: number) => dayStart + weighted(hourPairs) * 3_600_000 + Math.floor(r() * 3_600_000);
const dayStartOf = (ts: number) => Math.floor(ts / DAY) * DAY;
const weekend = (ts: number) => [0, 6].includes(new Date(ts).getUTCDay());

const MODES = [['ffa', 0.42], ['tdm', 0.18], ['duel', 0.13], ['hill', 0.07], ['ranked', 0.1], ['practice', 0.1]] as const;
const LEN_MIN: Record<string, [number, number]> = { ffa: [7.4, 1.7], tdm: [9.2, 2], hill: [6.8, 1.2], duel: [5.6, 1.4], ranked: [8.1, 1.6] };

const HANDLES = [
  'Railtooth', 'Kestrel', 'vexa', 'Nightjar', 'Bolt_Sister', 'quietfrag', 'Mirelle', 'ZeroPing', 'hexadecimal', 'Tungsten', 'Arclight', 'sable',
  'Voltaic', 'Pixelwitch', 'Grimsby', 'orbital_ken', 'Lumen', 'Ferro', 'CinderAxe', 'Wisp', 'jolt', 'Paragon', 'Halcyon', 'Nox', 'Brisket', 'Tamsin',
  'Octave', 'Rook', 'spline', 'Quasar', 'Magpie', 'Deadeye_Dee', 'Frostbyte', 'murmur', 'Glint', 'Havoc', 'Ionic', 'Juniper', 'Kilowatt', 'Lark',
  'Mistral', 'Nimbus', 'Onyx', 'Pylon', 'Quill', 'Ravel', 'Strafe', 'Tallow', 'Umbra', 'Vesper', 'Warden', 'Xenon', 'Yarrow', 'Zephyr', 'Ash',
  'Bramble', 'Cobalt', 'Dusk', 'Ember', 'Flint',
];
const nameFor = (i: number) => (i < HANDLES.length ? HANDLES[i] : `${HANDLES[i % HANDLES.length]}${i}`);

const st = {
  user: db.prepare(`INSERT OR IGNORE INTO instagib_users (id, username, username_lower, pw_hash, pw_salt, created_at) VALUES (?,?,?,?,?,?)`),
  stats: db.prepare(`INSERT OR REPLACE INTO instagib_stats (player_id, user_name, total_kills, total_deaths, total_games, total_wins, headshots, shots_fired, shots_hit,
                     best_accuracy, best_kill_streak, created_at, updated_at, total_xp, level, credits, free_rolls, econ_v3)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`),
  audit: db.prepare(`INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip) VALUES (?,?,?,?,?,?, '')`),
  item: db.prepare(`INSERT INTO instagib_items (uid, owner_id, def, mint, quality, attrs, origin, tradable, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`),
  feedback: db.prepare(`INSERT INTO instagib_feedback (ts, player_id, player_name, type, title, body, status, updated_at) VALUES (?,?,?,?,?,?,?,?)`),
  code: db.prepare(`INSERT OR REPLACE INTO instagib_codes (code, reward, note, max_uses, uses, expires_at, min_level, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`),
  redeem: db.prepare(`INSERT OR IGNORE INTO instagib_code_redemptions (code, player_id, at) VALUES (?,?,?)`),
  conc: db.prepare(`INSERT OR REPLACE INTO instagib_concurrency (ts, online, in_match, rooms) VALUES (?,?,?,?)`),
};
db.exec(`CREATE TABLE IF NOT EXISTS instagib_concurrency (ts INTEGER PRIMARY KEY, online INTEGER NOT NULL, in_match INTEGER NOT NULL, rooms INTEGER NOT NULL)`);

// ── Items ────────────────────────────────────────────────────────────────────
const mintNo = new Map<string, number>();
let uidN = 0;
const uid = () => `demo${(uidN++).toString(36).padStart(8, '0')}`;
function qualities(def: ItemDef, tier: Tier): { quality: Quality[]; attrs: Record<string, unknown> } {
  const quality: Quality[] = [];
  const attrs: Record<string, unknown> = {};
  const s = def.slot;
  if (slotAllows(s, 'effect')) {
    const p = s === 'emote' ? QUALITY_ODDS.unusualEmote : TIERS.indexOf(tier) >= TIERS.indexOf('legendary') ? QUALITY_ODDS.unusualHatLegendaryPlus : QUALITY_ODDS.unusualHat;
    if (r() < p * 4) {
      quality.push('unusual');
      attrs.effect = pick(UNUSUAL_EFFECTS.filter((e) => s !== 'emote' || e.taunt)).id;
    }
  }
  if (slotAllows(s, 'kills') && r() < QUALITY_ODDS.strange * 1.5) {
    quality.push('strange');
    attrs.kills = Math.floor(Math.pow(r(), 2.2) * 2600);
  }
  if (slotAllows(s, 'sheen')) {
    const x = r();
    if (x < QUALITY_ODDS.professional * 2) {
      quality.push('killstreak', 'professional');
      attrs.sheen = pick(KS_SHEENS).id;
      attrs.ksEffect = pick(KS_EFFECTS).id;
    } else if (x < QUALITY_ODDS.killstreak * 2) {
      quality.push('killstreak');
      attrs.sheen = pick(KS_SHEENS).id;
    }
  }
  if (slotAllows(s, 'seed')) attrs.seed = Math.floor(r() * 1000);
  return { quality, attrs };
}
function mint(owner: string, def: ItemDef, tier: Tier, origin: string, ts: number, state = 'owned'): string {
  const n = (mintNo.get(def.id) ?? 0) + 1;
  mintNo.set(def.id, n);
  const { quality, attrs } = origin === 'road' ? { quality: [] as Quality[], attrs: {} } : qualities(def, tier);
  const u = uid();
  st.item.run(u, owner, def.id, n, JSON.stringify(quality), JSON.stringify(attrs), origin, def.tradable ? 1 : 0, state, ts, ts);
  return u;
}
function rollCase(caseId: string): { def: ItemDef; tier: Tier } | null {
  const c = CASES.find((x) => x.id === caseId)!;
  const pool = casePoolFor(c.slots);
  let tier = weighted(TIERS.map((t) => [t, c.odds[t]] as const));
  for (let guard = 0; guard < 7; guard++) {
    const defs = tier === 'unobtainable' ? vaultUnobtainables() : pool.filter((d) => d.tier === tier);
    if (defs.length) return { def: pick(defs), tier };
    tier = TIERS[Math.max(0, TIERS.indexOf(tier) - 1)];
  }
  return null;
}
const roadDefs = ITEM_DEFS.filter((d) => !d.default && d.tier === 'common' && ['hat', 'face', 'back', 'beam'].includes(d.slot));

const SOLD = ITEM_DEFS.filter((d) => d.tradable && !d.default && d.tier !== 'unobtainable').filter((_, i) => i % 5 === 0).slice(0, 24);
const PRICE: Record<Tier, number> = { common: 24, uncommon: 45, rare: 110, epic: 320, legendary: 900, relic: 3400, unobtainable: 20_000 };

// ── Players ──────────────────────────────────────────────────────────────────
type P = { id: string; name: string; created: number; until: number; p: number; k: number; d: number; g: number; w: number; hs: number; xp: number; credits: number; last: number; best: number };
const players: P[] = [];
const PLAYERS = 260;

const tx = db.transaction(() => {
  db.prepare(`UPDATE instagib_meta SET v = ? WHERE k = 'achievements_at'`).run(String(now - 60 * DAY)); // today's prices have been there a while
  // Guests: a robot and a name, and most of them never make an account.
  for (let i = 0; i < 420; i++) {
    const made = now - Math.floor(88 * DAY * (1 - Math.sqrt(r()))) - Math.floor(r() * DAY), id = `guest-${i}`;
    if (made < now - COUNTED * DAY) { // the old game didn't know them again
      st.audit.run(made + 7 * MIN, 'match', '', 'Guest', '', JSON.stringify({ kills: 3, deaths: 9, won: false, headshots: 0, accuracy: 24, offline: false, xp: 0, mode: 'ffa', src: 'ws', durationMs: 6 * MIN, partial: r() < 0.14 }));
      continue;
    }
    db.prepare(`INSERT OR IGNORE INTO instagib_users (id, username, username_lower, pw_hash, pw_salt, created_at, is_guest) VALUES (?, ?, ?, '', '', ?, 1)`).run(id, `Guest ${i}`, `guest ${i}`, made);
    st.audit.run(made, 'guest', id, '', '', '{}');
    const plays = r() < 0.64 ? 1 + Math.floor(r() * r() * 5) : 0;
    for (let j = 0; j < plays; j++) st.audit.run(Math.min(now - MIN, made + (j + 1) * 7 * MIN), 'match', id, '', '', JSON.stringify({ kills: Math.floor(r() * 9), deaths: Math.floor(r() * 15), won: false, headshots: 0, accuracy: Math.round(18 + r() * 25), offline: r() < 0.3, xp: 0, mode: 'ffa', src: 'ws', durationMs: 6 * MIN, partial: r() < 0.14 }));
    for (const [after, odds] of [[1, 0.17], [2 + Math.floor(r() * 5), 0.2]]) if (r() < odds && made + after * DAY < now) st.audit.run(made + after * DAY, 'login', id, '', '', '{}');
    if (r() < 0.3) st.audit.run(made + 2 * MIN, 'case.open', id, '', '', JSON.stringify({ case: 'hat', free: true, cost: 0 }));
  }
  for (let i = 0; i < PLAYERS; i++) {
    // Signups skew recent (growth): 90 days × (1 − √u).
    const created = now - Math.floor(90 * DAY * (1 - Math.sqrt(r()))) - Math.floor(r() * DAY);
    const oneAndDone = r() < 0.28;
    const life = oneAndDone ? r() * 1.5 * DAY : -Math.log(1 - r()) * 28 * DAY;
    const name = nameFor(i);
    const id = `demo-${i.toString().padStart(4, '0')}`;
    st.user.run(id, name, name.toLowerCase(), 'x', 'y', created);
    players.push({ id, name, created, until: created + life, p: 0.25 + r() * 0.6, k: 0, d: 0, g: 0, w: 0, hs: 0, xp: 0, credits: 300, last: created, best: 0 });
    st.audit.run(created, 'register', id, name, '', '{}');
  }

  for (const u of players) {
    for (let day = dayStartOf(u.created); day < now; day += DAY) {
      if (day > u.until) break;
      if (r() > u.p * (weekend(day) ? 1.25 : 1)) continue;
      const login = Math.min(now - MIN, Math.max(u.created, atHour(day)));
      st.audit.run(login, 'login', u.id, u.name, '', '{}');
      const games = 1 + Math.floor(-Math.log(1 - r()) * 2.4);
      let ts = login;
      for (let j = 0; j < games && ts < now - 20 * MIN; j++) {
        const mode = weighted(MODES);
        const offline = mode === 'practice';
        const partial = !offline && r() < 0.07;
        const [mu, sd] = LEN_MIN[mode] ?? [6, 1.5];
        const lenMin = partial ? clamp(mu * (0.2 + r() * 0.6), 0.6, 12) : clamp(mu + gauss() * sd, 1.8, 16);
        ts += Math.floor(lenMin * MIN + r() * 4 * MIN);
        if (ts >= now) break;
        const kills = Math.max(0, Math.round((mode === 'duel' ? 9 : 13) * (lenMin / mu) * (0.4 + r() * 1.2)));
        const deaths = Math.max(0, Math.round(kills * (0.5 + r() * 1.1)));
        const won = !partial && r() < (mode === 'duel' ? 0.5 : mode === 'tdm' ? 0.5 : 0.18);
        const xp = Math.round((offline ? 40 : 90) + kills * 9 + (won ? 60 : 0) + r() * 40);
        const credits = offline ? Math.floor(xp * CREDITS_PER_XP * 0.5) : Math.floor(xp * CREDITS_PER_XP) + (r() < 0.12 ? 50 : 0);
        const hs = Math.floor(kills * (0.15 + r() * 0.2));
        const detail: Record<string, unknown> = {
          kills, deaths, won, headshots: hs, accuracy: Math.round(28 + r() * 38), offline, xp, credits,
          mode: offline ? undefined : mode, src: offline ? 'post' : 'ws',
        };
        if (!offline) {
          detail.durationMs = Math.round(lenMin * MIN);
          if (!partial) detail.matchMs = Math.round(lenMin * MIN);
          detail.partial = partial;
        }
        st.audit.run(ts, 'match', u.id, u.name, '', JSON.stringify(detail));
        u.g++; u.k += kills; u.d += deaths; u.hs += hs; u.xp += xp; u.credits += credits; u.last = ts; u.best = Math.max(u.best, Math.min(kills, 4 + Math.floor(r() * 12)));
        if (won) u.w++;

        // A guest in the same lobby now and then (no account).
        if (!offline && r() < 0.35) {
          st.audit.run(ts, 'match', '', 'Guest', '', JSON.stringify({ kills: Math.floor(r() * 10), deaths: Math.floor(r() * 14), won: false, headshots: 0, accuracy: Math.round(20 + r() * 30), offline: false, xp: 0, mode, src: 'ws', durationMs: Math.round(lenMin * MIN * (0.5 + r() * 0.5)), partial: r() < 0.1 }));
        }
        // Economy after the match.
        if (r() < 0.32) {
          const caseId = weighted([['hat', 3], ['weapon', 3.4], ['accessory', 2.2], ['taunt', 1.6], ['vault', 0.6]] as const);
          const pay = caseId === 'vault' ? 'credits' : weighted([['credits', 6], ['daily', 3], ['roll', 1.5]] as const);
          const cost = pay === 'credits' ? (caseId === 'vault' ? 600 : 150) : 0;
          if (u.credits >= cost) {
            const roll = rollCase(caseId);
            if (roll) {
              u.credits -= cost;
              const item = mint(u.id, roll.def, roll.tier, 'case', ts + 5000, r() < 0.05 ? 'listed' : 'owned');
              if (r() < 0.12) db.prepare(`INSERT INTO instagib_market (uid, seller_id, price, created_at) VALUES (?, ?, ?, ?)`).run(item, u.id, Math.max(5, Math.round(PRICE[roll.tier] * (0.8 + r()))), ts);
              st.audit.run(ts + 5000, 'case.open', u.id, u.name, item, JSON.stringify({ case: caseId, def: roll.def.id, tier: roll.tier, free: cost === 0, pay, cost, repeat: r() < 0.16 }));
            }
          }
        }
        if (r() < 0.05) {
          const def = pick(SOLD);
          const price = Math.max(5, Math.round(PRICE[def.tier] * (0.7 + r() * 0.7) * (r() < 0.03 ? 8 : 1)));
          st.audit.run(ts + 9000, 'market.list', u.id, u.name, 'x', JSON.stringify({ price, fee: Math.max(1, Math.round(price * 0.02)) }));
          if (r() < 0.7) st.audit.run(Math.min(now - MIN, ts + 9000 + Math.floor(r() * DAY)), 'market.sale', pick(players).id, '', u.id, JSON.stringify({ def: def.id, price, tax: Math.max(1, Math.ceil(price * 0.1)) }));
        }
        if (r() < 0.04) st.audit.run(ts + 11_000, 'item.buy', u.id, u.name, 'x', JSON.stringify({ def: pick(SOLD).id, price: 250 + 50 * Math.floor(r() * 12) }));
        if (r() < 0.03) st.audit.run(ts + 13_000, 'weekly.medal', u.id, u.name, '', JSON.stringify({ medal: 2, credits: 50 + 50 * Math.floor(r() * 3) }));
        if (mode === 'ranked') {
          const winnerRating = 1000 + Math.floor(r() * 500);
          st.audit.run(ts, 'ranked.match', u.id, u.name, pick(players).id, JSON.stringify({ winnerRating, loserRating: winnerRating + (r() < 0.68 ? -1 : 1) * Math.floor(20 + r() * 200), dW: 12, dL: -12 }));
        }
        if (r() < 0.025) st.audit.run(ts + 12_000, 'trade.accept', u.id, u.name, pick(players).id, '{}');
        if (r() < 0.035) {
          const gained = 8 + Math.floor(r() * 120);
          u.credits += gained;
          st.audit.run(ts + 15_000, 'item.salvage', u.id, u.name, u.id, JSON.stringify({ n: 1 + Math.floor(r() * 4), gained }));
        }
      }
    }
    // Career Road commons for the regulars.
    for (let n = Math.floor(u.g / 25); n > 0; n--) mint(u.id, pick(roadDefs), 'common', 'road', u.created + r() * (u.last - u.created));
    const level = levelForXp(u.xp);
    st.stats.run(u.id, u.name, u.k, u.d, u.g, u.w, u.hs, u.k * 3 + u.d, u.k, u.g ? 38 + r() * 34 : 0, u.best, u.created, u.last, u.xp, level, Math.max(0, u.credits), Math.floor(r() * 4));
  }

  // This week's challenge.
  const week = weekOf(now), run = db.prepare(`INSERT OR IGNORE INTO instagib_weekly_runs (player_id, week, points, score, medal, tries, at, ticks, rules, late, parted, hidden, paid) VALUES (?, ?, ?, ?, ?, ?, ?, 3600, 1, ?, ?, ?, ?)`);
  for (const [w, many] of [[week, 26], [week - 1, 41]] as const) for (let i = 0; i < many; i++) {
    const score = Math.round(12 + r() * 40), medal = score > 46 ? 4 : score > 38 ? 3 : score > 28 ? 2 : score > 18 ? 1 : 0;
    run.run(players[(i * 7 + (w % 5)) % PLAYERS].id, w, score, score, medal, 1 + Math.floor(r() * 9), Math.min(now - MIN, weekStart(w) + r() * 4 * DAY), i === 4 ? 2400 : 0, i === 9 ? 1312 : null, 0, medal * 50);
  }

  // Staff one-offs + an admin credit grant or two.
  const whales = [...players].sort((a, b) => b.g - a.g).slice(0, 6);
  for (const w of whales.slice(0, 3)) {
    const def = pick(ITEM_DEFS.filter((d) => d.slot === 'hat' && d.tradable && !d.default));
    const t = now - Math.floor(r() * 20 * DAY);
    mint(w.id, def, 'legendary', 'admin', t);
    st.audit.run(t, 'admin.mint', 'opsdeck', 'opsdeck', w.id, JSON.stringify({ def: def.id, n: 1 }));
  }
  st.audit.run(now - 6 * DAY, 'admin.grant_econ', 'opsdeck', 'opsdeck', whales[0].id, JSON.stringify({ credits: 2500, rolls: 5 }));

  // Redeem codes.
  const codes = [
    { code: 'LAUNCH-WEEK', note: 'Season 0 launch thank-you', reward: { credits: 500, rolls: 3 }, max: 0, min: 0, at: now - 84 * DAY, exp: now - 70 * DAY, share: 0.4 },
    { code: 'RAILDAY-2026', note: 'Community tournament', reward: { credits: 250, items: [{ def: 'hat.tophat', quality: ['unusual'], attrs: { effect: 'fx.sunbeams' }, bound: true }] }, max: 150, min: 5, at: now - 30 * DAY, exp: 0, share: 0.18 },
    { code: 'TRACKED-TEST', note: 'Tracked finish playtest', reward: { items: [{ def: 'gun.toxic', quality: ['strange'], attrs: { kills: 0 } }] }, max: 40, min: 10, at: now - 9 * DAY, exp: now + 5 * DAY, share: 0.06 },
    { code: 'DISCORD-1K', note: 'Discord hit 1,000 members', reward: { credits: 1000 }, max: 1000, min: 0, at: now - 3 * DAY, exp: now + 11 * DAY, share: 0.22 },
  ];
  for (const c of codes) {
    let uses = 0;
    for (const u of players) {
      if (u.created > (c.exp || now) || u.until < c.at || r() > c.share) continue;
      if (c.max && uses >= c.max) break;
      const t = Math.max(c.at, u.created) + Math.floor(r() * Math.max(DAY, Math.min(c.exp || now, now) - Math.max(c.at, u.created)));
      if (t >= now) continue;
      uses++;
      st.redeem.run(c.code, u.id, t);
      st.audit.run(t, 'code.redeem', u.id, u.name, c.code, JSON.stringify({ credits: (c.reward as { credits?: number }).credits ?? 0, rolls: (c.reward as { rolls?: number }).rolls ?? 0 }));
    }
    st.code.run(c.code, JSON.stringify(c.reward), c.note, c.max, uses, c.exp, c.min, c.code === 'LAUNCH-WEEK' ? 0 : 1, 'opsdeck', c.at);
  }

  // Feedback.
  const FB: [string, string, string, string][] = [
    ['bug', 'Rail beam invisible on Causeway skybox', 'Beam colour Arc Blue disappears against the blue sky near the north tower.', 'open'],
    ['bug', 'Tracked counter shows 000000 after trade', 'Traded a Tracked finish and it reset to zero on my side until I relogged.', 'ack'],
    ['feature', 'Spectator mode for duels', 'Would love to watch ranked duels between friends.', 'open'],
    ['feature', 'Crosshair editor', 'Please let us pick a dot / cross / circle crosshair.', 'resolved'],
    ['general', 'Movement feels amazing', 'Strafe jumping on Reactor is so good. Thanks!', 'resolved'],
    ['bug', 'Stuck on podium screen', 'After the match the podium never went away, had to refresh.', 'open'],
    ['bug', 'Hat clips through visor', 'The Captain’s Tricorn clips into the Sovereign Visor.', 'ack'],
    ['feature', 'Trade history export', 'A CSV of my trades would be handy.', 'open'],
    ['general', 'bestgame!!!', 'buy cheap credits at …', 'spam'],
    ['bug', 'Sound cuts out on alt-tab', 'Audio doesn’t come back after tabbing out mid-match.', 'open'],
    ['feature', 'More Anomalous taunt effects', 'Sakura Drift on emotes is great — more please.', 'open'],
  ];
  FB.forEach(([type, title, body, status], i) => {
    const u = pick(players);
    const t = now - Math.floor((i + 1) * 2.7 * DAY * r()) - Math.floor(r() * DAY);
    st.feedback.run(t, u.id, u.name, type, title, body, status, t);
  });

  // Reports, with what the server would have seen, and what staff did before.
  const report = db.prepare(`INSERT INTO instagib_reports (at, reporter_id, target_id, target_name, reason, weight, facts, closed_at, closed_by, outcome) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const action = db.prepare(`INSERT INTO instagib_staff_actions (at, player_id, kind, reason, until, note, prior, done_by, undone_at, undone_by) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const active = [...players].filter((p) => p.g > 12).sort((a, b) => b.last - a.last);
  const career = (p: P) => ({ level: levelForXp(p.xp), games: p.g, kills: p.k, deaths: p.d, headshots: p.hs, accuracy: 0.34 + (p.p % 0.2), since: p.created });
  const HOUR = 60 * MIN;
  type Seen = { mode?: string; map?: string; secs?: number; kills?: number; deaths?: number; headshots?: number; shots?: number; hits?: number; streak?: number; sight?: [number, number]; idle?: number; left?: string };
  const seen = (began: number, m: Seen) => ({
    mode: m.mode ?? 'ffa', map: m.map ?? 'causeway', ranked: m.mode === 'duel', began, secs: m.secs ?? 280, frags: (m.kills ?? 9) + 2, best: Math.max(25, (m.kills ?? 9) + 2), kills: m.kills ?? 9, deaths: m.deaths ?? 11,
    headshots: m.headshots ?? 2, shots: m.shots ?? 60, hits: m.hits ?? 22, streak: m.streak ?? 3, sight: m.sight ? { n: m.sight[0], ms: m.sight[1] } : { n: m.kills ?? 9, ms: 610 }, ping: 24 + Math.floor(r() * 60), left: m.left ?? '', idle: m.idle ?? 0, sameNet: false,
  });
  const tell = (ago: number, by: P | null, about: P, reason: string, facts: object, closed = 0, outcome = '') => report.run(now - ago, by?.id ?? '', about.id, about.name, reason, by ? 1 : 0.5, JSON.stringify({ career: career(about), ...facts }), closed ? now - closed : 0, closed ? 'opsdeck' : '', outcome);
  const [cheat, talker, leaver, ...others] = active;
  const quick = seen(now - 26 * MIN, { map: 'reactor', secs: 412, kills: 31, deaths: 2, headshots: 24, shots: 37, hits: 34, streak: 17, sight: [29, 118] });
  const again = seen(now - 3 * HOUR, { map: 'derrick', secs: 365, kills: 27, deaths: 3, headshots: 19, shots: 33, hits: 29, streak: 14, sight: [25, 131] });
  tell(19 * MIN, others[0], cheat, 'cheating', { match: quick });
  tell(20 * MIN, others[1], cheat, 'cheating', { match: quick });
  tell(22 * MIN, null, cheat, 'cheating', { match: { ...quick, secs: 230, kills: 16 } });
  tell(3 * HOUR - 6 * MIN, others[2], cheat, 'cheating', { match: again });
  const chat = [{ at: now - 74 * MIN, text: 'uninstall' }, { at: now - 73 * MIN, text: 'you are so bad it hurts' }, { at: now - 71 * MIN, text: 'report me then' }];
  tell(70 * MIN, others[3], talker, 'chat', { match: seen(now - 78 * MIN, { mode: 'tdm', map: 'containeryard' }), chat });
  tell(69 * MIN, others[4], talker, 'chat', { match: seen(now - 78 * MIN, { mode: 'tdm', map: 'containeryard' }), chat });
  tell(5 * HOUR, others[5], leaver, 'leaving', { match: seen(now - 5 * HOUR - 4 * MIN, { mode: 'duel', map: 'backrooms', secs: 96, kills: 2, deaths: 9, left: 'quit' }) });
  tell(9 * DAY, others[6], talker, 'chat', { chat: [{ at: now - 9 * DAY - MIN, text: 'lol noob', menu: true }] }, 8 * DAY, 'acted');
  tell(2 * HOUR, null, others[10], 'stick', { match: { ...seen(now - 2 * HOUR - 5 * MIN, { kills: 21, deaths: 12 }), odd: true } }); // by the server
  tell(15 * DAY, others[7], others[8], 'cheating', { match: seen(now - 15 * DAY - 5 * MIN, { kills: 18, deaths: 9 }) }, 14 * DAY, 'nothing');
  action.run(now - 8 * DAY, talker.id, 'warn', 'chat', 0, 'Second time this month.', '{}', 'opsdeck', 0, '');
  action.run(now - 40 * DAY, talker.id, 'mute', 'chat', now - 39 * DAY, '', '{}', 'opsdeck', 0, '');
  action.run(now - 12 * DAY, others[9].id, 'suspend', 'matches', 0, 'The same two accounts, 40 duels in a row.', '{}', 'opsdeck', now - 11 * DAY, 'opsdeck');
  st.audit.run(now - 8 * DAY, 'admin.warn', 'opsdeck', 'opsdeck', talker.id, JSON.stringify({ reason: 'chat' }));
  st.audit.run(now - 12 * DAY, 'admin.suspend', 'opsdeck', 'opsdeck', others[9].id, JSON.stringify({ reason: 'matches', length: 'good' }));
  st.audit.run(now - 11 * DAY, 'admin.undo', 'opsdeck', 'opsdeck', others[9].id, JSON.stringify({ was: 'suspend' }));
  // Names that get past the filter and still need a look.
  for (const [i, name] of ['Instagib_Support', 'big_ass_beam'].entries()) st.user.run(`demo-name-${i}`, name, name.toLowerCase(), 'x', 'y', now - (i + 1) * 9 * HOUR);
  // Letters: a few new passwords a day, some that never arrived.
  const day0 = dayStartOf(now);
  for (let d = 0; d < 20; d++) for (let i = 0; i < 6; i++) st.audit.run(Math.min(now - MIN, atHour(day0 - d * DAY)), 'mail', '', '', '', JSON.stringify({ kind: 'reset', result: (d === 1 && i < 3) || (d === 9 && i < 1) ? 'bounced' : 'sent' }));
  // First steps on the page, by where they played it.
  for (let d = 0; d < 90; d++) {
    const visits = Math.round(150 * (1 - d / 130) * (weekend(day0 - d * DAY) ? 1.3 : 1) * (0.8 + r() * 0.4));
    for (let i = 0; i < visits; i++) {
      const src = r() < 0.38 ? 'wavedash' : 'web';
      const t = atHour(day0 - d * DAY);
      if (t >= now) continue;
      st.audit.run(t, 'funnel', '', '', '', JSON.stringify({ step: 'menu', src }));
      if (r() < 0.56) st.audit.run(t + MIN, 'funnel', '', '', '', JSON.stringify({ ...(r() < 0.7 ? { step: 'match_start', mode: r() < 0.16 ? (r() < 0.6 ? 'solo' : 'challenge') : 'ffa' } : { step: 'practice_start', mode: 'training' }), src }));
    }
  }

  // What the server only counts: per day, no log behind it.
  const total = db.prepare(`INSERT INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET n = n + excluded.n`);
  const error = db.prepare(`INSERT INTO instagib_browser_errors (day, what, place, n) VALUES (?, ?, ?, ?)`);
  const MAPS: [string, number, number, number][] = [['causeway', 1, 0.05, 0.05], ['reactor', 0.86, 0.06, 0.07], ['containeryard', 0.62, 0.07, 0.06], ['derrick', 0.5, 0.08, 0.05], ['backrooms', 0.34, 0.07, 0.17], ['nuketown', 0.4, 0.06, 0.1], ['library', 0.3, 0.08, 0.06], ['lounge', 0.22, 0.09, 0.07], ['deepend', 0.18, 0.21, 0.06]]; // how much people like it, who leaves, who is hit coming back
  const spread = (day: number, key: string, n: number, parts: number[]) => parts.forEach((p, i) => { const x = Math.round((n * p * (0.85 + r() * 0.3)) / parts.reduce((a, b) => a + b, 0)); if (x) total.run(day, `${key}.${i}`, x); });
  db.prepare(`INSERT OR REPLACE INTO instagib_meta (k, v) VALUES ('counted_since', ?)`).run(String(day0 / DAY - COUNTED + 1));
  for (let d = 0; d < Math.min(180, COUNTED); d++) {
    const day = day0 / DAY - d, busy = Math.max(0.12, 1 - d / 150) * (weekend(day * DAY) ? 1.3 : 1) * (0.88 + r() * 0.24) * (d ? 1 : 0.6);
    for (const [map, liked, leave, soon] of MAPS) {
      for (const [mode, w, seats] of [['ffa', 9, 6], ['tdm', 4, 8], ['duel', 4, 2], ['hill', 2, 7], ['ranked', 3, 2]] as const) {
        const n = Math.round(w * liked * busy * (0.8 + r() * 0.4));
        if (!n) continue;
        const sat = Math.round(n * seats * 1.1), died = Math.round(n * seats * 9), fair = mode === 'duel' ? 0.3 : mode === 'ranked' ? 0.36 : 0.44, close = Math.round(n * fair), near = Math.round((n - close) * 0.6);
        for (const [key, v] of [['n', n], ['ms', n * LEN_MIN[mode][0] * MIN * (0.9 + r() * 0.2)], ['seats', sat], ['left', Math.round(sat * leave * (mode === 'duel' ? 1.6 : 1))], ['close', close], ['near', near], ['far', n - close - near], ['deaths', died], ['soon', Math.round(died * soon * (mode === 'tdm' ? 1.2 : 1))]] as const) {
          if (!v) continue;
          total.run(day, `map.${map}.${key}`, v);
          total.run(day, `mode.${mode}.${key}`, v);
        }
      }
      const offered = Math.round(90 * busy * (0.8 + r() * 0.4));
      total.run(day, `map.${map}.offered`, offered);
      total.run(day, `map.${map}.picked`, Math.round(offered * 0.52 * liked));
    }
    for (const [level, much, minute] of [[0, 30, 1.6], [1, 34, 2.4], [2, 20, 3.1], [3, 12, 3.9]] as const) {
      for (const [group, part, good] of [['keys', 0.82, 1], ['pad', 0.05, 0.42], ['help', 0.1, 0.47], ['gyro', 0.03, 0.68]] as const) {
        const n = Math.round(much * part * busy * (0.7 + r() * 0.6));
        if (!n) continue;
        const min = n * 5.2, kills = Math.round(min * minute * good * (0.92 + r() * 0.16)), shots = Math.round((min * minute * good) / (0.24 * good ** 0.4));
        for (const [key, v] of [['n', n], ['ms', min * MIN], ['shots', shots], ['hits', Math.round(kills * 1.04)], ['kills', kills], ['deaths', Math.round((min * 2.3) / (0.6 + 0.4 * good))]] as const) total.run(day, `aim.${group}.${level}.${key}`, v);
      }
    }
    if (r() < 0.12) total.run(day, 'aim.odd', 1);
    spread(day, 'ranked.wait', 40 * busy, [14, 11, 8, 4, 2]);
    spread(day, 'ranked.apart', 20 * busy, [9, 7, 5, 2, 1]);
    total.run(day, 'ranked.gaveup', Math.round(9 * busy));
    for (const [from, w] of [['wavedash', 57], ['search', 34], ['direct', 58], ['link', 17], ['invite', 12]] as const) total.run(day, `from.${from}`, Math.round(w * busy * (0.8 + r() * 0.4)));
    const visits = 150 * busy;
    for (const [id, w] of [['chrome', 61], ['edge', 12], ['firefox', 11], ['safari', 8], ['opera', 7], ['samsung', 1]] as const) total.run(day, `browser.${id}`, Math.max(1, Math.round((visits * w) / 100)));
    for (const [id, w] of [['windows', 71], ['mac', 15], ['linux', 4], ['chromeos', 5], ['android', 3], ['ios', 2]] as const) total.run(day, `system.${id}`, Math.max(1, Math.round((visits * w) / 100)));
    spread(day, 'menuload', visits, [22, 38, 25, 10, 4, 1]);
    const ran = visits * 0.5;
    spread(day, 'matchload', ran, [12, 30, 33, 16, 7, 2]);
    spread(day, 'fps', ran, d < 20 ? [3, 9, 41, 24, 23] : [5, 13, 40, 22, 20]);
    spread(day, 'fpslow', ran, [11, 23, 38, 16, 12]);
    for (const [look, w, slow] of [['full', 0.62, 0.09], ['own', 0.13, 0.14], ['fast', 0.25, 0.22]] as const) {
      total.run(day, `look.${look}`, Math.round(ran * w));
      total.run(day, `look.${look}.slow`, Math.round(ran * w * slow));
    }
    total.run(day, 'tech.slow', Math.floor(r() * 5));
    if (r() < 0.2) total.run(day, 'tech.errors', 1);
    let broke = 0;
    for (const [what, place, w] of [['TypeError: Cannot read properties of null (reading “…”)', 'InstagibClient', 1.6], ['WebGL: CONTEXT_LOST_WEBGL: loseContext: context lost', '', 1.1], ['Error: Failed to fetch dynamically imported module: (address)', 'index', d < 6 ? 3 : 0.3], ['NotAllowedError: The request is not allowed by the user agent', 'audio', 0.6], ['RangeError: Maximum call stack size exceeded', 'weekly', d < 2 ? 2 : 0]] as const) {
      const n = Math.floor(r() * 2 * w + w / 2);
      if (!n) continue;
      if (d < 30) error.run(day, what, place, n);
      broke += n;
    }
    if (broke) total.run(day, 'tech.crash', broke);
  }

  // Nine days of per-minute concurrency, following the same prime-time curve and growth.
  const peakW = Math.max(...HOUR_W);
  for (let t = now - 9 * DAY; t <= now; t += MIN) {
    const h = new Date(t).getUTCHours() + new Date(t).getUTCMinutes() / 60;
    const w = HOUR_W[Math.floor(h)] + (HOUR_W[(Math.floor(h) + 1) % 24] - HOUR_W[Math.floor(h)]) * (h % 1);
    const growth = 0.85 + 0.15 * ((t - (now - 9 * DAY)) / (9 * DAY));
    const online = Math.max(0, Math.round((4 + 58 * (w / peakW)) * growth * (weekend(t) ? 1.18 : 1) + gauss() * 2.2));
    const inMatch = Math.max(0, Math.min(online, Math.round(online * (0.66 + r() * 0.12))));
    st.conc.run(t, online, inMatch, Math.max(inMatch > 0 ? 1 : 0, Math.round(inMatch / (4.5 + r()))));
  }
});
tx();

const m = db.prepare(`SELECT COUNT(*) AS n FROM instagib_audit WHERE event = 'match'`).get() as { n: number };
const it = db.prepare(`SELECT COUNT(*) AS n FROM instagib_items`).get() as { n: number };
console.log(`seeded ${PLAYERS} players, ${m.n} matches, ${it.n} items, 9d of concurrency → ${abs}`);
