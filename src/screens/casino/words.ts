// What the machines say in words: the server's no, and a card for somebody who can't see it.
import { reasonText } from '../../economy/api';
import { rankOf, suitOf } from '../../game/casino/cards';
import type { CasinoNo } from '../../game/casino/protocol';
import { hubHere } from '../../game/hub/here';

export const cardName = (c: number): string => `${['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace'][rankOf(c)]} of ${['Clubs', 'Diamonds', 'Hearts', 'Spades'][suitOf(c)]}`;

// Nothing for what puts itself right (sent twice, a round that is still open).
export function noWord(no: CasinoNo): string | null {
  const gate = hubHere.now.joined?.gate;
  switch (no.why) {
    case 'closed': return 'Closed for now';
    case 'gate': return gate && !gate.ok ? reasonText({ status: 400, reason: gate.reason === 'guest' ? 'guest' : `gate_${gate.reason}`, need: gate.reason === 'age' ? undefined : gate.need }) : 'Not yet';
    case 'coins': return 'Not enough coins';
    case 'limit': return no.left ? `${no.left.toLocaleString('en-US')} left today` : 'Enough for today';
    case 'error': return 'That didn’t work. Nothing was taken';
    default: return null;
  }
}
