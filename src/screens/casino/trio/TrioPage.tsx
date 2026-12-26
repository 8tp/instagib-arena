// The printed page of Popcorn and Overcharge: the pictures, what they pay, what the odds are.
import { useEffect, useRef } from 'react';
import { GIVES, jackpotOneIn } from '../../../game/casino/odds';
import { MACHINES } from '../../../game/casino/slots';
import { CASINO } from '../../../game/economy-numbers';
import { canvasOf, loadArt } from '../art';
import { Page } from '../Program';
import type { TrioId } from './rolls';
import { LOOKS, PIC, picture } from './strip';

function Pic({ id, is }: { id: TrioId; is: string }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let gone = false;
    void loadArt([LOOKS[id][is].art]).then(() => { if (!gone) box.current?.replaceChildren(canvasOf(PIC.w, PIC.h, 1.5, (g) => picture(g, id, is, 0, 0, PIC.w, PIC.h))); });
    return () => { gone = true; };
  }, [id, is]);
  return <span className='cas-frame is-wide' ref={box} aria-hidden='true' />;
}

const WORDS: Record<TrioId, { alike: string; also: string }> = {
  popcorn: { alike: 'Three alike on a line, times your bet. The lines: every row, and both diagonals.', also: `Two popped ones at the start of a line bring x${MACHINES.popcorn.pays.K[0] / 100}.` },
  overcharge: { alike: 'Three alike in the middle row, times your bet.', also: 'Wild stands in for any picture, and each one doubles what the line pays.' },
};
export function TrioPage({ id, bet, onClose, onCheck }: { id: TrioId; bet: number; onClose: () => void; onCheck?: () => void }) {
  const pays = Object.entries(MACHINES[id].pays).sort((a, b) => b[1][1] - a[1][1]);
  return (
    <Page title={id === 'popcorn' ? 'Popcorn' : 'Overcharge'} wide rows={pays.map(([is, p]) => [LOOKS[id][is].name, `x${p[1] / 100}`])} pics={pays.map(([is]) => <Pic key={is} id={id} is={is} />)}
      text={[WORDS[id].alike, WORDS[id].also, `The jackpot is drawn beside the reels. ${CASINO.pots[id].share * 100}% of each bet goes in, and everybody plays for it.`]}
      facts={[['Returns', `${GIVES[id].toFixed(0)}%`], [`Jackpot at ${bet}`, `1 in ${Math.round(jackpotOneIn(id, bet)).toLocaleString('en-US')}`]]} check='Check a past roll' onClose={onClose} onCheck={onCheck} />
  );
}
