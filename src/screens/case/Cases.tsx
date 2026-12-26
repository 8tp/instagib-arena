// Cases with the server behind them: what there is, what it costs, what the odds
// are, how many are waiting and what was in it are all its word. For the results,
// the Locker, wherever cases are opened.
import { useCallback, useEffect, useState } from 'react';
import type { SymbolName } from '../../kit';
import { toast } from '../../deck-core';
import { econ, reasonText, type CaseInfo, type CasePay, type CasesResp } from '../../economy/api';
import { instSlot } from '../../economy/display';
import { equipNow } from '../../economy/equip-bus';
import type { CaseId, ItemInstanceWire } from '../../game/items/types';
import type { ActorLook } from '../../juice/stage/actor';
import { shopAhead } from './ahead';
import CaseScreen, { type CaseKind, type CaseResult } from './CaseScreen';

const SYMS: Partial<Record<CaseId, SymbolName>> = { hat: 'hat', weapon: 'gun', accessory: 'wings', taunt: 'taunt', vault: 'vault' };
const LAST = 'instagib-case'; // the kind opened last is there first
const last = (): string | null => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

type Shop = { cases: readonly CaseInfo[]; coins: number; rolls: number; daily: boolean };
const shopOf = (r: CasesResp): Shop => ({ cases: r.cases, coins: r.credits, rolls: r.freeRolls, daily: !!r.dailyAvailable });
// Free ones are for the usual cases, never for the Vault.
const waitingFor = (c: CaseInfo, s: Shop): number => (c.premium ? 0 : s.rolls + (s.daily ? 1 : 0));

export default function Cases({ me, low, start, onDone, closing, onUp, onBack }: {
  me: ActorLook;
  low?: boolean;
  start?: CaseId; // the kind that is up first; otherwise the last one opened here
  onDone?: () => void; // after opening all: to the Locker. Without it that button goes back.
  closing?: boolean;
  onUp?: () => void; // the case stands there
  onBack: (waiting?: number) => void; // free ones left
}) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [id, setId] = useState<CaseId | null>(start ?? null);
  const [coins, setCoins] = useState(0); // on arrival; the page counts from there

  const [asked] = useState(shopAhead);
  useEffect(() => {
    let here = true;
    void asked.then((r) => {
      if (!here) return;
      if (!r.ok) {
        toast(reasonText(r), { tone: 'err' });
        return onBack();
      }
      const s = shopOf(r);
      setCoins(s.coins);
      setShop(s);
      setId((had) => had ?? s.cases.find((c) => c.id === last())?.id ?? s.cases[0].id);
    });
    return () => { here = false; };
  }, [asked, onBack]);

  const equip = useCallback((it: ItemInstanceWire) => {
    void equipNow(instSlot(it), it.uid, it).then((ok) => !ok && toast('Could not equip it', { tone: 'err' }));
  }, []);

  const free = shop ? shop.rolls + (shop.daily ? 1 : 0) : undefined;
  const leave = useCallback(() => onBack(free), [onBack, free]);
  const box = shop?.cases.find((c) => c.id === id);
  if (!shop || !box) return null;

  // What costs nothing first, today's before the ones that keep.
  const now = { ...shop };
  const one = async (): Promise<CaseResult | null> => {
    const pay: CasePay = box.premium ? 'credits' : now.daily ? 'daily' : now.rolls > 0 ? 'roll' : 'credits';
    const r = await econ.openCase(box.id, pay);
    if (!r.ok) {
      toast(reasonText(r), { tone: 'err' });
      return null;
    }
    Object.assign(now, { coins: r.credits, rolls: r.freeRolls, daily: pay === 'daily' ? false : now.daily });
    return { item: r.item, coins: r.credits, waiting: waitingFor(box, now) };
  };
  const open = async () => {
    try {
      localStorage.setItem(LAST, box.id);
    } catch {
      /* not remembered */
    }
    const r = await one();
    setShop({ ...now });
    return r;
  };
  const openAll = async () => {
    const out: CaseResult[] = [];
    for (let n = Math.min(12, waitingFor(box, now)); n > 0; n--) {
      const r = await one();
      if (!r) break;
      out.push(r);
    }
    setShop({ ...now });
    return out;
  };
  const kinds = shop.cases.map((c): CaseKind => ({ id: c.id, name: c.name.replace(/ Case$/, ''), sym: SYMS[c.id], waiting: waitingFor(c, shop) }));

  return (
    <CaseScreen
      caseId={box.id} title='Cases' kinds={kinds} onKind={setId} odds={box} price={box.cost} coins={coins} waiting={waitingFor(box, shop)}
      me={me} low={low} open={open} openAll={openAll} onEquip={equip} onBack={leave} onDone={onDone} closing={closing} onStage={onUp}
    />
  );
}
