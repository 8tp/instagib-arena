// Intros in a match. One is fetched with the player who wears it, rehearsed behind the loading
// screen (a graphics driver may stop the page the first time), made ready while the final kill
// is on, and shown to everybody when the play of the game is theirs. Nothing ever waits for one:
// not ready in time, less motion wanted or the graphics lost, and it is the plain opening.

import * as THREE from 'three';
import { whenQuiet } from '../../downloads';
import { skinColorFor } from '../character/skin';
import { bodyOfLooks } from '../character/robots/registry';
import type { Loadout } from '../items/types';
import type { WorldOverlay } from '../renderer';
import { pause } from '../warm';
import { heardOn, INTROS } from './index';
import type { Show, Within } from './show';
import type { IntroDef } from './types';

export type Wearer = { name: string; looks?: Loadout };
export type OpeningHost = {
  readonly renderer: THREE.WebGLRenderer;
  low(): boolean; // straight onto the canvas, without blur and glow
  calm(): boolean; // less motion: the plain one
  lost(): boolean; // no graphics at the moment
  still(): boolean; // nothing moves on the screen, a short stop isn't seen
  hear(def: IntroDef): void; // fetch what is heard in it
};

const LOADING_MS = 1200; // the most the loading screen is held up; what is left has its turn in the countdown
export const EXPOSURE = 0.95; // what the intros were made with, on every map

// The intro somebody wears; null: the plain one, or one this version doesn't know.
export const introOf = (looks: Loadout | undefined): string | null => {
  const key = looks?.intro?.d.replace('intro.', '') ?? '';
  return Object.hasOwn(INTROS, key) ? key : null;
};

export class Openings implements WorldOverlay {
  readonly scene = new THREE.Scene(); // (nothing is drawn over the world)
  readonly bloom = 1;
  readonly exposure = EXPOSURE;
  free = false; // nobody can move yet: time to rehearse
  private readonly defs = new Map<string, Promise<IntroDef>>();
  private readonly known = new Set<string>(); // rehearsed on this canvas
  private code: Promise<typeof import('./show')> | null = null;
  private show: Show | null = null;
  private low = false;
  private turn = 0;
  private busy = false; // rehearsing
  private jobs: { draw: () => void; done: () => void }[] = [];
  private next: { id: string; def: IntroDef } | null = null; // ready for this player's play
  private on = false;
  private gone = false;

  constructor(private readonly host: OpeningHost) {}

  get active(): boolean {
    return this.on;
  }
  render(): void {}
  takeFrame(): boolean {
    this.show?.draw();
    return true;
  }

  // Behind the loading screen: the ones of who is here already.
  async rehearse(all: Iterable<Wearer>, alive: () => boolean): Promise<void> {
    const until = performance.now() + LOADING_MS;
    const left = () => until - performance.now();
    const now: Within = async (draw) => {
      draw();
      await pause();
    };
    for (const w of all) {
      const key = introOf(w.looks);
      if (!key || this.known.has(key) || this.host.calm()) continue;
      const here = await Promise.race([Promise.all([this.def(key), this.shows()]).then(() => true, () => false), pause(Math.max(0, left())).then(() => false)]);
      if (!alive() || left() <= 0) break;
      if (here) await this.run(key, w, now, alive, true);
      this.listen(key, w);
    }
    this.show?.rest();
  }

  // Now and then during a match: somebody may have come with one.
  notice(all: Iterable<Wearer>): void {
    if (this.host.calm() || this.gone) return;
    for (const w of all) {
      const key = introOf(w.looks);
      if (!key || this.known.has(key)) continue;
      if (!this.defs.has(key)) void whenQuiet(() => Promise.all([this.def(key), this.shows()])).then(() => this.listen(key, w), () => undefined);
      else if (this.free && !this.busy) {
        this.busy = true;
        void this.run(key, w, this.within, () => this.free && !this.gone).finally(() => {
          this.busy = false;
          if (!this.on && !this.next) this.show?.rest();
        });
      }
    }
  }

  // The match is over and this is whose play will be shown.
  prepare(id: string, w: Wearer, beam: string): void {
    this.next = null;
    const turn = ++this.turn;
    const key = introOf(w.looks);
    if (!key || this.host.calm()) return;
    const alive = () => this.turn === turn && !this.gone && !this.host.lost();
    void (async () => {
      const def = heardOn(await this.def(key), w.looks);
      this.host.hear(def);
      // Never seen on this computer: only where a short stop isn't noticed.
      while (!this.known.has(key) && alive() && !this.host.still()) await this.within(() => {});
      if (await this.run(key, w, this.within, alive, false, beam)) this.next = { id, def };
    })().catch(() => undefined);
  }

  private async run(key: string, w: Wearer, within: Within, alive: () => boolean, hurry = false, beam = '#7fe8ff'): Promise<boolean> {
    try {
      const [def, { Show }] = await Promise.all([this.def(key), this.shows()]);
      if (!alive()) return false;
      if (this.show && this.low !== this.host.low()) {
        this.show.dispose();
        this.show = null;
        this.known.clear();
      }
      this.low = this.host.low();
      this.show ??= new Show(this.host.renderer, { low: this.low });
      const look = { color: skinColorFor(w.name), body: bodyOfLooks(w.looks), items: w.looks ?? {} };
      const ok = await this.show.ready(def, look, beam, within, alive, hurry);
      if (ok) this.known.add(key);
      return ok;
    } catch (err) {
      console.warn('[intro] not shown', err);
      return false;
    }
  }

  // Its first picture is the one after this. null: the plain opening.
  begin(id: string): IntroDef | null {
    const { next } = this;
    this.next = null;
    this.turn++;
    if (!next || next.id !== id || this.host.lost()) return null;
    this.on = true;
    this.show!.play();
    return next.def;
  }
  // Everything as it is now. Seconds that are left.
  step(): number {
    return this.host.lost() ? 0 : (this.show?.step() ?? 0);
  }
  get time(): number {
    return this.show?.time ?? 0;
  }
  end(): void {
    this.turn++;
    this.next = null;
    if (this.on) this.show?.rest();
    this.on = false;
  }

  // Inside a frame that draws the whole canvas, before it does.
  inFrame(): void {
    const job = this.jobs.shift();
    if (!job) return;
    job.draw();
    job.done();
  }
  private readonly within: Within = (draw) => new Promise((done) => {
    if (this.gone) done();
    else this.jobs.push({ draw, done });
  });

  private listen(key: string, w: Wearer): void {
    void this.def(key).then((d) => this.host.hear(heardOn(d, w.looks)), () => undefined);
  }
  private def(key: string): Promise<IntroDef> {
    let d = this.defs.get(key);
    if (!d) {
      d = INTROS[key]();
      this.defs.set(key, d);
      d.catch(() => this.defs.delete(key));
    }
    return d;
  }
  private shows(): Promise<typeof import('./show')> {
    this.code ??= import('./show').catch((e) => {
      this.code = null;
      throw e;
    });
    return this.code;
  }

  // The graphics came back: everything has to be made again.
  forget(): void {
    this.known.clear();
  }
  dispose(): void {
    this.gone = true;
    this.turn++;
    this.on = false;
    this.show?.dispose();
    this.show = null;
    for (const j of this.jobs.splice(0)) j.done();
  }
}
