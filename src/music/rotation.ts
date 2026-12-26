// Which song is next: the one that hasn't been heard for the longest, and never a
// piece that is among the last four songs, whichever of its takes that was.
import type { Song } from './songs';

const APART = 4;
type Ok = (id: string) => boolean;

export class Rotation {
  private order: readonly Song[]; // settles it between two that were never heard
  private log: string[]; // what was played
  private i: number; // where in it we are: "previous" goes back

  constructor(private songs: readonly Song[], shuffled: boolean, recent: readonly string[], private random = Math.random) {
    this.log = recent.filter((id) => songs.some((s) => s.id === id));
    this.i = this.log.length - 1;
    this.order = this.mix(shuffled);
  }

  /** The last four, for the next visit. */
  get recent(): string[] {
    return this.log.slice(Math.max(0, this.i + 1 - APART), this.i + 1);
  }

  /** The next one, without going there. */
  peek(ok: Ok): string | undefined {
    const ahead = this.log[this.i + 1]; // after "previous"
    return ahead && ok(ahead) ? ahead : this.choose(ok);
  }
  next(ok: Ok): string | undefined {
    const id = this.peek(ok);
    if (id && id === this.log[this.i + 1]) this.i++;
    else if (id) this.go(id);
    return id;
  }
  prev(ok: Ok): string | undefined {
    let k = this.i - 1;
    while (k >= 0 && !ok(this.log[k])) k--;
    if (k < 0) return undefined;
    this.i = k;
    return this.log[k];
  }
  /** Somewhere else: this one now. */
  go(id: string) {
    this.log.length = ++this.i;
    this.log.push(id);
    if (this.i > 60) this.i -= this.log.splice(0, 30).length;
  }

  /** The menu's own song, its takes in turn. Heard just now: only to go on where it was left. */
  own(ok: Ok, left: boolean): string | undefined {
    const mine = this.order.filter((s) => s.for === 'menu' && ok(s.id));
    const now = mine.find((s) => this.recent.includes(s.id));
    return now ? (left ? now.id : undefined) : this.oldest(mine)?.id;
  }

  /** Shuffle was switched on or off: it counts from the next song on. */
  shuffle(on: boolean) {
    this.log.length = this.i + 1;
    this.order = this.mix(on);
  }

  private choose(ok: Ok): string | undefined {
    const near = this.recent.map((id) => this.songs.find((s) => s.id === id)!.piece);
    const all = this.order.filter((s) => ok(s.id));
    const far = all.filter((s) => !near.includes(s.piece));
    return this.oldest(far.length ? far : all.filter((s) => s.id !== this.log[this.i]))?.id; // (too few can be had)
  }
  private oldest(from: readonly Song[]): Song | undefined {
    const at = (s: Song) => this.log.lastIndexOf(s.id, Math.max(0, this.i));
    return from.reduce<Song | undefined>((a, b) => (a && at(a) <= at(b) ? a : b), undefined);
  }
  private mix(shuffled: boolean): readonly Song[] {
    const all = [...this.songs];
    if (shuffled) {
      for (let n = all.length - 1; n > 0; n--) {
        const k = Math.floor(this.random() * (n + 1));
        [all[n], all[k]] = [all[k], all[n]];
      }
    }
    return all;
  }
}
