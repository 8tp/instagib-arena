// The account's trade / market gate (level 5, 10 recorded matches, 24 h old),
// read from GET /api/trades. null until known — callers treat unknown as open
// and let the server have the final say.
import { useEffect, useState } from 'react';
import { econ, type TradeGate } from './api';
import type { ItemInstanceWire } from '../game/items/types';

export function useTradeGate(enabled: boolean): TradeGate | null {
  const [gate, setGate] = useState<TradeGate | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void econ.trades().then((r) => {
      if (live && r.ok) setGate(r.gate);
    });
    return () => {
      live = false;
    };
  }, [enabled]);
  return gate;
}

// Whether the Market and Trades tabs are worth showing: the account may trade
// and owns something tradable, or it already has a listing or an open offer.
// Hidden while unknown, so a new player never sees them flash by.
export function useTradingOpen(enabled: boolean, items: readonly ItemInstanceWire[]): boolean {
  const [state, setState] = useState<{ gate: boolean; offers: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void econ.trades().then((r) => {
      if (live) setState(r.ok ? { gate: r.gate.ok, offers: r.incoming.length + r.outgoing.length > 0 } : { gate: true, offers: false });
    });
    return () => {
      live = false;
    };
  }, [enabled]);
  if (!enabled || !state) return false;
  if (state.offers || items.some((i) => i.state === 'listed')) return true;
  return state.gate && items.some((i) => i.tradable && i.state === 'owned');
}
