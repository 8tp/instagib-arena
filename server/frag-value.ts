// What a frag is worth towards XP. Career kills always count one for one; this
// is only the multiplier on kill, headshot and streak XP (and Strange counts).

// The first frags on one player in a match pay in full, then the value halves
// every few more.
const FULL_FRAGS = 15;
const HALVE_EVERY = 5;
// Guests behind one address (a classroom, a household, or your own second tab)
// can't be told apart, so frags between them start at the decayed rate.
const SHARED_ADDRESS_RATE = 0.5;
// Full-value frags one player can earn from the same opponent per UTC day, over
// all matches: about eight close duels. Playing a friend all evening pays; a
// second account left standing in a corner doesn't.
export const PAIR_DAILY_CAP = 120;

export function fragWeight(nth: number, o: { duel: boolean; sharedAddress: boolean; sameNetwork: boolean }): number {
  // One opponent is the format of a duel — unless both sit on one network.
  if (o.duel && !o.sameNetwork) return 1;
  const w = nth <= FULL_FRAGS ? 1 : 2 ** -Math.ceil((nth - FULL_FRAGS) / HALVE_EVERY);
  return o.sharedAddress ? w * SHARED_ADDRESS_RATE : w;
}

// How much of the daily allowance each killer→victim pair has used. In memory:
// a restart forgives, which is fine for a cap this wide.
export class PairLedger {
  private day = -1;
  private used = new Map<string, number>();

  take(killer: string, victim: string, weight: number, now: number): number {
    const day = Math.floor(now / 86_400_000);
    if (day !== this.day) {
      this.day = day;
      this.used.clear();
    }
    const key = `${killer}>${victim}`;
    const used = this.used.get(key) ?? 0;
    const granted = Math.max(0, Math.min(weight, PAIR_DAILY_CAP - used));
    if (granted > 0) this.used.set(key, used + granted);
    return granted;
  }
}
