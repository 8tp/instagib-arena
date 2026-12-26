// What the announcer says about an online match's clock: "one minute" as it
// passes, "overtime" as it starts. Joining later says neither.
import type { LiveMatch } from './net';

const MINUTE = 60_000;

export class ClockLines {
  private left = 0; // ms on the clock when last asked; 0 = no clock
  private overtime = true;

  next(m: LiveMatch | null, now = Date.now()): 'one-minute' | 'overtime' | null {
    const left = !m || m.endsAtClient === null || now < m.startsAtClient ? 0 : Math.max(0, m.endsAtClient - now);
    const line = m?.overtime && !this.overtime ? 'overtime' : this.left > MINUTE && left > 0 && left <= MINUTE ? 'one-minute' : null;
    this.left = left;
    this.overtime = m?.overtime ?? true;
    return line;
  }
}
