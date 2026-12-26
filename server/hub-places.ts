// What stands in the Plaza: things from the market where nobody has parked, and three statues
// (docs/hub.md, "The place"). Asked for only while somebody is there.
import { HUB, type HubForSale, type HubStall, type HubStatue } from '../src/game/hub/protocol';
import { findUserById, getLeaderboard, getRankedLeaderboard } from './db';
import { loadoutsOf } from './economy';
import { appearsOffline } from './friends';
import { listing, onSale, type ListingWire } from './market';
import { isOffBoards } from './moderation';
import { lastWinner } from './weekly';

const STAY_MS = 10 * 60_000; // a stall changes after this long, if something else is waiting
const LOOK_AT = 200; // the newest on the market

export function statues(now = Date.now()): HubStatue[] {
  const weekly = lastWinner(now);
  const ranked = getRankedLeaderboard(1)[0];
  const kills = getLeaderboard({ sort: 'kills', limit: 1, window: 'all' })[0];
  const looks = loadoutsOf([weekly?.id, ranked?.id, kills?.id].filter((id): id is string => !!id));
  const out: HubStatue[] = [];
  if (weekly) out.push({ who: 'weekly', name: weekly.name, looks: looks.get(weekly.id) ?? {}, admin: !!weekly.admin, verified: !!weekly.verified, value: weekly.score, week: weekly.week });
  if (ranked) out.push({ who: 'ranked', name: ranked.userName, looks: looks.get(ranked.id) ?? {}, admin: ranked.admin, verified: ranked.verified, value: ranked.rating });
  if (kills && kills.totalKills > 0) out.push({ who: 'kills', name: kills.userName, looks: looks.get(kills.id) ?? {}, admin: kills.admin, verified: kills.verified, value: kills.totalKills });
  return out;
}

// The name under which somebody's large win may stand at the gate.
export function boardName(id: string): string | null {
  const who = findUserById(id);
  return who && !who.isGuest && !isOffBoards(id) && !appearsOffline(id) ? who.username : null;
}

export const forSale = (l: ListingWire): HubForSale => ({ id: l.id, item: l.item, tier: l.tier, price: l.price, usual: l.suggested });

// Spots with a car on them, and listings that stand on one of the cars.
export type Taken = { places: ReadonlySet<number>; things: ReadonlySet<number> };
const NOTHING: Taken = { places: new Set(), things: new Set() };

// Which listing stands on which free spot. A thing keeps its place while it is on sale;
// after ten minutes the longest there makes room, if something else is waiting.
export class Stalls {
  private on: ({ stall: HubStall; since: number } | null)[];
  constructor(private readonly places: number = HUB.stalls, private readonly random: () => number = Math.random) {
    this.on = Array.from({ length: places }, () => null);
  }

  get list(): HubStall[] {
    return this.on.flatMap((s) => (s ? [s.stall] : []));
  }
  // Only what is gone, or stands on a car now, or where a car does. Cheap: a few rows by their number.
  check(now: number, taken = NOTHING): boolean {
    let any = false;
    this.on.forEach((s, place) => {
      if (!s) return;
      const l = taken.places.has(place) || taken.things.has(s.stall.id) ? null : listing(s.stall.id);
      if (l && l.price === s.stall.price) return;
      this.on[place] = null;
      any = true;
    });
    return any && (this.fill(now, taken), true);
  }
  fill(now: number, taken = NOTHING): boolean {
    const here = new Set(this.on.map((s) => s?.stall.id));
    const waiting = onSale(LOOK_AT).filter((l) => !here.has(l.id) && !taken.things.has(l.id));
    if (waiting.length === 0) return false;
    if (this.on.some((s) => s) && this.on.every((s, place) => s || taken.places.has(place))) {
      const oldest = this.on.reduce((a, s, i) => (s && (a < 0 || s.since < this.on[a]!.since) ? i : a), -1);
      if (now - this.on[oldest]!.since < STAY_MS) return false;
      this.on[oldest] = null;
    }
    let any = false;
    for (let place = 0; place < this.places; place++) {
      if (this.on[place] || taken.places.has(place)) continue;
      // Something nobody else has out, from somebody who has nothing out, if there is one.
      const shown = this.on.flatMap((s) => (s ? [s.stall] : []));
      const isNew = waiting.filter((l) => !shown.some((s) => s.item.def === l.def));
      const from = isNew.length ? isNew : waiting;
      const pick = from[Math.floor(this.random() * from.length)];
      if (!pick) break;
      waiting.splice(waiting.indexOf(pick), 1);
      const l = listing(pick.id);
      if (!l) continue;
      this.on[place] = { since: now, stall: { place, ...forSale(l), seller: l.seller } };
      any = true;
    }
    return any;
  }
}
