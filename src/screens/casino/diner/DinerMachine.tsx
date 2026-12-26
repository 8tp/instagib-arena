// Blackjack in its window. The table says what lies there after each move; what is new of it
// is dealt, card by card, and the house's cards come when the round is over.
import { useCallback, useEffect, useRef, useState } from 'react';
import { handTotal } from '../../../game/casino/blackjack';
import type { CasinoRound } from '../../../game/casino/protocol';
import { betsFor, winStep } from '../../../game/casino/rules';
import { STEPS } from '../../../game/hub/corner-sounds';
import { Slab } from '../../../kit';
import { faceOf } from '../cards';
import { Bet, Machine, type MachineOf } from '../Machine';
import { useBet, usePress, useTill } from '../till';
import { Diner, WON, type HandNo } from './Diner';

const BETS = betsFor('blackjack', {});
// Seconds: from one card to the next, until one lies there, until the house turns its card, and until the end is said.
const PACE = { first: 0.2, card: 0.28, lies: 0.34, house: 0.42, end: 0.15 } as const;
// An ace that can still be one or eleven counts both ways.
const count = (cards: readonly number[], still: boolean): string => {
  const { total, soft } = handTotal(cards);
  return still && soft && total < 21 ? `${total - 10}/${total}` : String(total);
};

export function DinerMachine({ table, onScene, onNo, onInfo, onClose, children }: MachineOf<Diner>) {
  const [scene] = useState(() => new Diner());
  const [bet, setBet] = useBet('blackjack', BETS);
  const [busy, setBusy] = useState(false); // cards are on their way
  const [can, setCan] = useState<readonly string[]>([]); // what one can do; nothing: no round
  const had = useRef<{ n: number; cards: number[] }>({ n: -1, cards: [0, 0, 0] }); // how many lie where

  const till = useTill(table, {
    round: (r, got) => play(r, got),
    back: (r) => lay(r),
    no: (n) => { setBusy(false); onNo?.(n); },
  });
  const ends = (r: CasinoRound, got: number) => {
    const hands = r.view.hands!;
    const step = winStep(r);
    const two = hands.length > 1;
    const natural = hands[0].end === 'blackjack';
    hands.forEach((h, i) => {
      const word = h.end === 'even' ? 'EVEN' : h.end !== 'lost' ? WON : handTotal(h.cards).total > 21 ? 'BUST' : 'LOST';
      if (two || word !== WON) scene.stamp((i + 1) as HandNo, word);
    });
    if (step !== 'over') scene.win(got, natural ? 'BLACKJACK' : 'YOU WIN', STEPS[step]);
    else if (got) scene.even(got);
    else scene.lose();
    scene.later(step === 'over' ? 0.35 : 0.65, () => { till.settle(); setBusy(false); });
  };
  const play = (r: CasinoRound, got: number) => {
    const house = r.view.house!.map(faceOf);
    const hands = r.view.hands!;
    let at = 0;
    const then = (gap: number, fn: () => void) => { scene.later(at, fn); at += gap; };
    setBusy(true);
    setCan(r.can);
    const { cards } = had.current;
    if (had.current.n !== r.n) {
      had.current = { n: r.n, cards: [2, 2, 0] };
      setBet(r.bet);
      scene.clear(r.bet);
      const [a, b] = hands[0].cards.map(faceOf);
      at = PACE.first;
      then(PACE.card, () => scene.deal(1, a));
      then(PACE.card, () => scene.deal(0, house[0]));
      then(PACE.card, () => scene.deal(1, b));
      then(PACE.lies, () => scene.deal(0, house[0], true));
      then(0, () => { scene.say(1, count(hands[0].cards, !r.done)); scene.say(0, count(r.view.house!.slice(0, 1), false)); });
    } else {
      if (hands.length > 1 && !cards[2]) {
        [cards[1], cards[2]] = [1, 1];
        then(0.3, () => scene.parts());
      }
      hands.forEach((h, i) => {
        const no = (i + 1) as HandNo;
        if (h.bet > r.bet) then(0, () => scene.lies(no, h.bet));
        for (let k = cards[no]; k < h.cards.length; k++) then(PACE.lies, () => scene.deal(no, faceOf(h.cards[k])));
        cards[no] = h.cards.length;
        then(0, () => scene.say(no, count(h.cards, !r.done && r.view.at === i)));
      });
    }
    if (!r.done) return then(0, () => { scene.plays((r.view.at! + 1) as HandNo); setBusy(false); });
    at += 0.1;
    then(PACE.house, () => { scene.plays(0); scene.show(house[1]); scene.say(0, count(r.view.house!.slice(0, 2), false)); });
    house.slice(2).forEach((c, i) => {
      then(PACE.lies, () => scene.deal(0, c));
      then(PACE.house - PACE.lies, () => scene.say(0, count(r.view.house!.slice(0, i + 3), false)));
    });
    at += PACE.end;
    then(0, () => ends(r, got));
  };
  // A round that was open already: there it lies.
  const lay = (r: CasinoRound) => {
    const hands = r.view.hands!;
    had.current = { n: r.n, cards: [2, hands[0].cards.length, hands[1]?.cards.length ?? 0] };
    setBet(r.bet);
    setCan(r.can);
    setBusy(false);
    scene.clear(r.bet);
    const up = faceOf(r.view.house![0]);
    scene.lay(0, up);
    scene.lay(0, up, true);
    scene.say(0, count(r.view.house!, false));
    hands.forEach((h, i) => { const no = (i + 1) as HandNo; h.cards.forEach((c) => scene.lay(no, faceOf(c))); scene.lies(no, h.bet); scene.say(no, count(h.cards, r.view.at === i)); });
    scene.plays((r.view.at! + 1) as HandNo);
  };
  useEffect(() => { onScene?.(scene); scene.onPay = (v) => till.pay(v); }, [scene, onScene, till]);

  const [down, press] = usePress();
  const on = can.length > 0;
  const why = on || busy ? null : till.why(bet);
  const move = useCallback((m: string) => { if (busy || !can.includes(m) || !till.move(m)) return; setBusy(true); press(); if (m === 'stand') scene.cue('stand'); }, [busy, can, till, press, scene]);
  const go = useCallback(() => {
    if (on) return move('hit');
    if (busy || !till.bet(bet)) return;
    setBusy(true);
    press();
  }, [on, busy, till, bet, move, press]);
  return (
    <Machine back='diner-back' scene={scene} name='Blackjack' purse={till.shown.purse} why={why} onGo={go} onInfo={onInfo} onClose={onClose}
      desk={!on ? <Bet value={bet} all={BETS} onChange={setBet} off={busy} />
        : <><Bet value={bet} all={BETS} off /><div className='cas-few cas-low'><Slab small sound='none' disabled={busy || !can.includes('double')} onClick={() => move('double')}>Double</Slab><Slab small sound='none' disabled={busy || !can.includes('split')} onClick={() => move('split')}>Split</Slab></div></>}
      go={!on ? <Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={(busy && !down) || !!why} onClick={go}>Deal</Slab>
        : <div className='cas-few'><Slab tone='yellow' data-first sound='none' className={`is-two${down ? ' is-down' : ''}`} onClick={go}>Hit</Slab><Slab tone='paper' sound='none' className='is-two' onClick={() => move('stand')}>Stand</Slab></div>}>
      {children}
    </Machine>
  );
}
