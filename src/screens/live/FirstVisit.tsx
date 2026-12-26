// The first visit with the real server behind it: name, robot, a case, go.
//
// Somebody who only looks around leaves nothing behind. The guest is made when
// the case is opened, or at "Yes, play" for a name to play under; what we keep
// is said beside both. A name can turn out to be taken only then: that goes back
// to the first question.
//
// No server, no case, no free robots or colors: that step isn't there, and the
// rest goes on.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nameProblem, type AuthApi } from '../../auth';
import type { Settings } from '../../app-types';
import { econ, type CaseInfo } from '../../economy/api';
import { instLook, instSlot } from '../../economy/display';
import { skinColorFor } from '../../game/character/skin';
import { FREE_COLORS } from '../../game/free-colors';
import { itemDef } from '../../game/items/catalog';
import type { ItemInstanceWire, ItemSlot, Loadout } from '../../game/items/types';
import { askForStart, letMouseGo } from '../../game/kept-mouse';
import { forgetShop } from '../case/ahead';
import type { CaseResult } from '../case/CaseScreen';
import { lookColor, slabColor, type RobotLook } from '../look';
import { GuestNote, Privacy } from '../SignIn';
import { StageView } from '../StageView';
import { Welcome, type WelcomeStep } from '../Welcome';
import { diceName } from './names';

const CaseScreen = lazy(() => import('../case/CaseScreen'));

const NAME = /^[a-zA-Z0-9_]{3,20}$/;
const BAD_NAME: Record<string, string> = { bad_username: '3 to 20 letters, numbers or _', taken: 'Taken', reserved: 'Pick another name', profane: 'Pick another name', not_allowed: 'Pick another name' };
const PATIENCE = 4000; // ms: what the server has to offer by then is offered

type Offer = { box: CaseInfo | null; free: readonly string[] }; // free: robots and colors that are everybody's
const NOTHING: Offer = { box: null, free: [] };

export function FirstVisit({ auth, settings, onSettings, wavedash = false, onSignIn, onDone }: {
  auth: AuthApi;
  settings: Settings;
  onSettings: (change: (s: Settings) => Settings) => void;
  wavedash?: boolean; // their name comes with them, and there is nothing to sign in to
  onSignIn: () => void;
  onDone: (where: 'play' | 'range' | null) => void; // null: skipped
}) {
  const named = auth.account?.username ?? auth.guest?.name ?? null;
  const [name, setName] = useState(named ?? '');
  const [step, setStep] = useState<WelcomeStep | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [refused, setRefused] = useState<{ words: string } | null>(null);
  const known = useRef(!!(auth.account || auth.guest));
  const picked = useRef(new Map<ItemSlot, string>()); // chosen here, slot to id

  // What there is to choose, asked once; the name can be typed meanwhile.
  const [asked] = useState(() => Promise.race([
    Promise.all([econ.cases(), econ.inventory()]).then(([c, i]): Offer => ({
      box: (c.ok && c.cases.find((x) => !x.premium && x.slots.includes('hat'))) || null,
      free: i.ok ? i.entitlements.filter((id) => /^(body|skin)\./.test(id)) : [],
    })),
    new Promise<Offer>((r) => setTimeout(() => r(NOTHING), PATIENCE)),
  ]));
  useEffect(() => {
    let here = true;
    void asked.then((o) => here && setOffer(o));
    return () => { here = false; };
  }, [asked]);

  const looks = settings.looks ?? {};
  const look: RobotLook = { color: skinColorFor(name || 'Guest'), who: name || 'Guest', body: (looks as Record<string, { d: string } | undefined>).body?.d, items: looks };
  const worn = { ...look, color: lookColor(look) };
  const color = slabColor(worn.color);
  useEffect(() => { document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', color); }, [color]);

  const bodies = useMemo(() => (offer?.free ?? []).filter((id) => id.startsWith('body.')).map((id) => ({ id, name: itemDef(id)?.name ?? id })), [offer]);
  const colors = useMemo(() => FREE_COLORS.filter((c) => offer?.free.includes(c.id)), [offer]);
  const steps = useMemo<readonly WelcomeStep[]>(() => [
    ...(named ? [] : ['name' as const]),
    ...(bodies.length > 1 || colors.length > 1 ? ['look' as const] : []),
    ...(offer?.box ? ['case' as const] : []),
    'go',
    // Being given an account on the way doesn't move the steps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [offer]);

  // On this browser at once, and on the server as soon as there is somebody.
  const wear = useCallback(async (slot: ItemSlot, token: string, here: Loadout[ItemSlot]) => {
    onSettings((s) => ({ ...s, looks: { ...s.looks, [slot]: here }, equippedUids: { ...s.equippedUids, [slot]: token } }));
    if (!known.current) return;
    const r = await econ.equip(slot, token);
    if (r.ok) onSettings((s) => ({ ...s, looks: r.looks, equippedUids: r.equipped }));
  }, [onSettings]);

  // From here on the server knows them. False: it didn't work out.
  const become = useCallback(async (): Promise<boolean> => {
    if (known.current) return true;
    const bad = await auth.startGuest(name);
    if (bad) {
      if (BAD_NAME[bad]) setRefused({ words: BAD_NAME[bad] });
      return false;
    }
    known.current = true;
    for (const [slot, id] of picked.current) await wear(slot, `def:${id}`, { d: id });
    return true;
  }, [auth, name, wear]);

  const open = async (): Promise<CaseResult | null> => {
    if (!offer?.box || !(await become())) return null;
    // Today's free one first: the others keep.
    let r = await econ.openCase(offer.box.id, 'daily');
    if (!r.ok && r.reason === 'daily_used') r = await econ.openCase(offer.box.id, 'roll');
    forgetShop();
    return r.ok ? { item: r.item, coins: r.credits, waiting: r.freeRolls } : null;
  };
  const equip = (item: ItemInstanceWire) => void wear(instSlot(item), item.uid, instLook(item));

  const go = async (where: 'play' | 'range') => {
    askForStart();
    // They said what to call them, so that is their name in the match. Without a
    // server they play all the same.
    if (name && !known.current && !(await become()) && !known.current) {
      if (await stillRefused()) return letMouseGo();
    }
    onDone(where);
  };
  const last = useRef(refused);
  useEffect(() => { last.current = refused; }, [refused]);
  const stillRefused = () => new Promise<boolean>((r) => setTimeout(() => r(last.current !== null), 0));

  // Nothing to ask yet: their name is known and the rest is on its way.
  const ready = offer !== null || !named;
  const inCase = step === 'case';
  // All of it once, where the name is typed; after that a word.
  const note = known.current ? null : named ? <GuestNote /> : <Privacy />;
  return (
    <>
      {!inCase && <StageView place='room' you={look} stand='.w-stand' live={!settings.lowSpec && !settings.reducedEffects} low={settings.lowSpec} />}
      {ready && (
        <Welcome
          steps={steps} name={name} look={worn} bodies={bodies} colors={colors} refused={refused}
          onName={async (n) => {
            if (!NAME.test(n)) return BAD_NAME.bad_username;
            setRefused(null);
            if (!known.current) {
              const bad = await nameProblem(n);
              if (bad) return BAD_NAME[bad];
            }
            setName(n);
            await asked;
            return null;
          }}
          onDice={diceName}
          onLook={(c) => {
            const [slot, id] = c.body ? (['body', c.body] as const) : (['dye', colors.find((x) => x.hex === c.color)?.id] as const);
            if (!id) return;
            picked.current.set(slot as ItemSlot, id);
            void wear(slot as ItemSlot, `def:${id}`, { d: id });
          }}
          caseStep={(next, back) => inCase && offer?.box && (
            <Suspense fallback={null}>
              <CaseScreen
                caseId={offer.box.id} title='Free case' odds={offer.box} price={offer.box.cost} coins={0} waiting={1} low={settings.lowSpec}
                me={{ name: name || 'Guest', color: lookColor(look), looks }}
                open={open} onEquip={equip} onBack={back ?? (() => onDone(null))}
                first={{ next, note }}
              />
            </Suspense>
          )}
          nameNote={known.current ? null : <GuestNote />} note={name ? note : null}
          onGo={go} onSignIn={wavedash ? undefined : onSignIn} onSkip={() => onDone(null)} onStep={setStep}
        />
      )}
    </>
  );
}
