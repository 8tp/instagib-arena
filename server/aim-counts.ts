// How it goes for people with a mouse, with a controller, with a controller and its aim
// assist, and with gyro, side by side on the staff page (src/admin/Aims.tsx): counts per day and
// level, nothing about anybody. This is how we find out whether the assist is as small
// as it is meant to be.
import type { AimKind } from '../src/game/aim-kind';
import { AIM_LEVELS } from '../src/game/count-groups';
import { count } from './day-totals';

const MOSTLY = 0.8; // of the match: whoever changed in between is in nobody's group

// What one person aimed with in a match, and for how long.
export class AimTime {
  private readonly ms: Record<AimKind, number> = { keys: 0, pad: 0, touch: 0 };
  constructor(private kind: AimKind, private at: number) {}
  now(kind: AimKind, now: number): void {
    this.ms[this.kind] += Math.max(0, now - this.at);
    this.kind = kind;
    this.at = now;
  }
  mostly(now: number): AimKind | null {
    this.now(this.kind, now);
    const all = this.ms.keys + this.ms.pad + this.ms.touch;
    return (Object.keys(this.ms) as AimKind[]).find((k) => this.ms[k] > all * MOSTLY) ?? null;
  }
}

export type AimGroup = 'keys' | 'pad' | 'help' | 'gyro' | 'touch' | 'odd'; // odd: the stick didn't fit the view
type Went = { ms: number; shots: number; hits: number; kills: number; deaths: number };
export function aimed(group: AimGroup, level: number, went: Went): void {
  if (group === 'odd') return count('aim.odd');
  const i = AIM_LEVELS.findIndex((l) => level < l);
  const key = `aim.${group}.${i < 0 ? AIM_LEVELS.length : i}`;
  count(`${key}.n`);
  for (const [what, n] of Object.entries(went)) if (n > 0) count(`${key}.${what}`, n);
}
