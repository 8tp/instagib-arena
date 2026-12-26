import type { AnnouncerClip } from './announcer/clips';
import { MULTIKILL_WINDOW_SEC } from './constants';
import type { Medal, MedalTier } from './types';

// The multi-kill ladder: chain length → medal. Past nine the chain keeps
// counting (and its sting keeps ringing) but nothing new is announced.
const MULTI_MEDAL: Record<number, Medal> = {
  2: 'double-kill',
  3: 'multi-kill',
  4: 'ultra-kill',
  5: 'monster-kill',
  6: 'overload',
  7: 'meltdown',
  8: 'blackout',
  9: 'extinction',
};
export const MULTI_CHAIN_MAX = 9;

export class MedalTracker {
  private lastKill = -Infinity;
  private chain = 0;
  private streak = 0;
  bestStreak = 0;

  onKill(now: number, opts: { midAir: boolean; headshot: boolean; firstBlood?: boolean }): Medal[] {
    // A chain lives as long as each kill comes within the window of the one before.
    // (Counting the kills inside a sliding window instead caps the chain at whatever
    // fits in it: with a 1.2 s rail that was three, so it said "Triple Kill" forever.)
    this.chain = now - this.lastKill <= MULTIKILL_WINDOW_SEC ? this.chain + 1 : 1;
    this.lastKill = now;
    const medals: Medal[] = [];

    if (opts.firstBlood) medals.push('first-blood');
    if (opts.headshot) medals.push('headshot');
    if (opts.midAir) medals.push('mid-air');

    const multi = MULTI_MEDAL[this.chain];
    if (multi) medals.push(multi);

    this.streak += 1;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    const streakMedal = streakMedalFor(this.streak);
    if (streakMedal) medals.push(streakMedal);

    return medals;
  }

  onDeath() {
    this.streak = 0;
    this.chain = 0;
    this.lastKill = -Infinity;
  }

  get currentStreak(): number {
    return this.streak;
  }

  /** Kills in the running chain, this one included. */
  get currentChain(): number {
    return this.chain;
  }
}

function streakMedalFor(streak: number): Medal | null {
  if (streak === 5) return 'killing-spree';
  if (streak === 10) return 'rampage';
  if (streak === 15) return 'dominating';
  if (streak === 20) return 'unstoppable';
  if (streak === 30) return 'godlike';
  return null;
}

export const MEDAL_LABELS: Record<
  Medal,
  { title: string; subtitle?: string; tier: MedalTier }
> = {
  'first-blood':    { title: 'First Blood',    tier: 'special' },
  'headshot':       { title: 'Headshot',       tier: 'special' },
  'mid-air':        { title: 'Jump Shot',      subtitle: 'mid-air',     tier: 'special' },
  'double-kill':    { title: 'Double Kill',    subtitle: '×2',          tier: 'multi'   },
  'multi-kill':     { title: 'Triple Kill',    subtitle: '×3',          tier: 'multi'   },
  'ultra-kill':     { title: 'Quad Kill',      subtitle: '×4',          tier: 'multi'   },
  'monster-kill':   { title: 'Penta Kill',     subtitle: '×5',          tier: 'multi'   },
  'overload':       { title: 'Overload',       subtitle: '×6',          tier: 'multi'   },
  'meltdown':       { title: 'Meltdown',       subtitle: '×7',          tier: 'multi'   },
  'blackout':       { title: 'Blackout',       subtitle: '×8',          tier: 'multi'   },
  'extinction':     { title: 'Extinction',     subtitle: '×9',          tier: 'multi'   },
  'killing-spree':  { title: 'Killing Spree',  subtitle: '5 streak',    tier: 'streak'  },
  'rampage':        { title: 'Rampage',        subtitle: '10 streak',   tier: 'streak'  },
  'dominating':     { title: 'Dominating',     subtitle: '15 streak',   tier: 'streak'  },
  'unstoppable':    { title: 'Unstoppable',    subtitle: '20 streak',   tier: 'streak'  },
  'godlike':        { title: 'Godlike',        subtitle: '30 streak',   tier: 'streak'  },
  'comeback':       { title: 'Comeback',        subtitle: 'against the odds', tier: 'special' },
};

// Medal → what the announcer says. (The medal ids are older than the callouts.)
export const MEDAL_VOICE: Record<Medal, AnnouncerClip> = {
  'first-blood': 'first-blood',
  'headshot': 'headshot',
  'mid-air': 'jump-shot',
  'double-kill': 'double-kill',
  'multi-kill': 'triple-kill',
  'ultra-kill': 'quad-kill',
  'monster-kill': 'penta-kill',
  'overload': 'overload',
  'meltdown': 'meltdown',
  'blackout': 'blackout',
  'extinction': 'extinction',
  'killing-spree': 'killing-spree',
  'rampage': 'rampage',
  'dominating': 'dominating',
  'unstoppable': 'unstoppable',
  'godlike': 'godlike',
  'comeback': 'comeback',
};

/** Chain length → what the announcer says (2..9). */
export const MULTI_VOICE: Record<number, AnnouncerClip> = Object.fromEntries(
  Object.entries(MULTI_MEDAL).map(([n, m]) => [n, MEDAL_VOICE[m]]),
);

// One kill can earn several medals. The most significant one is the headline: it
// drives the banner and speaks first. Higher = more headline-worthy.
const MEDAL_PRIORITY: Record<Medal, number> = {
  'extinction':    99,
  'blackout':      98,
  'meltdown':      97,
  'overload':      96,
  'godlike':       95,
  'unstoppable':   85,
  'monster-kill':  80,
  'dominating':    75,
  'ultra-kill':    70,
  'rampage':       65,
  'multi-kill':    60,
  'comeback':      55,
  'killing-spree': 50,
  'double-kill':   40,
  'first-blood':   30,
  'headshot':      20,
  'mid-air':       15,
};

/**
 * What one kill's medals put on the announcer: the headline, then a second line
 * only when a chain and a streak land on the same kill ("Triple Kill … Rampage").
 * Everything else is a toast.
 */
export function medalCallouts(medals: readonly Medal[]): { medal: Medal; clip: AnnouncerClip }[] {
  const sorted = [...medals].sort((a, b) => MEDAL_PRIORITY[b] - MEDAL_PRIORITY[a]);
  const head = sorted[0];
  if (!head) return [];
  const tier = MEDAL_LABELS[head].tier;
  const second = tier === 'special' ? undefined : sorted.find((m) => MEDAL_LABELS[m].tier === (tier === 'multi' ? 'streak' : 'multi'));
  return (second ? [head, second] : [head]).map((medal) => ({ medal, clip: MEDAL_VOICE[medal] }));
}

// Medals that warrant the big center-screen banner (vs. just a toast)
export const BANNER_MEDALS = new Set<Medal>(
  (Object.keys(MEDAL_LABELS) as Medal[]).filter((m) => m !== 'headshot' && m !== 'mid-air'),
);
