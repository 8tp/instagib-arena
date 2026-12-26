// When a fire press becomes a shot. Pure logic (no three.js), so tests can run it.
//
// The rail is ready → the shot leaves on the next sim tick along the aim at the
// instant of the click. The rail is in the last moments of its reload → the press
// is remembered and the shot leaves the tick it is ready, along the aim at that
// moment. Any earlier press is dropped. The reload itself is never shortened.
export type Aim = { yaw: number; pitch: number };

export const FIRE_BUFFER_SEC = 0.15;

export class Trigger {
  private clickAim: Aim | null = null;
  private waiting = false;

  // The button went down with the view here. Call before the tick that reads it.
  clicked(aim: Aim) {
    this.clickAim = aim;
  }

  // Once per sim tick, after the reload has counted down. Non-null = shoot now;
  // `aim` is the clicked aim, or null for "wherever the player is looking now".
  pull(pressed: boolean, cooldown: number): { aim: Aim | null } | null {
    if (pressed) {
      const aim = this.clickAim;
      this.clickAim = null;
      this.waiting = cooldown > 0 && cooldown <= FIRE_BUFFER_SEC;
      return cooldown <= 0 ? { aim } : null;
    }
    if (!this.waiting || cooldown > 0) return null;
    this.waiting = false;
    return { aim: null };
  }

  // Died, taunted, match over: a press from before must not fire afterwards.
  clear() {
    this.clickAim = null;
    this.waiting = false;
  }
}
