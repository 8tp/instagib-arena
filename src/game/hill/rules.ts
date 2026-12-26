// King of the Hill, the rules: which hill is in play, who holds it, and when
// that is worth a point. No rooms, no sockets and no clock of its own, so the
// server, a match against bots in the browser and the simulator all play the
// same game. THREE-free.
//
// One hill at a time. It moves every HILL_MS, and the next one shows NEXT_MS
// before that. Whoever is alone on it (or alone with their team) gets a point
// for every full second; while two sides are on it nobody does. A point goes to
// one person, the one of that side who has been on the hill longest, so a team's
// points are the sum of its players' like in every other mode.
import { random } from '../chance';
import * as Math from '../sim-math';
import type { HillKill } from '../replay-pick';
import type { Vec3 } from '../types';
import { onHill, type Hill } from './hills';

export const HILL_MS = 45_000;
export const NEXT_MS = 10_000;
export const POINT_MS = 1_000;
export const TEAMS_FROM = 6; // this many fighters when a match starts: two teams

// The score that wins. The more people fight over the hill, the fewer seconds
// anybody gets, so it depends on how many there are: with these a match ends
// after 4 to 5 minutes (scripts/hill-sim.ts, all maps).
export const hillLimit = (fighters: number, teams: boolean): number => (teams || fighters <= 2 ? 100 : fighters === 3 ? 75 : fighters === 4 ? 50 : 40);

export type HillFighter = { id: string; side: string; pos: Vec3 };
export type HillEvent =
  | { kind: 'taken'; id: string; side: string } // somebody has it now who did not before
  | { kind: 'lost'; id: string; side: string } // …and nobody does
  | { kind: 'contested' }
  | { kind: 'point'; id: string; side: string; held: number } // held: points in this one go
  | { kind: 'next' } // the next hill shows
  | { kind: 'moved' };

export class HillRules {
  at = 0; // the hill in play, as an index into `hills`
  next = 0; // the one after it (shown only for the last NEXT_MS)
  movesAt: number; // on the caller's clock
  showsNext = false;
  holder: string | null = null; // who gets the points
  side: string | null = null; // whose it is; kept while contested
  contested = false;
  on: string[] = []; // everybody on it right now, longest first
  held = 0; // points in this one go
  foughtAt = -Infinity; // two sides were last at it (on the caller's clock; hill/worth.ts)
  rival: string | null = null; // while contested: the first of the others on it
  private aloneMs = 0; // toward the next point
  private bag: number[] = [];

  constructor(readonly hills: readonly Hill[], startsAt: number) {
    this.at = this.draw(-1);
    this.next = this.draw(this.at);
    this.movesAt = startsAt + HILL_MS;
  }

  get hill(): Hill {
    return this.hills[this.at];
  }

  // Every hill once before any comes twice, and never the same one in a row.
  private draw(not: number): number {
    if (!this.bag.some((i) => i !== not)) {
      const all = this.hills.map((_, i) => i);
      for (let i = all.length - 1; i > 0; i--) {
        const k = Math.floor(random() * (i + 1));
        [all[i], all[k]] = [all[k], all[i]];
      }
      this.bag.push(...all);
    }
    const i = this.bag.findIndex((h) => h !== not);
    return this.bag.splice(i < 0 ? 0 : i, 1)[0];
  }

  // A kill: did it take somebody off the hill, or did the one holding it make it?
  // Either way they are fighting for it.
  killAt(shooter: string, victim: string, now: number): HillKill | undefined {
    const kind = this.on.includes(victim) ? 'clear' : this.on.includes(shooter) ? 'hold' : undefined;
    if (kind) this.foughtAt = now;
    return kind;
  }

  // Somebody came back on a new connection: same person, new id.
  rename(from: string, to: string): void {
    this.on = this.on.map((id) => (id === from ? to : id));
    if (this.holder === from) this.holder = to;
    if (this.side === from) this.side = to;
    if (this.rival === from) this.rival = to;
  }

  // `scoring`: false while there is nobody to play against.
  step(now: number, dtMs: number, fighters: readonly HillFighter[], scoring = true): HillEvent[] {
    const out: HillEvent[] = [];
    if (now >= this.movesAt) {
      this.at = this.next;
      this.next = this.draw(this.at);
      this.movesAt = now + HILL_MS;
      this.showsNext = false;
      this.drop();
      this.on = [];
      this.foughtAt = -Infinity;
      out.push({ kind: 'moved' });
    } else if (!this.showsNext && now >= this.movesAt - NEXT_MS) {
      this.showsNext = true;
      out.push({ kind: 'next' });
    }

    const hill = this.hill;
    const here = new Map(fighters.filter((f) => onHill(hill, f.pos)).map((f) => [f.id, f]));
    this.on = this.on.filter((id) => here.has(id));
    for (const id of here.keys()) if (!this.on.includes(id)) this.on.push(id);
    const sides = new Set([...here.values()].map((f) => f.side));

    if (sides.size === 0) {
      if (this.holder && this.side) out.push({ kind: 'lost', id: this.holder, side: this.side });
      this.drop();
    } else if (sides.size > 1) {
      if (!this.contested) out.push({ kind: 'contested' });
      this.foughtAt = now;
      this.contested = true;
      // Whoever had it keeps what they were at while one of them is still on it;
      // else the winner of the fight starts from nothing.
      this.holder = this.on.find((id) => here.get(id)!.side === this.side) ?? null;
      if (!this.holder) this.drop(true);
      this.rival = this.on.find((id) => here.get(id)!.side !== this.side) ?? null;
    } else {
      const side = here.get(this.on[0])!.side;
      const taken = this.side !== side;
      if (taken) {
        this.aloneMs = 0;
        this.held = 0;
      }
      this.side = side;
      this.holder = this.on[0];
      this.contested = false;
      this.rival = null;
      if (taken) out.push({ kind: 'taken', id: this.holder, side });
      if (scoring) this.aloneMs += dtMs;
      while (this.aloneMs >= POINT_MS) {
        this.aloneMs -= POINT_MS;
        this.held += 1;
        out.push({ kind: 'point', id: this.holder, side, held: this.held });
      }
    }
    return out;
  }

  private drop(contested = false): void {
    this.holder = null;
    this.side = null;
    this.contested = contested;
    this.rival = null;
    this.aloneMs = 0;
    this.held = 0;
  }
}
