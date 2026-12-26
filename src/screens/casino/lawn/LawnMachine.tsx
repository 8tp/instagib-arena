// Mines in its window: the bet buys a lawn, every piece of turf is a move, and the big
// button takes what it is worth.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { mineLadder, TILES } from '../../../game/casino/mines';
import type { CasinoRound } from '../../../game/casino/protocol';
import { betsFor, winStep } from '../../../game/casino/rules';
import { STEPS } from '../../../game/hub/corner-sounds';
import { CASINO } from '../../../game/economy-numbers';
import { byKeys, Slab } from '../../../kit';
import { Bet, Count, Machine, type MachineOf } from '../Machine';
import { useBet, usePress, useTill } from '../till';
import { Lawn } from './Lawn';
import { BED, N, TILE } from './layout';

const MINES = Array.from({ length: TILES - 1 }, (_, i) => i + 1);
const ALL = Array.from({ length: TILES }, (_, i) => i);
const u = (v: number) => `calc(${v} * var(--u))`;
const place = (i: number): CSSProperties => ({ left: u(BED.x + (i % N) * TILE.w), top: u(BED.y + Math.floor(i / N) * TILE.h), width: u(TILE.w), height: u(TILE.h) });
const WAYS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
let lastMines = 3;

export function LawnMachine({ table, onScene, onNo, onInfo, onClose, children }: MachineOf<Lawn>) {
  const [scene] = useState(() => { const s = new Lawn(); s.begin(0, 0); return s; });
  const [mines, setMines] = useState(lastMines);
  const bets = useMemo(() => betsFor('mines', { mines }), [mines]);
  const [bet, setBet] = useBet('mines', bets);
  const [round, setRound] = useState<CasinoRound | null>(null); // an open one
  const [busy, setBusy] = useState(false);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);
  const open = round?.view.open ?? [];

  const till = useTill(table, {
    round: (r, got) => play(r, got),
    back: (r) => { begin(r); scene.lay(r.view.open!, r.view.now! / 100, (r.view.next ?? 0) / 100); setBusy(false); },
    no: (n) => { setBusy(false); onNo?.(n); },
  });
  const begin = (r: CasinoRound) => {
    setRound(r);
    setBet(r.bet);
    setMines((lastMines = r.mines!));
    scene.begin(r.bet, (r.view.next ?? 0) / 100);
  };
  const play = (r: CasinoRound, got: number) => {
    const { view: v } = r;
    const now = v.now! / 100;
    const last = v.open!.at(-1)!;
    const dug = v.open!.length > open.length;
    if (!r.done && !v.open!.length) { begin(r); return setBusy(false); }
    if (!r.done) { scene.dig(last, now, (v.next ?? 0) / 100); setRound(r); return setBusy(false); }
    setBusy(true);
    setRound(null);
    scene.hover = -1;
    const over = (s: number) => scene.later(s, () => { till.settle(); setBusy(false); });
    if (dug && !v.now) {
      scene.bang(last, v.laid!.filter((i) => i !== last));
      return over(1.25);
    }
    // The last one there was, or taken.
    if (dug) scene.dig(last, now, 0);
    scene.later(dug ? 0.6 : 0, () => scene.take(got, v.laid!, STEPS[winStep(r)]));
    over(dug ? 1.4 : 0.8);
  };
  useEffect(() => { onScene?.(scene); scene.onPay = (v) => till.pay(v); }, [scene, onScene, till]);
  // Before the bet the signs already say what there is to win.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when they change: the last round stays to be seen
  useEffect(() => { if (!round && !busy) scene.begin(bet, mineLadder(mines, bet, CASINO.mostWon)[0] / 100); }, [scene, bet, mines]);
  // Whoever plays with keys or a pad starts in the middle.
  const began = round !== null && !open.length;
  useEffect(() => { if (began && byKeys()) tiles.current[12]?.focus(); }, [began]);

  const [down, press] = usePress();
  const why = round || busy ? null : till.why(bet);
  const worth = round && open.length ? Math.floor((round.bet * round.view.now!) / 100) : 0;
  const go = useCallback(() => {
    if (busy || (round && !open.length) || !(round ? till.move('take') : till.bet(bet, { mines }))) return;
    setBusy(true);
    press();
  }, [busy, round, open.length, till, bet, mines, press]);
  const dig = (i: number) => {
    if (round && !busy && !open.includes(i) && till.move(`open:${i}`)) setBusy(true);
  };
  const walk = (e: KeyboardEvent, i: number) => {
    const way = WAYS[e.key];
    if (!way) return;
    e.preventDefault();
    const [x, y] = [(i % N) + way[0], Math.floor(i / N) + way[1]];
    if (x >= 0 && x < N && y >= 0 && y < N) tiles.current[y * N + x]?.focus();
  };
  return (
    <Machine back='lawn' scene={scene} name='The Minefield' purse={till.shown.purse} why={why} onGo={go} onInfo={onInfo} onClose={onClose}
      desk={<><Bet value={bet} all={bets} onChange={setBet} off={busy || !!round} /><Count word='Mines' less='Fewer mines' more='More mines' value={mines} all={MINES} onChange={(v) => setMines((lastMines = v))} off={busy || !!round} /></>}
      go={<Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={(busy && !down && !worth) || !!why || (!!round && !worth)} onClick={go}>{round ? `Take${worth ? ` ${worth.toLocaleString('en-US')}` : ''}` : 'Play'}</Slab>}>
      {round && ALL.map((i) => (
        <button key={i} type='button' className='cas-pick is-turf' style={place(i)} ref={(el) => { tiles.current[i] = el; }} tabIndex={i === (open.at(-1) ?? 12) ? 0 : -1} aria-disabled={open.includes(i)}
          aria-label={`Row ${Math.floor(i / N) + 1}, ${(i % N) + 1}${open.includes(i) ? ', open' : ''}`} onPointerEnter={() => { scene.hover = i; }} onPointerLeave={() => { if (scene.hover === i) scene.hover = -1; }}
          onFocus={() => { scene.hover = i; }} onBlur={() => { if (scene.hover === i) scene.hover = -1; }} onKeyDown={(e) => walk(e, i)} onClick={() => dig(i)} />
      ))}
      {children}
    </Machine>
  );
}
