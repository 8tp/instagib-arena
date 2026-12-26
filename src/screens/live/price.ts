// For how much? What was paid for each kind of item, and a price typed in: what it costs to
// put up, and what comes back when it sells. The Market and one's own car (plaza/Booth.tsx).
import { useEffect, useState } from 'react';
import { econ, type HistoryResp } from '../../economy/api';
import { listingFee, marketFloor, saleNet } from '../../economy/display';
import { MARKET, type ItemInstanceWire } from '../../game/items/types';
import { thingOf } from './shelves';

// Asked once.
const sales = new Map<string, Promise<HistoryResp | null>>();
export function lastSales(def: string): Promise<HistoryResp | null> {
  const asked = sales.get(def) ?? econ.history(def).then((r) => (r.ok ? r : null));
  sales.set(def, asked);
  void asked.then((r) => !r && sales.delete(def));
  return asked;
}
export const forgetSales = (def: string): void => void sales.delete(def);
// The last one like it: a plain hat says nothing about one with an effect.
export const lastLike = (r: HistoryResp, i: ItemInstanceWire): number | null =>
  r.sales.find((s) => s.quality.length === i.quality.length && i.quality.every((q) => s.quality.includes(q)))?.price ?? null;

const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 7);

export type Price = {
  text: string;
  type: (v: string) => void;
  n: number;
  wrong: string | null;
  typed: boolean;
  usual: number | null; // null: not known
  toUsual: () => void;
  last: number | null;
  fee: number;
  net: number;
};
export function usePrice(i: ItemInstanceWire, coins: number, now?: number): Price {
  const least = marketFloor(thingOf(i).tier);
  const [typed, setTyped] = useState<string | null>(null);
  const [usual, setUsual] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => {
    let here = true;
    void lastSales(i.def).then((r) => {
      if (!here || !r) return;
      setUsual(r.suggested);
      setLast(lastLike(r, i));
    });
    return () => { here = false; };
  }, [i]);
  const text = typed ?? String(now ?? Math.max(least, usual ?? least * 2));
  const n = Number(text);
  const wrong = n < least ? `At least ${least.toLocaleString('en-US')}` : n > MARKET.maxPrice ? `At most ${MARKET.maxPrice.toLocaleString('en-US')}` : coins < listingFee(n) ? 'Not enough coins for the fee' : null;
  return { text, type: (v) => setTyped(digits(v)), n, wrong, typed: typed !== null, usual, toUsual: () => setTyped(String(Math.max(least, usual ?? least))), last, fee: listingFee(n), net: saleNet(n) };
}
