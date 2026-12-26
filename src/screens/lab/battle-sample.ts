// A made-up case battle for ?uilab=plaza&show=battle…: the terms page answers by itself, and the
// show is one that was drawn before. (The cases in the room are only in the real place.)
import { knownAt } from '../../game/hub/battle-beats';
import type { HubBattle } from '../../game/hub/battle-talk';
import { HUB_BATTLE, type HubBattleTerms, type HubDrop, type HubServerMessage } from '../../game/hub/protocol';
import { CASES, TIER_META, type ItemInstanceWire } from '../../game/items/types';
import { goodOf } from '../plaza/things';
import { MANY, MINE, THEIRS, THEM } from './plaza-sample';

const drop = (item: ItemInstanceWire): HubDrop => {
  const { tier } = goodOf(item).t;
  return { item, tier, value: TIER_META[tier].salvage };
};
const hats = MANY.filter((i) => i.def.startsWith('hat.'));

// `want`: battle, battle-in (they agreed), battle-no (coins), battle-show, battle-won, battle-lost, battle-even.
// `still`: ms after a round is known, and there the show stops.
export function madeUpBattle(want: string, battle: HubBattle, still: number | null): () => void {
  let t: HubBattleTerms = {
    type: 'hub-battle', id: 1, no: 1, with: { id: THEM.id, name: want.includes('long') ? 'the_real_ghost_9' : THEM.name, admin: false, verified: false, friend: false, card: THEM.card },
    caseId: 'hat', rounds: want.includes('5') ? 5 : 3, cost: 300, by: null, agreeFrom: Date.now(), you: false, they: want.startsWith('battle-in'), purse: 1240, left: 7, first: true, hash: '',
  };
  t.cost = t.rounds * 100;
  const hear = (m: HubServerMessage) => void window.setTimeout(() => battle.hear(m), 40);
  const timers: number[] = [];
  const show = (into = 0) => {
    const good = [MINE.kabuto, THEIRS.wizard, ...hats.slice(3)];
    const less = Object.values(THEIRS).slice(2);
    const [a, b] = want.includes('lost') ? [less, good] : [good, less];
    const rounds = Array.from({ length: t.rounds }, (_, i) => ({ you: drop(a[i]), they: drop(want.includes('even') ? { ...a[i], uid: `${a[i].uid}b` } : b[i]) }));
    const sum = { you: rounds.reduce((n, r) => n + r.you.value, 0), they: rounds.reduce((n, r) => n + r.they.value, 0) };
    const startAt = begun - into;
    hear({
      type: 'hub-battle-show', id: 1, battle: 9, caseId: t.caseId, rounds, sum, won: sum.you === sum.they ? 'both' : sum.you > sum.they ? 'you' : 'they',
      startAt, endAt: knownAt(startAt, t.rounds - 1) + HUB_BATTLE.lastMs, coins: 940, fair: { hash: '', secret: '', yours: '', n: 1 },
    });
  };
  const change = (by: 'you' | 'they', to: Partial<HubBattleTerms>) => {
    t = { ...t, ...to, no: t.no + 1, by, you: false, they: false, agreeFrom: Date.now() + HUB_BATTLE.waitMs };
    t.cost = t.rounds * CASES.find((c) => c.id === t.caseId)!.cost;
    t.stopped = t.cost > t.purse ? { why: 'insufficient', whose: 'you', need: t.cost } : undefined;
    hear(t);
  };
  const begun = Date.now();
  battle.plug((m) => {
    if (m.type === 'hub-battle-terms') change('you', { caseId: m.caseId, rounds: m.rounds });
    else if (m.type === 'hub-battle-agree') {
      hear((t = { ...t, you: true }));
      timers.push(window.setTimeout(() => show(), t.they ? 100 : 1500));
    } else if (m.type === 'hub-battle-back') hear((t = { ...t, you: false }));
    else if (m.type === 'hub-battle-close') hear({ type: 'hub-battle-end', id: 1, why: 'closed', by: 'you' });
  }, still === null ? Date.now : () => begun);
  battle.hear(t);
  if (want === 'battle-no') timers.push(window.setTimeout(() => change('they', { caseId: 'vault', rounds: 5 }), 300));
  if (want === 'battle-new') timers.push(window.setTimeout(() => change('they', { caseId: 'taunt', rounds: 5 }), 2500));
  if (want.startsWith('battle-show')) show(HUB_BATTLE.firstMs + HUB_BATTLE.roundMs + (still ?? -60));
  if (/won|lost|even/.test(want)) show(HUB_BATTLE.firstMs + HUB_BATTLE.roundMs * (t.rounds - 1) + (still ?? 1_440));
  return () => { for (const x of timers) window.clearTimeout(x); battle.unplug(); };
}
