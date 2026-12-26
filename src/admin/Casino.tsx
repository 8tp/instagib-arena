// The games corner under Economy: what was bet and paid, against what each game should give
// back, the jackpots, the largest wins, and the switch that closes it for everybody.
import { useState } from 'react';
import { Slab } from '../kit';
import { GIVES } from '../game/casino/odds';
import { GAME_NAMES } from '../game/casino/rules';
import { postJSON, type CasinoStaff } from './api';
import { useDesk, useKept } from './desk-core';
import { fmt } from './format';
import { Box, Who } from './parts';
import { Sheet } from './several';
import { ago } from './when';

type Game = CasinoStaff['games'][number];
type Win = CasinoStaff['wins'][number];
const back = (g: Game): number => (g.bet ? (g.paid / g.bet) * 100 : 0);

export function Casino() {
  const { did } = useDesk();
  const [days, setDays] = useState(7);
  const { data, reload } = useKept<CasinoStaff>(`/api/admin/metrics/casino?days=${days}`, 60_000);
  if (!data) return null;
  const turn = async (open: boolean): Promise<boolean> => {
    const ok = !!(await postJSON('/api/admin/casino', { open }));
    await reload();
    return ok;
  };
  const flip = async (): Promise<void> => {
    const open = !data.isOpen;
    if (await turn(open)) did(open ? 'The games hall is open' : 'The games hall is closed, open rounds are paid', () => turn(!open));
    else did('That didn’t work');
  };
  const sum = data.games.reduce((a, g) => ({ bet: a.bet + g.bet, paid: a.paid + g.paid, rounds: a.rounds + g.rounds }), { bet: 0, paid: 0, rounds: 0 });
  const facts: [string, string, string][] = [
    ['Now', data.off ? 'Off on this server' : data.isOpen ? 'Open' : 'Closed', `${fmt(data.open)} rounds not finished`],
    ['Bet', fmt(sum.bet), `${fmt(sum.rounds)} rounds`],
    ['Paid out', fmt(sum.paid), 'with the jackpots'],
    ['Gone for good', fmt(sum.bet - sum.paid), ''],
  ];
  return (
    <>
      <Box title='Games hall' why='Coins only. Closing it ends every open round at once and pays it.'
        right={<span className='d-turn'>{[1, 7, 30].filter((d) => d !== days).map((d) => <Slab key={d} small onClick={() => setDays(d)}>{d === 1 ? 'Today' : `${d} days`}</Slab>)}{!data.off && <Slab small onClick={() => void flip()}>{data.isOpen ? 'Close it' : 'Open it'}</Slab>}</span>}>
        <dl className='d-nums is-four'>{facts.map(([k, v, more]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><span className='d-dim'>{more}</span></div>)}</dl>
      </Box>
      <Sheet<Game> title={`Games, ${days === 1 ? 'today' : `last ${days} days`}`} name='casino-games' rows={data.games} keyOf={(g) => g.game} empty='' note='Gray = calculated'
        why='What came back of what was bet, next to what it should be. With few rounds luck decides; after ten thousand it should be close, at the slots and Drop with high risk only after many more.'
        cols={[
          { id: 'game', word: 'Game', raw: (g) => GAME_NAMES[g.game], of: (g) => GAME_NAMES[g.game] },
          { id: 'rounds', word: 'Rounds', raw: (g) => g.rounds, of: (g) => fmt(g.rounds) },
          { id: 'bet', word: 'Bet', raw: (g) => g.bet, of: (g) => fmt(g.bet) },
          { id: 'paid', word: 'Paid out', raw: (g) => Math.round(g.paid), of: (g) => fmt(g.paid) },
          { id: 'back', word: 'Gives back', raw: (g) => Math.round(back(g) * 10) / 10, of: (g) => <>{g.bet ? `${back(g).toFixed(1)}%` : '–'}<i className='d-was'>{GIVES[g.game].toFixed(1)}%</i></> },
          { id: 'falls', word: 'Jackpots', raw: (g) => g.falls, of: (g) => (g.pot === null ? '–' : fmt(g.falls)) },
          { id: 'pot', word: 'In the pot', raw: (g) => g.pot ?? 0, of: (g) => (g.pot === null ? '–' : fmt(g.pot)) },
        ]} />
      <Sheet<Win> title='Largest wins' name='casino-wins' rows={data.wins} keyOf={(w) => `${w.id} ${w.at} ${w.won}`} empty='Wins of 1,000 coins and more, and every jackpot, show up here.'
        cols={[
          { id: 'name', word: 'Player', raw: (w) => w.name, of: (w) => <><Who id={w.id} name={w.name} />{w.jackpot && <i className='d-mark'>Jackpot</i>}</> },
          { id: 'game', word: 'Game', raw: (w) => GAME_NAMES[w.game], of: (w) => GAME_NAMES[w.game] },
          { id: 'staked', word: 'Bet', raw: (w) => w.staked, of: (w) => fmt(w.staked) },
          { id: 'won', word: 'Won', raw: (w) => w.won, of: (w) => fmt(w.won) },
          { id: 'at', word: 'When', raw: (w) => new Date(w.at).toISOString(), of: (w) => ago(w.at) },
        ]} />
    </>
  );
}
