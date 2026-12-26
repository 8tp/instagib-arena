// A machine in front of the place it stands in: its baked picture, the moving canvas over
// it, and the desk with the controls, which are at the same spot on every machine.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { CasinoNo } from '../../game/casino/protocol';
import type { CasinoTable } from '../../game/casino/table';
import { playCorner } from '../../game/hub/corner-ears';
import { level } from '../../juice/level';
import { Coins, Slab, Sym } from '../../kit';
import { artBox, artUrl, type ArtName } from './art';
import type { Scene } from './scene';
import './casino.css';

const u = (v: number) => `calc(${v} * var(--u))`;
const place = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: u(x), top: u(y), width: u(w), height: u(h) });

// What every machine's window is given; the rest it gets from the table.
export type MachineOf<S extends Scene> = {
  table: CasinoTable;
  pot?: number;
  onScene?: (s: S) => void;
  onNo?: (no: CasinoNo) => void;
  onInfo?: () => void;
  onClose?: () => void;
  children?: ReactNode;
};

export type MachineProps = {
  back: ArtName;
  scene: Scene | null;
  name: string;
  purse: number | null; // null: not known yet
  desk: ReactNode; // between the purse and the big button
  go: ReactNode; // the big button
  why?: string | null; // … and why it can't be pressed
  onGo?: () => void; // Space, wherever the focus is not on something else
  onInfo?: () => void;
  onClose?: () => void;
  children?: ReactNode; // over the canvas
  calm?: boolean; // the machine itself has the desk for a while
  under?: ReactNode; // between the picture and the canvas
};

export function Machine({ back, scene, name, purse, desk, go, why, onGo, onInfo, onClose, children, under, calm }: MachineProps) {
  const [there, setThere] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const far = useRef<HTMLCanvasElement>(null);
  const lot = useRef<HTMLDivElement>(null);
  const cloth = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!scene || !canvas.current || !box.current) return;
    const c = canvas.current;
    scene.onCue = ({ name, pitch }) => playCorner(name, pitch);
    void scene.open(c, box.current, far.current, [lot.current, cloth.current]).then(() => setThere(level() === 'off' ? ' is-there' : ' is-there is-coming'));
    const fit = () => scene.fit(c);
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); scene.close(); };
  }, [scene]);
  useEffect(() => {
    if (!onGo) return;
    const key = (e: KeyboardEvent) => {
      const on = document.activeElement;
      if (e.code !== 'Space' || e.repeat || e.defaultPrevented || (on instanceof HTMLButtonElement && !on.disabled && box.current?.contains(on))) return;
      e.preventDefault();
      onGo();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onGo]);
  const [x, y, w, h] = artBox(back);
  return (
    <section className='cs' role='dialog' aria-label={name}>
      <canvas className='cas-far' ref={far} aria-hidden='true' />
      <div className={`cas-room${there}${calm ? ' is-calm' : ''}`} ref={box}>
        <div className='cas-cloth' ref={lot} />
        <img className='cas-back' src={artUrl(back)} alt='' draggable={false} style={place(720 + x, 405 + y, w, h)} />
        <div className='cas-cloth is-cut' ref={cloth} style={{ ...place(720 + x, 405 + y, w, h), maskImage: `url(${artUrl(back)})` }} />
        {under}
        <canvas className='cas-front' ref={canvas} aria-hidden='true' />
        <div className='cas-desk'>
          <span className='cas-purse'>{purse !== null && <Coins value={purse} anchor='casino-purse' />}</span>
          <div className='cas-tools'>{desk}</div>
          <div className='cas-go'>{why && <span className='cas-why' role='status'>{why}</span>}{go}</div>
        </div>
        <div className='cas-side'>
          <Slab small tone='paper' className='cas-square' aria-label='Close' onClick={onClose} sound='back'><Sym name='close' /></Slab>
          <Slab small className='cas-square cas-i' aria-label='Pays and chances' onClick={onInfo}>i</Slab>
        </div>
        {children}
      </div>
    </section>
  );
}

// Minus and plus on both sides of a number; `all` = the ones there are.
export function Count({ word, value, all, onChange, off, less, more, cap }: { word: string; value: number; all: readonly number[]; onChange?: (v: number) => void; off?: boolean; less: string; more: string; cap?: boolean }) {
  const i = all.indexOf(value);
  const go = (to: number) => { if (cap) playCorner('bet-step', to); onChange?.(all[to]); };
  return (
    <div className='cas-part'>
      <span className='cas-word'>{word}</span>
      <div className='cas-bet'>
        <Slab small className='cas-square' aria-label={less} disabled={off || i <= 0} sound={cap ? 'none' : 'press'} onClick={() => go(i - 1)}><Sym name='minus' /></Slab>
        <output className={cap ? 'cas-cap' : 'cas-num'}><b>{value}</b></output>
        <Slab small className='cas-square' aria-label={more} disabled={off || i >= all.length - 1} sound={cap ? 'none' : 'press'} onClick={() => go(i + 1)}><Sym name='plus' /></Slab>
      </div>
    </div>
  );
}
// `all`: the bets there are here, from the server's tables.
export const Bet = (p: { value: number; all: readonly number[]; onChange?: (v: number) => void; off?: boolean }) => <Count word='Bet' less='Smaller bet' more='Larger bet' cap {...p} />;

// A few choices of one kind (risk, rows), the chosen one in paper.
export function Few<T extends string | number>({ word, all, value, names, onChange, off }: { word: string; all: readonly T[]; value: T; names?: Partial<Record<T, string>>; onChange?: (v: T) => void; off?: boolean }) {
  return (
    <div className='cas-part' role='radiogroup' aria-label={word}>
      <span className='cas-word'>{word}</span>
      <div className='cas-few'>
        {all.map((v) => <Slab key={v} small mid tone={v === value ? 'paper' : 'plum'} role='radio' aria-checked={v === value} disabled={off && v !== value} onClick={() => onChange?.(v)}>{names?.[v] ?? v}</Slab>)}
      </div>
    </div>
  );
}
