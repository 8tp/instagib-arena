// The game server with 32 seats at the machines, and a clock on what they cost its thread.
// Started by casino-load.mts.
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { mapById } from '../src/game/arena-map-data';
import { arenaNet } from '../src/game/arena-data';
import { HUB_MAP } from '../src/game/hub/protocol';
import { B } from '../src/game/maps/kit';
import { SEATS } from './casino-load-seats.mts';

const map = mapById(HUB_MAP);
map.boxes = [B(-20, -1, -20, 20, 0, 20)];
const { spawns } = arenaNet(HUB_MAP);
spawns.splice(0, spawns.length, { x: 0, y: 0.05, z: 0 });
const box = (x: number) => ({ min: { x, y: 0, z: 90 }, max: { x: x + 1, y: 1, z: 91 } });
map.hub = {
  stalls: [], secrets: [], residents: [], board: { x: 0, y: 0, z: 9, yaw: 0 }, seats: SEATS, statues: { weekly: SEATS[0], ranked: SEATS[0], kills: SEATS[0] },
  course: { start: box(90), gates: [], finish: box(95), medals: [3, 2, 1] },
};

const { CasinoFloor } = await import('../server/casino-floor');
// All that this thread still does for them: a message comes in, an answer goes out.
const floor = CasinoFloor.prototype as unknown as Record<'take' | 'hear', (...x: unknown[]) => unknown>;
let took: number[] = [];
for (const what of ['take', 'hear'] as const) {
  const go = floor[what];
  floor[what] = function (this: unknown, ...x) {
    const from = performance.now();
    try { return go.apply(this, x); } finally { took.push(performance.now() - from); }
  };
}
const late = monitorEventLoopDelay({ resolution: 1 });
late.enable();
let cpu = process.cpuUsage();
let at = performance.now();
process.on('message', (m: { report?: true }) => {
  if (!m.report) return;
  const used = process.cpuUsage(cpu);
  const seconds = (performance.now() - at) / 1000;
  took.sort((a, b) => a - b);
  const q = (p: number) => took[Math.min(took.length - 1, Math.floor(took.length * p))] ?? 0;
  process.send!({
    seconds, core: (used.user + used.system) / 1e6 / seconds,
    calls: took.length, half: q(0.5), p99: q(0.99), p999: q(0.999), longest: took.slice(-6), over2: took.filter((x) => x > 2).length, sum: took.reduce((n, x) => n + x, 0),
    loop: { p50: late.percentile(50) / 1e6, p99: late.percentile(99) / 1e6, p999: late.percentile(99.9) / 1e6, max: late.max / 1e6 },
  });
  took = [];
  late.reset();
  [cpu, at] = [process.cpuUsage(), performance.now()];
});
await import('../server/index');
// Small, so that it is started over several times meanwhile and not once in two minutes.
if (process.env.LOAD_LOG_MB) (await import('../server/wal-keeper')).keepWal({ mostMb: Number(process.env.LOAD_LOG_MB) });
