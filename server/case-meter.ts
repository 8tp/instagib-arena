// The case meter (src/game/case-meter.ts). Runs inside recordMatch's
// transaction on its in-memory ledger, like First Steps: the pip and the case
// it pays are saved together or not at all.
import type { Statement } from 'better-sqlite3';
import { METER, type MeterView } from '../src/game/case-meter';
import { BOT_MATCHES_A_DAY } from '../src/game/economy-numbers';
import { sqlite } from './sqlite';

export function ensureMeterSchema(): void {
  const cols = new Set((sqlite.prepare(`PRAGMA table_info(instagib_stats)`).all() as { name: string }[]).map((r) => r.name));
  const add = (name: string) => {
    if (!cols.has(name)) sqlite.exec(`ALTER TABLE instagib_stats ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
  };
  add('meter'); // pips filled, 0..2
  add('meter_day'); // UTC day (epoch days) of the last practice match that counted
  add('meter_day_n'); // how many counted that day
  add('meter_at'); // when the last practice match counted (ms)
}

type Row = { have: number; day: number; n: number; at: number };
let stmts: { get: Statement<unknown[]>; set: Statement<unknown[]> } | null = null;
const st = () =>
  (stmts ??= {
    get: sqlite.prepare(`SELECT meter AS have, meter_day AS day, meter_day_n AS n, meter_at AS at FROM instagib_stats WHERE player_id = ?`),
    set: sqlite.prepare(`UPDATE instagib_stats SET meter = ?, meter_day = ?, meter_day_n = ?, meter_at = ? WHERE player_id = ?`),
  });
const read = (playerId: string): Row => (st().get.get(playerId) as Row | undefined) ?? { have: 0, day: 0, n: 0, at: 0 };

// Matches without a real opponent that have counted today.
export function practiceToday(playerId: string, now: number): number {
  const r = read(playerId);
  return r.day === Math.floor(now / 86_400_000) ? r.n : 0;
}

export type MeterInput = {
  offline: boolean;
  finished?: boolean;
  shotsFired: number;
  now: number;
  presentMs?: number; // online: time in the match
  matchMs?: number; // online: how long the match ran
  metres?: number; // online: distance moved, as the server saw it
};

// On the server: there for most of the match, and playing it. Practice offline is
// reported by the client, so it only has to look played; the daily limit, which
// a match with nobody but server bots shares, bounds the rest.
export function matchCounts(d: MeterInput): boolean {
  if (!d.finished || d.shotsFired < METER.minShots) return false;
  if (d.offline && d.presentMs == null) return true;
  const present = d.presentMs ?? 0;
  return present >= METER.minMs && present >= (d.matchMs ?? 0) * METER.minShare && (d.metres ?? 0) >= METER.minMetres;
}

// Move the meter on by one match. Guests have nothing to fill.
export function fillMeter(l: { playerId: string; freeRolls: number }, d: MeterInput): MeterView | undefined {
  if (!l.playerId) return undefined;
  const r = read(l.playerId);
  const no: MeterView = { have: r.have, of: METER.of, counted: false };
  if (!matchCounts(d)) return no;
  if (d.offline) {
    const day = Math.floor(d.now / 86_400_000);
    if (r.day !== day) Object.assign(r, { day, n: 0 });
    if (r.n >= BOT_MATCHES_A_DAY || Math.abs(d.now - r.at) < METER.offlineGapMs) return no;
    r.n += 1;
    r.at = d.now;
  }
  r.have += 1;
  const cases = r.have >= METER.of ? 1 : 0;
  if (cases) r.have = 0;
  l.freeRolls += cases;
  st().set.run(r.have, r.day, r.n, r.at, l.playerId);
  return { have: r.have, of: METER.of, counted: true, ...(cases ? { cases } : {}) };
}

export function meterOf(playerId: string): MeterView | undefined {
  return playerId ? { have: read(playerId).have, of: METER.of } : undefined;
}
