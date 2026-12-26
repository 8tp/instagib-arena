// Does the view of somebody with a controller turn like its stick? The page
// sends the stick along with its view (netcodec.ts), and this runs the same curve over it
// (src/game/stick-look.ts). What is left over after the curve, the slowdown and the pull
// came from somewhere else.
//
// It says "no" only after a good while, and a "no" costs the help and the small
// controller beside the name for that match, nothing else. An honest player must never
// hear one, so there is room everywhere: for a stick that trembles between two uploads,
// one that rests off its middle, one that only knows all or nothing.
//
// What it can't see: a mouse that a program turns into a stick before the browser gets
// it. That stick is real to everybody. docs/controllers.md says why it isn't worth it.
import type { StickSample } from '../src/game/netcodec';
import { isOn, NO_PULL, PULL_MAX, type Strength } from '../src/game/pull';
import { cleanStick, push, stickLook, stickState, type StickSettings } from '../src/game/stick-look';

const DEG = Math.PI / 180;
const TICK = 1 / 64;
const GAP = 32; // ticks: after more than that it starts over
const SPARE = 0.25; // s that the page's clock may be ahead of its ticks
const ROOM = 0.12; // of a turn: the average of a stick isn't the average of its turn
const NEARLY = 0.85; // of the way: from here on it may have touched the edge for a moment
const SLACK = 2 * DEG;
const FORGIVEN = 0.5; // s until half of what is left over is forgotten
const ROUND = 150 * DEG; // so much turning is one look at it
const MUCH = 0.2; // of a round's turning that no stick explains: a bad one
const ROUNDS = 5; // the last ones …
const BAD = 4; // … and how many of them have to be bad
const SHOTS = 10; // the same for shots that didn't go where the view was
const WILD = 5;
const BESIDE = 1.5 * DEG;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const within = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
type Look = { yaw: number; pitch: number };

export class StickCheck {
  strength: Strength = NO_PULL;
  out = false; // it said no
  rounds = 0; // looked at, for the staff's numbers and the tests
  worst = 0; // the most that was left over in one, 0 to 1
  private looks = 0;
  private sticks = 0; // … with a stick
  private helps = 0; // … that wants help, and there is some
  private settings: StickSettings | null = null;
  private tick = -1;
  private sampled = false; // the last upload had a stick with it
  private readonly at: Look = { yaw: 0, pitch: 0 };
  private spare = SPARE;
  private x = 0; // left over, to the right …
  private y = 0; // … and down
  private turned = 0;
  private odd = 0;
  private readonly bad: boolean[] = [];
  private readonly wild: boolean[] = [];
  private shot: Look | null = null;
  private readonly st = stickState();

  // What the page says the stick is set to. Never more than the settings can be. Saying
  // it again and again is no way to start over: what was left over stays.
  set(settings: unknown): void {
    this.settings = cleanStick(settings);
  }
  // Somebody else moved them: a fresh start, a door.
  forget(): void {
    this.tick = -1;
    this.x = this.y = 0;
    this.shot = null;
    this.sampled = false;
  }
  // A new match: everybody is believed again.
  fresh(strength: Strength): void {
    this.strength = strength;
    this.out = false;
    this.turned = this.odd = this.rounds = this.worst = this.looks = this.sticks = this.helps = 0;
    this.bad.length = this.wild.length = 0;
    this.forget();
  }
  // Under a new connection it is the same match.
  carry(old: StickCheck): void {
    this.strength = old.strength;
    this.out = old.out;
    this.rounds = old.rounds;
    this.worst = old.worst;
    this.looks = old.looks;
    this.sticks = old.sticks;
    this.helps = old.helps;
    this.bad.push(...old.bad);
    this.wild.push(...old.wild);
  }

  // Is there anything to look at with this upload?
  get on(): boolean {
    return this.settings !== null && !this.out;
  }

  // How somebody with a controller played this match. Whoever says nothing about a stick
  // aims with gyro: that is another thing than a stick without help (server/aim-counts.ts).
  get how(): 'help' | 'pad' | 'gyro' {
    return this.helps * 2 > this.looks ? 'help' : this.sticks * 2 > this.looks ? 'pad' : 'gyro';
  }

  // One upload. `fastest`: how fast anybody near the crosshair can have gone across the
  // view, rad/s. `held`: nothing moved in the ticks since the last upload; if it doesn't
  // say so, one was lost, and nobody knows what was in it. Yaw left and pitch up are positive, as the game has them.
  look(tick: number, yaw: number, pitch: number, stick: StickSample | undefined, fastest: number, held: boolean): void {
    const { at, settings: s } = this;
    this.looks++;
    if (stick) this.sticks++;
    if (stick && s?.assist && isOn(this.strength)) this.helps++;
    const gap = tick - this.tick;
    const known = this.tick >= 0 && gap > 0;
    const right = -wrap(yaw - at.yaw);
    const down = at.pitch - pitch;
    const from = known && this.sampled ? { yaw: at.yaw, pitch: at.pitch } : null;
    this.tick = tick;
    at.yaw = yaw;
    at.pitch = pitch;
    this.sampled = !!stick;
    const { shot } = this;
    this.shot = null;
    if (known) this.spare = Math.min(SPARE, this.spare + gap * TICK);
    if (!known || gap > GAP || (gap > 1 && !held) || !stick || !Number.isFinite(stick.x + stick.y + stick.took + stick.zoom) || !s || !this.on) {
      this.x = this.y = 0;
      return;
    }
    // The page says how long its frames took. It can't have had more time than there was.
    const dt = within(stick.took, 0, this.spare);
    this.spare -= dt;
    const far = Math.hypot(stick.x, stick.y);
    const { st } = this;
    st.held = 0;
    stickLook(st, stick.x, stick.y, { ...s, edge: 0 }, stick.zoom, dt);
    const slower = (1 - this.strength.slow) * (1 - ROOM);
    const r = push(stick.x, stick.y, s.dead, s.full);
    const edge = r >= NEARLY ? s.edge * DEG * dt * (1 + (s.zoom - 1) * stick.zoom) : 0;
    const pull = Math.min(PULL_MAX, this.strength.pull * fastest) * dt * 1.3;
    const ends = (turn: number, share: number): [number, number] => {
      const most = turn * (1 + ROOM) + share * edge;
      return [Math.min(turn * slower, most) - pull, Math.max(turn * slower, most) + pull];
    };
    const [l, m] = ends(st.yaw, far > 0 ? stick.x / far : 0);
    let [u, d] = ends(st.pitch, far > 0 ? (stick.y / far) * Math.min(1, s.tilt / s.turn) * (s.invert ? -1 : 1) : 0);
    if (stick.level) [u, d] = [Math.min(u, at.pitch + down), Math.max(d, at.pitch + down)];
    if (Math.abs(pitch) > 1.5) [u, d] = [Math.min(u, 0), Math.max(d, 0)]; // straight up or down: it stops there
    this.x += right;
    this.y += down;
    this.x -= within(this.x, l, m);
    this.y -= within(this.y, u, d);
    const keep = Math.pow(0.5, dt / FORGIVEN);
    this.x *= keep;
    this.y *= keep;
    const left = Math.hypot(this.x, this.y);
    if (left > SLACK) {
      this.odd += left;
      this.x = this.y = 0;
    }
    this.turned += Math.hypot(right, down);
    if (this.turned > ROUND) {
      const part = Math.min(1, this.odd / this.turned);
      this.rounds += 1;
      this.worst = Math.max(this.worst, part);
      this.note(this.bad, part > MUCH, ROUNDS, BAD);
      this.turned = this.odd = 0;
    }
    if (shot && from) this.note(this.wild, beside(shot, from, at) > BESIDE + 0.25 * Math.hypot(right, down), SHOTS, WILD);
  }

  // A shot goes where the view is: between the last upload and the next one.
  fired(dx: number, dy: number, dz: number): void {
    if (this.on && this.sampled) this.shot = { yaw: Math.atan2(-dx, -dz), pitch: Math.asin(within(dy, -1, 1)) };
  }

  private note(list: boolean[], bad: boolean, keep: number, most: number): void {
    list.push(bad);
    if (list.length > keep) list.shift();
    if (list.filter(Boolean).length >= most) this.out = true;
  }
}

// Whose stick didn't fit, how many matches in a row. One match is nothing: a new kind of
// controller, a bad line. Told to the staff once, when it goes on.
const TELL = 3;
const MANY = 2_000;
export class OddSticks {
  private readonly runs = new Map<string, number>();
  // After a match with a controller that was looked at. True: now is the time to say it.
  after(id: string, out: boolean): boolean {
    const n = out ? (this.runs.get(id) ?? 0) + 1 : 0;
    this.runs.delete(id);
    if (n) this.runs.set(id, n);
    if (this.runs.size > MANY) this.runs.delete(this.runs.keys().next().value!);
    return n === TELL;
  }
}

// How far a direction is from the way between two others.
function beside(p: Look, a: Look, b: Look): number {
  const flat = Math.cos(p.pitch);
  const bx = wrap(b.yaw - a.yaw) * flat;
  const by = b.pitch - a.pitch;
  const px = wrap(p.yaw - a.yaw) * flat;
  const py = p.pitch - a.pitch;
  const long = bx * bx + by * by;
  const t = long > 0 ? within((px * bx + py * by) / long, 0, 1) : 0;
  return Math.hypot(px - bx * t, py - by * t);
}
