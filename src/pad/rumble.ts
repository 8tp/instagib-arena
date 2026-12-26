// Short, and different for each thing, so that you feel a hit without looking.
import type { Feel } from './now';

// ms, the heavy motor, the light one. A bigger one is never cut off by a smaller one.
const FEELS: Record<Feel, readonly [ms: number, heavy: number, light: number, rank: number]> = {
  shot: [55, 0.18, 0.4, 1],
  dash: [70, 0.12, 0.3, 0],
  boost: [90, 0.35, 0.25, 1],
  hit: [70, 0.3, 0.6, 2],
  kill: [150, 0.55, 0.7, 3],
  hurt: [260, 0.8, 0.45, 4],
};
type Motor = {
  playEffect?: (kind: string, how: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown>;
  pulse?: (value: number, ms: number) => Promise<unknown>; // Firefox
};
let until = 0;
let rank = 0;
export function feel(pad: Gamepad | null, what: Feel, much: number): void {
  const [ms, heavy, light, r] = FEELS[what];
  const now = performance.now();
  if (!pad || (now < until && r < rank)) return;
  const old = pad as unknown as { vibrationActuator?: Motor | null; hapticActuators?: readonly Motor[] };
  const motor = old.vibrationActuator ?? old.hapticActuators?.[0];
  if (!motor) return;
  until = now + ms;
  rank = r;
  const heavyNow = Math.min(1, heavy * much);
  const lightNow = Math.min(1, light * much);
  const done = motor.playEffect ? motor.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: heavyNow, weakMagnitude: lightNow }) : motor.pulse?.(Math.max(heavyNow, lightNow), ms);
  void done?.catch?.(() => undefined);
}
