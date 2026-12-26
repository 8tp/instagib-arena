// Where your shots went: every miss of a drill around one robot, to scale, from
// your eye at the moment of the shot. The arrow is the way the robot ran, or the
// way you turned to it: left of the robot is too late or too short, right of it
// too early or too far. Shots that cover stopped are left out. If most misses agree,
// one word says on what, with a soft ring where they lie.
import { memo } from 'react';
import type { DrillId } from '../../game/training/drills';
import { pattern, type Word } from '../../game/training/pattern';
import type { ShotMark } from '../../game/training/session';

const WORD: Record<Word, string> = { late: 'Late', early: 'Early', short: 'Short', far: 'Far', high: 'High', low: 'Low' };
const [LEFT, RIGHT, UP, DOWN] = [-2.1, 2.1, 2.45, -0.55]; // metres; what lies farther out sits on the edge
const HEAD = 'M-.17-1.8h.34l.08.09v.26l-.08.09h-.34l-.08-.09v-.26z';
const BODY = 'M-.12-1.34h.24v.05h.21l.09.1v.5l-.05.06h-.08l-.02-.35-.02.32-.03.66.02.02v.1H.05l-.04-.62h-.02l-.04.62h-.24v-.1l.02-.02-.03-.66-.02-.32-.02.35h-.08l-.05-.06v-.5l.09-.1h.21z';

export const MissPicture = memo(function MissPicture({ drill, marks }: { drill: DrillId; marks: readonly ShotMark[] }) {
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const heads = drill === 'heads';
  const p = pattern(drill, marks);
  return (
    <>
    {p && <strong className='tr-word'>{WORD[p.word]}</strong>}
    <svg className='tr-shots' viewBox={`${LEFT - 0.12} ${-UP - 0.12} ${RIGHT - LEFT + 0.24} ${UP - DOWN + 0.24}`} aria-hidden>
      <path className='tr-ground' d={`M${LEFT} 0H${RIGHT}`} />
      <path className='tr-robot' d={BODY} opacity={heads ? 0.3 : 0.9} />
      <path className='tr-robot' d={HEAD} opacity={0.9} />
      {p && <ellipse className='tr-ring' cx={clamp(p.x, LEFT, RIGHT)} cy={-clamp(p.y, DOWN, UP)} rx={p.r} ry={p.r} />}
      <path className='tr-way' d='M-.5.25H.36V.14L.64.32.36.5V.39H-.5z' />
      {marks.filter((m) => m.hit).map((m, i) => (
        <circle key={`h${i}`} className='tr-hit' cx={m.x} cy={-m.y} r={0.045} />
      ))}
      {marks.filter((m) => !m.hit && !m.wall).map((m, i) => {
        const x = clamp(m.x, LEFT, RIGHT);
        const y = clamp(m.y, DOWN, UP);
        const out = x !== m.x || y !== m.y;
        return out ? (
          <path key={i} className='tr-miss' d='M-.09-.1L.1 0-.09.1z' transform={`translate(${x} ${-y}) rotate(${(Math.atan2(y - m.y, m.x - x) * 180) / Math.PI})`} />
        ) : (
          <path key={i} className='tr-miss' d='M-.11-.04h.07v-.07h.08v.07h.07v.08H.04v.07h-.08V.04h-.07z' transform={`translate(${x} ${-y}) rotate(45)`} />
        );
      })}
    </svg>
    </>
  );
});
