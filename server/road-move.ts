// The Career Road was squeezed from 100 levels to 50 (Dec 2026) and got a free
// case at many more levels. Accounts from before stand past levels that now pay
// more, so this settles up once: items that moved below them are handed over,
// bound, and the cases they missed come as one gift in the inbox. One
// transaction, which also marks itself done. Nobody loses what they were paid.
import { ALL_COSMETICS } from '../src/game/cosmetics';
import { FIRST_MATCH_CASES, ONBOARDING } from '../src/game/economy-numbers';
import { ROAD_REPLACED_ROLLS, roadRewardKind, roadStepsBetween } from '../src/game/progression';
import { audit, grantBoundOnce, q } from './economy';
import { insertMessage } from './rewards';
import { sqlite } from './sqlite';

// Where each moved item sat before.
const OLD_LEVEL: Readonly<Record<string, number>> = {
  starburst: 21, gibstorm: 43, confetti: 37, derez: 59, prism: 75, 'rail.toxic': 23, 'rail.void': 45, 'rail.spectrum': 50,
  'gun.crimson': 15, 'gun.toxic': 31, 'gun.arctic': 41, 'gun.glitch': 68, 'gun.spectrum': 90, 'name.gold': 13, 'name.crimson': 33,
  'name.white': 56, 'spawn.ring': 17, 'hat.graduation': 19, 'hat.propeller': 35, 'unusual.embers': 62, 'unusual.halo': 100,
  'unusual.ghostfire': 71, 'unusual.binary': 80, 'emote.spin': 29, 'emote.beckon': 39, 'emote.flourish': 53,
  // Cards and the announcer moved too, but those are owned live from the level.
};

const moved = ALL_COSMETICS.flatMap((c) =>
  c.source.type === 'level' && OLD_LEVEL[c.id] ? [{ id: c.id, from: OLD_LEVEL[c.id], to: c.source.level, kind: roadRewardKind(c.id) }] : [],
);

// Free cases for getting to a level. Now: one to start with, one after the first
// match, and the road's. Then: three to start with, and from the level it started
// at (on record for each account) every tenth level, and two where an item was
// retired. An account the September reset wiped was given 5 to 12 to start with;
// what is over three made up for the items it lost, so it does not count here.
const casesNow = (level: number): number =>
  ONBOARDING.rolls(1) +
  (level > 1 ? FIRST_MATCH_CASES : 0) +
  roadStepsBetween(1, level).flatMap((s) => s.rewards).reduce((n, r) => n + (r.type === 'case' ? (r.count ?? 1) : 0), 0);
const roadCasesThen = (level: number): number =>
  Math.floor(level / 10) + ROAD_REPLACED_ROLLS * moved.filter((m) => m.kind === 'replaced' && m.from <= level).length;
const START_ROLLS_THEN = 3;
export const casesOwed = (level: number, startLevel = 1): number =>
  Math.max(0, casesNow(level) - START_ROLLS_THEN - (roadCasesThen(level) - roadCasesThen(startLevel)));

export function settleMovedRoad(): number {
  if (q(`SELECT 1 FROM instagib_meta WHERE k = 'road_v4_at'`).get()) return 0;
  return sqlite.transaction((): number => {
    let n = 0;
    const rows = q(`SELECT s.player_id AS id, s.road_level AS road FROM instagib_stats s JOIN instagib_users u ON u.id = s.player_id WHERE s.road_level > 1`).all() as { id: string; road: number }[];
    const started = new Map(
      (q(`SELECT target_id AS id, detail FROM instagib_audit WHERE event = 'econ.onboard'`).all() as { id: string; detail: string }[]).map((r): [string, number] => [
        r.id,
        Number(/"level":(\d+)/.exec(r.detail)?.[1] ?? 1),
      ]),
    );
    for (const p of rows) {
      const got: string[] = [];
      for (const m of moved) {
        if (p.road < m.to || p.road >= m.from) continue; // not there yet, or paid at the old level
        if (m.kind === 'item' && grantBoundOnce(p.id, m.id, 'road', [], { level: m.to, moved: true })) got.push(m.id);
      }
      const cases = casesOwed(p.road, started.get(p.id));
      if (cases > 0) insertMessage(p.id, { kind: 'gift', title: `${cases} free case${cases === 1 ? '' : 's'}`, body: `Levels 2 to ${p.road}`, reward: { rolls: cases } });
      if (got.length === 0 && cases === 0) continue;
      n += 1;
      audit({ event: 'road.moved', targetId: p.id, detail: { road: p.road, got, cases } });
    }
    q(`INSERT INTO instagib_meta (k, v) VALUES ('road_v4_at', ?)`).run(String(Date.now()));
    return n;
  })();
}
