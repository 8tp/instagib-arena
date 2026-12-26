import { useEffect, useMemo } from 'react';
import { freshMap } from '../../../game/first-map';
import type { RankedSeason } from '../../../game/ranked';
import type { RankedLeaderEntry, RankedProfile } from '../../../panels/shared';
import { Ranked } from '../../Ranked';
import { useAsked } from '../ask';
import { useFind } from '../find';
import { mapName } from '../map-names';
import type { PageProps } from '../Menu';
import { noLine, useNoLine } from '../no-line';
import { rankedPlayer } from '../ranked-player';

const DUELS_MS = 3000;
const UNPLAYED = { rating: 0, place: null, wins: 0, losses: 0, streak: 0, placement: 0 };

export default function RankedPage({ name, you, auth, lobby, onSpot, onBack, go, watch }: PageProps) {
  const mine = auth.account ? name : null;
  const [board, again] = useAsked<{ entries?: RankedLeaderEntry[]; me?: RankedProfile | null; season?: RankedSeason }>('/api/ranked/leaderboard');
  const { askDuels, duels, quick, away, retry } = lobby;
  useNoLine(lobby);
  const find = useFind();
  useEffect(() => onSpot({ stand: '.p-on-go' }), [onSpot]);
  useEffect(() => {
    askDuels();
    const t = window.setInterval(askDuels, DUELS_MS);
    return () => window.clearInterval(t);
  }, [askDuels]);
  const p = typeof board === 'string' ? null : board.me ?? null;
  const ladder = useMemo(() => (typeof board === 'string' ? board : (board.entries ?? []).map((e, i) => rankedPlayer(e, i + 1, mine, you))), [board, mine, you]);
  const listed = typeof ladder !== 'string' && ladder.some((r) => r.me);
  return (
    <Ranked
      me={p ? { rating: p.rating ?? 0, place: p.rank, wins: p.wins, losses: p.losses, streak: p.streak, placement: p.provisional ? p.games : undefined } : mine && typeof board !== 'string' ? UNPLAYED : null}
      queue={find.since === null ? null : { since: find.since }} wait={find.wait} alone={find.alone} onMeanwhile={() => quick(freshMap())} season={mine && typeof board !== 'string' ? board.season : null}
      duels={duels.map((d) => ({ id: d.id, map: mapName(d.mapId), players: d.players.map((x) => ({ name: x.name, kills: x.frags })) }))}
      ladder={ladder} mine={p && !p.provisional && !listed ? rankedPlayer(p, p.rank, mine, you) : null}
      onFind={() => {
        if (!mine) return go('signin');
        if (away) {
          noLine();
          retry();
        }
        find.press();
      }} onCancel={find.press}
      onWatch={(id) => { const d = duels.find((x) => x.id === id); if (d) watch(d.id, d.mapId); }} onBack={onBack} onRetry={again}
    />
  );
}
