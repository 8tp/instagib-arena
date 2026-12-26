// What of the Plaza lies over the game. The rest is fetched once somebody is there.
import { lazy, Suspense, useMemo, useSyncExternalStore, type ComponentProps } from 'react';
import type { Settings } from '../../app-types';
import { BOOTHS } from '../../game/hub/cars-talk';
import { hubCorner } from '../../game/hub/corner';
import { hubTalk } from '../../game/hub/talk';
import { GAMES, type GameId } from '../../game/casino/rules';
import { shallowEqual, useStoreSlice, type HudStore } from '../../hud-store';
import { lookOf } from '../results/from-match';
import type { Spot } from './Traded';

const Plaza = lazy(() => import('./Plaza'));
const Seat = lazy(() => import('./Seat').then((m) => ({ default: m.Seat })));
const Casino = lazy(() => import('../casino/Casino'));
const Cars = lazy(() => import('./Cars'));
const List = lazy(() => import('./People'));
const ASK = ['KeyE', 'KeyX', 'KeyT', 'KeyG']; // the first one that does nothing else …
const FIGHT = ['KeyB', 'KeyG', 'KeyT', 'KeyX']; // … and of these for a case battle

export function PlazaOver({ store, settings, hands }: { store: HudStore; settings: Settings; hands: () => { from: Spot; to: Spot } | null }) {
  const { there, spot, playing, id, name, bot, seat, game, before, beforeGame } = useStoreSlice(store, (s) => ({ there: s.hub !== null, spot: s.hub?.spot ?? null, playing: s.locked && !s.chat.open, seat: s.hub?.seat?.n ?? null, game: s.hub?.seat?.game ?? '', before: s.hub?.before?.n ?? null, beforeGame: s.hub?.before?.game ?? '', ...(s.hub?.facing ?? { id: null, name: '', bot: false }) }), shallowEqual);
  const facing = useMemo(() => (id === null ? null : { id, name, bot }), [id, name, bot]);
  const you = useMemo(() => ({ name: settings.playerName, you: lookOf(settings.playerName, settings.looks) }), [settings.playerName, settings.looks]);
  const [askKey, fightKey] = useMemo(() => {
    const used = new Set<string>(Object.values(settings.keybinds));
    const ask = ASK.find((k) => !used.has(k)) ?? ASK[0];
    return [ask, FIGHT.find((k) => !used.has(k) && k !== ask) ?? FIGHT[0]];
  }, [settings.keybinds]);
  const open = useSyncExternalStore(hubCorner.watch, () => hubCorner.now.open); // shut: no case battles, either
  const machine = seat !== null && hasWindow(game) ? game : null;
  if (!there) return null;
  return (
    <Suspense fallback={null}>
      <Plaza talk={hubTalk} facing={facing} you={you} playing={playing} askKey={askKey} fightKey={open ? fightKey : null} hands={hands} />
      <Seat window={machine !== null} seat={seat === null ? null : { n: seat, game }} before={before === null ? null : { n: before, game: beforeGame }} playing={playing} askKey={askKey} />
      <Suspense fallback={null}>{BOOTHS && <Cars talk={hubTalk} spot={spot} playing={playing} askKey={askKey} you={you} />}</Suspense>
      <Suspense fallback={null}>{machine && <Casino game={machine} />}</Suspense>
    </Suspense>
  );
}
const hasWindow = (game: string): game is GameId => (GAMES as readonly string[]).includes(game);

export const People = (p: ComponentProps<typeof List>) => <Suspense fallback={null}><List {...p} /></Suspense>;
