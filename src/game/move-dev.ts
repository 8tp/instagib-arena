// Dev builds only, for comparing movement while playing:
//   /play?move=old                        the movement before the pack
//   /play?move=airControl:1.5,stepUp:0    single numbers (names: move-tuning.ts)
//   __move.airControl = 1.5               in the console, counts from the next tick
import { MOVE, OLD_MOVE, type MoveTuning } from './move-tuning';

export function tuneMove(search = window.location.search) {
  (window as unknown as { __move?: MoveTuning }).__move = MOVE;
  const asked = new URLSearchParams(search).get('move');
  if (!asked) return;
  for (const part of asked.split(',')) {
    if (part === 'old') {
      Object.assign(MOVE, OLD_MOVE);
      continue;
    }
    const [key, value] = part.split(':') as [keyof MoveTuning, string | undefined];
    const n = Number(value);
    if (typeof MOVE[key] === 'boolean') Object.assign(MOVE, { [key]: value === 'true' || n === 1 });
    else if (key in MOVE && value !== undefined && Number.isFinite(n)) Object.assign(MOVE, { [key]: n });
    else console.warn(`move: no such number "${part}"`);
  }
  console.info('move', { ...MOVE });
}
