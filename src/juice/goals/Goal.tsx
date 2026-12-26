// A goal or an achievement, in the one look it has everywhere: a line with what
// to do, a seal that comes down on it when it's done, the words light up, and
// what it pays. Small at the edge during a match (GoalEdge), a row on
// results and in the menu (GoalRow).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Coins } from '../../kit';
import { level } from '../level';
import { act, IN, OUT } from '../menu/play';
import { sound } from '../sound';
import './goal.css';

export type Goal = {
  id: string;
  text: string; // "3 headshots", "Quad kill"
  coins?: number; // what it pays, from the server
  have?: number;
  need?: number;
};

const SEAL = (() => {
  const n = 14;
  const p = Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? 12.6 : 15;
    const a = (i / n) * Math.PI;
    return `${(16 + r * Math.sin(a)).toFixed(1)} ${(16 - r * Math.cos(a)).toFixed(1)}`;
  });
  return `M${p.join('L')}Z`;
})();
function Seal() {
  return (
    <svg className='jg-seal' viewBox='0 0 32 32' aria-hidden='true'>
      <path d={SEAL} fill='#ffc71f' stroke='#c67c00' strokeWidth='1.6' strokeLinejoin='round' />
      <path d='M9.500 16.500l4.600 4.700 8.800-10' fill='none' stroke='#241630' strokeWidth='4' strokeLinecap='square' />
    </svg>
  );
}

const HIT = 130; // ms from the start of the stamp until it touches

// Plays the stamp on a row that is already there. Returns ms until it has paid.
function stamp(row: HTMLElement, delay: number): number {
  const $ = (q: string) => row.querySelector<HTMLElement>(q);
  if (level() === 'off') return 0;
  act($('.jg-seal'), [
    { transform: 'scale(2.6) rotate(-34deg)', opacity: 0, easing: IN },
    { transform: 'scale(.86) rotate(-9deg)', opacity: 1, offset: 0.4, easing: 'ease-out' },
    { transform: 'scale(1.07) rotate(-9deg)', offset: 0.66, easing: 'ease-in-out' },
    { transform: 'scale(1) rotate(-9deg)' },
  ], HIT / 0.4, { delay, fill: 'backwards' });
  act($('.jg-line'), [
    { transform: 'none', easing: OUT },
    { transform: 'translateY(9%) rotate(-.7deg) scale(.985)', offset: 0.3, easing: 'ease-in-out' },
    { transform: 'translateY(-3%) rotate(.2deg)', offset: 0.68 },
    { transform: 'none' },
  ], 240, { delay: delay + HIT });
  act($('.jg-text'), [
    { transform: 'none', opacity: 0.72 },
    { transform: 'scale(1.1)', opacity: 1, offset: 0.3, easing: 'ease-in-out' },
    { transform: 'none', opacity: 1 },
  ], 220, { delay: delay + HIT, fill: 'backwards' });
  act($('.jg-pay'), [
    { transform: 'scale(.4)', opacity: 0, easing: OUT },
    { transform: 'scale(1.22)', opacity: 1, offset: 0.5, easing: 'ease-in-out' },
    { transform: 'none', opacity: 1 },
  ], 220, { delay: delay + HIT + 120, fill: 'backwards' });
  return delay + HIT + 230;
}

// `fresh`: it was done just now, so show it happening. `onPaid` is the moment
// its coins may leave for the counter (the row's own element comes along).
export function GoalRow({ goal, done, fresh, delay = 0, small, onPaid }: { goal: Goal; done: boolean; fresh?: boolean; delay?: number; small?: boolean; onPaid?: (from: HTMLElement) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const paid = useRef(onPaid);
  useEffect(() => { paid.current = onPaid; });
  useLayoutEffect(() => {
    if (!done || !fresh || !row.current) return;
    const el = row.current;
    const ms = stamp(el, delay);
    const a = window.setTimeout(() => sound('stamp', 0), delay + (ms ? HIT : 0));
    const b = window.setTimeout(() => paid.current?.(el.querySelector<HTMLElement>('.jg-pay') ?? el), ms);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [done, fresh, delay]);
  const { have = 0, need = 0 } = goal;
  return (
    <div ref={row} className={`jg-row ${done ? 'is-done' : ''} ${small ? 'is-small' : ''}`}>
      <span className='jg-mark'>{done && <Seal />}</span>
      <span className='jg-line'>
        <span className='jg-text'>{goal.text}</span>
        {!done && need > 1 && <span className='jg-have'>{Math.min(have, need)}/{need}</span>}
        {goal.coins !== undefined && <span className='jg-pay'><Coins value={goal.coins} gain /></span>}
      </span>
      {!done && need > 1 && <i className='jg-bar'><b style={{ transform: `scaleX(${Math.min(1, have / need)})` }} /></i>}
    </div>
  );
}

const STAY = 3200;
const COME = 180;

// During a match: one at a time, under the kill lines, in from the edge and out
// again. Give it the newest one; those that come close together wait their turn.
export function GoalEdge({ goal }: { goal: Goal | null }) {
  const [now, setNow] = useState<Goal | null>(null);
  const line = useRef<Goal[]>([]);
  const seen = useRef<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!goal || goal.id === seen.current) return;
    seen.current = goal.id;
    line.current.push(goal);
    setNow((n) => n ?? line.current.shift() ?? null);
  }, [goal]);
  useLayoutEffect(() => {
    if (!now) return;
    act(box.current, [{ transform: 'translateX(110%)', easing: OUT }, { transform: 'none' }], COME);
    const out = window.setTimeout(() => {
      const a = act(box.current, [{ transform: 'none', opacity: 1, easing: 'ease-in' }, { transform: 'translateX(60%)', opacity: 0 }], 160, { fill: 'forwards' });
      const next = () => {
        a?.cancel();
        setNow(line.current.shift() ?? null);
      };
      if (a) a.onfinish = next;
      else next();
    }, STAY);
    return () => window.clearTimeout(out);
  }, [now]);
  return <div className='jg-edge k' ref={box}>{now && <GoalRow key={now.id} goal={now} done fresh small delay={COME + 40} />}</div>;
}
