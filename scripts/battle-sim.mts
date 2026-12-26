// What a case battle is worth (docs/hub.md, "The case battle"): for both the same, and the
// same as opening the cases oneself, equal ones included. Drawn with the real drawBattle and
// put beside the numbers worked out exactly.
//
//   node --import tsx scripts/battle-sim.mts [battles, 1000000] [case]
//
// Each case is a process of its own. A battle of five rounds is counted as one of one and
// one of three too: its first round, and its first three.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { drawBattle } from '../src/game/hub/battle';
import { HUB_BATTLE } from '../src/game/hub/protocol';
import { caseDef, defsForTier, poolFor, rollCase } from '../src/game/items/roll';
import { CASES, luckAfter, NO_LUCK, promisedTier, TIER_META, TIERS, type CaseDef } from '../src/game/items/types';

const [battles, only] = [Number(process.argv[2]) || 1_000_000, process.argv[3]];
const draw = (n: number): number => Math.floor(Math.random() * n);

// Value → chance, for one case with its plain odds.
function values(c: CaseDef): Map<number, number> {
  const out = new Map<number, number>();
  for (const t of TIERS) {
    if (c.odds[t] <= 0) continue;
    const v = TIER_META[defsForTier(c, t, poolFor(c)).tier].salvage;
    out.set(v, (out.get(v) ?? 0) + c.odds[t]);
  }
  return out;
}
const plus = (a: Map<number, number>, b: Map<number, number>): Map<number, number> => {
  const out = new Map<number, number>();
  for (const [x, p] of a) for (const [y, q] of b) out.set(x + y, (out.get(x + y) ?? 0) + p * q);
  return out;
};

function one(c: CaseDef): void {
  const per = HUB_BATTLE.rounds.map((rounds) => ({ rounds, a: 0, b: 0, aa: 0, own: 0, won: 0, lost: 0, tie: 0 }));
  for (let i = 0; i < battles; i++) {
    const { rounds } = drawBattle(c.id, 5, draw);
    let [a, b] = [0, 0];
    rounds.forEach((r, n) => {
      a += r.a.value;
      b += r.b.value;
      const s = per.find((x) => x.rounds === n + 1);
      if (!s) return;
      const [gotA, gotB] = a > b ? [a + b, 0] : a < b ? [0, a + b] : [a, b];
      s.a += gotA;
      s.b += gotB;
      s.aa += gotA * gotA;
      s.own += a;
      if (a > b) s.won += 1;
      else if (a < b) s.lost += 1;
      else s.tie += 1;
    });
  }
  const chance = values(c);
  let sums = new Map([[0, 1]]);
  for (let n = 1; n <= 5; n++) {
    sums = plus(sums, chance);
    const s = per.find((x) => x.rounds === n);
    if (!s) continue;
    const exact = [...sums].reduce((t, [v, p]) => t + v * p, 0);
    const tie = [...sums.values()].reduce((t, p) => t + p * p, 0);
    const [mean, off] = [s.a / battles, Math.sqrt((s.aa / battles - (s.a / battles) ** 2) / battles)];
    const f = (x: number): string => x.toFixed(2).padStart(8);
    const pc = (x: number): string => `${((100 * x) / battles).toFixed(2)} %`.padStart(8);
    console.log(`${c.name.padEnd(11)} ${n} ${f(c.cost * n)} | ${f(mean)} ${f(s.b / battles)} ±${off.toFixed(2)} | ${f(s.own / battles)} ${f(exact)} | ${pc(s.won)} ${pc(s.lost)} ${pc(s.tie)} ${(100 * tie).toFixed(2)} %`);
  }
  // Opened oneself the promises help: what a battle does without.
  let [luck, sum] = [NO_LUCK, 0];
  for (let i = 0; i < battles; i++) {
    const { tier } = rollCase(c, draw, { minTier: promisedTier(luck) })!;
    luck = luckAfter(luck, tier);
    sum += TIER_META[tier].salvage;
  }
  console.log(`${c.name.padEnd(11)} opened oneself, with the promises: ${(sum / battles).toFixed(2)} a case for ${c.cost}`);
}

const c = only && caseDef(only);
if (c) one(c);
else {
  console.log(`${battles.toLocaleString('en-US')} battles a line. Coins' worth in Salvage.\n`);
  console.log(`case     rounds   pays | who asked   other        | own cases    exact | asked won other won    equal  exact`);
  const waiting = CASES.map((x) => x.id);
  const next = async (): Promise<void> => {
    for (let id = waiting.shift(); id; id = waiting.shift()) {
      const child = spawn(process.execPath, ['--import', 'tsx', import.meta.filename, String(battles), id], { stdio: ['ignore', 'pipe', 'inherit'] });
      let text = '';
      child.stdout.on('data', (d) => { text += d; });
      const code = await new Promise((r) => child.once('close', r));
      if (code !== 0) process.exitCode = 1;
      process.stdout.write(text);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, Math.max(1, availableParallelism() - 2)) }, next));
}
