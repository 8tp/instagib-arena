import { useEffect, useMemo, useState } from 'react';
import { mapAllowed, mapFull, ONLINE_MAP_POOL } from '../../../game/arena-data';
import { MAX_PLAYERS, type GameMode } from '../../../game/constants';
import { mapStill } from '../../../ui/map-stills';
import { ANY_MAP, Create, type BotsChoice, type CreateTab, type MapChoice, type OnlineChoice, type OpenMatch } from '../../Create';
import type { ModeId } from '../../match/modes';
import { mapName } from '../map-names';
import type { PageProps } from '../Menu';
import { useNoLine } from '../no-line';
import { useOwnMatch } from '../own-match';
import { anyMap, skillOf, withBots } from '../starts';

const MODES: readonly ModeId[] = ['ffa', 'teams', 'hill', 'duel'];
const GAME: Partial<Record<ModeId, GameMode>> = { ffa: 'ffa', teams: 'tdm', hill: 'hill', duel: 'duel' };
const SHOWN: Record<GameMode, ModeId> = { ffa: 'ffa', tdm: 'teams', hill: 'hill', duel: 'duel' };
const map = (id: string): MapChoice => ({ id, name: mapName(id), picture: mapStill(id, 'card') });

// Kept while the menu is open: going to look at something else and back.
let kept: { tab: CreateTab; online: OnlineChoice; bots: BotsChoice } | null = null;

export default function CreatePage({ settings, onSettings, lobby, what, onSpot, onBack, start, join, watch }: PageProps) {
  const known = mapAllowed('ffa', settings.mapId) ? settings.mapId : ANY_MAP;
  const [tab, setTab] = useState<CreateTab>((what as CreateTab | undefined) ?? kept?.tab ?? (lobby.away ? 'bots' : 'online'));
  const [online, setOnline] = useState<OnlineChoice>(() => kept?.online ?? { mode: 'ffa', map: known, players: MAX_PLAYERS, open: true, bots: true });
  const [bots, setBots] = useState<BotsChoice>(() => kept?.bots ?? { mode: 'ffa', map: known, bots: (settings.soloPlayers ?? (known === ANY_MAP ? MAX_PLAYERS : mapFull(known))) - 1, skill: skillOf(settings) });
  const { rooms, away, retry } = lobby;
  const own = useOwnMatch({ lobby, join });
  useNoLine(lobby, tab === 'online');
  useEffect(() => { kept = { tab, online, bots }; }, [tab, online, bots]);
  useEffect(() => onSpot({ stand: tab === 'open' ? '.p-stand' : null }), [tab, onSpot]);

  const matches = useMemo(() => (rooms ?? []).map((r): OpenMatch => ({
    id: r.id, map: map(r.mapId), mode: SHOWN[r.mode], players: r.players, of: r.capacity, watching: r.spectators, voting: r.state === 'voting', full: !r.joinable,
  })), [rooms]);
  const at = (id: string, go: (room: string, map: string) => void) => {
    const r = rooms?.find((x) => x.id === id);
    if (r) go(r.id, r.mapId);
  };

  const make = () => {
    const mode = GAME[online.mode] ?? 'ffa';
    const players = mode === 'duel' ? 2 : online.players;
    const mapId = online.map === ANY_MAP ? anyMap(mode, players) : online.map;
    if (online.map !== ANY_MAP && !away) onSettings({ ...settings, mapId });
    own.make({ mapId, isPublic: online.open, capacity: players, mode, bots: mode !== 'duel' && online.bots });
  };
  const play = () => {
    const mode = GAME[bots.mode] ?? 'ffa';
    const mapId = bots.map === ANY_MAP ? anyMap(mode, bots.bots + 1) : bots.map;
    onSettings({ ...settings, mapId: bots.map === ANY_MAP ? settings.mapId : mapId, difficulty: bots.skill, soloPlayers: bots.bots + 1 });
    start(withBots(mapId, bots.bots, bots.skill, mode));
  };
  return (
    <>
      <Create tab={tab} onTab={setTab} modes={MODES} mapsFor={(m) => ONLINE_MAP_POOL.filter((id) => mapAllowed(GAME[m] ?? 'ffa', id)).map(map)} most={MAX_PLAYERS}
        online={online} onOnline={setOnline} bots={bots} onBots={setBots} matches={rooms ? matches : away ? 'away' : 'loading'} busy={own.busy}
        onCreate={make} onPlayBots={play} onJoin={(id) => at(id, join)} onWatch={(id) => at(id, watch)} onBack={onBack} onRetry={retry} />
      {own.sheet}
    </>
  );
}
