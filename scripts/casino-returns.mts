// What every game in the corner gives back, calculated and not tried out (but for the free rolls of a show): every window of
// the reels, every path, every deal at poker with the best of its 32 draws, blackjack from
// its table of best moves. docs/casino.md has the output.
//   node --import tsx scripts/casino-returns.mts    (40 s)
import { pocketChance, pockets, RISKS, ROW_COUNTS } from '../src/game/casino/drop';
import { mineLadder, minePays, safeChance } from '../src/game/casino/mines';
import { HAND_PAYS, HANDS, readHand } from '../src/game/casino/poker';
import { blackjackBest } from '../src/game/casino/best-play';
import { GAME_NAMES } from '../src/game/casino/rules';
import { at, FILMS, MACHINES, machineOf, readWindow, ROWS, SLOT_MOST, SLOTS, TIMES_MOST, type Film, type Machine, type SlotId } from '../src/game/casino/slots';
import { CASINO } from '../src/game/economy-numbers';

const pct = (x: number, n = 2) => `${(x * 100).toFixed(n)} %`;

// What a line pays, by the letters on it: the first reel's is the last digit.
function lineTable(m: Machine): { letters: string[]; pays: Float64Array } {
  const letters = [...new Set(m.reels.join(''))].sort();
  const [L, R] = [letters.length, m.reels.length];
  const pays = new Float64Array(L ** R);
  for (let i = 0; i < pays.length; i++) {
    const seen: string[] = [];
    for (let r = 0, x = i; r < R; r++, x = Math.floor(x / L)) seen.push(letters[x % L]);
    pays[i] = readWindow({ ...m, reels: seen.map((s) => s.repeat(ROWS)), lines: [seen.map(() => 1)], show: undefined }, seen.map(() => 0)).pays;
  }
  return { letters, pays };
}
// Every window there is. `opens`: the chance of as many film reels as the place in the list.
export function everyWindow(m: Machine): { base: number; opens: number[]; some: number; more: number; top: number; square: number } {
  const n = m.reels.map((r) => r.length);
  const all = n.reduce((a, b) => a * b, 1);
  const { letters, pays: linePays } = lineTable(m);
  const L = letters.length;
  // Per reel and stop: for each line its letter times the place in that table, and the film reels.
  const part = m.reels.map((_, r) => Array.from({ length: n[r] }, (__, s) => {
    const stops = m.reels.map(() => 0);
    stops[r] = s;
    return { of: m.lines.map((rows) => letters.indexOf(at(m, stops, r, rows[r])) * L ** r), films: m.show ? [0, 1, 2].filter((row) => at(m, stops, r, row) === m.show!.is).length : 0 };
  }));
  const out = { base: 0, opens: [0, 0, 0, 0, 0, 0], some: 0, more: 0, top: 0, square: 0 };
  const walk = (r: number, of: number[], films: number): void => {
    if (r < n.length) {
      for (const p of part[r]) walk(r + 1, of.map((x, i) => x + p.of[i]), films + p.films);
      return;
    }
    let pays = 0;
    for (const x of of) pays += linePays[x];
    out.base += pays / all;
    out.square += (pays * pays) / all;
    if (pays > 0) out.some += 1 / all;
    if (pays > 100) out.more += 1 / all;
    if (pays > out.top) out.top = pays;
    out.opens[films] += 1 / all;
  };
  walk(0, m.lines.map(() => 0), 0);
  return out;
}

// Numbers from a seed (xoshiro128**), quick and good enough for hundreds of millions.
export function seeded(seed: number): (n: number) => number {
  let [a, b, c, d] = [seed | 1, Math.imul(seed, 0x9e3779b9), seed ^ 0x5bd1e995, 77];
  const next = (n: number): number => {
    const x = Math.imul(b, 5);
    const r = Math.imul((x << 7) | (x >>> 25), 9);
    const t = b << 9;
    [c, d] = [c ^ a, d ^ b];
    [b, a] = [b ^ c, a ^ d];
    [c, d] = [c ^ t, (d << 11) | (d >>> 21)];
    return Math.floor(((r >>> 0) / 2 ** 32) * n);
  };
  for (let i = 0; i < 50; i++) next(2);
  return next;
}
// Shows, played: there are too many to go through. The same rules as playShow() in slots.ts
// once more, for speed; the test lets both play the same shows. What each paid, hundredths.
export function manyShows(id: SlotId, film: Film, rolls: number, many: number, draw: (n: number) => number): { paid: Float64Array; rolled: number } {
  const m = machineOf(id, film);
  const show = m.show!;
  const { letters, pays } = lineTable(m);
  const [L, R] = [letters.length, m.reels.length];
  const [wild, is] = [letters.indexOf(m.wild!.is), letters.indexOf(show.is)];
  const code = m.reels.map((r) => Int8Array.from([...r, ...r.slice(0, ROWS)].map((s) => letters.indexOf(s))));
  const cell = new Int32Array(R * ROWS);
  const stay = new Uint8Array(R * ROWS);
  const paid = new Float64Array(many);
  const place = m.lines.map((rows) => rows.map((row, r) => r * ROWS + row));
  const step = m.reels.map((_, r) => L ** r);
  let rolled = 0;
  for (let k = 0; k < many; k++) {
    let [left, played, sum, times] = [rolls, 0, 0, 1];
    stay.fill(0);
    while (left > 0 && sum < show.pays) {
      left -= 1;
      played += 1;
      let films = 0;
      for (let r = 0; r < R; r++) {
        const stop = draw(m.reels[r].length);
        for (let row = 0; row < ROWS; row++) {
          const i = r * ROWS + row;
          let c = code[r][stop + row];
          if (film === 'western') {
            if (stay[i]) c = wild;
            else if (c === wild) stay[i] = 1;
          }
          if (c === is) films += 1;
          cell[i] = c * step[r];
        }
      }
      let got = 0;
      for (const p of place) got += pays[cell[p[0]] + cell[p[1]] + cell[p[2]] + cell[p[3]] + cell[p[4]]];
      if (film === 'monster') {
        got *= times;
        if (got > 0 && times < TIMES_MOST) times += 1;
      }
      sum = Math.min(show.pays, sum + got);
      if (show.rolls[films] && sum < show.pays) left += Math.min(show.more, show.most - played - left);
    }
    paid[k] = sum;
    rolled += played;
  }
  return { paid, rolled };
}
// What a film gives back for each coin bet at the machine, in per cent, and how far it may be off.
export function filmGives(id: SlotId, film: Film, opens: readonly number[], many: number, seed = 7): { gives: number; off: number; paid: Float64Array; rolls: number } {
  const { rolls } = MACHINES[id].show!;
  let [gives, off, first, rolled] = [0, 0, new Float64Array(), 0];
  for (const n of [3, 4, 5]) {
    const count = Math.round(many / [1, 8, 60][n - 3]);
    const { paid, rolled: r } = manyShows(id, film, rolls[n], count, seeded(seed + n));
    const mean = paid.reduce((a, x) => a + x, 0) / count;
    const spread = paid.reduce((a, x) => a + (x - mean) ** 2, 0) / count;
    gives += mean * opens[n];
    off += (spread / count) * opens[n] ** 2;
    if (n === 3) [first, rolled] = [paid.sort(), r / count];
  }
  return { gives, off: Math.sqrt(off), paid: first, rolls: rolled };
}

// Every hand, played the best way: what it gives in all, and how often it ends in what.
export function everyHand(): { gives: number; keepAll: number; oneIn: number[] } {
  // For every set of 0 to 5 cards: how many hands of five that hold it are worth what. A draw
  // from 47 cards is then those with the kept cards, less those with a card thrown away.
  const C: number[][] = Array.from({ length: 53 }, (_, n) => Array.from({ length: 6 }, (__, k) => (k ? 0 : 1)));
  for (let n = 1; n <= 52; n++) for (let k = 1; k <= 5; k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
  const from = [0, 1, 53, 1379, 23479, 294204]; // where the sets of each size begin
  const kinds = HANDS.length - 1;
  const pays = new Float64Array(2893164);
  const count = Array.from({ length: kinds }, () => new Uint32Array(2893164));
  const place = (cards: readonly number[], mask: number): number => {
    let [k, i] = [0, 0];
    for (let b = 0; b < 5; b++) if (mask & (1 << b)) i += C[cards[b]][++k];
    return from[k] + i;
  };
  const each = (f: (cards: number[]) => void) => {
    const c = [0, 0, 0, 0, 0];
    for (c[0] = 0; c[0] < 48; c[0]++) for (c[1] = c[0] + 1; c[1] < 49; c[1]++) for (c[2] = c[1] + 1; c[2] < 50; c[2]++) for (c[3] = c[2] + 1; c[3] < 51; c[3]++) for (c[4] = c[3] + 1; c[4] < 52; c[4]++) f(c);
  };
  each((cards) => {
    const kind = HANDS.indexOf(readHand(cards));
    if (kind === kinds) return;
    for (let mask = 0; mask < 32; mask++) {
      const i = place(cards, mask);
      pays[i] += HAND_PAYS[HANDS[kind]];
      count[kind][i] += 1;
    }
  });
  const bits = Array.from({ length: 32 }, (_, m) => m.toString(2).split('1').length - 1);
  const draws = bits.map((k) => C[47][5 - k]);
  const sum = new Float64Array(kinds + 1);
  const at = new Int32Array(32);
  let holdAll = 0;
  each((cards) => {
    for (let mask = 0; mask < 32; mask++) at[mask] = place(cards, mask);
    let [best, keep] = [-1, 0];
    for (let mask = 0; mask < 32; mask++) {
      const gone = 31 ^ mask;
      let of = 0;
      for (let t = gone; ; t = (t - 1) & gone) {
        of += (bits[t] & 1 ? -1 : 1) * pays[at[mask | t]];
        if (!t) break;
      }
      if (of / draws[mask] > best) [best, keep] = [of / draws[mask], mask];
    }
    sum[kinds] += best;
    holdAll += pays[at[31]];
    const gone = 31 ^ keep;
    for (let kind = 0; kind < kinds; kind++) for (let t = gone; ; t = (t - 1) & gone) {
      sum[kind] += ((bits[t] & 1 ? -1 : 1) * count[kind][at[keep | t]]) / draws[keep];
      if (!t) break;
    }
  });
  const hands = C[52][5];
  return { gives: sum[kinds] / hands / 100, keepAll: holdAll / hands / 100, oneIn: HANDS.slice(0, kinds).map((_, kind) => hands / sum[kind]) };
}

if (process.argv[1]?.endsWith('casino-returns.mts')) {
  console.log('Slots         reels    pot in    base   in all   pays in  more than bet  most');
  for (const id of SLOTS) {
    const m = MACHINES[id];
    const w = everyWindow(m);
    const films = m.show ? FILMS.map((film) => ({ film, ...filmGives(id, film, w.opens, 2_000_000) })) : [];
    const reels = (w.base + films.reduce((n, f) => n + f.gives, 0) / (films.length || 1)) / 100;
    const most = m.show?.pays ?? w.top;
    if (most !== SLOT_MOST[id] || w.top > most) throw new Error(`${id}: the most is ${most}, one roll ${w.top}`);
    const pot = CASINO.pots[id];
    console.log(GAME_NAMES[id].padEnd(14) + [pct(reels), pct(pot.share), pct(pot.base / pot.oneIn), pct(reels + pot.share + pot.base / pot.oneIn), pct(w.some, 1), pct(w.more, 1), `${most / 100}x`].join('  '));
    if (!m.show) continue;
    console.log(`  without a show ${pct(w.base / 100)}, one roll up to ${w.top / 100}x; a show one in ${(1 / (w.opens[3] + w.opens[4] + w.opens[5])).toFixed(1)}, with 3, 4, 5 film reels one in ${w.opens.slice(3).map((x) => (1 / x).toFixed(0)).join(', ')}`);
    for (const { film, gives, off, paid, rolls } of films) {
      const at = (p: number) => paid[Math.floor(paid.length * p)] / 100;
      const all = (f: (x: number) => boolean) => paid.reduce((n, x) => n + (f(x) ? 1 : 0), 0) / paid.length;
      console.log(`  ${film.padEnd(8)} gives ${pct(gives / 100, 3)} ± ${pct(off / 100, 3)}; from 3 film reels: ${rolls.toFixed(2)} rolls, on average ${(paid.reduce((a, x) => a + x, 0) / paid.length / 100).toFixed(2)}x, `
        + `one in ten less than ${at(0.1)}x, half less than ${at(0.5)}x, one in ten more than ${at(0.9)}x, one in a hundred more than ${at(0.99)}x; nothing ${pct(all((x) => x === 0), 1)}, sold out one in ${(1 / all((x) => x >= m.show!.pays)).toFixed(0)}`);
    }
  }
  console.log('\nDrop');
  for (const risk of RISKS) for (const rows of ROW_COUNTS) {
    const pays = pockets(risk, rows);
    console.log(risk.padEnd(8) + String(rows).padEnd(4) + pct(pays.reduce((n, p, i) => n + (p / 100) * pocketChance(rows, i), 0)).padEnd(10)
      + `more than bet ${pct(pays.reduce((n, p, i) => n + (p > 100 ? pocketChance(rows, i) : 0), 0), 1)}  outermost one in ${Math.round(1 / (2 * pocketChance(rows, 0)))}  `
      + pays.slice(0, rows / 2 + 1).map((p) => p / 100).join(' '));
  }
  const all: number[] = [];
  for (let mines = 1; mines < 25; mines++) for (let open = 1; open <= 25 - mines; open++) if (minePays(mines, open) * CASINO.bets[0] <= CASINO.mostWon * 100) all.push((minePays(mines, open) / 100) * safeChance(mines, open));
  console.log(`\nMines  ${pct(Math.min(...all))} to ${pct(Math.max(...all))}, whenever one stops`);
  for (const mines of [1, 3, 5, 10, 24]) console.log(`  ${mines} mines: ` + mineLadder(mines, 5, CASINO.mostWon).slice(0, 10).map((p) => (p / 100).toFixed(2)).join(' ') + `  … up to ${mineLadder(mines, 5, CASINO.mostWon).at(-1)! / 100}`);
  console.log(`\nBlackjack  ${pct(blackjackBest().gives, 3)} played the best way`);
  const poker = everyHand();
  console.log(`\nPoker  ${pct(poker.gives, 3)} played the best way; ${pct(poker.keepAll)} keeping everything`);
  poker.oneIn.forEach((n, kind) => console.log(`  ${HANDS[kind].padEnd(15)} ${String(HAND_PAYS[HANDS[kind]] / 100).padStart(4)}x  one in ${n.toFixed(kind < 3 ? 0 : 1)}`));
}
