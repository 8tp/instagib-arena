// What the server says no to, and why a trade is over, in a few words.
import { reasonText } from '../../economy/api';
import { hubHere } from '../../game/hub/here';
import type { HubAskRefused, HubBattleEnd, HubBattleNo, HubBattleTerms, HubParkNo, HubSitNo, HubTradeEnd, HubTradeNo, HubWin } from '../../game/hub/protocol';
import { TRADE } from '../../game/items/types';

// What comes in counts, coins and things (docs/economy.md §5). `name`: it is too much for them.
const overADay = (name: string | null): string => `Over ${name ? `${name}’s` : 'your'} ${TRADE.maxCreditsPerDay.toLocaleString('en-US')} a day. Things count, too`;

// `left`: ms until they can be asked again.
export function askNo(no: HubAskRefused, name: string, left: number): string {
  switch (no.why) {
    case 'their_gate': return `${name} can’t trade yet`;
    case 'far': return 'Too far away';
    case 'gone': return `${name} has left`;
    case 'busy': return `${name} is busy`;
    case 'you_busy': return 'Not now';
    case 'again': return left > 0 ? `Ask again in ${left < 60_000 ? `${Math.ceil(left / 1000)} s` : `${Math.ceil(left / 60_000)} min`}` : 'You have asked already';
    case 'too_many': return `${no.need ?? 3} at a time`;
    case 'refuses': return `${name} takes no requests`;
    case 'daily_battles': return 'No more battles today';
    case 'closed': return 'No battles right now';
    case 'daily_trades': return 'No more trades today';
    default: return reasonText({ status: 400, reason: no.why, need: no.why === 'gate_age' ? undefined : no.need });
  }
}

export function tradeNo(no: HubTradeNo, name: string): string {
  const they = no.whose === 'they';
  switch (no.why) {
    case 'item_unavailable': return they ? `${name} hasn’t got it any more` : 'You haven’t got it any more';
    case 'item_bound': return 'That can’t be traded';
    case 'too_many_items': return `${TRADE.maxItemsPerSide} things at most`;
    case 'insufficient': return they ? `${name} hasn’t got the coins` : 'Not enough coins';
    case 'daily_credits': return overADay(they ? name : null);
    case 'daily_trades': return they ? `No more trades today for ${name}` : 'No more trades today';
    case 'locked': return 'Go back first';
    default: return 'That didn’t work';
  }
}

// ── The case battle ──
export function battleStopped({ why, whose, need }: NonNullable<HubBattleTerms['stopped']>, name: string): string {
  const they = whose === 'they';
  switch (why) {
    case 'insufficient': return they ? `${name} hasn’t got the coins` : 'Not enough coins';
    case 'daily_battles': return they ? `No more battles today for ${name}` : 'No more battles today';
    case 'daily_coins': return they ? `${name} has reached the day’s limit` : 'That’s over your limit for today';
    case 'daily_trades': return they ? `No more trades today for ${name}` : 'No more trades today';
    case 'daily_credits': return overADay(they ? name : null);
    case 'closed': return 'No battles right now';
    default: return they ? `${name} can’t battle yet` : reasonText({ status: 400, reason: why, need: why === 'gate_age' ? undefined : need });
  }
}
export const battleNo = (no: HubBattleNo, name: string): string =>
  no.why === 'failed' || no.why === 'bad_request' || no.why === 'old' || no.why === 'early' || no.why === 'too_fast' ? 'That didn’t work. Nobody paid' : battleStopped({ why: no.why, whose: no.whose ?? 'you', need: no.need }, name);
export function battleEnded({ why, by }: HubBattleEnd, name: string): string {
  if (why === 'off') return 'No battles right now';
  return ended({ type: 'hub-trade-end', id: 0, why, by }, name, 'Nobody paid');
}

export function ended({ why, by }: HubTradeEnd, name: string, same = 'Nothing changed hands'): string {
  if (why === 'asleep') return by === 'you' ? `You fell asleep. ${same}` : `${name} fell asleep. ${same}`;
  if (by === 'they') return `${name} left. ${same}`;
  return same;
}

// Why you may not trade, sell or sit yet. Null: you may.
export function gateNo(): string | null {
  const gate = hubHere.now.joined?.gate;
  if (!gate || gate.ok) return null;
  return reasonText({ status: 400, reason: gate.reason === 'guest' ? 'guest' : `gate_${gate.reason}`, need: gate.reason === 'age' ? undefined : gate.need });
}
export function parkNo(no: HubParkNo): string {
  switch (no.why) {
    case 'taken': return 'Taken';
    case 'far': return 'Too far away';
    case 'fast': return 'One moment';
    default: return gateNo() ?? 'Not yet';
  }
}
export function sitNo(no: HubSitNo): string {
  switch (no.why) {
    case 'closed': return 'Closed';
    case 'taken': return 'Taken';
    case 'far': return 'Too far away';
    case 'busy': return 'You are trading';
    default: return gateNo() ?? 'Not yet';
  }
}
export const wonBig = ({ name, coins }: HubWin): string => `${name} won the jackpot${coins ? `: ${coins.toLocaleString('en-US')}` : ''}`;
