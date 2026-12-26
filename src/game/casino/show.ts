// How long a result takes on the screen of the one who plays, in ms, unhurried. The server
// tells the others of a win only then, so nobody knows before the player does. The numbers
// are those of the windows in src/screens/casino: change one there and here is where it counts.
import { handTotal } from './blackjack';
import { pockets, type Rows } from './drop';
import type { CasinoRound } from './protocol';
import { isSlot } from './rules';
import { machineOf, TIMES_MOST, windowOf, type Machine, type SlotId, type Spin } from './slots';

type Pace = { first: number; gap: number; wait: number }; // seconds: the first reel, the next one, one everybody waits for
const REELS: Pace = { first: 0.5, gap: 0.17, wait: 1.02 };
const FILM: Pace = { first: 0.4, gap: 0.115, wait: 0.95 };

// A reel runs longer while two film reels stand on those before it.
function turns(m: Machine, s: Spin, pace: Pace): number {
  let [t, seen] = [pace.first, 0];
  windowOf(m, s.stops, s.stay).forEach((reel, i) => {
    if (i) t += seen === 2 ? pace.wait : pace.gap;
    seen += reel.filter((l) => l === m.show?.is).length;
  });
  return t;
}
// Until the last reel stands; at the Late Show with a film, until its total is there.
function slot(id: SlotId, { spins, show, jackpot }: CasinoRound['view']): number {
  const [first, ...rolls] = spins!;
  const dark = 0.7 + 3 * 0.62 + 1.1; // 3, 2, 1, and the word
  if (!show?.film) return turns(machineOf(id), first, REELS) + 0.2 + (jackpot ? dark + (first.pays >= 2000 ? 4.6 : first.pays ? 1.4 : 0.35) : 0);
  const m = machineOf(id, show.film);
  let [t, stood] = [2.55, 0];
  rolls.forEach((s, i) => {
    t += turns(m, s, FILM) + 0.05;
    const fresh = (s.stay?.length ?? 0) - stood;
    stood += fresh;
    if (fresh) t += 0.25 + fresh * 0.15;
    if (s.pays) {
      t += (s.times && s.times > 1 ? 0.52 : 0.3) + Math.min(0.36, (s.pays / 100) * 0.05) + 0.3;
      if (s.times && i < rolls.length - 1) t += s.times === TIMES_MOST ? 0.15 : s.times + 1 === TIMES_MOST ? 1 : 0.24;
    } else t += 0.2;
    if (s.more) t += 1.75;
  });
  return t + 1.3 + (jackpot ? 6.9 + dark : 1.25);
}
function drop(path: string, pocket: number, risk: CasinoRound['risk']): number {
  const n = path.length;
  let t = 0.46;
  for (let r = 0; r < n; r++) t += (0.19 - (0.052 * r) / n) * (12 / n) ** 0.35;
  // It gets slow near the edge, where the big ones stand.
  const near = pockets(risk!, n as Rows).slice(Math.max(0, pocket - 2), pocket + 3).some((v) => v >= 2000);
  return t + (near ? 0.6 : 0.1);
}

export function showsFor({ game, risk, view: v }: Pick<CasinoRound, 'game' | 'risk' | 'view'>): number {
  let t = 0.3;
  if (isSlot(game)) t = slot(game, v);
  else if (v.path) t = drop(v.path, v.pocket!, risk);
  else if (v.house) {
    const hands = v.hands!;
    const dealt = hands.length === 1 && (hands[0].end === 'blackjack' || (v.house.length === 2 && handTotal(v.house).total === 21));
    t = (dealt ? 1.4 : hands.length > 1 ? 1 : 0.35) + 0.25 + 0.42 * (v.house.length - 1);
  } else if (v.held) t = v.held.length < 5 ? 0.55 + 0.11 * (5 - v.held.length) : 0.2;
  else if (v.laid) t = v.now ? 0.6 : 0.52;
  return Math.round(t * 1000);
}
