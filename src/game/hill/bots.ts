// Where a bot wants to be in King of the Hill: on the hill in play, and in time
// on the way to the next one. Everybody but the one who holds it leaves when the
// walk there would no longer pay; the holder stays for the last points.
// THREE-free.
import type { BotObjective } from '../bot-brain';
import * as Math from '../sim-math';
import type { Vec3 } from '../types';
import type { Hill } from './hills';
import type { HillRules } from './rules';

const PACE = 6.5; // m of straight line a bot makes in a second
const HOLDER_LEAVES_MS = 1_200;
const FIGHTER_LEAVES_MS = 3_000;

const goals = new WeakMap<Hill, BotObjective>();
const goalOf = (h: Hill): BotObjective => {
  let g = goals.get(h);
  if (!g) goals.set(h, (g = { pos: { x: h.x, y: h.y, z: h.z }, radius: Math.min(h.w, h.d) / 2, w: h.w, d: h.d }));
  return g;
};

// Two bots never decide alike: a number from 0 to 1, the same for one hill.
function mood(id: string, turn: number): number {
  let h = turn * 2654435761;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export function hillGoal(r: HillRules, now: number, bot: { id: string; side: string; pos: Vec3 }): BotObjective {
  const left = r.movesAt - now;
  if (!r.showsNext) return goalOf(r.hill);
  const next = goalOf(r.hills[r.next]);
  if (r.on.includes(bot.id)) return left < (r.holder === bot.id ? HOLDER_LEAVES_MS : r.side === bot.side ? Infinity : FIGHTER_LEAVES_MS) ? next : goalOf(r.hill);
  const h = r.hill;
  const eta = (Math.hypot(h.x - bot.pos.x, h.z - bot.pos.z) / PACE) * 1000;
  return left < eta + 2_000 + mood(bot.id, r.movesAt) * 4_000 ? next : goalOf(r.hill);
}
