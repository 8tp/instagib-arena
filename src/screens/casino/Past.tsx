// "Check a past roll": the last rounds of this machine, and a check mark on each that comes
// out the same when this browser plays it again.
import { useCallback, useEffect, useState } from 'react';
import type { CasinoPast } from '../../game/casino/protocol';
import type { GameId } from '../../game/casino/rules';
import { focusIn, Slab, Sym } from '../../kit';
import { untilWords } from '../words';
import { lastRounds, marksOf, showNumber, type Mark } from './book';

const MANY: Partial<Record<GameId, string>> = { double: 'rolls', popcorn: 'rolls', overcharge: 'rolls', blackjack: 'hands', poker: 'hands', mines: 'lawns', drop: 'drops' };
const nf = (n: number) => n.toLocaleString('en-US');
const WORDS: Record<Mark, string> = { waits: 'Not checked yet', same: 'Checked', again: 'Checked, without a promise', off: 'Doesn’t match' };
const STEP = 0.13; // seconds from one mark to the next

export function Past({ game, onClose }: { game: GameId; onClose: () => void }) {
  const [rounds, setRounds] = useState<readonly CasinoPast[] | null | 'away'>(null);
  const [marks, setMarks] = useState<readonly (Mark | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false); // a round is, so the number can't be shown
  const look = useCallback(async () => {
    const list = await lastRounds(game);
    setRounds(list ?? 'away');
    setMarks(list ? await marksOf(list) : []);
  }, [game]);
  useEffect(() => { void look(); }, [look]);
  const show = async () => {
    if (busy) return;
    setBusy(true);
    const r = await showNumber();
    setOpen(r === 'open');
    if (r === 'ok') await look();
    else if (r === 'away') setRounds('away');
    setBusy(false);
  };
  const many = MANY[game] ?? 'rounds';
  const list = Array.isArray(rounds) ? (rounds as readonly CasinoPast[]) : null;
  const has = (m: Mark) => marks.includes(m);
  const done = !!list?.length && marks.length === list.length && !has('waits');
  // The button goes away under the finger: the focus goes to the way out.
  useEffect(() => { if (done) focusIn(document.querySelector<HTMLElement>('.cas-program')); }, [done]);
  const word = rounds === 'away' ? 'No answer. Try again in a moment.'
    : !list ? '' : !list.length ? `No ${many} yet.`
    : has('off') ? 'One of these doesn’t match. Please tell us.'
    : open ? 'Finish your open round first.'
    : !marks.length ? ''
    : has('waits') ? `One secret number decides all your ${many}. It is fixed before you play. Open it, and your browser plays them again.`
    : has('again') ? 'Played again, all the same. Gray ones are from another browser or an earlier visit.' : 'Played again, all the same.';
  return (
    <div className='cas-program is-one' role='dialog' aria-label={`Past ${many}`}>
      <div className='cas-page'>
        <header><h2>Past {many}</h2><span>Program</span></header>
        <table className='cas-past'>
          {!!list?.length && <thead><tr><th>Time</th><th>Bet</th><th>Back</th><th aria-label='Check' /></tr></thead>}
          <tbody>
            {list?.map((r, i) => {
              const m = marks[i] ?? 'waits';
              return (
                <tr key={r.n}>
                  <td>{untilWords(r.at)}</td><td>{nf(r.staked)}</td><td>{nf(r.won / 100 + r.jackpot)}</td>
                  <td>{m !== 'waits' && <i className={`cas-mark is-${m}`} style={{ animationDelay: `${i * STEP}s` }}><Sym name={m === 'off' ? 'close' : 'check'} /></i>}<span className='cas-say'>{WORDS[m]}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p role='status'>{word}</p>
        {!!list?.some((r) => r.jackpot > 0) && done && <p>The jackpot is drawn again too, but not how many coins were in it.</p>}
        {has('waits') && !open && <Slab tone='yellow' small className='cas-open' aria-disabled={busy} onClick={() => void show()}>Open it</Slab>}
      </div>
      <Slab tone='yellow' small data-first className='cas-square cas-shut' aria-label='Close' onClick={onClose} sound='back'><Sym name='close' /></Slab>
    </div>
  );
}
