// The machines of the casino corner over a picture of the Drive-in: the windows of the game,
// at a table whose house sits in the browser (casino-house.ts). The rounds are played by the
// server's rules. ?uilab=casino&show=slots; the big button plays a round from pure luck.
// With &film the clock is driven by hand (window.__casino), for pictures and clips.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advance, setManual } from '../../juice/loop';
import type { Choice, GameId } from '../../game/casino/rules';
import type { Film } from '../../game/casino/slots';
import { CasinoWindow } from '../casino/Casino';
import type { LateShow } from '../casino/late-show/LateShow';
import { FILM_NAMES } from '../casino/late-show/posters';
import type { Scene } from '../casino/scene';
import { keepBet } from '../casino/till';
import { labTable } from './casino-house';
import { playSeed, roundFor } from './casino-rounds';
import ground from './casino/drive-in.webp';

const q = new URLSearchParams(window.location.search);
export const film = q.has('film');
if (film) setManual(true);

type Out = { __casino?: { step: (dt: number) => void; act: (name?: string) => void; scene: Scene | null } };
export function useLab(scene: Scene | null, act: (name?: string) => void) {
  useEffect(() => { (window as unknown as Out).__casino = { step: advance, act, scene }; }, [scene, act]);
}

const POT = 1842;
const SHOWS: Record<string, readonly [GameId, number]> = { slots: ['double', 12340], drop: ['drop', 9410], blackjack: ['blackjack', 6120], poker: ['poker', 8325], mines: ['mines', 5580], popcorn: ['popcorn', 3260], overcharge: ['overcharge', 7450] };
const find = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.cs button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.startsWith(label));

// &act names: a round (casino-rounds.ts) presses the big button for it. Else what somebody
// does: 'hit', 'stand', 'double', 'split', 'draw', 'take', 'hold:02', 'dig:12', 'at:11' (the pointer over a piece of turf), 'info',
// 'over:western' and 'pick:western' at the posters, 'fast'.
function Table({ game, coins }: { game: GameId; coins: number }) {
  const [scene, setScene] = useState<Scene | null>(null);
  const next = useRef<string | null>(null); // the round to come; null: luck
  const [table] = useState(() => {
    keepBet(game, Number(q.get('bet') ?? 50));
    let seed = 0;
    return labTable(game, coins, (bet: number, choice: Choice, moves) => {
      if (!moves.length) seed = next.current ? roundFor(game, next.current, bet, choice) : Math.floor(Math.random() * 2 ** 31);
      next.current = null;
      const p = playSeed(seed, game, bet, choice, moves);
      return p.jackpot ? { ...p, view: { ...p.view, jackpot: POT } } : p;
    });
  });
  const act = useCallback((name = '') => {
    const [what, how] = name.split(':');
    const late = scene as LateShow | null;
    if (what === 'fast') late?.hurry();
    else if (what === 'over') late?.look((how || null) as Film | null);
    else if (what === 'pick') find(FILM_NAMES[how as Film][0])?.click();
    else if (what === 'info') find('Pays')?.click();
    else if (what === 'hold') { const cards = document.querySelectorAll<HTMLButtonElement>('.cas-pick'); [...how].forEach((i) => cards[Number(i)]?.click()); } else if (what === 'dig') document.querySelectorAll<HTMLButtonElement>('.cas-pick')[Number(how)]?.click();
    else if (what === 'at') document.querySelectorAll<HTMLButtonElement>('.cas-pick')[Number(how)]?.focus();
    else if (['hit', 'stand', 'double', 'split', 'draw', 'take'].includes(what)) find(what[0].toUpperCase() + what.slice(1))?.click();
    else { next.current = name || null; document.querySelector<HTMLButtonElement>('.cas-go .k-yellow')?.click(); }
  }, [scene]);
  useLab(scene, act);
  return <CasinoWindow game={game} table={table} pot={POT} onScene={setScene} onClose={() => {}} />;
}

export default function CasinoLab() {
  const [game, coins] = useMemo(() => SHOWS[q.get('show') ?? 'slots'] ?? SHOWS.slots, []);
  return (
    <div style={{ position: 'fixed', inset: 0, background: `#4a3a5c url(${ground}) 50% 50% / cover no-repeat` }}>
      <Table game={game} coins={coins} />
    </div>
  );
}
