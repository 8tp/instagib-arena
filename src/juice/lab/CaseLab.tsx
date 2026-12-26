// ?juicelab=case&tier=common..unobtainable&def=<item id>
//   &waiting=3 (free ones) &all (open all) &repeat=32 &case=hat
//   &ending=dead,stays,over,back (how the ring stops, one after another)
import { useEffect, useMemo } from 'react';
import CaseScreen, { type CaseResult } from '../../screens/case/CaseScreen';
import { casePoolFor, vaultUnobtainables } from '../../game/items/catalog';
import { CASES, type CaseId, type ItemInstanceWire, type Tier } from '../../game/items/types';
import { drawDeck } from '../../screens/case/deck';
import type { CaseStage } from '../../screens/case/stage';
import type { Ending } from '../../screens/case/spin';
import { after } from '../loop';
import { lab, labLow, labQuery } from './handle';

let uid = 0;
const mint = (def: string, tier: Tier): ItemInstanceWire =>
  ({ uid: `lab-${uid++}`, def, tier, quality: [], attrs: {}, origin: 'case', createdAt: 0, serial: 1, bound: false }) as unknown as ItemInstanceWire;

export default function CaseLab() {
  const id = (labQuery.get('case') ?? 'hat') as CaseId;
  const c = CASES.find((x) => x.id === id) ?? CASES[0];
  const tiers = (labQuery.get('tier') ?? '').split(',').filter(Boolean) as Tier[];
  const defs = (labQuery.get('def') ?? '').split(',').filter(Boolean);
  const start = Number(labQuery.get('waiting') ?? 1);
  const state = useMemo(() => ({ n: 0, left: start, coins: 1240 }), [start]);
  const make = (i: number): ItemInstanceWire => {
    const pool = casePoolFor(c.slots);
    const tier = tiers.length ? tiers[i % tiers.length] : undefined;
    let def = pool.find((d) => d.id === defs[i % Math.max(1, defs.length)]);
    if (!def && tier) {
      const of = (tier === 'unobtainable' ? vaultUnobtainables() : pool).filter((d) => d.tier === tier);
      def = of[Math.floor(Math.random() * of.length)];
    }
    def ??= drawDeck(c, 1)[0].def;
    return mint(def.id, def.tier);
  };
  // Rolled up front, so every picture is there before the clock is touched.
  const items = useMemo(() => Array.from({ length: 12 }, (_, i) => make(i)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const endings = (labQuery.get('ending') ?? '').split(',').filter(Boolean) as Ending[];
  const roll = (): CaseResult => {
    if (endings.length && lab.stage) (lab.stage as CaseStage).ending = endings[state.n % endings.length];
    const item = items[state.n++ % items.length];
    if (state.left > 0) state.left--;
    else state.coins -= c.cost;
    // With `all`, only the second one is a repeat.
    const repeat = labQuery.has('all') && state.n !== 2 ? null : Number(labQuery.get('repeat') ?? 0) || null;
    if (repeat) state.coins += repeat;
    return { item, coins: state.coins, waiting: state.left, repeat };
  };
  const wait = <T,>(v: T) => new Promise<T>((r) => after(60, () => r(v))); // on the lab's clock
  useEffect(() => {
    lab.play = () => document.querySelector<HTMLElement>(labQuery.has('all') ? '.cs-acts .k-slab:nth-child(2)' : '.cs-acts [data-anchor="open"]')?.click();
    lab.again = () => document.querySelector<HTMLElement>('.cs-acts [data-anchor="again"]')?.click();
    lab.skip = () => document.querySelector<HTMLElement>('.cs-page')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  }, []);
  return (
    <CaseScreen
      caseId={id} title={c.name.replace(/ Case$/, ' case')} odds={c} price={c.cost} coins={state.coins} waiting={start} low={labLow}
      me={{ name: 'biscuit', color: '#a4dd2b', looks: { finish: { d: 'gun.gold' }, beam: { d: 'rail.cyan' } } }}
      open={() => wait(roll())}
      openAll={() => wait(Array.from({ length: state.left }, roll))}
      onEquip={() => undefined} onBack={() => undefined}
      onStage={(s) => {
        lab.stage = s;
        void s.pics.loadAll(items.map((x) => x.def));
        void s.pics.settled().then(() => (lab.ready = true));
      }}
    />
  );
}
