// From how far the stick is pushed to how fast the view turns, as one line. Its two points
// can be pulled up and down; both are sliders, so keys and a controller move them too.
import { useRef } from 'react';
import { curveAt, CURVE_AT, push } from '../../game/stick-look';
import { CURVES, curveOf } from '../../pad/curves';
import type { PadSettings } from '../../pad/settings';
import { Slab } from '../../kit';
import { feel, usePaint } from './paint';

const [W, H] = [500, 192];
const [LEFT, RIGHT, TOP, FLOOR] = [6, 494, 14, 186];
const X = (r: number): number => LEFT + r * (RIGHT - LEFT);
const STEPS = 48;

const line = (curve: PadSettings['curve'], x: (r: number) => number, y: (v: number) => number): string =>
  Array.from({ length: STEPS + 1 }, (_, i) => `${i ? 'L' : 'M'}${x(i / STEPS).toFixed(1)} ${y(curveAt(curve, i / STEPS)).toFixed(1)}`).join('');

const SMALL = Object.fromEntries(CURVES.map((c) => [c.id, line(c.at, (r) => 3 + r * 54, (v) => 31 - v * 28)]));

export function Curve({ pad, put }: { pad: PadSettings; put: (p: Partial<PadSettings>) => void }) {
  const dot = useRef<SVGGElement>(null);
  const number = useRef<HTMLElement>(null);
  const most = pad.turn + pad.edge;
  const Y = (v: number): number => FLOOR - (v / most) * (FLOOR - TOP);
  const along = (r: number): number => X(pad.dead + r * (pad.full - pad.dead));
  const own = line(pad.curve, along, (v) => Y(v * pad.turn));
  const of = curveOf(pad.curve);
  usePaint(() => {
    const on = push(feel.axes[2], feel.axes[3], pad.dead, pad.full) > 0;
    dot.current?.setAttribute('transform', `translate(${X(feel.far).toFixed(1)} ${Y(Math.min(most, feel.sideways)).toFixed(1)})`);
    dot.current?.classList.toggle('is-on', on);
    const text = `${Math.round(feel.speed)}`;
    if (number.current && number.current.textContent !== text) number.current.textContent = text;
  });
  const pull = (i: 0 | 1, v: number): void => {
    const [a, b] = pad.curve;
    put({ curve: i ? [Math.min(a, v), v] : [v, Math.max(b, v)] });
  };
  return (
    <div className='sv is-stuck'>
      <div className='sv-picks' role='group' aria-label='Curve'>
        {CURVES.map((c) => (
          <Slab key={c.id} mid tone={of === c.id ? 'paper' : 'plum'} aria-pressed={of === c.id} sound={of === c.id ? 'none' : 'press'} onClick={() => put({ curve: c.at })}>
            <svg viewBox='0 0 60 34' aria-hidden='true'><path d={SMALL[c.id]} /></svg>
            {c.label}
          </Slab>
        ))}
      </div>
      <div className='sv-pic'>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden='true'>
          <path className='sv-none' d={`M${X(0)} ${TOP - 8}H${X(pad.dead)}V${FLOOR}H${X(0)}z`} />
          <path className='sv-under' d={`${own}L${X(1)} ${Y(pad.turn)}V${FLOOR}H${X(pad.dead)}z`} />
          <path className='sv-full' d={`M${X(pad.full)} ${TOP - 8}V${FLOOR}`} />
          {pad.edge > 0 && <path className='sv-edge' d={`M${X(pad.full)} ${Y(pad.turn)}V${Y(most)}H${X(1)}`} />}
          <path className='sv-line' d={`M${X(0)} ${FLOOR}H${X(pad.dead)}${own.replace('M', 'L')}H${X(1)}`} />
          <path className='sv-floor' d={`M0 ${FLOOR + 2}H${W}`} />
          {/* Two words, along what they name. */}
          {pad.dead >= 0.05 && <text className='sv-word' transform={`translate(${X(pad.dead / 2) + 4.5} ${FLOOR - 9}) rotate(-90)`}>Dead zone</text>}
          <text className='sv-word' transform={`translate(${X(pad.full) - 8} ${FLOOR - 9}) rotate(-90)`}>Full speed</text>
          <g ref={dot} className='sv-dot'><path d={`M0 0V${H}`} /><circle r='9' /></g>
        </svg>
        <span className='sv-now'><b ref={number}>0</b>°/s</span>
        {CURVE_AT.map((r, i) => (
          <input
            key={r} type='range' className='sv-grip' aria-label={i ? 'Curve, far out' : 'Curve, near the middle'} min='0' max='1' step='0.01' value={pad.curve[i]}
            style={{ left: `${(along(r) / W) * 100}%`, top: `${(Y(pad.turn) / H) * 100}%`, height: `${((FLOOR - Y(pad.turn)) / H) * 100}%` }}
            onChange={(e) => pull(i as 0 | 1, Number(e.target.value))}
          />
        ))}
      </div>
    </div>
  );
}
