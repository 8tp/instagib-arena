// The order of a scoreboard, and who won. One rule for everything that names a
// winner: the board, the podium and the end-of-match replays read it from here.

export type Standing = { id: string; name: string; frags: number; deaths: number; team?: number | null };

export const byStanding = (a: Standing, b: Standing): number =>
  b.frags - a.frags || a.deaths - b.deaths || a.name.localeCompare(b.name);

// The final board: whoever the server says won comes first, whatever the frags say.
export function finalOrder<T extends Standing>(board: readonly T[], winnerId: string | null): T[] {
  return [...board].sort((a, b) => Number(b.id === winnerId) - Number(a.id === winnerId) || byStanding(a, b));
}

// Whose portrait says who won: first on the final board, or the winning team's best.
export function winnerOf(board: readonly Standing[], team: number | null): string | null {
  return (team === null ? board[0] : board.find((s) => s.team === team))?.id ?? null;
}
