// Drop in its window. The next head can go while the ones before still fall: each is a bet
// of its own, and pays when it lands.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { pockets, RISKS, ROW_COUNTS, type Risk, type Rows } from '../../../game/casino/drop';
import { betsFor } from '../../../game/casino/rules';
import { Slab } from '../../../kit';
import { Bet, Few, Machine, type MachineOf } from '../Machine';
import { useBet, usePress, useTill } from '../till';
import { Drop } from './Drop';

const RISK_NAMES: Record<Risk, string> = { low: 'Low', middle: 'Mid', high: 'High' };
const MOST = 12; // in the air
let last: { risk: Risk; rows: Rows } = { risk: 'middle', rows: 12 };

export function DropMachine({ table, onScene, onNo, onInfo, onClose, children }: MachineOf<Drop>) {
  const [scene] = useState(() => new Drop());
  const [{ risk, rows }, setHow] = useState(last);
  const bets = useMemo(() => betsFor('drop', { risk, rows }), [risk, rows]);
  const [bet, setBet] = useBet('drop', bets);
  const [up, setUp] = useState(0); // bet, and not down yet
  const till = useTill(table, {
    round: (r, got) => scene.drop({ way: [...r.view.path!].map((c) => (c === 'r' ? 1 : 0)), got }),
    back: () => {}, // nothing stays open here
    no: (n) => { setUp((v) => Math.max(0, v - 1)); onNo?.(n); },
  });
  useEffect(() => {
    onScene?.(scene);
    scene.onPay = (v) => till.pay(v);
    scene.onLand = () => setUp((v) => Math.max(0, v - 1));
  }, [scene, onScene, till]);
  useEffect(() => { scene.set(rows, pockets(risk, rows).map((v) => v / 100)); }, [scene, risk, rows]);
  const set = (to: Partial<typeof last>) => { last = { risk, rows, ...to }; setHow(last); };

  const [down, press] = usePress();
  const why = till.why(bet);
  const go = useCallback(() => {
    if (up >= MOST || !till.bet(bet, { risk, rows })) return;
    setUp((v) => v + 1);
    press();
  }, [up, till, bet, risk, rows, press]);
  return (
    <Machine back='drop' scene={scene} name='Drop' purse={till.shown.purse} why={why} onGo={go} onInfo={onInfo} onClose={onClose}
      desk={<><Bet value={bet} all={bets} onChange={setBet} /><Few word='Risk' all={RISKS} names={RISK_NAMES} value={risk} onChange={(v) => set({ risk: v })} off={up > 0} /><Few word='Rows' all={ROW_COUNTS} value={rows} onChange={(v) => set({ rows: v })} off={up > 0} /></>}
      go={<Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={!!why} onClick={go}>Drop</Slab>}>
      {children}
    </Machine>
  );
}
