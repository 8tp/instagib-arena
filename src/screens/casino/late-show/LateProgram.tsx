// The Late Show's printed program: what pays, what opens a show, what the odds are.
import { MACHINES } from '../../../game/casino/slots';
import { CASINO } from '../../../game/economy-numbers';
import { Program } from '../Program';
import { LATE_LINES, LATE_PAYS, lateFacts, OFTEN, RICH } from '../tables';
import { FILM_NAMES } from './posters';

const { show } = MACHINES.double;
const [three, four, five] = [show!.rolls[3], show!.rolls[4], show!.rolls[5]];
const nice = (s: string) => s.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
export function LateProgram({ bet, onClose, onCheck }: { bet: number; onClose?: () => void; onCheck?: () => void }) {
  return (
    <Program title='The Late Show' by='Program' pays={LATE_PAYS} lines={LATE_LINES} rule='From the left along a line, times your bet.'
      more={[
        { pic: 'wild', name: 'Wild', text: 'Stands in for any picture but the film reel.' },
        {
          pic: 'double', name: 'Double Feature', text: (
            <>
              3, 4 or 5 film reels anywhere: {three}, {four} or {five} free rolls. Three more add {show!.more}, up to {show!.most}.
              <br />{OFTEN !== RICH && `${nice(FILM_NAMES[OFTEN][0])} pays often, ${nice(FILM_NAMES[RICH][0])} pays big. `}Both give back the same. At {show!.pays / 100} times your bet it is sold out.
            </>
          ),
        },
        { pic: 'ticket', name: 'Jackpot', text: `Drawn beside the reels. ${CASINO.pots.double.share * 100}% of each bet goes in, and everybody plays for it.` },
      ]}
      facts={lateFacts(bet)} onClose={onClose} onCheck={onCheck} />
  );
}
