// The Diner's counter (blackjack), in a 1440x810 window.
export const COUNTER = { back: 392, front: 664 } as const;
export const DEALER = { x: 720, y: 392 } as const; // cut off by the counter
export const THEIRS = { x: 700, y: 428 } as const; // middle of the dealer's cards
export const YOURS = { x: 700, y: 574 } as const;
export const SHOE = { x: 1090, y: 470 } as const; // the napkin box the cards come out of
export const CAPS = { x: 408, y: 588 } as const; // the bet
