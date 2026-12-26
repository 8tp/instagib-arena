// Coins that move. Earning: they spill out of the thing that paid, arc over and
// drop into the counter one by one, each a step higher. Spending is the reverse:
// the number runs down first while coins leave the counter, then the thing that
// was bought reacts. Not enough: one shake and a red price.
//
// The amounts are always the server's. A coin carries its share of the amount;
// the last one lands on the exact value.
import { carry, emit, type Path } from './canvas';
import { bump, centre, shake, type Where } from './moves';
import { Rolling } from './numbers';
import { level } from './level';
import { hushed, sound } from './sound';
import { after } from './loop';

const SPARK = ['#ffd95c', '#fff3d6', '#ffc71f'] as const;

// 3 to 12 coins: 10 -> 3, 50 -> 5, 180 -> 8, 1000 and up -> 12.
export const coinCount = (amount: number): number => Math.max(3, Math.min(12, Math.round(3 + 2.2 * Math.log(Math.max(1, amount) / 10) * 0.78)));

const TOTAL_MS = 880; // first coin out to last coin in

export type Flight = { done: Promise<void>; finish: () => void };

// Coins from one place to another. `coin(i, n)` as each lands; without flight
// (motion off, or a skip) every landing happens at once, silently.
export function flyCoins(from: Where, to: Where, amount: number, on: { coin?: (i: number, n: number) => void; done?: () => void } = {}): Flight {
  const n = coinCount(amount);
  let landed = 0;
  let ended = false;
  let resolve = () => {};
  const done = new Promise<void>((r) => (resolve = r));
  const seen = new Array<boolean>(n).fill(false);
  const land = (i: number) => {
    if (seen[i] || ended) return;
    seen[i] = true;
    landed++;
    on.coin?.(i, n);
    if (landed === n) {
      ended = true;
      on.done?.();
      resolve();
    }
  };
  const finish = () => {
    for (let i = 0; i < n; i++) land(i);
  };
  if (level() === 'off' || hushed() || amount <= 0) {
    finish();
    return { done, finish };
  }
  const a = centre(from);
  const b = centre(to);
  const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const fly = Math.min(0.56, 0.4 + dist / 5200);
  const gap = Math.min(0.055, (TOTAL_MS / 1000 - fly) / Math.max(1, n - 1));
  const size = Math.max(22, Math.min(34, window.innerHeight * 0.036));
  let drawn = true;
  for (let i = 0; i < n; i++) {
    // Out of the source in a fan, up and a little away, then over into the counter.
    const side = (i % 2 ? 1 : -1) * (0.35 + 0.65 * Math.random());
    const up = 60 + Math.random() * 80 + Math.min(120, dist * 0.12);
    const path: Path = {
      ax: a.x + (Math.random() - 0.5) * 18,
      ay: a.y + (Math.random() - 0.5) * 10,
      cx: a.x + side * (50 + Math.random() * 70),
      cy: Math.max(Math.min(30, a.y), a.y - up), // stays on the page
      dx: b.x + (a.x - b.x) * 0.16 + side * 24,
      dy: b.y + (b.y < a.y ? 70 : -110),
      bx: b.x,
      by: b.y,
      ease: (k) => k * (0.62 + 0.38 * k * k), // falls into the counter
      land: () => land(i),
    };
    drawn = carry('coin', path, { delay: i * gap, dur: fly, size }) && drawn;
  }
  if (!drawn) finish();
  return { done, finish };
}

export class CoinCounter {
  value: number; // the server's number
  private readonly num: Rolling;
  private pending: Flight[] = [];

  // `text` holds only the number; `box` is what bumps (number and coin).
  constructor(
    readonly text: HTMLElement,
    value: number,
    readonly box: HTMLElement = text,
    readonly icon: HTMLElement = box,
  ) {
    this.value = value;
    this.num = new Rolling(text, value);
  }

  // The balance changed for a reason that has no picture (another tab, a sync).
  sync(value: number): void {
    this.settle();
    this.value = value;
    this.num.set(value);
  }

  // `value` = the balance after it, as the server gave it. `first`: as the first
  // coin arrives.
  earn(amount: number, from: Where, value = this.value + amount, first?: () => void): Promise<void> {
    const start = this.num.to;
    this.value = value;
    let f: Flight | null = null; // with no flight, `done` runs before this is set
    f = flyCoins(from, this.icon, amount, {
      coin: (i, n) => {
        const share = i === n - 1 ? value : Math.round(start + ((value - start) * (i + 1)) / n);
        if (i === 0) first?.();
        this.num.run(share, 90);
        bump(this.box, i === 0 && first ? 1.6 : 0.8);
        sound('coinIn', i);
        const c = centre(this.icon);
        emit({ shape: 'spark', n: 4, x: c.x, y: c.y, speed: [90, 240], life: [0.16, 0.3], size: [1.6, 2.6], colors: SPARK, drag: 3 });
      },
      done: () => {
        this.pending = this.pending.filter((p) => p !== f);
        if (!this.pending.length) this.num.run(this.value, 90);
      },
    });
    if (this.num.to !== this.value) this.pending.push(f);
    return f.done;
  }

  // The number runs down at once, coins leave for `to`; `paid` when they arrive.
  spend(amount: number, to: Where, paid?: () => void, value = this.value - amount): Promise<void> {
    this.settle();
    this.value = value;
    this.num.run(value, 340);
    const f = flyCoins(this.icon, to, Math.min(amount, 260), {
      coin: (i) => {
        sound('coinOut', i);
        const c = centre(to);
        emit({ shape: 'spark', n: 3, x: c.x, y: c.y, speed: [60, 200], life: [0.14, 0.26], size: [1.5, 2.4], colors: SPARK, drag: 3 });
      },
      done: () => paid?.(),
    });
    return f.done;
  }

  // Not enough. Nothing else happens.
  refuse(price?: HTMLElement | null): void {
    sound('coinNo');
    shake(this.box);
    if (!price) return;
    price.dataset.short = '';
    after(900, () => {
      delete price.dataset.short;
    });
  }

  // Everything in the air counts now.
  settle(): void {
    for (const p of [...this.pending]) p.finish();
    this.pending = [];
    this.num.set(this.value);
  }
}
