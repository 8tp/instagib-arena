// The window of the machine you sit at. Fetched when somebody sits down for the first time.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { toast } from '../../deck-core';
import type { CasinoNo } from '../../game/casino/protocol';
import type { GameId } from '../../game/casino/rules';
import { casinoTable, type CasinoTable } from '../../game/casino/table';
import { hubCorner } from '../../game/hub/corner';
import { cornerEars, playCorner } from '../../game/hub/corner-ears';
import { focusIn, keepIn } from '../../kit';
import { DinerMachine } from './diner/DinerMachine';
import { DropMachine } from './drop/DropMachine';
import { JukeboxMachine } from './jukebox/JukeboxMachine';
import { LateShowMachine } from './late-show/LateShowMachine';
import { LawnMachine } from './lawn/LawnMachine';
import type { MachineOf } from './Machine';
import { InfoPage } from './pages';
import { Past } from './Past';
import { noteFair } from './book';
import type { Scene } from './scene';
import { OverchargeMachine, PopcornMachine } from './trio/TrioMachine';
import { noWord } from './words';
import { betOf, brought } from './till';

// (each has a scene of its own kind)
const WINDOWS: Record<GameId, ComponentType<MachineOf<any>>> = {
  double: LateShowMachine, blackjack: DinerMachine, poker: JukeboxMachine, mines: LawnMachine, drop: DropMachine, popcorn: PopcornMachine, overcharge: OverchargeMachine,
};
const said = (no: CasinoNo) => {
  const word = noWord(no);
  if (!word) return;
  if (no.why === 'limit') playCorner('limit');
  toast(word, no.why === 'limit' ? {} : { sound: 'uiError' });
};

// `past`: the house keeps a book, so past rounds can be checked.
export function CasinoWindow({ game, table, pot, past, onScene, onClose }: { game: GameId; table: CasinoTable; pot?: number; past?: boolean; onScene?: (s: Scene) => void; onClose: () => void }) {
  const Window = WINDOWS[game];
  const page = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<'pays' | 'past' | null>(null);
  const shut = useCallback(() => setInfo(null), []);
  // Before the plaza hears it: Escape closes the page first, then you get up.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (page.current) keepIn(e, info ? (page.current.querySelector<HTMLElement>('.cas-program') ?? page.current) : page.current);
      if (info && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
      else if (info && e.code === 'Space' && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [info, shut]);
  useEffect(() => { focusIn(info ? (page.current?.querySelector<HTMLElement>('.cas-program') ?? null) : page.current); }, [info]);
  useEffect(() => { cornerEars.sit(game); return () => cornerEars.sit(null); }, [game]);
  return (
    <div ref={page} className='k'>
      <Window table={table} pot={pot} onScene={onScene} onNo={said} onInfo={() => setInfo('pays')} onClose={onClose}>
        {info && <><button type='button' className='cas-veil' tabIndex={-1} aria-hidden='true' onClick={shut} />{info === 'past' ? <Past game={game} onClose={shut} /> : <InfoPage game={game} bet={betOf(game)} onClose={shut} onCheck={past ? () => setInfo('past') : undefined} />}</>}
      </Window>
    </div>
  );
}

// In the game: at the table the game feeds.
export default function Casino({ game }: { game: GameId }) {
  const { pots } = useSyncExternalStore(hubCorner.watch, hubCorner.get);
  // What is promised is written down before the first bet can be made; without an answer it goes on.
  const [noted, setNoted] = useState(false);
  useEffect(() => { const go = () => setNoted(true); const late = window.setTimeout(go, 1500); void noteFair().then(go); return () => window.clearTimeout(late); }, []);
  // The corner closes in the middle of a round: it is over and paid, and the window goes.
  useEffect(() => casinoTable.on((e) => {
    if (e.kind !== 'round' || e.round.by !== 'closed') return;
    const got = brought(e.round);
    toast(got ? `Closed for now. ${got.toLocaleString('en-US')} coins are yours` : 'Closed for now');
  }), []);
  if (!noted) return null;
  return <CasinoWindow key={game} past game={game} table={casinoTable} pot={pots[game]} onClose={() => hubCorner.stand()} />;
}
