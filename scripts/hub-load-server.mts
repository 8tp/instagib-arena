// The game server with a clock on its thread: how long every timer's work takes, the longest
// time nothing else could run, processor and memory. Started by hub-load.mts.
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { HUB_ASK, HUB_CARS, HUB_CORNER } from '../src/game/hub/protocol';

for (const near of [HUB_ASK, HUB_CARS, HUB_CORNER]) (near as { slack: number }).slack = 1_000; // nobody has to walk to their place

const took = new Map<number, number[]>(); // by how often it comes, ms
const plain = globalThis.setInterval;
globalThis.setInterval = ((fn: (...x: unknown[]) => void, ms = 0, ...x: unknown[]) => plain((...y: unknown[]) => {
  const from = performance.now();
  try { fn(...y); } finally {
    const all = took.get(ms);
    if (all) all.push(performance.now() - from);
    else took.set(ms, [performance.now() - from]);
  }
}, ms, ...x)) as typeof setInterval;

const late = monitorEventLoopDelay({ resolution: 1 });
late.enable();
let [cpu, at, busy] = [process.cpuUsage(), performance.now(), performance.eventLoopUtilization()];
process.on('message', (m: { report?: true; gc?: true }) => {
  if (!m.report) return;
  const used = process.cpuUsage(cpu);
  const seconds = (performance.now() - at) / 1000;
  if (m.gc) globalThis.gc?.();
  const { rss, heapUsed, external } = process.memoryUsage();
  process.send!({
    seconds, core: (used.user + used.system) / 1e6 / seconds, busy: performance.eventLoopUtilization(busy).utilization,
    loop: { p99: late.percentile(99) / 1e6, p999: late.percentile(99.9) / 1e6, max: late.max / 1e6 },
    memory: { rss: rss / 2 ** 20, heap: heapUsed / 2 ** 20, external: external / 2 ** 20 },
    timers: [...took].map(([ms, all]) => {
      all.sort((a, b) => a - b);
      const q = (p: number) => all[Math.min(all.length - 1, Math.floor(all.length * p))];
      return { ms, n: all.length, mean: all.reduce((a, b) => a + b, 0) / all.length, p50: q(0.5), p99: q(0.99), p999: q(0.999), max: all.at(-1)!, over2: all.filter((x) => x > 2).length };
    }),
  });
  took.clear();
  late.reset();
  [cpu, at, busy] = [process.cpuUsage(), performance.now(), performance.eventLoopUtilization()];
});
await import('../server/index');
