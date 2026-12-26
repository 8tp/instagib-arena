// The Locker with the server behind it. It fills whatever it is put into and
// can be taken away at any moment: what was bought or put on is the server's
// business by then, and the app hears of it through equipNow.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { toast } from '../../deck-core';
import { econ, reasonText, type InventoryResp } from '../../economy/api';
import { equipNow } from '../../economy/equip-bus';
import { loadSeen, saveSeen } from '../../economy/seen';
import { useTradingOpen } from '../../economy/useTradeGate';
import { previewAnnouncerPack, type AnnouncerPackId } from '../../game/audio';
import { skinColorFor } from '../../game/character/skin';
import { CARD_STATS } from '../../game/card-stats';
import { titleById } from '../../game/cosmetics';
import { DEFAULT_LOADOUT } from '../../game/items/catalog';
import type { ItemSlot, Loadout } from '../../game/items/types';
import type { CardPayload } from '../../game/types';
import { useCardEditor, type CardEcon } from '../../profile/use-card-editor';
import { nameFace, nameFit, onNameFace } from '../../ui/name-font';
import { PlayerCard } from '../../ui/player-card';
import { Page } from '../../kit';
import { forgetShop, prepareCases } from '../case/ahead';
import { Locker } from '../Locker';
import { topsOf } from '../locker-art';
import { slabColor, lookColor, type RobotLook } from '../look';
import { drawAhead } from '../pictures';
import type { LockerTab, Thing } from '../locker-data';
import { StageView, type StageHandle } from '../StageView';
import type { Settings } from '../../app-types';
import { lockerFrom, withOn } from './shelves';
import { Sheet } from './ItemArt';

const FONT = "'Sofia Sans Condensed', 'Arial Narrow', system-ui, sans-serif";

export type LockerPageProps = {
  me: { name: string; color?: string; looks?: Loadout };
  low?: boolean; // lowest graphics
  still?: boolean; // reduced effects: no moving robot
  at?: LockerTab;
  onBack: () => void;
  // Market and Trades are only offered when they are listed here.
  go: (door: 'cases' | 'market' | 'trades', what?: string) => void;
  doors?: boolean;
  onSignIn?: () => void; // somebody signed out wants what needs an account
  settings?: Settings; // the voice and the numbers on the card are kept in them
  onSettings?: (s: Settings) => void;
  corner?: ReactNode; // something of yours left of the coins (the vote), in place of the spares
  // The menu has a stage already: the robot on it changes instead of a second one.
  stage?: { handle: { current: StageHandle | null }; onLook: (look: RobotLook) => void };
};

// What the last visit saw, to be there at once the next time.
let last: { name: string; inv: InventoryResp } | null = null;
// Ask for it before it is opened, and draw what it opens with: the hats.
export function prepareLocker(name: string, color?: string): void {
  const draw = (inv: InventoryResp) => drawAhead(topsOf(lockerFrom({ name, color: color ?? skinColorFor(name), inv, fresh: new Set(), voice: undefined, card: null, market: false }), ['hat']));
  if (last?.name === name) return void draw(last.inv);
  void econ.inventory().then((r) => {
    if (!r.ok) return;
    last = { name, inv: r };
    draw(r);
  });
}

const patch = (card: CardPayload, t: Thing | null): CardPayload => {
  if (!t) return card;
  const id = t.id === DEFAULT_LOADOUT[t.part as ItemSlot] ? undefined : t.id;
  if (t.part === 'card') return { ...card, style: t.id };
  if (t.part === 'cardBorder') return { ...card, border: id };
  if (t.part === 'cardFx') return { ...card, fx: id };
  if (t.part === 'emblem') return { ...card, emblem: id };
  if (t.part === 'title') return { ...card, title: titleById(t.id).dynamic ? card.title : titleById(t.id).text };
  if (t.part === 'pin') return { ...card, pins: [...(card.pins ?? []).filter((p) => p !== t.id), t.id].slice(-3) };
  return card;
};

export default function LockerPage({ me, low = false, still = false, at, onBack, go, doors = false, onSignIn, settings, onSettings, stage, corner }: LockerPageProps) {
  const [inv, setInv] = useState<InventoryResp | null>(() => (last?.name === me.name ? last.inv : null));
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [look, setLook] = useState<RobotLook | null>(null);
  const handle = useRef<StageHandle>(null);
  const box = useRef<HTMLDivElement>(null);
  const now = useRef(inv);
  const put = useCallback((change: (i: InventoryResp) => InventoryResp) => {
    if (!now.current) return;
    now.current = change(now.current);
    last = { name: me.name, inv: now.current };
    setInv(now.current);
  }, [me.name]);

  // What they have. What was put on in the meantime stays.
  const color = me.color ?? skinColorFor(me.name);
  const worn = useRef(me.looks);
  useEffect(() => { worn.current = me.looks; }, [me.looks]);
  useEffect(() => {
    let here = true;
    const ask = async (n: number): Promise<void> => {
      const r = await econ.inventory();
      if (!here) return;
      if (!r.ok) {
        if (n < 2) return void setTimeout(() => here && void ask(n + 1), 700 * (n + 1));
        toast(reasonText(r), { tone: 'err' });
        return;
      }
      // Signed out, a robot and a color are kept in this browser.
      const mine: InventoryResp = Object.keys(r.equipped ?? {}).length ? r : { ...r, looks: { ...r.looks, ...worn.current } };
      now.current = mine;
      last = { name: me.name, inv: mine };
      setInv(mine);
      const seen = loadSeen(me.name);
      if (seen) setFresh(new Set(mine.items.filter((i) => !seen.has(i.uid)).map((i) => i.uid)));
    };
    void ask(0);
    return () => {
      here = false;
      if (now.current?.items.length) saveSeen(me.name, new Set(now.current.items.map((i) => i.uid)));
    };
  }, [me.name]);
  useEffect(() => prepareCases(), []);

  const refused = useCallback((why: { status: number; reason?: string }) => {
    if ((why.reason === 'guest' || why.status === 401) && onSignIn) onSignIn();
    else toast(reasonText(why), { tone: 'err' });
  }, [onSignIn]);

  // On at once, and taken back if the server says no. The newest click counts.
  const turn = useRef(0);
  const wear = useCallback(async (t: Thing, token: string | null): Promise<boolean> => {
    const before = now.current;
    if (!before) return false;
    const mine = ++turn.current;
    put((i) => withOn(i, t, token));
    const r = await equipNow(t.part as ItemSlot, token, before.items.find((i) => i.uid === token), refused);
    if (mine !== turn.current) return !!r;
    if (r) put((i) => ({ ...i, equipped: { ...i.equipped, ...r.equipped }, looks: r.equipped && Object.keys(r.equipped).length > 1 ? r.looks : { ...i.looks, ...r.looks } }));
    else put((i) => ({ ...i, equipped: before.equipped, looks: before.looks }));
    return !!r;
  }, [put, refused]);

  const market = useTradingOpen(doors, inv?.items ?? []);

  // The card: which numbers and badges are on it.
  const shim = useMemo<CardEcon>(() => ({
    status: inv ? 'ready' : 'loading', items: inv?.items ?? [], entitlements: inv?.entitlements ?? [], credits: inv?.credits ?? 0, busy: null,
    equip: async () => false, addItem: () => undefined, setBalance: () => undefined,
  }), [inv]);
  const kept = useMemo(() => ({ ...(settings ?? {}), playerName: me.name, looks: inv?.looks ?? me.looks ?? {} }) as Settings, [settings, me.name, me.looks, inv?.looks]);
  const ed = useCardEditor({ econ: shim, settings: kept, onChange: (s) => settings && onSettings?.({ ...settings, cardStats: s.cardStats }) });

  const side = useMemo(() => ({ stats: ed.stats.length ? ed.stats : CARD_STATS.map((s) => ({ key: s.key, label: s.label, value: '', on: false })), pins: ed.pins, feats: ed.feats }), [ed.stats, ed.pins, ed.feats]);
  const voice = settings && onSettings ? settings.announcerPack : undefined;
  const data = useMemo(() => inv && lockerFrom({ name: me.name, color, inv, fresh, voice, card: ed.known ? side : null, market }), [inv, me.name, color, fresh, voice, side, ed.known, market]);

  const equip = (t: Thing) => {
    if (t.part === 'stat') ed.toggleStat(t.id);
    else if (t.part === 'pin') ed.togglePin(t.id);
    else if (t.part === 'announcer') {
      if (settings) onSettings?.({ ...settings, announcerPack: t.id as AnnouncerPackId });
    }
    else if (t.token) void wear(t, t.token);
  };
  const takeOff = (t: Thing) => {
    if (t.part === 'stat') ed.toggleStat(t.id);
    else if (t.part === 'pin') ed.togglePin(t.id);
    else void wear(t, null);
  };
  const buy = async (t: Thing): Promise<boolean> => {
    const r = await econ.buyItem(t.id);
    if (!r.ok) {
      refused(r);
      return false;
    }
    forgetShop();
    put((i) => ({ ...i, credits: r.credits, items: [...i.items, r.item] }));
    return true;
  };
  const turnIn = async (uids: readonly string[]) => {
    const r = await econ.salvage([...uids]);
    if (!r.ok) return refused(r);
    forgetShop();
    const gone = new Set(r.removed);
    put((i) => ({ ...i, credits: r.credits, items: i.items.filter((x) => !gone.has(x.uid)) }));
  };

  // Names in their own font, which arrives when it is first asked for.
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onNameFace(again), []);
  const face = (font: string | undefined): CSSProperties => {
    const f = nameFace(font);
    return f ? { fontFamily: `"${f.family}", ${FONT}`, fontSize: `${nameFit(f, me.name, 800, FONT)}em`, fontSynthesis: 'none' } : {};
  };

  const tried = look ?? data?.you ?? null;
  const onLook = stage?.onLook;
  const onTry = useCallback((l: RobotLook) => { setLook(l); onLook?.(l); }, [onLook]);
  const shade = tried && slabColor(lookColor(tried));
  useEffect(() => {
    if (shade) box.current?.style.setProperty('--k-you', shade);
  }, [shade]);
  return (
    <div ref={box} className='k l-live' aria-busy={!data}>
      {!stage && <StageView place='room' you={tried} stand='.l-stand' live={!still && !low} low={low} turns ref={handle} />}
      {data ? (
        <Locker
          data={data} at={at} onBack={onBack} go={go} equip={equip} takeOff={takeOff} buy={buy}
          sell={doors ? (t) => go('market', t.sells) : undefined} trade={doors ? (t) => go('trades', t.sells) : undefined}
          salvage={(t) => t.spare && void turnIn([t.spare])} salvageSpares={() => data.spares?.uids && void turnIn(data.spares.uids)}
          seenAll={() => { saveSeen(me.name, new Set(inv?.items.map((i) => i.uid))); setFresh(new Set()); }}
          hear={(t) => previewAnnouncerPack(t.id as AnnouncerPackId)} onTry={onTry} stage={stage?.handle ?? handle} face={face}
          card={(t) => <PlayerCard card={patch({ ...ed.card, nameColor: inv!.looks.nameColor?.d }, t)} />}
          sheet={(t) => <Sheet part={t.part} id={t.id} />} corner={corner}
        />
      ) : <Page title='Locker' onBack={onBack} className='l-page' right={corner && <div className='l-corner'>{corner}</div>}>{null}</Page>}
    </div>
  );
}

