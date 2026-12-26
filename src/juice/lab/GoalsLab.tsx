// ?juicelab=goals : a done goal at the edge of a match, then on a list that pays
// into your coins. Made-up goals and amounts.
import { useEffect, useRef, useState } from 'react';
import { Coins } from '../../kit';
import { mapStill } from '../../ui/map-stills';
import { CoinCounter } from '../coins';
import { GoalEdge, GoalRow, type Goal } from '../goals/Goal';
import { KillLines } from '../hud/KillLines';
import { lab, labQuery } from './handle';
import './lab.css';

const GOALS: Goal[] = [
  { id: 'heads', text: '3 headshots', coins: 25, have: 3, need: 3 },
  { id: 'wins', text: 'Win 2 matches', coins: 40, have: 1, need: 2 },
  { id: 'streak', text: '5 in a row', coins: 30, have: 3, need: 5 },
];
const LINES = [{ id: 3, by: 'biscuit', to: 'Kettle', mine: true, head: true }, { id: 2, by: 'mossy', to: 'dot' }, { id: 1, by: 'biscuit', to: 'Juniper', mine: true }];

export default function GoalsLab() {
  const [edge, setEdge] = useState<Goal | null>(null);
  const [page, setPage] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const num = useRef<HTMLSpanElement>(null);
  const count = useRef<CoinCounter | null>(null);
  useEffect(() => {
    lab.edge = (id: unknown, text: unknown, coins: unknown) => setEdge({ id: id as string, text: text as string, coins: (coins as number) || undefined });
    lab.page = () => setPage(true);
    lab.done = (id: unknown) => setDone((d) => [...d, id as string]);
    lab.play = () => undefined;
    lab.ready = true;
  }, []);
  useEffect(() => {
    const box = num.current;
    const text = box?.querySelector<HTMLElement>('.k-coins > span');
    if (page && box && text) count.current = new CoinCounter(text, 1240, box, box.querySelector('img') ?? box);
  }, [page]);
  const pay = (g: Goal, from: HTMLElement) => {
    if (g.coins) void count.current?.earn(g.coins, from);
  };
  return (
    <>
      <img src={mapStill('causeway') ?? ''} alt='' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      {!page && <KillLines lines={LINES} />}
      <GoalEdge goal={edge} />
      {page && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(52, 33, 70, .72)' }}>
          <span ref={num} className='k-x' style={{ position: 'absolute', right: 'calc(44 * var(--u))', top: 'calc(32 * var(--u))', fontSize: 'calc(27 * var(--u))' }}><Coins value={1240} /></span>
          <div style={{ position: 'absolute', left: 'calc(48 * var(--u))', top: 'calc(290 * var(--u))', display: 'grid', gap: 'calc(10 * var(--u))' }}>
            {GOALS.map((g) => <GoalRow key={g.id} goal={g} done={done.includes(g.id) || labQuery.has('all')} fresh={done.includes(g.id)} onPaid={(el) => pay(g, el)} />)}
          </div>
        </div>
      )}
    </>
  );
}
