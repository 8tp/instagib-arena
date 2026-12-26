// Ranked goes by the seasons the cases have: one date, one name. The first start of the
// server with a new season writes down what everybody reached in the old one and moves
// their rating halfway back to the start. Whoever played enough of it gets a title that
// says how far they came. Placement isn't done again.
import { rankedTierName } from '../src/game/constants';
import { CURRENT_SEASON, SEASONS, seasonName } from '../src/game/items/types';
import { PLACEMENT_GAMES, SEASON_GAMES, seasonTitleId, type RankedSeason } from '../src/game/ranked';
import { logEvent, RANKED_BASE_RATING } from './db';
import { grantBoundOnce, q } from './economy';
import { sqlite } from './sqlite';

type Row = { player_id: string; season: number; rating: number; peak: number; games: number; season_games: number };

// Doing it again changes nothing.
export const turnRankedSeason = sqlite.transaction((now: number, to: number = CURRENT_SEASON): { moved: number; titles: number } => {
  const rows = q('SELECT player_id, season, rating, peak, games, season_games FROM instagib_ranked WHERE season < ?').all(to) as Row[];
  let titles = 0;
  for (const r of rows) {
    if (r.season_games > 0 && r.games >= PLACEMENT_GAMES) {
      q('INSERT OR REPLACE INTO instagib_ranked_seasons (player_id, season, rating, best, games, ended_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(r.player_id, r.season, r.rating, r.peak, r.season_games, now);
      if (r.season_games >= SEASON_GAMES && grantBoundOnce(r.player_id, seasonTitleId(r.season, r.peak), 'season', [], { season: r.season })) titles += 1;
    }
    const rating = Math.round((r.rating + RANKED_BASE_RATING) / 2);
    q('UPDATE instagib_ranked SET season = ?, season_games = 0, rating = ?, peak = ? WHERE player_id = ?').run(to, rating, rating, r.player_id);
  }
  if (rows.length > 0) logEvent({ event: 'ranked.season', detail: { season: to, moved: rows.length, titles }, now });
  return { moved: rows.length, titles };
});

// For the ranked page.
export function rankedSeason(playerId: string, current: number = CURRENT_SEASON): RankedSeason {
  const endsAt = SEASONS.find((s) => s.id === current)?.endsAt;
  const games = (q('SELECT season_games AS n FROM instagib_ranked WHERE player_id = ? AND season = ?').get(playerId, current) as { n: number } | undefined)?.n ?? 0;
  const last = q('SELECT season, best, games FROM instagib_ranked_seasons WHERE player_id = ? AND season = ?').get(playerId, current - 1) as { season: number; best: number; games: number } | undefined;
  return {
    id: current, name: seasonName(current), games, titleAt: SEASON_GAMES, ...(endsAt && { endsAt }),
    ...(last && { last: { name: seasonName(last.season), rating: last.best, tier: rankedTierName(last.best), games: last.games, title: last.games >= SEASON_GAMES } }),
  };
}
