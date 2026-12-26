// The pad in a match: once a frame, right before the frame's look goes out, what the
// hands did since the last one. Nothing is made here that has to be thrown away again.
import { padNow, type Feel, type PadGame, type PadHands } from './now';
import { key } from './keys';
import type { StickSample } from '../game/netcodec';
import { push, stickLook, stickState, type StickSettings } from '../game/stick-look';
import { Assist } from './assist';
import { walk, type XY } from './look';
import { feel } from './rumble';
import { yesButton } from './glyphs';
import type { Pads } from './read';
import { actionsOf, at, type PadAction, type PadBinds, type PadSettings } from './settings';
import { Trail } from './trail';

const LEVEL = 22; // 1/s: how quickly "look level" gets there
const UP = 1 << at('up');
const DOWN = 1 << at('down');
const CROSS = [at('left'), at('up'), at('right'), at('down')];

// What a sensor saw since the last frame: how far the pad was turned, and how far it had
// been at the moment each button went down (gyro/motion.ts).
export type Turned = {
  yaw: number; // rad, as `turn` takes it
  pitch: number;
  taps: number; // buttons that went down since
  readonly yawAt: Float64Array;
  readonly pitchAt: Float64Array;
  clear(): void;
};

export class Hands implements PadHands {
  turned: Turned | null = null;
  asleep = true; // nobody plays with it now (layer.ts)
  private was = 0;
  private wait = 0; // still down from before: the A that said "Play" is no jump
  private level = false;
  private gyroHeld = false;
  private readonly look = stickState();
  private readonly help = new Assist();
  private readonly trail = new Trail();
  private readonly way: XY = { x: 0, y: 0 };
  private binds: PadBinds | null = null;
  private actions: (PadAction | null)[] = [];
  private readonly masks = new Map<PadAction, number>();

  constructor(private readonly pads: Pads, private readonly settings: () => PadSettings) {}

  private table(binds: PadBinds): void {
    this.binds = binds;
    this.actions = actionsOf(binds);
    this.masks.clear();
    this.actions.forEach((a, i) => a && this.masks.set(a, (this.masks.get(a) ?? 0) | (1 << i)));
  }

  // `polled`: somebody else already read the pad in this frame (the menu).
  read(to: PadGame, dt: number, polled = false): void {
    const { pads, look, way } = this;
    const s = this.settings();
    if (s.binds !== this.binds) this.table(s.binds);
    if (!polled) pads.poll(performance.now());
    const { axes } = pads.now;
    if (this.asleep) {
      this.asleep = false;
      this.wait = pads.down;
      this.was = 0;
      this.level = this.gyroHeld = false;
      this.turned?.clear();
    }

    walk(axes[0], axes[1], s.deadMove, way);
    to.walk(way.x, way.y);

    stickLook(look, axes[2], axes[3], s, to.zoomT, dt);
    // Gyro aims better than any help, so it gets none.
    const near = s.assist && !s.gyro ? to.near?.() : null;
    if (near) {
      const { help } = this;
      help.step(near, look.yaw, look.pitch, push(axes[2], axes[3], s.dead, s.full), Math.hypot(way.x, way.y), dt);
      if (help.yaw || help.pitch) to.turn(help.yaw, help.pitch);
    } else {
      this.help.clear();
      if (look.yaw || look.pitch) to.turn(look.yaw, look.pitch);
    }
    if (s.gyro) this.trail.drop();
    else this.trail.add(axes[2], axes[3], to.zoomT, dt, this.level);
    if (this.level) {
      const left = to.pitch;
      const close = Math.abs(left) < 0.01;
      if (look.pitch) this.level = false;
      else to.turn(0, close ? left : left * (1 - Math.exp(-LEVEL * dt)));
      if (close) this.level = false;
    }

    // Down since the last frame, and what came and went in between.
    this.wait &= pads.down;
    const down = pads.down & ~this.wait;
    const { turned } = this;
    const live = !!turned && s.gyro && pads.line !== null && pads.line.live();
    const taps = live ? turned.taps & ~this.wait & ~down & ~this.was : 0;
    const turns = live && (s.gyroWhen === 'hold' ? this.gyroHeld : !this.gyroHeld && (s.gyroWhen === 'always' || to.zoomed));
    let yaw = 0;
    let pitch = 0;
    const kx = s.gyroTurn * to.lookScale; // the hand and the picture stay together, zoomed too
    const ky = s.gyroTilt * to.lookScale;
    const news = (down & ~this.was) | taps;
    for (let i = 0; news >> i; i++) {
      if (!(news & (1 << i))) continue;
      // The aim is where the pad pointed when the button went down.
      if (turns && turned.taps & (1 << i)) {
        to.turn((turned.yawAt[i] - yaw) * kx, (turned.pitchAt[i] - pitch) * ky);
        yaw = turned.yawAt[i];
        pitch = turned.pitchAt[i];
      }
      this.press(to, i, true);
      if (taps & (1 << i)) this.release(to, i, 0);
    }
    if (turns) to.turn((turned.yaw - yaw) * kx, (turned.pitch - pitch) * ky);
    turned?.clear();
    const gone = this.was & ~down;
    for (let i = 0; gone >> i; i++) if (gone & (1 << i)) this.release(to, i, down);
    this.was = down;
  }

  private press(to: PadGame, i: number, down: boolean): void {
    const bit = 1 << i;
    if (to.list && (bit & (UP | DOWN) || i === at(yesButton(padNow.family)))) return to.act(bit === UP ? 'up' : bit === DOWN ? 'down' : 'take');
    // A key that stands on the screen right now: 1 to 4, or Enter.
    const n = CROSS.indexOf(i) + 1;
    if (n && padNow.shown[n]) return void key(document.body, `${n}`, `Digit${n}`);
    const a = this.actions[i];
    if (a === 'inspect' && padNow.shown.Enter) return void key(document.body, 'Enter');
    const code = a && padNow.keys[a];
    if (code) return void key(document.body, code.replace(/^(Key|Digit)/, ''), code);
    switch (a) {
      case 'fire': case 'boost': case 'jump': case 'dash': case 'zoom': to.press(a, down); break;
      case 'scores':
        to.press('scoreboard', true);
        to.act('scores');
        break;
      case 'center': this.level = true; break;
      case 'gyro': this.gyroHeld = true; break;
      case 'pause': to.free(); break;
      case null: case undefined: break;
      default: to.act(a);
    }
  }
  private release(to: PadGame, i: number, down: number): void {
    const a = this.actions[i];
    if (!a || (this.masks.get(a) ?? 0) & down) return; // its other button still holds it
    if (a === 'gyro') this.gyroHeld = false;
    else if (a === 'scores') to.press('scoreboard', false);
    else if (a === 'fire' || a === 'boost' || a === 'jump' || a === 'dash' || a === 'zoom') to.press(a, false);
  }

  took(): StickSample | null {
    return this.trail.take();
  }
  get stick(): StickSettings {
    return this.settings();
  }

  feel(what: Feel, much = 1): void {
    if (this.settings().rumble) feel(this.pads.gp, what, much);
  }
}
