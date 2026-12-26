// What the Plaza says about itself: statues, stalls, the board, the course. The connection
// tells (`enter`, `hear`, `leave`), the screens and the map read `now`. (You and one other
// person: talk.ts.) No React and no socket here.
import type { HubBoard, HubCorner, HubFound, HubJoined, HubOut, HubRun, HubServerMessage, HubStall, HubStatue, HubTimes } from './protocol';

export type HereNow = {
  joined: HubJoined | null; // null: not in it
  statues: readonly HubStatue[];
  stalls: readonly HubStall[];
  board: HubBoard | null;
  times: HubTimes['times'];
  run: HubRun | null; // the last word about the course. `at` is the server's clock
  found: HubFound | null; // the last thing found
  open: boolean; // the machines run, and there are case battles
  sits: ReadonlyMap<number, string>; // who sits at which machine: id by seat
  out: HubOut['why'] | null; // the server took you out
};
const NOWHERE: HereNow = { joined: null, statues: [], stalls: [], board: null, times: [], run: null, found: null, open: false, sits: new Map(), out: null };

export class HubHere {
  now: HereNow = NOWHERE;
  noHall = false; // where you play there is no games hall (server/where-open.ts): the menu doesn't mention it
  private readonly seen = new Set<() => void>();

  enter(joined: HubJoined): void {
    this.set({ ...NOWHERE, joined });
  }
  leave(): void {
    if (this.now !== NOWHERE) this.set({ ...NOWHERE, out: this.now.out });
  }
  // True: it was about this.
  hear(m: HubServerMessage): boolean {
    if (m.type === 'hub-statues') this.set({ statues: m.statues });
    else if (m.type === 'hub-stalls') this.set({ stalls: m.stalls });
    else if (m.type === 'hub-board') this.set({ board: m });
    else if (m.type === 'hub-times') this.set({ times: m.times });
    else if (m.type === 'hub-run') this.set({ run: m });
    else if (m.type === 'hub-found') this.set({ found: m });
    else if (m.type === 'hub-corner') this.corner(m);
    else if (m.type === 'hub-out') this.set({ out: m.why });
    else return false;
    return true;
  }

  private corner({ open = this.now.open, seats }: HubCorner): void {
    const sits = new Map(this.now.sits);
    for (const { seat, who } of seats ?? []) {
      if (who === null) sits.delete(seat);
      else sits.set(seat, who);
    }
    this.set({ open, sits: open ? sits : new Map() });
  }

  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): HereNow => this.now;
  private set(to: Partial<HereNow>): void {
    this.now = { ...this.now, ...to };
    for (const fn of [...this.seen]) fn();
  }
}

export const hubHere = new HubHere(); // the one you are in
