// Popcorn and Overcharge in their window: a bet turns the reels. No show, nothing to pick.
import { useCallback, useEffect, useState } from 'react';
import { Slab } from '../../../kit';
import { betsFor } from '../../../game/casino/rules';
import { Bet, Machine, type MachineOf } from '../Machine';
import { useBet, usePress, useTill } from '../till';
import { Overcharge } from './Overcharge';
import { Popcorn } from './Popcorn';
import { restOf, trioOf, type TrioId } from './rolls';
import type { Trio } from './Trio';

const ON: Record<TrioId, { make: () => Trio; back: 'cart' | 'charge'; name: string; go: string; rest: number[] }> = {
  popcorn: { make: () => new Popcorn(), back: 'cart', name: 'Popcorn', go: 'Pop it', rest: [0, 5, 9] },
  overcharge: { make: () => new Overcharge(), back: 'charge', name: 'Overcharge', go: 'Zap it', rest: [3, 7, 26] },
};
const BETS = { popcorn: betsFor('popcorn', {}), overcharge: betsFor('overcharge', {}) };

function TrioMachine({ id, table, pot = 0, onScene, onInfo, onNo, onClose, children }: MachineOf<Trio> & { id: TrioId }) {
  const { make, back, name, go: word, rest } = ON[id];
  const [scene] = useState(() => { const s = make(); s.rest(restOf(id, rest)); return s; });
  const [bet, setBet] = useBet(id, BETS[id]);
  const [busy, setBusy] = useState(false);
  const till = useTill(table, {
    round: (r, got) => { setBusy(true); setBet(r.bet); scene.begin(trioOf(id, r, r.bet, got)); },
    back: () => {}, // a round here is over with its bet
    no: (n) => { onNo?.(n); setBusy(false); },
  });
  useEffect(() => {
    onScene?.(scene);
    scene.onCount = (v) => till.pay(v);
    scene.onDone = () => { setBusy(false); till.settle(); };
  }, [scene, onScene, till]);
  useEffect(() => { scene.setPot(pot); }, [scene, pot]);
  const why = till.why(bet);
  const [down, press] = usePress();
  const go = useCallback(() => {
    if (busy || !till.bet(bet)) return;
    setBusy(true);
    press();
  }, [busy, till, bet, press]);
  return (
    <Machine back={back} scene={scene} name={name} purse={till.shown.purse} why={busy ? null : why} onGo={go} onInfo={onInfo} onClose={onClose}
      desk={<Bet value={bet} all={BETS[id]} onChange={setBet} off={busy} />}
      go={<Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={(busy && !down) || !!why} onClick={go}>{word}</Slab>}>
      {children}
    </Machine>
  );
}
export const PopcornMachine = (p: MachineOf<Trio>) => <TrioMachine id='popcorn' {...p} />;
export const OverchargeMachine = (p: MachineOf<Trio>) => <TrioMachine id='overcharge' {...p} />;
