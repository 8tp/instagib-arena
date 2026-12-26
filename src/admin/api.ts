import { apiFetch } from '../backend';
// Admin console data layer: typed GETs for the metrics endpoints (server/db.ts +
// server/admin-metrics.ts) and the player search. Mutations stay on `econ`
// (src/economy/api.ts). Every route is under /api/admin (requireAdmin).
import type { GameId } from '../game/casino/rules';
import type { WeeklyId } from '../game/training/hud';
import { econ, mockOn } from '../economy/api';

export async function getJSON<T>(url: string): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const r = await apiFetch(url, { credentials: 'same-origin' });
    if (r.status === 403) return { ok: false, message: 'Your session is not an admin session. Sign in again.' };
    if (!r.ok) return { ok: false, message: `The server answered ${r.status}.` };
    return { ok: true, data: (await r.json()) as T };
  } catch {
    return { ok: false, message: 'Can’t reach the server. Check your connection and retry.' };
  }
}

export async function postJSON<T>(url: string, body: object): Promise<T | null> {
  try {
    const r = await apiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ── Shapes (mirror the server) ──────────────────────────────────────────────
export type MatchRow = {
  id: number;
  ts: number;
  playerId: string;
  playerName: string;
  kills: number;
  deaths: number;
  won: boolean;
  headshots: number;
  accuracy: number;
  offline: boolean;
  xp: number;
  credits?: number | null;
  durationMs?: number | null;
  partial?: boolean;
  mode: string | null;
};
// server/weekly.ts: weekStats, runsOf
export type WeeklyStats = { week: number; id: WeeklyId; players: number; guests: number; runs: number; hidden: number; paid: number; bronze: number; silver: number; gold: number; star: number };
export type WeeklyRun = { id: string; name: string; guest: number; score: number; medal: number; tries: number; at: number; ticks: number; late: number; parted: number | null; hidden: number; paid: number };

// server/casino-book.ts, staffTable
export type CasinoStaff = {
  isOpen: boolean;
  off: boolean; // CASINO=off: the switch does nothing
  days: number;
  games: { game: GameId; rounds: number; bet: number; paid: number; falls: number; pot: number | null }[];
  wins: { at: number; id: string; name: string; game: GameId; staked: number; won: number; jackpot: boolean }[];
  open: number;
};
export type OneSidedPair = { winner: string; winnerId: string; loser: string; loserId: string; games: number; wins: number; lastDay: string };

// ── Players (combobox) ──────────────────────────────────────────────────────
export type AdminPlayer = {
  id: string;
  userName: string;
  level: number;
  admin: boolean;
  verified: boolean;
  createdAt: number;
  lastSeen: number;
  credits: number;
  freeRolls: number;
  items: number;
  games: number;
  kills: number;
  deaths: number;
  wins: number;
};

// Typeahead. In the economy mock (?mockEconomy=1) there is no admin search
// endpoint, so fall back to the mock's player list with zeroed stats.
export async function searchPlayers(q: string, limit = 20): Promise<{ ok: true; players: AdminPlayer[] } | { ok: false; message: string }> {
  if (mockOn()) {
    const r = await econ.adminFindPlayers(q);
    if (!r.ok) return { ok: false, message: 'Search failed.' };
    return {
      ok: true,
      players: r.players.map((p) => ({ id: p.id, userName: p.userName, level: p.level, admin: !!p.admin, verified: false, createdAt: 0, lastSeen: p.lastSeen, credits: 0, freeRolls: 0, items: 0, games: 0, kills: 0, deaths: 0, wins: 0 })),
    };
  }
  const r = await getJSON<{ players: AdminPlayer[] }>(`/api/admin/players/search?q=${encodeURIComponent(q)}&limit=${limit}`);
  return r.ok ? { ok: true, players: r.data.players } : r;
}

export async function playerCard(key: string): Promise<AdminPlayer | null> {
  if (mockOn()) {
    const r = await searchPlayers(key, 1);
    return r.ok ? (r.players[0] ?? null) : null;
  }
  const r = await getJSON<{ player: AdminPlayer }>(`/api/admin/players/${encodeURIComponent(key)}/card`);
  return r.ok ? r.data.player : null;
}
