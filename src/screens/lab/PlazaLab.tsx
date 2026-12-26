// The Plaza's cards and the trade window, with a street behind them instead of the real place.
// ?uilab=plaza plays through: E asks, and a made-up person answers and trades by themselves.
// &show=near|asked|list|offer|ready|many|out|fell|sure|surely|less|swap|other|nothing|limit|done; &big: a
// Locker of 200 things; &chat: people talking. battle, battle-in|new|no|show|won|lost|even: a case battle
// (&still=ms after a burst: it stops there). &live: the real room, over a connection of its
// own (somebody else has to be there); &name= who you are.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { econ } from '../../economy/api';
import type { HubServerMessage } from '../../game/hub/protocol';
import { HubBattle } from '../../game/hub/battle-talk';
import { HubTalk } from '../../game/hub/talk';
import type { ItemInstanceWire } from '../../game/items/types';
import type { ChatLine, HubHud } from '../../game/types';
import { Slab } from '../../kit';
import { Toasts } from '../../kit';
import { Chat } from '../live/Chat';
import { slabColor } from '../look';
import { drawNameTag } from '../match/name-tag';
import Plaza from '../plaza/Plaza';
import { pilesOf } from '../plaza/things';
import type { Who } from '../plaza/Stand';
import { StageView } from '../StageView';
import { PeopleLab } from './PeopleLab';
import { madeUpBattle } from './battle-sample';
import { line, live } from './plaza-live';
import { MadeUp, MANY, MINE, THEIRS, THEM, YOU, YOUR_CARD } from './plaza-sample';
import asked from './plaza/asked.webp';
import meet from './plaza/meet.webp';
import offer from './plaza/offer.webp';
import outP from './plaza/out.webp';
import shake from './plaza/shake.webp';
import sure from './plaza/sure.webp';

// Where people's heads are in those pictures, of 1440 x 810: you, them, the rest.
const TWO = [['biscuit', '#a4dd2b', 445, 146], ['Juniper', '#cb6a80', 1028, 166]] as const;
const SCENES = {
  near: { src: meet, heads: [['Juniper', '#cb6a80', 716, 350], ['dot', '#cf5a3a', 30, 330], ['Kettle', '#e3bd80', 568, 226], ['plumtree', '#5a86b0', 1088, 330], ['pancake', '#ece4d6', 1172, 338]] },
  asked: { src: asked, heads: [['biscuit', '#a4dd2b', 888, 326], ['Kettle', '#e3bd80', 462, 360]] },
  offer: { src: offer, heads: TWO },
  out: { src: outP, heads: TWO },
  sure: { src: sure, heads: TWO },
  done: { src: shake, heads: [['biscuit', '#a4dd2b', 612, 200], ['Juniper', '#cb6a80', 838, 212]] },
} as const;
const BOTS = new Set(['Kettle', 'pancake']);

function Tag({ name, color, x, y }: { name: string; color: string; x: number; y: number }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const c = drawNameTag(name, { pointer: color, bot: BOTS.has(name), color: BOTS.has(name) ? '#d8cbd9' : undefined });
    c.style.cssText = 'display:block;height:calc(42 * var(--u));width:auto';
    box.current?.replaceChildren(c);
  }, [name, color]);
  return <span ref={box} style={{ position: 'absolute', left: `${x / 14.4}%`, top: `${y / 8.1}%`, translate: '-50% -100%' }} />;
}

const TALK = [line(1, 'plumtree', 'anyone up for the course?'), line(2, 'dot', 'one sec, that hat over there is ridiculous'), line(3, 'plumtree', 'the wizard one? I want it'), line(4, 'Kettle_fan', 'race you to the roof'), line(5, 'dot', 'ok go')];

// ── A made-up person who trades by themselves ──
function madeUp(want: string, big: boolean, alone: boolean, talk: HubTalk): () => void {
  const m = MINE;
  const t = THEIRS;
  const mine = big ? [...Object.values(m), ...MANY] : Object.values(m);
  const half = (items: ItemInstanceWire[], coins = 0) => ({ items, coins });
  const good = half([m.kabuto, m.jetpack], 400);
  const START: Record<string, [ReturnType<typeof half>, ReturnType<typeof half>]> = {
    many: [half(mine.slice(0, 7), 1200), half(Object.values(t).slice(0, 6), 2500)], surely: [half(mine.slice(0, 7), 1200), half(Object.values(t).slice(0, 6), 2500)],
    less: [good, half([t.party])], nothing: [half([m.kabuto], 400), half([])], limit: [half([m.kabuto], 1240), half([t.wizard], 150)],
  };
  const [a, b] = START[want] ?? (['near', 'asked', 'list'].includes(want) ? [half([]), half([])] : [good, half([t.wizard, t.midas], want === 'fell' ? 400 : 150)]);
  let up: MadeUp;
  let later = 0;
  const soon = (ms: number, f: () => void) => { window.clearTimeout(later); if (alone) later = window.setTimeout(f, ms); };
  const hear = (x: HubServerMessage) => { window.setTimeout(() => talk.hear(x), 30); };
  const start = () => {
    up = new MadeUp(mine, hear, a, b);
    up.you.wished = [m.viking.uid];
    up.after = (x) => {
      if (x.type === 'hub-offer' && up.they.items.length < 2) soon(1400, () => up.change(up.they, { items: [...up.they.items, up.they.items.length ? t.midas : t.wizard], coins: up.they.coins }));
      if (x.type === 'hub-ready' && x.on) soon(900, () => up.ready(up.they, true));
      if (x.type === 'hub-confirm') soon(1200, () => up.sure(up.they));
      if (x.type === 'hub-close' || (x.type === 'hub-confirm' && alone)) a.items = b.items = [];
    };
    up.open();
  };
  talk.plug((x) => {
    if (x.type === 'hub-ask') {
      hear({ type: 'hub-asked', id: 1, to: x.to, name: THEM.name, until: Date.now() + 20_000 });
      soon(1200, start);
    } else if (x.type === 'hub-answer') { if (x.yes) start(); } else up?.take(x);
  });
  talk.meets([{ id: THEM.id, seat: 1, name: THEM.name, looks: THEM.looks, trades: true }, { id: 'you', seat: 0, name: YOU.name, looks: YOU.look.items }]);
  const ask = () => talk.hear({ type: 'hub-ask', id: 2, from: { id: 'you', name: YOU.name, friend: false, card: YOUR_CARD }, until: Date.now() + 20_000 });
  // For pictures: something the other one does.
  const does: Record<string, () => void> = {
    asked: ask,
    out: () => up.change(up.they, half([t.wizard], up.they.coins)),
    fell: () => up.change(up.they, { items: up.they.items, coins: 150 }),
    swap: () => { up.change(up.they, half([t.midas], 150)); up.warn = [{ kind: 'swapped', uid: t.plain.uid, was: t.wizard.uid, quality: [], wasQuality: ['unusual'] }]; up.change(up.they, half([t.plain, t.midas], 150)); },
    ready: () => up.ready(up.they, true),
    unready: () => up.ready(up.they, false),
    sure: () => { up.ready(up.you, true); up.ready(up.they, true); },
    says: () => up.say('they', 'add'),
    done: () => { up.sure(up.they); up.sure(up.you); },
  };
  const jump = (e: Event) => does[(e as CustomEvent<string>).detail]?.();
  window.addEventListener('plaza', jump);
  if (!['near', 'asked', 'list'].includes(want) && !want.startsWith('battle')) {
    start();
    if (want === 'less') up!.warn = [{ kind: 'much_more', give: 2860, get: 60 }];
    if (want === 'nothing') up!.warn = [{ kind: 'nothing' }];
    if (want === 'other') does.swap();
    if (['sure', 'surely', 'less', 'other', 'nothing', 'done'].includes(want)) does.sure();
    if (want === 'done') does.done();
    if (want === 'offer') does.says();
    if (['out', 'fell', 'swap', 'ready'].includes(want)) window.setTimeout(does[want], 700);
  } else if (want === 'asked') ask();
  return () => { window.removeEventListener('plaza', jump); window.clearTimeout(later); };
}

export default function PlazaLab() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  const real = q.has('live');
  const want = q.get('show') ?? 'near';
  const still = q.get('still');
  const [talk] = useState(() => new HubTalk());
  const now = useSyncExternalStore(talk.watch, talk.get);
  const [battle] = useState(() => new HubBattle());
  const { terms, fight } = useSyncExternalStore(battle.watch, battle.get);
  const [done, setDone] = useState(want === 'done');
  const [me, setMe] = useState('you');
  const [you, setYou] = useState<Who>({ you: YOU.look, name: q.get('name') ?? YOU.name });
  const [chat, setChat] = useState<ChatLine[]>(() => (q.has('chat') ? TALK : []));
  const [writing, setWriting] = useState(false);
  const big = q.has('big');
  const alone = !q.has('show'); // the other one does something too

  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.look.color));
    const off = talk.on((e) => { if (e.kind === 'end') setDone(e.end.why === 'done'); if (e.kind === 'open') setDone(false); });
    const stop = real ? live(talk, (l) => setChat((c) => [...c, l].slice(-5)), setMe) : madeUp(want, big, alone, talk);
    if (real) void econ.inventory().then((r) => { if (r.ok) setYou((y) => ({ ...y, you: { ...y.you, items: r.looks } })); });
    return () => { off(); stop(); };
  }, [talk, real, want, big, alone]);
  useEffect(() => (want.startsWith('battle') ? madeUpBattle(want, battle, still === null ? null : Number(still)) : undefined), [want, battle, still]);
  useEffect(() => {
    if (!done || !alone) return;
    const t = window.setTimeout(() => setDone(false), 4600);
    return () => window.clearTimeout(t);
  }, [done, alone]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'KeyY' && !talk.now.trade) setWriting(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [talk]);

  // Whoever is there and trades stands before you.
  const other = [...now.people.values()].find((p) => p.id !== me && p.trades);
  const facing: HubHud['facing'] = other && !['asked', 'list'].includes(want) && !now.asks.length ? { id: other.id, name: other.name, bot: false } : null;
  const scene = fight ? 'sure' : terms ? 'offer' : now.trade ? (now.trade.locked ? 'sure' : now.out.length || now.fell ? 'out' : 'offer') : done ? 'done' : now.asks.length ? 'asked' : 'near';
  const { src, heads } = SCENES[scene];
  const onTrade = useCallback((open: boolean) => { if (open) setWriting(false); }, []);
  const things = useMemo(() => (real ? null : { yours: pilesOf(big ? [...Object.values(MINE), ...MANY] : Object.values(MINE)), theirs: pilesOf(Object.values(THEIRS)) }), [real, big]);
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: `#4a3a5c url(${src}) 50% 50% / 100% 100% no-repeat` }}>
      <div style={{ position: 'absolute', width: 2, height: 2, opacity: 0, overflow: 'hidden' }}><StageView place='room' you={YOU.look} stand='.none' live={false} low /></div>
      {heads.map(([name, color, x, y]) => !(scene === 'near' && name === THEM.name) && !real && <Tag key={name} name={name} color={color} x={x} y={y} />)}
      {want === 'list' && <PeopleLab n={Number(q.get('n') ?? 12)} src={meet} />}
      <Plaza talk={talk} battle={battle} fightKey='KeyB' facing={facing} you={you} playing={!writing} onTrade={onTrade} things={things} />
      {(q.has('chat') || real) && <Chat chat={{ open: writing, lines: chat }} onSend={() => setWriting(false)} onCancel={() => setWriting(false)} />}
      <Toasts />
      {alone && !real && !now.trade && (
        <div style={{ position: 'absolute', left: '3%', top: '3%', zIndex: 60 }}><Slab small onClick={() => window.dispatchEvent(new CustomEvent('plaza', { detail: 'asked' }))}>Be asked</Slab></div>
      )}
    </div>
  );
}
