import { useState } from 'react';
import type { Loadout } from '../../../game/items/types';
import type { RankedLeaderEntry, RankedProfile } from '../../../panels/shared';
import { Leaderboard, type BoardPlayer, type BoardSort, type BoardWindow } from '../../Leaderboard';
import { useAsked } from '../ask';
import type { PageProps } from '../Menu';
import { Named } from '../Named';
import { rankedPlayer } from '../ranked-player';
import { robotOf } from '../you';

type Entry = { id: string; userName: string; totalKills: number; totalDeaths: number; totalWins: number; totalGames: number; bestAccuracy: number; admin?: boolean; verified?: boolean; looks?: Loadout };
type Answer = {
  leaderboard?: Entry[]; you?: { rank: number; entry: Entry } | null;
  entries?: RankedLeaderEntry[]; me?: RankedProfile | null; // the ranked one
};
const WINDOW: Record<BoardWindow, string> = { all: 'all', week: 'weekly', day: 'daily', ranked: 'ranked' };

export default function LeaderboardPage({ name, you, auth, onBack }: PageProps) {
  const [when, setWhen] = useState<BoardWindow>('all');
  const [sort, setSort] = useState<BoardSort>('kills');
  const mine = auth.account ? name : null;
  const ranked = when === 'ranked';
  const [got, again] = useAsked<Answer>(ranked ? '/api/ranked/leaderboard' : `/api/leaderboard?sort=${sort}&window=${WINDOW[when]}&limit=25`);
  const player = (e: Entry, place: number): BoardPlayer => ({
    id: e.id, name: e.userName, place, me: e.userName === mine, look: e.userName === mine ? you : robotOf(e.userName, e.looks), label: <Named name={e.userName} admin={e.admin} verified={e.verified} />,
    kills: e.totalKills, wins: e.totalWins, accuracy: e.bestAccuracy, deaths: e.totalDeaths, games: e.totalGames,
  });
  let players: readonly BoardPlayer[] | 'loading' | 'away' = [];
  let further: BoardPlayer | null = null;
  if (typeof got === 'string') players = got;
  else if (ranked) {
    players = (got.entries ?? []).map((e, i) => rankedPlayer(e, i + 1, mine, you));
    if (got.me && !got.me.provisional && !players.some((p) => p.me)) further = rankedPlayer(got.me, got.me.rank, mine, you);
  } else {
    players = (got.leaderboard ?? []).map((e, i) => player(e, i + 1));
    if (got.you && !players.some((p) => p.me)) further = player(got.you.entry, got.you.rank);
  }
  return <Leaderboard window={when} onWindow={setWhen} sort={sort} onSort={setSort} players={players} mine={further} onBack={onBack} onRetry={again} />;
}
