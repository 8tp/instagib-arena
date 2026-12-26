// What a player really gets: made-up accounts play one hour a day through the
// real server code (recordMatch, the road, goals, achievements, the case meter,
// openCase, salvage) on a throwaway database. Nothing here models a rule; only
// how well people play is assumed, set to match the December 2026 audit (about
// 1,940 XP an hour with people, 370 alone with bots, ten matches an hour).
//   node --import tsx scripts/economy-sim.mts            (about a minute)
// Players open whatever is free, spend on standard cases as soon as they can,
// and salvage repeats. ⛁ = credits. They never buy the Vault or a chosen item.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAYERS = 240; // of each kind
const KINDS = [['Half with people, half alone with bots', 0.5], ['Always with people', 1], ['Always alone with bots', 0]] as const;
const HOURS = 20;
const PER_HOUR = 10;
const MARKS = [1, 5, 20];
// The audit's weekly headshots against frags: 0.42 with the line at 0.72 of the
// body, times the 0.78 of hits that stay headshots with the line at 0.78.
const HEAD_SHARE = 0.33;

type Row = {
  opens: number[]; // after each match, index 0 = before the first
  from: Record<string, number>; // where the opens came from: credits by source, free cases by source
  level: number[]; xp: number[];
  at: Record<number, { epic: boolean; legendary: boolean; relic: boolean; odd: boolean; paid: number; repeats: number; distinct: number; opens: number }>;
};

if (process.env.SIM_WORKER) {
  const rows = await run(Number(process.env.SIM_WORKER));
  process.stdout.write(`\n@@${JSON.stringify(rows)}`, () => process.exit(0));
} else {
  const t0 = Date.now();
  const me = fileURLToPath(import.meta.url);
  const parts = await Promise.all(
    KINDS.map((_, i) => new Promise<Row[]>((ok, no) => {
      const dir = mkdtempSync(join(tmpdir(), 'instagib-sim-'));
      const p = spawn(process.execPath, ['--import', 'tsx', me], {
        env: { ...process.env, DATA_DIR: dir, NODE_ENV: 'production', SIM_WORKER: String(i + 1) }, stdio: ['ignore', 'pipe', 'inherit'],
      });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.on('exit', (code) => {
        rmSync(dir, { recursive: true, force: true });
        const at = out.lastIndexOf('@@');
        if (code || at < 0) no(new Error(`worker ${i} failed`));
        else ok(JSON.parse(out.slice(at + 2)) as Row[]);
      });
    })),
  );
  console.log(`${PLAYERS} players of each kind, one hour a day, ${PER_HOUR} matches an hour. Took ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
  parts.forEach((rows, i) => report(rows, KINDS[i][0]));
}

async function run(worker: number): Promise<Row[]> {
  const people = KINDS[worker - 1][1];
  const db = await import('../server/db');
  const econ = await import('../server/economy');
  const { sqlite } = await import('../server/sqlite');
  const { itemDef } = await import('../src/game/items/catalog');
  const { KillXp } = await import('../src/game/kill-xp');
  sqlite.pragma('synchronous = OFF');
  let seed = worker * 7919;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const poisson = (mean: number) => {
    let k = 0;
    for (let p = rnd(); p > Math.exp(-mean); p *= rnd()) k += 1;
    return k;
  };
  const rank: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, relic: 5, unobtainable: 6 };
  const maps = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
  const START = Date.UTC(2027, 0, 4, 18); // a Monday
  const rows: Row[] = [];
  for (let n = 0; n < PLAYERS; n++) {
    const id = `s${worker}_${n}`;
    db.createUser({ id, username: id, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: START });
    const skill = Math.exp((rnd() + rnd() + rnd() - 1.5) * 0.9); // about 0.5 to 2, middle 1
    const row: Row = { opens: [], from: {}, level: [], xp: [], at: {} };
    const held = new Map<string, number>();
    const from = (what: string, n: number) => (row.from[what] = (row.from[what] ?? 0) + n);
    from('⛁ starting', econ.econState(id).credits);
    from('starting case', econ.econState(id).freeRolls);
    let paid = 0; // ⛁ earned by playing and from repeats
    const seen = { epic: false, legendary: false, relic: false, odd: false };
    let opens = 0;
    let repeats = 0;
    let now = START;
    const open = (pay: 'credits' | 'roll' | 'daily'): boolean => {
      const r = econ.openCase(id, ['hat', 'weapon', 'accessory', 'taunt'][Math.floor(rnd() * 4)], pay, now);
      if (!r.ok) return false;
      opens += 1;
      if (pay === 'daily') from('daily case', 1);
      const k = rank[r.tier];
      seen.epic ||= k >= 3;
      seen.legendary ||= k >= 4;
      seen.relic ||= k >= 5;
      seen.odd ||= r.item.quality.includes('unusual');
      const had = held.get(r.item.def) ?? 0;
      if (had > 0) {
        repeats += 1;
        const s = econ.salvageItems(id, [r.item.uid]);
        if (s.ok) {
          from('⛁ salvage', s.gained);
          paid += s.gained;
        }
      } else held.set(r.item.def, 1);
      return true;
    };
    const spend = () => {
      open('daily');
      for (let guard = 0; guard < 200; guard++) if (!open('roll') && !open('credits')) break;
    };
    for (let h = 0; h < HOURS; h++) {
      now = START + h * 86_400_000;
      spend();
      if (h === 0) row.opens.push(opens);
      for (let m = 0; m < PER_HOUR; m++) {
        now += 360_000;
        // Alone: a public room with the server's own bots in it, which play about
        // as well as you do. What that is worth: server/bot-worth.ts.
        const alone = rnd() >= people;
        const frags = Math.min(25, poisson((alone ? 10 : 8.6) * (alone ? Math.sqrt(skill) : skill)));
        const kills = alone ? 0 : frags;
        const shots = 25 + poisson(20);
        const ahead = rnd() < Math.min(0.6, alone ? 0.35 * Math.sqrt(skill) : 0.17 * skill * skill);
        const won = !alone && ahead;
        const place = ahead ? 1 : 2 + Math.floor(rnd() * (alone ? 4 : 5));
        const deaths = poisson(8);
        // The match as it went: frags at any moment of its five minutes, no
        // closer than the reload, deaths in between. The XP is what each paid.
        const earned = new KillXp();
        let heads = 0;
        let streak = 0;
        let run = 0;
        const log = [...Array.from({ length: kills }, () => ({ t: rnd() * 300, died: false })), ...Array.from({ length: deaths }, () => ({ t: rnd() * 300, died: true }))].sort((a, b) => a.t - b.t);
        let last = -9;
        let first = rnd() < 1 / 6; // drew first blood, one in six players
        for (const e of log) {
          if (e.died) {
            earned.died();
            run = 0;
            continue;
          }
          last = Math.max(e.t, last + 1.2);
          const headshot = rnd() < HEAD_SHARE;
          heads += headshot ? 1 : 0;
          streak = Math.max(streak, ++run);
          earned.kill(last, { headshot, firstBlood: first });
          first = false;
        }
        if (process.env.SIM_NO_MEDALS) earned.paid.medals = 0;
        const some = (share: number) => poisson(kills * share);
        const r = db.recordMatch({
          playerId: id, userName: id, kills, deaths, wins: won ? 1 : 0, bestStreak: streak, headshots: heads,
          shotsFired: shots, shotsHit: kills, accuracy: Math.min(60, (kills / shots) * 100 * (0.9 + rnd() * 0.3)), offline: false, now,
          bots: alone
            ? { only: true, kills: frags, headshots: poisson(frags * 0.13), won: ahead, fired: shots, streak: Math.min(frags, 1 + poisson(2 * Math.sqrt(skill))) }
            : { only: false, kills: 0, headshots: 0, won: ahead },
          presence: 1, earned, place, players: alone ? 5 : 6, finished: true, boosts: poisson(3), presentMs: 300_000, matchMs: 300_000,
          deeds: {
            m: {
              frags: kills, heads, streak, far: some(0.02), doubles: some(0.08), triples: some(0.012), enders: some(0.02), boosts: poisson(3), boostKills: some(0.03),
              wallJumps: poisson(4), wallKills: some(0.015), speed: 11 + poisson(4 * skill), air: 1.5 + rnd() * 1.6 * skill, metres: 1200 + rnd() * 600,
            },
            mapId: maps[Math.floor(rnd() * maps.length)], mode: rnd() < 0.8 ? 'ffa' : 'tdm', behind: poisson(2), byOne: won && rnd() < 0.2, people: alone ? 1 : 6,
            rivals: Array.from({ length: alone ? 0 : 5 }, () => `r${Math.floor(rnd() * 60)}`),
          },
        } as Parameters<typeof db.recordMatch>[0]);
        const goals = r.challenges.reduce((t, c) => t + c.credits, 0);
        const feats = (r.achievements ?? []).reduce((t, a) => t + a.credits, 0);
        const road = r.roadRewards.flatMap((s) => s.rewards);
        const roadCredits = road.reduce((t, w) => t + (w.type === 'credits' ? w.amount : 0), 0);
        paid += r.creditsGained;
        from('⛁ goals', goals);
        from('⛁ achievements', feats);
        from('⛁ levels', roadCredits);
        from('⛁ matches', r.creditsGained - goals - feats - roadCredits);
        from('level cases', road.reduce((t, w) => t + (w.type === 'case' ? (w.count ?? 1) : 0), 0));
        from('case meter', r.meter?.cases ?? 0);
        for (const c of r.extraCases ?? []) from(c.label.startsWith('All ') ? 'all goals done' : 'achievement cases', c.n);
        spend();
        row.opens.push(opens);
        row.level.push(r.progression.level);
        row.xp.push(r.progression.totalXp);
        const hour = h + (m + 1) / PER_HOUR;
        if (MARKS.includes(hour)) row.at[hour] = { ...seen, paid: paid / hour, repeats, distinct: [...held.keys()].filter((d) => itemDef(d)).length, opens };
      }
    }
    rows.push(row);
  }
  sqlite.close();
  return rows;
}

function report(rows: Row[], name: string): void {
  const mean = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0) / rows.length;
  const spread = (f: (r: Row) => number) => {
    const v = rows.map(f).sort((a, b) => a - b);
    return `${v[Math.floor(v.length * 0.1)]}-${v[Math.floor(v.length * 0.9)]}`;
  };
  const share = (f: (r: Row) => boolean) => `${Math.round(mean((r) => (f(r) ? 1 : 0)) * 100)}%`;
  console.log(`\n## ${name}\n`);
  console.log('| Hours | Opens (middle 80%) | Epic+ | Legendary+ | Relic | Anomalous | Repeats | Different items | ⛁ an hour | Level |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const h of MARKS) {
    const a = (r: Row) => r.at[h];
    console.log(
      `| ${h} | ${mean((r) => a(r).opens).toFixed(0)} (${spread((r) => a(r).opens)}) | ${share((r) => a(r).epic)} | ${share((r) => a(r).legendary)} | ${share((r) => a(r).relic)} | ${share((r) => a(r).odd)} | ` +
        `${Math.round((mean((r) => a(r).repeats) / mean((r) => a(r).opens)) * 100)}% | ${mean((r) => a(r).distinct).toFixed(0)} | ${mean((r) => a(r).paid).toFixed(0)} | ${mean((r) => r.level[h * PER_HOUR - 1]).toFixed(0)} |`,
    );
  }
  console.log(`\nFirst hour, cases opened by the end of each match (first number: before playing):`);
  console.log(Array.from({ length: PER_HOUR + 1 }, (_, i) => mean((r) => r.opens[i]).toFixed(1)).join('  '));
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r.from)))];
  console.log(`\nAll ${HOURS} hours, by source: ${keys.map((k) => `${k} ${mean((r) => r.from[k] ?? 0).toFixed(k.startsWith('⛁') ? 0 : 1)}`).join(', ')}`);
  console.log(`XP an hour: ${Math.round(mean((r) => r.xp[r.xp.length - 1]) / HOURS)}.`);
}
