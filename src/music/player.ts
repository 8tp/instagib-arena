// The music player: which song plays, and when. Two decks, so one song can go while
// the next one comes. What it plays on is decks.ts; what it follows is signals.ts.
import { Rotation } from './rotation';
import type { MusicNow } from './signals';
import { SONGS, songUrl, type Song } from './songs';

export type Deck = {
  load(url: string, at: number): void; // silent until fade()
  play(): Promise<void>;
  pause(): void;
  drop(): void; // lets go of the song and stops its download
  fade(to: 0 | 1, seconds: number): void; // two at once stay equally loud together
  readonly at: number;
  readonly long: number; // seconds; Infinity until it is known
  on: { time(): unknown; end(): unknown; fail(): unknown };
};
export type Desk = {
  decks: readonly [Deck, Deck];
  press(): void; // inside a press: gets ready to play later on
  awake(): boolean; // the browser lets it be heard
  level(v: number): void;
  room(place: Room): void; // how it sounds there
};
export type Room = 'menu' | 'match' | 'after';
export type Playing = { id: string; name: string; on: boolean; began: number } | null; // null: no music here. began: performance.now()

/** The hum is the point there. */
const SILENT_MAPS = ['backrooms'];
/** One song into the next: it begins on a bar line of the one that goes. */
export const CROSS_S = 3.5;
const SKIP_S = 1;
const MOVE_S = 1.4; // from the menu into a match, and back
const START_S = 0.02; // out of silence, on the beat
const PAUSE_S = 0.25;
const HOP_S = 0.06; // a third song while two are still changing over: the first goes at once
const AHEAD_S = 20; // the next one is fetched this long before it is needed
const AGAIN_S = 4; // "previous" later than this starts the same one again
/** How loud. In a match: as much as leaves the steps and rails of others audible (docs/audio.md). */
const PLACE: Record<Room, number> = { menu: 1, match: 0.3, after: 0.7 };
type Scene = Song['for'];

const songOf = (id: string): Song => SONGS.find((s) => s.id === id)!;
/** Where in a song of this length the next one comes in. */
export const turnOf = (long: number, bpm: number): number => {
  const bar = 240 / bpm;
  return Math.max(0, Math.floor((long - CROSS_S) / bar + 1e-6) * bar);
};

export class Player {
  playing: Playing = null;
  private i: 0 | 1 = 0;
  private song: Song | null = null;
  private scene: Scene | null = null; // what it was chosen for
  private runs = false;
  private waits: string | null = null; // on the other deck
  private paused: boolean;
  private hidden = false;
  private blocked: boolean; // the browser wants a press first
  private began = 0;
  private menuAt = 0; // where the menu's song was left, before its end
  private bad = new Set<string>();
  private due: [Timer?, Timer?] = []; // a deck that goes
  private turn?: Timer;
  private hop?: Timer;
  private listeners = new Set<() => void>();
  private rotation: Rotation;
  private shuffle: boolean;

  /** `hold`: something else is playing that the songs wait for. */
  constructor(private desk: Desk, private now: () => Readonly<MusicNow>, start: { recent: readonly string[]; paused?: boolean; random?: () => number }, private hold: () => boolean = () => false) {
    this.paused = !!start.paused;
    this.blocked = !desk.awake();
    this.shuffle = now().shuffle;
    this.rotation = new Rotation(SONGS, this.shuffle, start.recent, start.random);
    this.update();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  get recent(): string[] {
    return this.rotation.recent;
  }

  // ── What a player does ────────────────────────────────────────────────────
  toggle = () => {
    if (this.runs) {
      this.paused = true;
      this.update();
    } else this.wake();
  };
  skip = () => {
    if (this.song) this.put(this.rotation.next(this.can) ?? this.song.id, SKIP_S);
    this.wake();
  };
  back = () => {
    if (this.song) this.put((this.deck.at > AGAIN_S ? undefined : this.rotation.prev(this.can)) ?? this.song.id, SKIP_S);
    this.wake();
  };
  /** Any press on the page: before the first one nothing may be heard, or fetched. */
  press = () => {
    if (this.blocked || !this.desk.awake()) this.wake(this.paused);
  };
  private wake(paused = false) {
    this.paused = paused;
    this.blocked = false;
    this.desk.press();
    this.update();
  }
  hide = (hidden: boolean) => {
    this.hidden = hidden;
    this.update();
  };

  // ── What it makes of it ───────────────────────────────────────────────────
  update = () => {
    const n = this.now();
    if (n.shuffle !== this.shuffle) {
      this.shuffle = n.shuffle;
      this.rotation.shuffle(n.shuffle);
      this.noNext();
    }
    const scene = this.wanted();
    if (scene !== this.scene && this.bad.size) this.bad.clear(); // it may only have been the line
    const heard = scene && !this.paused && !this.hidden && !this.blocked && n.volume > 0 && this.desk.awake();
    if (!heard) this.stop(scene === this.scene);
    else {
      const room = n.place as Room;
      this.desk.room(room);
      this.desk.level(n.volume * n.quiet * PLACE[room]);
      if (scene !== this.scene || !(this.song || this.hop)) this.begin(scene);
      else if (!this.runs && this.song) this.run(PAUSE_S);
    }
    this.tell();
  };

  private wanted(): Scene | null {
    const { mode, place, map } = this.now();
    if (mode === 'off' || !place || place === 'end' || this.hold()) return null;
    if (place === 'menu') return 'menu';
    return mode === 'all' && !SILENT_MAPS.includes(map) ? 'match' : null;
  }
  /** On the menu all of them come round; it starts with its own. */
  private ok = (id: string, scene = this.scene) => !this.bad.has(id) && (scene === 'menu' || songOf(id).for === 'match');
  private can = (id: string) => this.ok(id);
  private get deck(): Deck {
    return this.desk.decks[this.i];
  }

  private begin(scene: Scene) {
    if (this.song) this.leave();
    this.scene = scene;
    if (scene === 'menu') {
      const id = this.rotation.own(this.can, this.menuAt > 0);
      if (id) {
        const at = this.rotation.recent.includes(id) ? this.menuAt : 0;
        this.rotation.go(id);
        this.put(id, MOVE_S, at);
        return;
      }
    }
    const id = this.rotation.next(this.can);
    if (id) this.put(id, MOVE_S);
  }

  /** This song now, on the deck that is free. */
  private put(id: string, fade: number, at = 0) {
    this.stay();
    const free = this.i ? 0 : 1;
    if (this.due[free]) {
      this.desk.decks[free].fade(0, HOP_S * 0.8);
      this.hop = setTimeout(() => {
        this.hop = undefined;
        clearTimeout(this.due[free]);
        this.due[free] = undefined;
        this.put(id, fade, at);
        this.tell();
      }, HOP_S * 1000);
      return;
    }
    const after = this.runs || !!this.due[this.i]; // there is something to fade out of
    if (this.song) this.goAway(this.i, this.runs ? fade : 0, true);
    this.i = free;
    const { deck } = this;
    if (this.waits !== id) deck.load(songUrl(id), at);
    this.waits = null;
    this.song = songOf(id);
    this.began = performance.now();
    deck.on = {
      time: () => this.soon(deck),
      end: () => deck === this.deck && this.runs && this.ended(),
      fail: () => deck === this.deck && this.failed(id),
    };
    this.run(after || at || this.scene === 'match' ? fade : START_S);
  }

  private run(fade: number) {
    const { deck, song } = this;
    clearTimeout(this.due[this.i]);
    this.due[this.i] = undefined;
    this.runs = true;
    deck.fade(1, fade);
    deck.play().catch((e: Error) => {
      if (deck !== this.deck || song !== this.song || !this.runs) return;
      if (e.name === 'NotAllowedError') {
        this.blocked = true;
        this.runs = false;
        this.tell();
      } else if (e.name !== 'AbortError') this.failed(song!.id);
    });
  }

  /** `stays`: only for a while, it goes on from here. */
  private stop(stays: boolean) {
    this.stay();
    if (!stays) this.leave();
    else if (this.runs) this.goAway(this.i, PAUSE_S, false);
    this.runs = false;
  }
  private leave() {
    if (this.scene === 'menu') this.menuAt = this.song?.for === 'menu' && this.deck.long - this.deck.at > AHEAD_S ? this.deck.at : 0;
    this.stay();
    this.noNext();
    if (this.song) this.goAway(this.i, this.runs ? MOVE_S : 0, true);
    this.runs = false;
    this.song = this.scene = null;
  }
  /** No change of songs after all. */
  private stay() {
    clearTimeout(this.turn);
    clearTimeout(this.hop);
    this.hop = undefined;
  }
  private goAway(i: 0 | 1, seconds: number, drop: boolean) {
    const deck = this.desk.decks[i];
    deck.fade(0, seconds);
    clearTimeout(this.due[i]);
    this.due[i] = setTimeout(() => {
      this.due[i] = undefined;
      if (drop) deck.drop();
      else deck.pause();
    }, seconds * 1000);
  }

  private soon(deck: Deck) {
    if (deck !== this.deck || !this.runs || !this.song) return;
    const wait = turnOf(deck.long, this.song.bpm) - deck.at;
    if (wait > AHEAD_S) return;
    const i = this.i ? 0 : 1;
    if (!this.waits && !this.due[i]) {
      this.waits = this.rotation.peek(this.can) ?? this.song.id;
      const next = this.desk.decks[i];
      next.on = { time() {}, end() {}, fail: () => this.failed(this.waits!) };
      next.load(songUrl(this.waits), 0);
    }
    if (!this.waits || wait > 1) return; // the page hears of the time four times a second: the rest by the clock
    clearTimeout(this.turn);
    this.turn = setTimeout(this.cross, Math.max(0, wait) * 1000);
  }
  private cross = () => {
    if (!this.runs) return;
    this.put(this.rotation.next(this.can) ?? this.song!.id, CROSS_S);
    this.tell();
  };
  private noNext = () => {
    if (this.waits) this.desk.decks[this.i ? 0 : 1].drop();
    this.waits = null;
  };
  /** Nothing came in time. */
  private ended() {
    this.runs = false;
    this.put(this.rotation.next(this.can) ?? this.song!.id, START_S);
    this.tell();
  }
  private failed(id: string) {
    this.bad.add(id);
    if (id === this.waits) return this.noNext(); // the next one is another then
    this.runs = false;
    const next = this.rotation.next(this.can);
    if (next) this.put(next, START_S);
    else this.song = null; // none can be had: silence, until you are somewhere else
    this.tell();
  }

  private tell() {
    const scene = this.wanted();
    const ok = (id: string) => this.ok(id, scene);
    const id = this.song?.id ?? ((scene === 'menu' && this.rotation.own(ok, this.menuAt > 0)) || this.rotation.peek(ok)); // or the one that would come
    const was = this.playing;
    const is: Playing = scene && id && this.bad.size < SONGS.length ? { id, name: songOf(id).name, on: this.runs, began: this.began } : null;
    if (was?.id === is?.id && was?.on === is?.on && was?.began === is?.began) return;
    this.playing = is;
    for (const l of this.listeners) l();
  }
}

type Timer = ReturnType<typeof setTimeout>;
