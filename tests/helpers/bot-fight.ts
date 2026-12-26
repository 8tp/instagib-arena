// Six bots against each other from a seed: shots, deaths and respawns, no screen.
import type { ArenaMap } from '../../src/game/arena-map-data';
import { BotBrain } from '../../src/game/bot-brain';
import { rankSpawns } from '../../src/game/bot-nav';
import { withChance } from '../../src/game/chance';
import { rayAabb } from '../../src/game/collision';
import { HIT_HEIGHT, HIT_RADIUS, TICK_DT } from '../../src/game/constants';
import { wallAt } from '../../src/game/training/robots';
import { Dice } from '../../src/game/training/seed';
import { mediumAt } from '../../src/game/water/pool';

export function botFight(map: ArenaMap, seed: number, seconds: number, each: (bots: readonly BotBrain[]) => void): number {
  const dice = new Dice(seed);
  let kills = 0;
  withChance(() => dice.next(), () => {
    const bots = Array.from({ length: 6 }, (_, i) => {
      const at = map.spawns[i % map.spawns.length];
      const b = new BotBrain(`b${i}`, at, (['easy', 'medium', 'hard'] as const)[i % 3]);
      b.respawn(at, map);
      return b;
    });
    for (let t = 0; t < seconds / TICK_DT; t++) {
      for (const b of bots) {
        const others = bots.filter((o) => o !== b);
        b.medium = mediumAt(map, t * TICK_DT * 1000);
        const shot = b.step(TICK_DT, map, others.map((o) => ({ id: o.id, pos: o.pos, team: null })));
        if (!shot) continue;
        const { origin: from, dir } = shot;
        let far = wallAt(map, from, dir, 200);
        let hit: BotBrain | null = null;
        for (const o of others) {
          const p = o.pos;
          const d = rayAabb(from, dir, { min: { x: p.x - HIT_RADIUS, y: p.y, z: p.z - HIT_RADIUS }, max: { x: p.x + HIT_RADIUS, y: p.y + HIT_HEIGHT, z: p.z + HIT_RADIUS } });
          if (d !== null && d > 0 && d < far) {
            far = d;
            hit = o;
          }
        }
        const end = { x: from.x + dir.x * far, y: from.y + dir.y * far, z: from.z + dir.z * far };
        for (const o of others) if (o !== hit) o.hearShot(from, end, b.id, null);
        if (!hit) continue;
        kills++;
        const dead = hit;
        dead.respawn(rankSpawns(map, bots.filter((o) => o !== dead).map((o) => o.pos))[0], map);
      }
      each(bots);
    }
  });
  return kills;
}
