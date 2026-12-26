// How a reel of cards turns: where it stands at any moment, worked out before it starts
// and then only read. Pure (no scene, no clock of its own), so a case opened alone and the
// two of a battle use the same.
//
// Honest: a spin is made from random numbers and nothing else. It is never told what was
// won or what is on the cards, so neither its length nor its ending can say anything about it. The endings share
// their way in: at the edge between two cards, nearly still, it may go on or not, and the
// motion up to there is the same.
//
// Unit: cards. `at(t)` = 7 means that card 7 is exactly at the mark, 7.5 that the edge
// between 7 and 8 is.

export type Ending =
  | 'dead' // stops dead somewhere on a card
  | 'stays' // creeps to an edge and stays there, a hair before or behind it
  | 'over' // creeps to a hair before an edge, hangs there, tips over
  | 'back'; // rolls a hair over an edge, hangs there, falls back

export type Spin = {
  ending: Ending;
  land: number; // the card it ends on
  slow: number; // s: from here on every card counts (the last two or so)
  edge: number; // s: nearly still. The breath begins
  stop: number; // s: it has landed
  at(t: number): number;
};

// The endings, and how often. Which one it is depends on nothing.
const ODDS: readonly (readonly [Ending, number])[] = [['dead', 0.3], ['over', 0.28], ['back', 0.22], ['stays', 0.2]];
export function drawEnding(rnd: () => number = Math.random): Ending {
  let r = rnd();
  for (const [e, k] of ODDS) if ((r -= k) < 0) return e;
  return 'dead';
}

type Part = { from: number; f: (t: number) => number }; // f: position, t s after `from`

// Comes to rest at `c`, from `x` with speed `v`: a damped spring, solved exactly.
function rest(c: number, x: number, v: number, hz: number, damp: number): (t: number) => number {
  const w = hz * Math.PI * 2;
  const wd = w * Math.sqrt(1 - damp * damp);
  const a = x - c;
  const b = (v + damp * w * a) / wd;
  return (t) => c + Math.exp(-damp * w * t) * (a * Math.cos(wd * t) + b * Math.sin(wd * t));
}

const HILL = 0.2; // so far from the edge it stops tipping and falls into its place

// How fast: opened alone, from the third in a row, and the two of a battle.
type Span = readonly [number, number];
type Pace = {
  cards: number; // on the way in
  sec: Span; // … which takes this long
  dead: number; // cards/s it still has when it stops dead
  creep: Span; // cards/s, up to the edge …
  short: Span; // … from this far before it
  wait: number; // the breath, of a whole one
  hill: number; // how steep it is on both sides of the edge
};
const PACE = {
  alone: { cards: 25, sec: [2.9, 3.25], dead: 1.5, creep: [0.15, 0.2], short: [0.085, 0.11], wait: 1, hill: 10 },
  fast: { cards: 8, sec: [0.78, 0.86], dead: 2.4, creep: [0.7, 0.7], short: [0.07, 0.07], wait: 0.35, hill: 16 },
  battle: { cards: 12, sec: [1.6, 1.6], dead: 1.8, creep: [0.32, 0.38], short: [0.08, 0.1], wait: 0.6, hill: 11 },
} satisfies Record<string, Pace>;

export function makeSpin(o: { pace?: keyof typeof PACE; ending?: Ending; sec?: number; rnd?: () => number } = {}): Spin {
  const rnd = o.rnd ?? Math.random;
  const pace: Pace = PACE[o.pace ?? 'alone'];
  const { cards, wait, hill } = pace;
  const between = (a: number, b: number) => a + (b - a) * rnd();
  const ending = o.ending ?? drawEnding(rnd);
  // The way in: fast, then slower and slower, until it creeps at `v`.
  const drawn = between(...pace.sec);
  const sec = o.sec ?? drawn;
  const parts: Part[] = [];
  const way = (to: number, v: number, power: number) => {
    const far = to - v * sec;
    parts.push({ from: 0, f: (t) => v * t + far * (1 - (1 - t / sec) ** power) });
    // Two cards before the end of it.
    let slow = sec;
    while (slow > 0 && parts[0].f(slow) > to - 2) slow -= 0.01;
    return slow;
  };
  const next = (from: number, f: Part['f']) => parts.push({ from, f });
  const done = (land: number, slow: number, edge: number, stop: number): Spin => ({
    ending, land, slow, edge, stop,
    at: (t) => {
      let i = parts.length - 1;
      while (i > 0 && t < parts[i].from) i--;
      return parts[i].f(Math.max(0, t - parts[i].from));
    },
  });

  if (ending === 'dead') {
    const to = cards + between(-0.28, 0.28);
    const v = pace.dead;
    const slow = way(to, v, 2.6);
    next(sec, rest(to, to, v, 4.5, 0.32));
    return done(cards, slow, sec, sec);
  }

  const edge = cards + 0.5;
  const v = between(...pace.creep);
  const short = between(...pace.short); // so far before the edge the creeping begins
  const slow = way(edge - short, v, 3);
  if (ending === 'over') {
    // Up the last bit, as slow as it can and still get there …
    const before = 0.02;
    const t1 = sec + (short - before) / v;
    next(sec, (t) => edge - short + v * t);
    const k1 = (v / before) * 0.94;
    next(t1, (t) => edge - before * Math.cosh(k1 * t) + (v / k1) * Math.sinh(k1 * t));
    const t2 = t1 + Math.atanh((before * k1) / v) / k1;
    const v2 = Math.sqrt(v * v - (k1 * before) ** 2);
    // … over it, and down on the other side.
    const k2 = hill;
    next(t2, (t) => edge + (v2 / k2) * Math.sinh(k2 * t));
    const t3 = t2 + Math.asinh((HILL * k2) / v2) / k2;
    next(t3, rest(cards + 1, edge + HILL, Math.hypot(v2, k2 * HILL), 2.6, 0.5));
    return done(cards + 1, slow, sec, t3 + 0.14);
  }
  // Creeps on, and runs out over the last bit: `to` is where it comes to a stand.
  const LAST = 0.035;
  const run = (to: number) => {
    next(sec, (t) => edge - short + v * t);
    const t1 = sec + (to - LAST - edge + short) / v;
    const s = LAST / v;
    next(t1, (t) => to - LAST * Math.exp(-t / s));
    return { t1, s };
  };
  if (ending === 'back') {
    const over = between(0.04, 0.05);
    const { t1: t0, s } = run(edge + over);
    const stands = s * 2.2 + 0.14 * wait; // what is left of the way is less than a pixel or two
    const t1 = t0 + stands;
    const x1 = parts[2].f(stands);
    const v1 = v * Math.exp(-stands / s);
    const k = hill;
    // The rest of its speed against the slope, which wins.
    const lean = Math.max(0.012, (v1 / k) * 1.6);
    next(t1, (t) => x1 + lean - lean * Math.cosh(k * t) + (v1 / k) * Math.sinh(k * t));
    let t2 = 0;
    while (parts[3].f(t2) > edge - HILL) t2 += 1 / 240;
    const x2 = parts[3].f(t2);
    next(t1 + t2, rest(cards, x2, -lean * k * Math.sinh(k * t2) + v1 * Math.cosh(k * t2), 2.6, 0.5));
    return done(cards, slow, sec, t1 + t2 + 0.14);
  }
  const over = rnd() < 0.5;
  const { t1, s } = run(edge + (over ? 0.045 : -0.04));
  return done(over ? cards + 1 : cards, slow, sec, t1 + s * 2.6 + 0.5 * wait);
}

// The two of a battle: they begin together and slow down together, and then each has an
// ending of its own, so one stops a moment before the other. The later one stops `sec` after
// the beginning. Which of the two that is, chance says, and nobody else.
const APART = 0.2; // s, at least
export function makePair(sec: number, rnd: () => number): [Spin, Spin] {
  for (;;) {
    const endings = [drawEnding(rnd), drawEnding(rnd)];
    if (endings[0] === endings[1]) continue;
    const numbers = endings.map(() => Array.from({ length: 6 }, rnd));
    // (Made twice from the same numbers: the ending says how long the way in may be.)
    const make = (i: number, way?: number): Spin => {
      let n = 0;
      return makeSpin({ pace: 'battle', ending: endings[i], sec: way, rnd: () => numbers[i][n++ % 6] });
    };
    const rest = [0, 1].map((i) => { const s = make(i); return s.stop - s.edge; });
    if (Math.abs(rest[0] - rest[1]) < APART) continue;
    const way = sec - Math.max(...rest);
    return [make(0, way), make(1, way)];
  }
}
