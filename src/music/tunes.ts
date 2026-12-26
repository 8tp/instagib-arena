// The tunes for winning and losing. One of each is fetched during a match, by
// chance, never the one you heard last. They are short, so they are decoded whole:
// they have to start on the frame the winner stands there.
import type { MusicNow } from './signals';
import { songUrl, TUNES, type Tune } from './songs';
import type { Verdict } from './verdict';

type For = Tune['for'];
/** What a tune plays on (tests have their own). */
export type TuneDesk = {
  get(url: string): Promise<AudioBuffer | null>;
  start(buffer: AudioBuffer, at: number, over: () => void): { level(v: number): void; stop(seconds: number): void };
};

/** As loud as the stings they stand in for (docs/audio.md has the numbers). */
const GAIN: Record<For, number> = { win: 0.7, lose: 0.5 };

export class Tunes {
  private next: Partial<Record<For, { tune: Tune; buffer: AudioBuffer | null }>> = {};
  private on: ReturnType<TuneDesk['start']> | null = null;
  private gain = 0;
  private place: MusicNow['place'] = null;
  /** `last`: the ids of those heard last. */
  constructor(private desk: TuneDesk, private now: () => Readonly<MusicNow>, public last: string[], private changed: () => void, private random = Math.random) {}

  /** Is one ringing? The next song waits for it. */
  get busy(): boolean {
    return this.on !== null;
  }
  private get may(): boolean {
    return this.now().mode === 'all' && this.now().volume > 0 && this.now().tunes > 0;
  }

  fetch() {
    if (!this.may) return;
    for (const f of ['win', 'lose'] as const) {
      if (this.next[f]) continue;
      const some = TUNES.filter((t) => t.for === f && !this.last.includes(t.id));
      const mine = { tune: some[Math.floor(this.random() * some.length)], buffer: null as AudioBuffer | null };
      this.next[f] = mine;
      void this.desk.get(songUrl(mine.tune.id)).then((b) => {
        if (b) mine.buffer = b;
        else delete this.next[f]; // another time
      });
    }
  }

  /** False: there is none. */
  play(v: Verdict): boolean {
    const f = v === 'lose' ? 'lose' : 'win';
    const mine = this.next[f];
    if (!mine?.buffer || !this.may) return false;
    delete this.next[f];
    this.last = [...this.last.filter((id) => TUNES.find((t) => t.id === id)?.for !== f), mine.tune.id];
    this.on?.stop(0.05);
    const on = this.desk.start(mine.buffer, v === 'bright' ? mine.tune.turn ?? 0 : 0, () => {
      if (this.on !== on) return;
      this.on = null;
      this.changed();
    });
    this.on = on;
    this.gain = GAIN[f];
    this.place = this.now().place;
    this.level();
    this.changed();
    return true;
  }

  /** Something changed: how loud it may be, or where you are. It stays behind with its match. */
  level() {
    const { place, tunes, quiet } = this.now();
    const moved = place !== this.place && place !== 'end' && place !== 'after';
    this.place = place;
    if (this.on && (moved || !this.may)) {
      this.on.stop(0.6);
      this.on = null;
    }
    this.on?.level(tunes * quiet * this.gain);
  }
}
