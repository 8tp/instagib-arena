// The three machines (docs/casino.md). Every stop of a reel is as likely as every other one,
// and what stands above and below the line is the reel as it is: nothing is "almost".
//
// Pays are hundredths of the whole bet: 250 = two and a half times what was bet.
import type { Draw } from './fair';

export const SLOTS = ['popcorn', 'double', 'overcharge'] as const;
export type SlotId = (typeof SLOTS)[number];

export type Machine = {
  reels: readonly string[]; // one letter a stop, from top to bottom, and around
  lines: readonly (readonly number[])[]; // the row on each reel; 0 = top
  // By letter: for so many next to each other from the left, starting at two.
  pays: Readonly<Record<string, readonly number[]>>;
  wild?: { is: string; times: number }; // stands for any letter in `pays`, and multiplies
  // So many of these anywhere in sight open a show: free rolls, and the player picks the film.
  show?: {
    is: string;
    rolls: Readonly<Record<number, number>>; // by how many are in sight
    more: number; // rolls, for as many as open one, during the show
    most: number; // rolls in all
    pays: number; // hundredths of the bet: the show ends there, the roll that opened it counts with it
    films: Readonly<Record<Film, readonly string[]>>; // the reels in each
  };
};
export const ROWS = 3;
// The Western: every wild stays where it landed. The Monster Movie: times 1, one more after
// every roll that won.
export const FILMS = ['western', 'monster'] as const;
export type Film = (typeof FILMS)[number];
export const TIMES_MOST = 10;

export type Line = { line: number; is: string; count: number; pays: number };
export type Window = { lines: Line[]; pays: number; reels: number }; // `reels`: how many film reels are in sight

export const at = (m: Machine, stops: readonly number[], reel: number, row: number): string => {
  const strip = m.reels[reel];
  return strip[(stops[reel] + row) % strip.length];
};

// What is seen, by reel and row. `stay`: places (reel * ROWS + row) where a wild stands,
// whatever the reel would show there.
export const windowOf = (m: Machine, stops: readonly number[], stay: readonly number[] = []): string[][] =>
  m.reels.map((_, reel) => Array.from({ length: ROWS }, (__, row) => (stay.includes(reel * ROWS + row) ? m.wild!.is : at(m, stops, reel, row))));

export function readWindow(m: Machine, stops: readonly number[], stay: readonly number[] = []): Window {
  const all = windowOf(m, stops, stay);
  const lines: Line[] = [];
  m.lines.forEach((rows, line) => {
    const seen = rows.map((row, reel) => all[reel][row]);
    let best: Line | null = null;
    for (const is of new Set([...seen.filter((s) => s in m.pays), ...(m.wild && m.wild.is in m.pays ? [m.wild.is] : [])])) {
      let [count, times] = [0, 1];
      for (const s of seen) {
        if (s === is) count += 1;
        else if (m.wild && s === m.wild.is) [count, times] = [count + 1, times * m.wild.times];
        else break;
      }
      const pays = (m.pays[is][count - 2] ?? 0) * times;
      if (pays > (best?.pays ?? 0)) best = { line, is, count, pays };
    }
    if (best) lines.push(best);
  });
  return { lines, pays: lines.reduce((n, l) => n + l.pays, 0), reels: m.show ? all.flat().filter((s) => s === m.show!.is).length : 0 };
}
export const spinReels = (draw: Draw, m: Machine): number[] => m.reels.map((strip) => draw(strip.length));

export const MACHINES: Record<SlotId, Machine> = {
  // The calm one: something comes back more often than not, never much at once.
  popcorn: {
    reels: ['RSKCBKSCKBSCKBTKCRKSCK', 'BKRCKSTRKCBKSCKSBKCSKC', 'KRSKBCKSCKTCSKCSBCSKRB'],
    lines: [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]],
    pays: { K: [50, 150], C: [0, 250], S: [0, 400], B: [0, 800], R: [0, 2500], T: [0, 5000] },
  },
  // The Late Show, the big one: three film reels anywhere open a show. S sheriff, V viking,
  // M wizard, D sleuth, P popcorn, C soda, G 3D glasses, T ticket, W wild, F film reel.
  double: {
    reels: ['MPGDCTPGVTGMPVCTGDCTDFTPMVCS', 'GVTGWDSPMGCFGCPGVMGCTPDTCPWT', 'TGWTDCGPMVGTPWTGCVTSFGPCDPCM', 'CTGPCMGTVPDGTDCTWPGCMGTPSVFW', 'PDGTVCSPCMDTGMTGCSTPMFDVCPTG'],
    lines: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0]],
    pays: { S: [0, 500, 2000, 10000], V: [0, 300, 1200, 5000], M: [0, 250, 800, 3000], D: [0, 200, 500, 2000], P: [0, 100, 250, 1000], C: [0, 80, 200, 800], G: [0, 50, 150, 500], T: [0, 50, 150, 400] },
    wild: { is: 'W', times: 1 },
    show: {
      is: 'F', rolls: { 3: 8, 4: 12, 5: 20 }, more: 5, most: 30, pays: 20_000,
      // Made so that both give back the same (tests/casino-returns.test.ts): whoever changes one stop changes that.
      films: {
        western: ['TVGDCGTPGMSTDGCPDVCFMTPMSVCP', 'GTCPGMDCVGPCMDPSWPSVMFTGCTVD', 'CPSDFVWPGTCVGCTMDTPGMSCPGMWD', 'TPDMCGDCPGVTMSPMCGFWVTCPGDSV', 'TGSVPMVGPFTCDSCMPDMTCVGSDTCP'],
        monster: ['CDPTDFSTGMPCMWPTCGPTGVTCSVWG', 'MTPCGVTDGTPCTFCWSDCTSPGMVPWG', 'DTVWFMPWTCGTPMGCSGCTDPWGVPGC', 'TFCTGPTCGWCGVTGVMPCTWGMDPSDP', 'GTCGTPVGCTPGSWDPGTCMVFTDCMWP'],
      },
    },
  },
  // The wild one: mostly nothing, and then a lot. Every wild on the line doubles.
  overcharge: {
    reels: ['HAMGAWAGMAZHAZGAMGAMHAGMAGMAGWAG', 'MHAGMAGHAZMAGWAMGAHMAGZAGAMGAWGA', 'HMAGAHGAMZAGMAGMAWGAMGAHGAZGAWMA'],
    lines: [[1, 1, 1]],
    pays: { A: [0, 200], G: [0, 300], M: [0, 600], H: [0, 1400], W: [0, 3500], Z: [0, 40000] },
    wild: { is: 'Z', times: 2 },
  },
};
// The most one bet can bring, in hundredths of it, a show with it (tests/casino-returns.test.ts).
export const SLOT_MOST: Record<SlotId, number> = { popcorn: 5050, double: 20_000, overcharge: 40000 };
// The machine as it is in a film: the same lines and pays, other reels.
export const machineOf = (id: SlotId, film?: Film): Machine => (film ? { ...MACHINES[id], reels: MACHINES[id].show!.films[film] } : MACHINES[id]);

export type Spin = {
  stops: number[]; // of the reels of machineOf(id), in a show of machineOf(id, film)
  pays: number; // what this one brought, `times` counted; the last one of a sold-out show only what was missing
  stay?: number[]; // Western: every place a wild stands in this roll, the ones just landed with them
  times?: number; // Monster Movie: this roll counts so many times
  more?: number; // rolls it added
};
export type Show = {
  rolls: number; // it opened with
  film?: Film; // once it is picked
  pays?: number; // then: all its rolls together
  soldOut?: true; // it brought the most there is and ended there
};
export type Rolled = { spins: Spin[]; pays: number; jackpot: boolean; show?: Show };

// `film`: the pick, if the first roll opened a show; without one the round waits there.
export function playSlot(draw: Draw, id: SlotId, bet: number, oneIn: number, film?: Film): Rolled {
  const m = MACHINES[id];
  const stops = spinReels(draw, m);
  const first = readWindow(m, stops);
  const spins: Spin[] = [{ stops, pays: first.pays }];
  // The jackpot is not on the reels: a draw of its own, as many chances as coins were bet.
  // Before the show, so that no film changes it.
  const jackpot = draw(oneIn) < bet;
  const rolls = m.show?.rolls[first.reels] ?? 0;
  if (!rolls) return { spins, pays: first.pays, jackpot };
  if (!film) return { spins, pays: first.pays, jackpot, show: { rolls } };
  const all = playShow(draw, id, film, rolls, m.show!.pays - first.pays);
  return { spins: [...spins, ...all.spins], pays: first.pays + all.pays, jackpot, show: { rolls, film, pays: all.pays, ...(all.soldOut && { soldOut: true }) } };
}
// All rolls of a show at once. `most`: it ends when it has brought this.
export function playShow(draw: Draw, id: SlotId, film: Film, rolls: number, most: number): { spins: Spin[]; pays: number; soldOut: boolean } {
  const m = machineOf(id, film);
  const show = m.show!;
  const spins: Spin[] = [];
  let [left, pays, times, stay] = [rolls, 0, 1, [] as number[]];
  while (left > 0 && pays < most) {
    const stops = spinReels(draw, m);
    if (film === 'western') stay = windowOf(m, stops, stay).flat().flatMap((s, i) => (s === m.wild!.is ? [i] : []));
    const seen = readWindow(m, stops, stay);
    const brought = Math.min(most - pays, seen.pays * times);
    pays += brought;
    left -= 1;
    const more = show.rolls[seen.reels] && pays < most ? Math.min(show.more, show.most - spins.length - 1 - left) : 0;
    left += more;
    spins.push({ stops, pays: brought, ...(film === 'western' ? { stay } : { times }), ...(more > 0 && { more }) });
    if (film === 'monster' && brought > 0) times = Math.min(TIMES_MOST, times + 1);
  }
  return { spins, pays, soldOut: pays >= most };
}
