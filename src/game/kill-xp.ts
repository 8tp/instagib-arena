// What each kill of a match pays, as it happens. The server keeps one per
// player and match: it sends the parts with the kill, and pays exactly their
// sum when the match is recorded, so the number on screen is the real one.
// Matches alone with bots offline keep their own (scaled, and without the medal
// bonus: the server cannot check those).
//
// A frag on a server bot pays the practice rate and nothing for streaks and
// medals (botFragLine pays the same sum). It still counts for the medal you see:
// those that did not pay are in the list with 0.
import { MEDAL_XP, MEDAL_XP_CAP } from './economy-numbers';
import { MEDAL_LABELS, MedalTracker } from './medals';
import { headshotXp, OFFLINE_XP_SCALE, XP_PER_HEADSHOT, XP_PER_KILL, XP_PER_STREAK } from './progression';
import type { KillXpPart, Medal } from './types';

type Pot = 'kills' | 'headshots' | 'streak' | 'medals' | 'bots';

export class KillXp {
  private medals = new MedalTracker(); // what pays
  private shown = new MedalTracker(); // what you see: every frag, bots too
  private raw: Record<Pot, number> = { kills: 0, headshots: 0, streak: 0, medals: 0, bots: 0 };
  readonly paid: Record<Pot, number> = { kills: 0, headshots: 0, streak: 0, medals: 0, bots: 0 };
  readonly won: Partial<Record<Medal, number>> = {}; // medals that paid, for the results

  // `each`: what a frag of a person pays, less where there are more of them (hill/worth.ts).
  constructor(private readonly offline = false, readonly each = XP_PER_KILL) {}

  // `weight` is the repeat-victim weight (0..1): it scales every part.
  kill(nowSec: number, k: { headshot: boolean; firstBlood?: boolean; weight?: number }): KillXpPart[] {
    const w = k.weight ?? 1;
    const best = this.medals.bestStreak;
    const medals = this.medals.onKill(nowSec, { midAir: false, headshot: k.headshot, firstBlood: k.firstBlood });
    const parts: KillXpPart[] = [{ why: 'kill', xp: this.pay('kills', this.each * w) }];
    if (k.headshot) parts.push({ why: 'headshot', xp: this.pay('headshots', headshotXp(this.each) * w) });
    if (this.medals.bestStreak > best) parts.push({ why: 'streak', xp: this.pay('streak', XP_PER_STREAK * w) });
    if (!this.offline)
      for (const m of medals) {
        const worth = MEDAL_XP[m];
        if (!worth) continue;
        const xp = this.pay('medals', Math.min(worth * w, MEDAL_XP_CAP - this.raw.medals));
        parts.push({ why: m, xp });
        if (xp > 0) this.won[m] = (this.won[m] ?? 0) + 1;
      }
    return this.show(parts, nowSec, k);
  }

  // A frag on a server bot.
  killBot(nowSec: number, k: { headshot: boolean; firstBlood?: boolean }): KillXpPart[] {
    const parts: KillXpPart[] = [{ why: 'kill', xp: this.pay('bots', XP_PER_KILL) }];
    if (k.headshot) parts.push({ why: 'headshot', xp: this.pay('bots', XP_PER_HEADSHOT) });
    return this.show(parts, nowSec, k);
  }

  // The longest streak, bots included.
  get bestStreak(): number {
    return this.shown.bestStreak;
  }

  died(): void {
    this.medals.onDeath();
    this.shown.onDeath();
  }

  private show(parts: KillXpPart[], nowSec: number, k: { headshot: boolean; firstBlood?: boolean }): KillXpPart[] {
    const seen = this.shown.onKill(nowSec, { midAir: false, headshot: k.headshot, firstBlood: k.firstBlood });
    if (!this.offline) for (const m of seen) if (!parts.some((p) => p.why === m)) parts.push({ why: m, xp: 0 });
    return parts;
  }

  // Rounded on the running total, so many small parts never drift from it.
  private pay(pot: Pot, amount: number): number {
    this.raw[pot] += amount;
    const total = pot === 'bots' ? Math.floor(this.raw.bots * OFFLINE_XP_SCALE) : Math.round(this.raw[pot] * (this.offline ? OFFLINE_XP_SCALE : 1));
    const xp = total - this.paid[pot];
    this.paid[pot] = total;
    return xp;
  }
}

export const killXpTotal = (parts: readonly KillXpPart[]): number => parts.reduce((n, p) => n + p.xp, 0);
// The medals among the parts, for the badge and the announcer.
export const killXpMedals = (parts: readonly KillXpPart[]): Medal[] => parts.flatMap((p) => (p.why in MEDAL_LABELS ? [p.why as Medal] : []));
