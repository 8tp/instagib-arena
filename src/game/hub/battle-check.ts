// Works a case battle out again in the browser, from the numbers its show came with. Nothing
// is asked of the server here: that is the point. And nothing of what was agreed to is taken
// from the show: a browser keeps that itself when it says Agree.
import { drawAgain, hashOf } from '../casino/check';
import { BATTLE_N, drawBattle, type BattleDrop } from './battle';
import type { HubBattleShow, HubBattleTerms, HubDrop } from './protocol';

const drawn = (d: BattleDrop): string => JSON.stringify([d.def.id, d.tier, d.value, d.quality, d.attrs]);
const shown = (d: HubDrop): string => JSON.stringify([d.item.def, d.tier, d.value, d.item.quality, d.item.attrs]);

// To keep: the terms page as it stood when this browser agreed, and the number it sent with it.
export type BattleAgreed = Pick<HubBattleTerms, 'caseId' | 'rounds' | 'first' | 'hash'> & { mine: string };
// terms: this case, so many rounds, and the one draw there is for a battle. hash: the server's
// number is the one it had promised. yours: the number from here went into the draw, at its
// place. rounds: everything that came out, and who won, follows from them.
export type BattleChecked = { terms: boolean; hash: boolean; yours: boolean; rounds: boolean };
export async function checkBattle(s: HubBattleShow, agreed: BattleAgreed): Promise<BattleChecked> {
  const { secret, yours, n } = s.fair;
  const numbers = yours.split('-'); // of who asked, and of the other one
  const [me, them] = agreed.first ? (['a', 'b'] as const) : (['b', 'a'] as const);
  const draw = await drawAgain(secret, yours, BATTLE_N, (d) => drawBattle(agreed.caseId, agreed.rounds, d));
  return {
    terms: n === BATTLE_N && s.caseId === agreed.caseId && s.rounds.length === agreed.rounds,
    hash: (await hashOf(secret)) === agreed.hash,
    yours: numbers.length === 2 && numbers[agreed.first ? 0 : 1] === agreed.mine,
    rounds: draw.sum[me] === s.sum.you && draw.sum[them] === s.sum.they
      && (draw.won === 'both' ? 'both' : draw.won === me ? 'you' : 'they') === s.won
      && draw.rounds.length === s.rounds.length
      && draw.rounds.every((r, i) => drawn(r[me]) === shown(s.rounds[i].you) && drawn(r[them]) === shown(s.rounds[i].they)),
  };
}
