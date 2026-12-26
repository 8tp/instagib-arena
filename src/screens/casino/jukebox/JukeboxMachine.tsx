// Video poker in its window: five cards, hold what you like, the others are drawn once.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { HANDS, handCards } from '../../../game/casino/poker';
import type { CasinoRound } from '../../../game/casino/protocol';
import { betsFor, winStep } from '../../../game/casino/rules';
import { STEPS } from '../../../game/hub/corner-sounds';
import { Slab } from '../../../kit';
import { cardName } from '../words';
import { faceOf } from '../cards';
import { Bet, Machine, type MachineOf } from '../Machine';
import { HAND_ROWS } from '../tables';
import { useBet, usePress, useTill } from '../till';
import { Jukebox } from './Jukebox';
import { CARD, cardX, KEY } from './layout';

const BETS = betsFor('poker', {});
const u = (v: number) => `calc(${v} * var(--u))`;
const place = (i: number): CSSProperties => ({ left: u(cardX(i) - CARD.w / 2 - 4), top: u(CARD.y - CARD.h / 2 - 12), width: u(CARD.w + 8), height: u(KEY.y + KEY.h / 2 - CARD.y + CARD.h / 2 + 20) });

export function JukeboxMachine({ table, onScene, onNo, onInfo, onClose, children }: MachineOf<Jukebox>) {
  const [scene] = useState(() => { const s = new Jukebox(); s.hands = HAND_ROWS; return s; });
  const [bet, setBet] = useBet('poker', BETS);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<readonly number[] | null>(null); // an open round
  const [held, setHeld] = useState<readonly number[]>([]);
  const open = useRef(-1); // its number

  const till = useTill(table, {
    round: (r, got) => play(r, got),
    back: (r) => {
      scene.lay(r.view.cards!.map(faceOf));
      if (r.view.hand !== 'nothing') scene.mark(HANDS.indexOf(r.view.hand!));
      begin(r);
      setBusy(false);
    },
    no: (n) => { setBusy(false); onNo?.(n); },
  });
  const begin = (r: CasinoRound) => { open.current = r.n; setCards(r.view.cards!); setHeld([]); setBet(r.bet); };
  const play = (r: CasinoRound, got: number) => {
    const hand = HANDS.indexOf(r.view.hand!);
    setBusy(true);
    if (!r.done) {
      begin(r);
      scene.deal(r.view.cards!.map(faceOf));
      return scene.later(0.85, () => { if (r.view.hand !== 'nothing') scene.mark(hand); scene.keys(true); setBusy(false); });
    }
    setCards(null);
    scene.later(scene.draw5(r.view.cards!.map(faceOf), r.view.held!), () => {
      const lit = handCards(r.view.cards!, r.view.hand!);
      const step = winStep(r);
      if (step !== 'over') scene.win(hand, lit, got, STEPS[step]);
      else if (got) scene.back(hand, lit, got);
      else scene.lose();
      scene.later(step === 'over' ? 0.4 : 0.95, () => { till.settle(); setBusy(false); });
    });
  };
  useEffect(() => { onScene?.(scene); scene.onPay = (v) => till.pay(v); }, [scene, onScene, till]);

  const toggle = useCallback((i: number) => { if (busy || !cards) return; scene.toggle(i); setHeld(scene.held); }, [busy, cards, scene]);
  const [down, press] = usePress();
  const why = cards || busy ? null : till.why(bet);
  const go = useCallback(() => {
    if (busy || !(cards ? till.move(`draw:${scene.held.join('')}`) : till.bet(bet))) return;
    setBusy(true);
    press();
  }, [busy, cards, till, scene, bet, press]);
  // 1 to 5 hold a card.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const i = Number(/^(?:Digit|Numpad)([1-5])$/.exec(e.code)?.[1] ?? 0) - 1; if (i >= 0 && !e.repeat && !e.defaultPrevented) toggle(i); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggle]);
  return (
    <Machine back='jukebox' scene={scene} name='Jukebox Poker' purse={till.shown.purse} why={why} onGo={go} onInfo={onInfo} onClose={onClose}
      desk={<Bet value={bet} all={BETS} onChange={setBet} off={busy || !!cards} />}
      go={<Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={(busy && !down) || !!why} onClick={go}>{cards ? 'Draw' : 'Deal'}</Slab>}>
      {cards && cards.map((c, i) => <button key={i} type='button' className='cas-pick' style={place(i)} disabled={busy} aria-pressed={held.includes(i)} aria-label={`Hold ${cardName(c)}`} onClick={() => toggle(i)} />)}
      {children}
    </Machine>
  );
}
