// An online match goes on when you don't: in the pause menu, and while the tab is hidden.

// No frame for this long is more than a stutter: the tab is hidden, or the computer slept.
export const AWAY_SEC = 1;

// The mouse is free and your own game stands still, but the others go on shooting: beams and
// pieces have to go on too, or they hang in the air and all play at once on Resume. (Against
// bots alone, online or not, everything waits. A spectator never stops.)
export const goesOnWithoutYou = (s: { online: boolean; bots: boolean; playing: boolean; watching: boolean }): boolean =>
  s.online && !s.bots && !s.playing && !s.watching;
