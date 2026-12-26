// All chance in a drill comes from here: the same seed gives the same drill.
export class Dice {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  sign(): 1 | -1 {
    return this.next() < 0.5 ? -1 : 1;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.next() * list.length))];
  }
  // One of `list`, each as likely as its weight.
  weighted<T extends { weight: number }>(list: readonly T[]): T {
    let k = this.next() * list.reduce((n, x) => n + x.weight, 0);
    for (const x of list) if ((k -= x.weight) < 0) return x;
    return list[list.length - 1];
  }
  // A dice of its own for one robot: what it does never depends on the others.
  fork(): Dice {
    return new Dice(Math.floor(this.next() * 4294967296));
  }
}

export const newSeed = (): number => Math.floor(Math.random() * 4294967296);
