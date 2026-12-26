// First Steps + the free case after the first finished match. Runs inside
// recordMatch's transaction (db.ts), on its in-memory ledger, so a step and its
// XP are saved together or not at all. A finished step is a bit in
// `first_steps`; the first-match case is one more bit in the same column.
import { FIRST_STEPS, FIRST_STEPS_DONE, firstStepViews, type FirstStepView } from '../src/game/first-steps';
import { levelForXp, type XpLine } from '../src/game/progression';
import type { Statement } from 'better-sqlite3';
import { sqlite } from './sqlite';
import { FIRST_MATCH_CASES } from '../src/game/economy-numbers';

const FIRST_MATCH_CASE = 16;
const ALL = FIRST_STEPS_DONE | FIRST_MATCH_CASE;

// Called by db.ts once its tables exist. Accounts that were here before First
// Steps got their three free rolls up front and keep them, so they don't get
// the first-match case on top; anyone already past level 1 has done the steps.
export function ensureFirstStepsSchema(): void {
  const cols = new Set((sqlite.prepare(`PRAGMA table_info(instagib_stats)`).all() as { name: string }[]).map((r) => r.name));
  sqlite.transaction(() => {
    if (!cols.has('steps_frags')) sqlite.exec(`ALTER TABLE instagib_stats ADD COLUMN steps_frags INTEGER NOT NULL DEFAULT 0`);
    if (cols.has('first_steps')) return;
    sqlite.exec(`ALTER TABLE instagib_stats ADD COLUMN first_steps INTEGER NOT NULL DEFAULT 0`);
    for (const r of sqlite.prepare(`SELECT player_id AS id, total_xp AS xp FROM instagib_stats`).all() as { id: string; xp: number }[]) {
      sqlite.prepare(`UPDATE instagib_stats SET first_steps = ? WHERE player_id = ?`).run(levelForXp(r.xp) > 1 ? ALL : FIRST_MATCH_CASE, r.id);
    }
  })();
}

let stmts: { get: Statement<unknown[]>; set: Statement<unknown[]> } | null = null;
const st = () =>
  (stmts ??= {
    get: sqlite.prepare(`SELECT first_steps AS mask, steps_frags AS frags FROM instagib_stats WHERE player_id = ?`),
    set: sqlite.prepare(`UPDATE instagib_stats SET first_steps = ?, steps_frags = ? WHERE player_id = ?`),
  });
const read = (playerId: string): { mask: number; frags: number } =>
  (playerId ? (st().get.get(playerId) as { mask: number; frags: number } | undefined) : undefined) ?? { mask: 0, frags: 0 };

export type StepsInput = { kills: number; boosts?: number; finished?: boolean };
type Purse = { playerId: string; totalXp: number; freeRolls: number };

// Pay whatever this match completed. Returns the list as it now stands, or
// undefined when the player had already finished it before this match.
export function payFirstSteps(l: Purse, lines: XpLine[], m: StepsInput): FirstStepView[] | undefined {
  const cur = read(l.playerId);
  if ((cur.mask & ALL) === ALL) return undefined;
  const had = (cur.mask & FIRST_STEPS_DONE) === FIRST_STEPS_DONE;
  const frags = Math.min(10, cur.frags + Math.max(0, m.kills));
  let mask = cur.mask;
  for (const s of FIRST_STEPS) {
    if (mask & s.bit) continue;
    const ok = s.id === 'frag' ? frags >= 1 : s.id === 'frags10' ? frags >= s.goal : s.id === 'boost' ? (m.boosts ?? 0) > 0 : !!m.finished;
    if (!ok) continue;
    mask |= s.bit;
    l.totalXp += s.xp;
    lines.push({ key: 'steps', label: s.label, xp: s.xp });
  }
  if (m.finished && !(mask & FIRST_MATCH_CASE)) {
    mask |= FIRST_MATCH_CASE;
    l.freeRolls += FIRST_MATCH_CASES;
  }
  if (l.playerId && (mask !== cur.mask || frags !== cur.frags)) st().set.run(mask, frags, l.playerId);
  return had ? undefined : firstStepViews(mask, frags);
}

// The unfinished list for the menu; undefined once all four are done.
export function firstStepsOf(playerId: string): FirstStepView[] | undefined {
  const { mask, frags } = read(playerId);
  return (mask & FIRST_STEPS_DONE) === FIRST_STEPS_DONE ? undefined : firstStepViews(mask, frags);
}
