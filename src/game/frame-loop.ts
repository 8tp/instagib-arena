// What drives the game's frames.
//
// - VSync, and any limit the screen can show: requestAnimationFrame. A limit
//   draws only the frames that are due, on a fixed cadence, so it lines up with
//   the screen (one that divides the refresh draws every Nth; others average).
// - A limit above the refresh, and no limit: a timer covers most of the wait, a
//   MessageChannel the last bit (a timer alone is late by a millisecond or
//   more). The next frame also waits until the GPU has finished the last one,
//   so frames never pile up and come out in bursts.
// - Hidden tab: requestAnimationFrame again, which the browser stops.

const SPIN_MS = 2.5; // below this wait: messages instead of a timer
// One message waits this long in place before it lets other work in. A message
// per look at the clock would be garbage by the hundred thousand.
const SLICE_MS = 0.05;
// rAF times sit on the refresh: a frame this early is still due.
const RAF_SLACK_MS = 1;
const FIT = 0.03; // refresh rates are never quite the round number
const REFRESH_SAMPLES = 60;

// When the next frame is due under a limit.
export class Cadence {
  private last = -Infinity;

  // On the timer: fixed steps, so being late once doesn't lower the average;
  // snapped forward after a stall, so nothing is caught up in a burst.
  due(now: number, fps: number, slack = 0): boolean {
    if (this.wait(now, fps) > slack) return false;
    const step = fps > 0 ? 1000 / fps : 0;
    this.last = Math.max(this.last + step, now - step);
    return true;
  }

  // On the screen's refreshes. A limit that fits the refresh rate counts
  // refreshes: by the clock, a screen at 60.05 Hz would drop a frame a second.
  dueOnScreen(now: number, fps: number, hz: number): boolean {
    const every = fps > 0 && hz > 0 ? Math.round(hz / fps) : 0;
    if (!every || Math.abs(hz / fps / every - 1) > FIT) return this.due(now, fps, RAF_SLACK_MS);
    if (now - this.last < ((every - 0.5) * 1000) / hz) return false;
    this.last = now;
    return true;
  }

  wait(now: number, fps: number): number {
    return fps > 0 ? Math.max(0, 1000 / fps - (now - this.last)) : 0;
  }
}

// The screen's refresh rate, from requestAnimationFrame times. The short gaps
// are the refresh; the long ones are frames that took too long.
export class Refresh {
  hz = 0; // 0: not known yet
  private last = 0;
  private gaps: number[] = [];

  tick(now: number): void {
    const gap = now - this.last;
    this.last = now;
    if (gap < 1 || gap > 100) return;
    this.gaps.push(gap);
    if (this.gaps.length < REFRESH_SAMPLES) return;
    const short = this.gaps.sort((a, b) => a - b)[REFRESH_SAMPLES >> 3];
    this.gaps = [];
    this.hz = 1000 / short;
  }
}

export class FrameLoop {
  limit = 0; // 0: VSync, above: frames per second, below: no limit
  evenHidden = false; // dev: pictures taken in a hidden tab
  private readonly cadence = new Cadence();
  private readonly refresh = new Refresh();
  private readonly gpu: GpuFence;
  private channel: MessageChannel | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private free = false; // the timer drives, not the screen
  private turn = 0; // a message from before the last change is ignored
  private stopped = false;
  private drawn = 0;

  constructor(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    private readonly draw: (now: number) => void,
  ) {
    this.gpu = new GpuFence(gl);
  }

  start(): void {
    this.raf = requestAnimationFrame(this.onScreen);
    if (this.evenHidden) document.addEventListener('visibilitychange', this.takeOver);
    this.takeOver();
  }

  stop(): void {
    this.stopped = true;
    this.leaveFree();
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.takeOver);
    if (this.channel) {
      this.channel.port1.onmessage = null;
      this.channel.port1.close();
      this.channel.port2.close();
      this.channel = null;
    }
  }

  private wantsFree(): boolean {
    if (document.hidden) return this.evenHidden;
    if (this.limit === 0) return false;
    return this.limit < 0 || (this.refresh.hz > 0 && this.limit > this.refresh.hz * (1 + FIT));
  }

  // Runs on every refresh, also while the timer drives: it tells the refresh
  // rate, which changes when the window moves to another screen.
  private onScreen = (now: number): void => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.onScreen);
    this.refresh.tick(now);
    if (this.wantsFree()) {
      this.takeOver();
      return;
    }
    this.leaveFree();
    if (this.cadence.dueOnScreen(now, this.limit, this.refresh.hz)) this.show(now);
  };

  private show(now: number): void {
    // A refresh is stamped with its start, which can be before the last frame
    // the timer drew.
    this.drawn = Math.max(this.drawn, now);
    this.draw(this.drawn);
  }

  private takeOver = (): void => {
    if (this.free || this.stopped || !this.wantsFree()) return;
    this.free = true;
    this.step();
  };

  private leaveFree(): void {
    if (!this.free) return;
    this.free = false;
    this.turn++;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.gpu.clear();
  }

  private step = (): void => {
    this.timer = null;
    if (this.stopped || !this.free) return;
    if (!this.wantsFree()) {
      this.leaveFree(); // the next refresh takes over
      return;
    }
    let now = performance.now();
    const end = now + SLICE_MS;
    // A fence only changes between messages: one look at it is enough.
    const idle = this.gpu.idle();
    while (now < end && !(idle && this.cadence.wait(now, this.limit) === 0)) now = performance.now();
    if (idle && this.cadence.due(now, this.limit)) {
      this.show(now);
      if (this.free) this.gpu.mark();
    }
    if (this.free) this.next();
  };

  private next(): void {
    const wait = this.cadence.wait(performance.now(), this.limit);
    if (wait > SPIN_MS) {
      this.timer = setTimeout(this.step, Math.floor(wait - 1));
      return;
    }
    if (!this.channel) {
      this.channel = new MessageChannel();
      this.channel.port1.onmessage = (e) => {
        if (e.data === this.turn) this.step();
      };
    }
    this.channel.port2.postMessage(this.turn);
  }
}

// Has the GPU finished the last frame? Asked without waiting for it.
class GpuFence {
  private fence: WebGLSync | null = null;

  constructor(private readonly gl: WebGLRenderingContext | WebGL2RenderingContext) {}

  mark(): void {
    const gl = this.gl;
    if (!('fenceSync' in gl)) return;
    if (this.fence) gl.deleteSync(this.fence);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  idle(): boolean {
    const gl = this.gl;
    if (!this.fence || !('fenceSync' in gl)) return true;
    if (gl.clientWaitSync(this.fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      gl.flush(); // or the answer arrives late
      return false;
    }
    this.clear();
    return true;
  }

  clear(): void {
    if (this.fence && 'deleteSync' in this.gl) this.gl.deleteSync(this.fence);
    this.fence = null;
  }
}
