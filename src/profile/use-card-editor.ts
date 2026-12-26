// The card editor without its looks: your card as it would look now, what can
// be put on it, trying things on, and saving. A screen only draws this.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Account } from '../auth';
import type { Settings } from '../app-types';
import { econ as api, type CardSheet } from '../economy/api';
import type { ItemInstanceWire, ItemSlot } from '../game/items/types';
import { PIN_MAX, type AchievementWire } from '../game/achievements';
import { CARD_STATS, cleanStatKeys, DEFAULT_CARD_STATS, MAX_CARD_STATS, statsFrom, type CardNumbers } from '../game/card-stats';
import { rankedTierName } from '../game/constants';
import { titleById } from '../game/cosmetics';
import { DEFAULT_LOADOUT } from '../game/items/catalog';
import { placementTitle } from '../game/ranked';
import type { CardPayload } from '../game/types';
import { CARD_SLOTS, cardOptions, type CardOption, type CardSlot } from './card-options';

const NONE: readonly AchievementWire[] = [];
const NO_NUMBERS: CardNumbers = { kills: 0, deaths: 0, wins: 0, games: 0, streak: 0, headshots: 0, accuracy: 0, rating: null };

export type CardEditor = {
  card: CardPayload; // with whatever is being tried on
  options: (slot: CardSlot) => CardOption[];
  equipped: (slot: CardSlot) => string;
  shown: (slot: CardSlot) => string; // tried on, or equipped
  tryOn: (slot: CardSlot, id: string | null) => void; // anything, owned or not; null = put it back
  equip: (slot: CardSlot, id: string) => Promise<boolean>;
  buy: (slot: CardSlot, id: string) => Promise<boolean>; // name colours, for ⛁; equips it too
  credits: number;
  stats: { key: string; label: string; value: string; on: boolean }[];
  toggleStat: (key: string) => void; // a fourth replaces the first
  pins: string[];
  earned: AchievementWire[]; // what can be pinned
  feats: readonly AchievementWire[]; // all of them, earned or not
  known: boolean; // the numbers and badges are here
  togglePin: (id: string) => void;
  guest: boolean;
  busy: boolean;
};

// What the Locker around it knows and can do.
export type CardEcon = {
  status: 'loading' | 'ready' | 'error' | 'guest';
  items: ItemInstanceWire[];
  entitlements: readonly string[];
  credits: number;
  equip: (slot: ItemSlot, token: string | null) => Promise<boolean>;
  addItem: (it: ItemInstanceWire) => void;
  setBalance: (b: { credits?: number; freeRolls?: number }) => void;
  busy: string | null;
};
export function useCardEditor({ econ, settings, onChange, account }: { econ: CardEcon; settings: Settings; onChange: (s: Settings) => void; account?: Account }): CardEditor {
  const [sheet, setSheet] = useState<CardSheet | null>(null);
  const [tries, setTries] = useState<Partial<Record<CardSlot, string>>>({});
  const [buying, setBuying] = useState(false);
  const guest = econ.status === 'guest';
  // The numbers picked in this browser, for an account that never saved any.
  const [local] = useState(() => cleanStatKeys(settings.cardStats));
  useEffect(() => {
    if (guest) return;
    let live = true;
    void api.card().then((r) => {
      if (!live || !r.ok) return;
      setSheet(r.saved || !local?.length ? r : { ...r, prefs: { ...r.prefs, stats: local } });
    });
    return () => {
      live = false;
    };
  }, [guest, local]);

  const equipped = useCallback((slot: CardSlot): string => settings.looks?.[slot]?.d ?? DEFAULT_LOADOUT[slot], [settings.looks]);
  const shown = useCallback((slot: CardSlot): string => tries[slot] ?? equipped(slot), [tries, equipped]);
  const tryOn = useCallback((slot: CardSlot, id: string | null) => {
    setTries((t) => {
      const n = { ...t };
      if (id) n[slot] = id;
      else delete n[slot];
      return n;
    });
  }, []);
  const lists = useMemo(() => new Map(CARD_SLOTS.map(({ slot }) => [slot, cardOptions(slot, econ)])), [econ.entitlements, econ.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const options = useCallback((slot: CardSlot) => lists.get(slot) ?? [], [lists]);

  const equip = async (slot: CardSlot, id: string): Promise<boolean> => {
    const o = options(slot).find((x) => x.id === id);
    if (!o?.token) return false;
    const ok = await econ.equip(slot, o.token);
    if (ok) tryOn(slot, null);
    return ok;
  };
  const buy = async (slot: CardSlot, id: string): Promise<boolean> => {
    setBuying(true);
    try {
      const r = await api.buyItem(id);
      if (!r.ok) return false;
      econ.addItem(r.item);
      econ.setBalance({ credits: r.credits });
      const ok = await econ.equip(slot, r.item.uid);
      if (ok) tryOn(slot, null);
      return ok;
    } finally {
      setBuying(false);
    }
  };

  const numbers = sheet?.numbers ?? NO_NUMBERS;
  const picked = sheet?.prefs.stats ?? local ?? [...DEFAULT_CARD_STATS];
  const pins = sheet?.prefs.pins ?? [];
  const save = (prefs: Partial<CardSheet['prefs']>) => {
    if (!sheet) return;
    const next = { ...sheet, saved: true, prefs: { ...sheet.prefs, ...prefs } };
    setSheet(next);
    void api.saveCard(next.prefs).then((r) => setSheet((s) => s && { ...s, prefs: r.ok ? r.prefs : sheet.prefs }));
  };
  const swap = (list: readonly string[], id: string, max: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-max));

  const title = titleById(shown('title'));
  const standing = numbers.rating != null ? rankedTierName(numbers.rating) : numbers.placing ? placementTitle(numbers.placing) : '';
  const part = (slot: CardSlot) => (shown(slot) === DEFAULT_LOADOUT[slot] ? undefined : shown(slot));
  const card: CardPayload = {
    name: account?.username ?? sheet?.card?.name ?? settings.playerName ?? 'Player',
    level: sheet?.card?.level ?? 1,
    style: shown('card'),
    stats: statsFrom(picked, numbers),
    title: title.dynamic === 'ranked' ? (standing && equipped('title') === title.id && sheet?.card?.title) || standing : title.text,
    verified: !!account?.isVerified,
    admin: !!account?.isAdmin,
    border: part('cardBorder'),
    fx: part('cardFx'),
    emblem: part('emblem'),
    font: part('nameFont'),
    nameColor: part('nameColor'),
    pins,
  };

  return {
    feats: sheet?.feats.list ?? NONE, known: !!sheet,
    card, options, equipped, shown, tryOn, equip, buy, credits: econ.credits, guest, busy: !!econ.busy || buying,
    stats: CARD_STATS.map((s) => ({ key: s.key, label: s.label, value: s.from(numbers), on: picked.includes(s.key) })),
    toggleStat: (key) => {
      const stats = swap(picked, key, MAX_CARD_STATS);
      save({ stats });
      onChange({ ...settings, cardStats: stats });
    },
    pins,
    earned: sheet?.feats.list.filter((a) => a.at) ?? [],
    togglePin: (id) => save({ pins: swap(pins, id, PIN_MAX) }),
  };
}
