// A card is a number from 0 to 51: 13 ranks (0 = two … 8 = ten, 9 = jack, 10 = queen,
// 11 = king, 12 = ace) in 4 suits (0 clubs, 1 diamonds, 2 hearts, 3 spades).
export type Card = number;
export const rankOf = (c: Card): number => c % 13;
export const suitOf = (c: Card): number => Math.floor(c / 13);
export const ACE = 12;
export const cardName = (c: Card): string => '23456789TJQKA'[rankOf(c)] + 'cdhs'[suitOf(c)];
