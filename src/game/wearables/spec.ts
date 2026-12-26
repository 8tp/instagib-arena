import type { Form, Seat } from './form';
import type { Kit, Surf, V3 } from './kit';

// What a wearable builder declares. Everything is authored in rest model
// space (see kit.ts); the runtime (index.ts) bakes it relative to the socket.

export type SubAnim =
  // Spin about `axis` (model space) at `rate` rad/s (+ `move` rad/s per m/s of
  // the wearer's speed — the propeller winds up when you run). `clear`: hovers behind
  // the head and gives way to a hat that comes within this radius (m) of its axis.
  | { kind: 'spin'; axis: V3; rate: number; move?: number; clear?: number }
  // A damped pendulum/spring: the part's rest direction `dir` (from the
  // pivot, model space) is a spring (`stiff`, 1/s²) with `damp` (1/s);
  // `grav` scales gravity's pull (1 = hangs, 0 = springy antenna); `len` is
  // the lever arm the wearer's acceleration acts on.
  | { kind: 'swing'; dir: V3; len: number; stiff: number; damp: number; grav: number }
  // Hover: bob `amp` m at `freq` Hz, optionally turning at `spin` rad/s.
  | { kind: 'bob'; amp: number; freq: number; spin?: number };

// `bend`: this part is as wide as the head and follows it (Kit.seat); the others
// keep their shape and move with their pivot, or with the point `with` when they hang on
// a part that moves as one piece itself.
export type SubSpec = { pivot: V3 | ((f: Form) => V3); with?: V3; build(k: Kit): void; anim: SubAnim; bend?: boolean };

// Spring-simulated cape (index.ts → cape.ts). Pinned to the mantle's edge, along
// the top of the wearer's own back.
export type CapeSpec = {
  width: number; // across the shoulders (m)
  hemWidth: number; // across the hem (m) — the cape flares
  length: number; // collar → hem (m)
  // Colour bands down the cape: [v from, surface] (v = 0 collar … 1 hem),
  // sorted by v; each band starts a crisp colour change.
  bands: ReadonlyArray<readonly [number, Surf]>;
  // Vertical edge stripes (e.g. gold piping) — surface + width as a fraction.
  edge?: { s: Surf; w: number };
};

export type WearSpec = {
  build(k: Kit): void;
  subs?: SubSpec[];
  press?: (f: Form) => readonly [number, number, number, number] | null; // hats: how it presses the head, when its rim lies otherwise (form.ts pressOf)
  seat?: Seat; // hats: stands on the head ('on', the default) or is pulled over it
  fitted?: boolean; // hats: drawn on the wearer's own robot (Kit.form), not on Classic's helmet
  tucks?: boolean; // face items: shaped for the hat above it (Kit.brim)
  nape?: number; // hats: how far (degrees) what is on the back pushes it up behind when the wearer looks far up
  keepCrest?: boolean; // hats: leave the helmet's crest fin visible
  festive?(k: Kit): void; // hats: festive string lights (Look.f)
  cape?: CapeSpec;
};
