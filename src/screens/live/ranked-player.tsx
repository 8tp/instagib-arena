import { PLACEMENT_GAMES } from '../../game/ranked';
import type { RankedLeaderEntry } from '../../panels/shared';
import type { BoardPlayer } from '../Leaderboard';
import type { RobotLook } from '../look';
import { Named } from './Named';
import { robotOf } from './you';

export const rankedPlayer = (e: Pick<RankedLeaderEntry, 'id' | 'userName' | 'rating' | 'wins' | 'losses' | 'looks'> & { admin?: boolean; verified?: boolean }, place: number, mine: string | null, you: RobotLook): BoardPlayer => ({
  id: e.id, name: e.userName, place, me: e.userName === mine, look: e.userName === mine ? you : robotOf(e.userName, e.looks),
  label: <Named name={e.userName} admin={e.admin} verified={e.verified} />, rating: e.wins + e.losses < PLACEMENT_GAMES ? undefined : e.rating ?? undefined, wins: e.wins, losses: e.losses,
});
