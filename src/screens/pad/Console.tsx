// The controller, drawn big, with a street for a screen: both sticks as they are and as the
// game takes them, the triggers, every button that is pressed. What is set by a place on a
// stick or a trigger can be dragged right there; each has a row below too.
import { memo, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import type { Settings } from '../../app-types';
import { glyph, padWord } from '../../pad/glyphs';
import { onPad, padNow, type PadFamily, type PadModel } from '../../pad/now';
import { PadKey } from '../../pad/PadKey';
import { actionsOf, at, BUTTONS, PAD_ACTIONS, PAD_LIMITS, type PadAction, type PadButton, type PadSettings } from '../../pad/settings';
import { curveAt, push } from '../../game/stick-look';
import { feel, usePaint } from './paint';
import { useUnder } from '../settings-live';
import { TryScreen } from './TryScreen';

const [W, H] = [1100, 384];
const R = 80; // a stick all the way
const WALK_FULL = 0.92; // look.ts: walking has no setting for it
const [BAR_AT, BAR] = [88, 172]; // how far a trigger is pulled: from here, so long
type Spot = readonly [x: number, y: number];
type Plan = { sticks: readonly [Spot, Spot]; cross: Spot; face: Spot };
const ACROSS: Plan = { sticks: [[136, 158], [880, 262]], cross: [232, 292], face: [986, 130] };
const LEVEL: Plan = { sticks: [[220, 262], [880, 262]], cross: [114, 132], face: [986, 130] }; // both sticks at the bottom
const FACE = [['y', 0, -36], ['x', -36, 0], ['b', 36, 0], ['a', 0, 36]] as const;
const ARMS = [['up', -13, -40, 26, 27], ['down', -13, 13, 26, 27], ['left', -40, -13, 27, 26], ['right', 13, -13, 27, 26]] as const;
// What is on the back sticks out at the bottom.
const BACKS: Record<PadModel, readonly (readonly [PadButton, number])[]> = {
  '': [], elite: [['p4', 196], ['p3', 282], ['p1', 768], ['p2', 854]], edge: [['p3', 196], ['p1', 282], ['p2', 768], ['p4', 854]], switch2: [['p1', 236], ['p2', 814]],
};
const NONE: (typeof BACKS)[PadModel] = [];
const SHORT: Partial<Record<PadAction, string>> = { gyro: 'Gyro pause', inspect: 'Inspect', gg: '“Good game”', nice: '“Nice shot”', scores: 'Scores' };
export const nameOf = (a: PadAction): string => SHORT[a] ?? PAD_ACTIONS.find((x) => x.id === a)!.label;
const pct = (v: number): string => `${Math.round(v * 100)}%`;

type Drag = 'dead' | 'full' | 'deadMove' | 'trigger' | 'thumb';
const WORD: Record<Exclude<Drag, 'thumb'>, string> = { dead: 'Dead zone', full: 'Full speed at', deadMove: 'Dead zone', trigger: 'Fires at' };

function Well({ x, y, dead, full, grips }: { x: number; y: number; dead: number; full: number; grips?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} data-well>
      <circle className='sc-lip' cy='5' r={R + 10} />
      <circle className='sc-well' r={R + 10} />
      <circle className='sc-way' r={R} />
      <circle className='sc-full' r={R * full} data-fixed={grips ? undefined : ''} />
      <circle className='sc-dead' r={Math.max(2.5, R * dead)} />
      <polyline className='sc-trail' data-trail />
      <path className='sc-rest' data-rest d='M-5 0H5M0-5V5' />
      <circle className='sc-made' data-made r='13' />
      <circle className='sc-raw' data-raw r='5' />
    </g>
  );
}

type BodyProps = { family: PadFamily; model: PadModel; backs: readonly (readonly [PadButton, number])[]; plan: Plan; point: number | null };
// All that is drawn once: a slider only moves what it is about.
const Body = memo(function Body({ family, model, backs, plan, point }: BodyProps) {
  return (
    <>
      {/* Behind the body: the triggers, the shoulders, what is on the back. */}
      {(['lt', 'rt'] as const).map((b, i) => (
        <g key={b} transform={i ? `translate(${W} 0) scale(-1 1)` : undefined}>
          <path className='sc-rim' d='M66-2H262q14 0 14 14V120H40V24Q40-2 66-2z' />
          <rect className='sc-well' x={BAR_AT - 8} y='5' width={BAR + 16} height='26' rx='8' />
          <rect className='sc-pull' data-pull x={BAR_AT} y='11' width='0' height='14' rx='3' />
          {point !== null && <path className='sc-point' d={`M${BAR_AT + BAR * point} 5v26`} />}
        </g>
      ))}
      {(['lb', 'rb'] as const).map((b, i) => <rect key={b} className='sc-top' data-b={at(b)} x={i ? W - BAR_AT - BAR - 8 : BAR_AT - 8} y='36' width={BAR + 16} height='24' rx='8' />)}
      {backs.map(([b, x]) => <rect key={b} className='sc-top' data-b={at(b)} x={x - 4} y='330' width='72' height='52' rx='10' />)}
      <path className='sc-lip' d='M122 72H978q84 0 98 82l18 126q12 92-62 96-42 2-78-24H146q-36 26-78 24-74-4-62-96l18-126q14-82 98-82z' />
      <path className='sc-body sc-rim' d='M122 64H978q84 0 98 82l18 126q12 92-62 96-42 2-78-24H146q-36 26-78 24-74-4-62-96l18-126q14-82 98-82z' />
      <rect className='sc-lip' x='311' y='70' width='478' height='276' rx='12' />
      {([['lt', 44, 2], ['rt', 1024, 2], ['lb', 157, 37], ['rb', 909, 37]] as const).map(([b, x, y]) => (
        <svg key={b} x={x} y={y} width={b[1] === 't' ? 32 : 34} height={b[1] === 't' ? 32 : 22} viewBox={b[1] === 't' ? '0 0 32 32' : '0 5 32 22'} className='pad-key' data-b={b[1] === 't' ? at(b) : undefined} dangerouslySetInnerHTML={{ __html: glyph(family, b) }} />
      ))}
      {backs.map(([b, x]) => <svg key={b} x={x + 20} y='351' width='24' height='24' viewBox='0 0 32 32' className='pad-key' dangerouslySetInnerHTML={{ __html: glyph(family, b) }} />)}
      {([['view', 276, 100], ['touch', 276, 140], ['menu', 824, 100], ['home', 824, 140]] as const).filter(([b]) => b !== 'touch' || family !== 'xbox' || model !== 'elite').map(([b, x, y]) => (
        <svg key={b} x={x - 15} y={y - 15} width='30' height='30' viewBox='0 0 32 32' className='pad-key' data-b={at(b)} dangerouslySetInnerHTML={{ __html: glyph(family, b) }} />
      ))}
      {FACE.map(([b, dx, dy]) => (
        <svg key={b} x={plan.face[0] + dx - 19} y={plan.face[1] + dy - 19} width='38' height='38' viewBox='0 0 32 32' className='pad-key' data-b={at(b)} dangerouslySetInnerHTML={{ __html: glyph(family, b) }} />
      ))}
      <g transform={`translate(${plan.cross[0]} ${plan.cross[1]})`}>
        <path className='sc-cross' d='M-13-36q0-4 4-4H9q4 0 4 4V-13H36q4 0 4 4V9q0 4-4 4H13V36q0 4-4 4H-9q-4 0-4-4V13H-36q-4 0-4-4V-9q0-4 4-4H-13z' />
        {ARMS.map(([b, x, y, w, h]) => <rect key={b} className='sc-arm' data-b={at(b)} x={x} y={y} width={w} height={h} rx='4' />)}
      </g>
    </>
  );
});

export function Console({ pad, put, settings, family }: { pad: PadSettings; put: (p: Partial<PadSettings>) => void; settings: Settings; family: PadFamily }) {
  const there = useSyncExternalStore(onPad, () => padNow.tools?.here() ?? false);
  const model = useSyncExternalStore(onPad, () => padNow.model);
  const backs = useSyncExternalStore(onPad, () => padNow.tools?.backs() ?? false) ? BACKS[model] : NONE;
  const svg = useRef<SVGSVGElement>(null);
  const trails = useRef<[number, number][][]>([[], []]);
  const was = useRef(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<Drag | null>(null);
  const [said, setSaid] = useState<{ b: PadButton; n: number } | null>(null);
  useEffect(() => { feel.pad = pad; }, [pad]);
  useEffect(() => () => { feel.thumb = null; }, []);
  useUnder(svg);
  const plan = family === 'playstation' ? LEVEL : ACROSS;
  const does = actionsOf(pad.binds);

  usePaint(() => {
    const el = svg.current;
    const values = feel.there ? padNow.tools!.now.values : null;
    if (!el) return;
    let down = 0;
    BUTTONS.forEach((b, i) => { if ((values?.[i] ?? 0) >= (b === 'lt' || b === 'rt' ? pad.trigger : 0.5)) down |= 1 << i; });
    if (down !== was.current) {
      for (const g of el.querySelectorAll<SVGElement>('[data-b]')) g.classList.toggle('is-on', (down & (1 << Number(g.dataset.b))) !== 0);
      const news = down & ~was.current;
      if (news) setSaid((s) => ({ b: BUTTONS[Math.log2(news & -news)], n: (s?.n ?? 0) + 1 }));
      was.current = down;
    }
    el.querySelectorAll<SVGElement>('[data-pull]').forEach((p, i) => p.setAttribute('width', (Math.min(1, values?.[at(i ? 'rt' : 'lt')] ?? 0) * BAR).toFixed(1)));
    el.querySelectorAll<SVGElement>('[data-well]').forEach((g, i) => {
      const [x, y] = [feel.axes[2 * i], feel.axes[2 * i + 1]];
      const [rx, ry] = [feel.rest[2 * i], feel.rest[2 * i + 1]];
      const far = Math.hypot(x, y) || 1;
      const k = i ? push(x, y, pad.dead, pad.full) : push(x, y, pad.deadMove, WALK_FULL);
      const made = (i ? curveAt(pad.curve, k) : k) / far;
      const put_ = (q: string, a: number, b: number) => g.querySelector(q)!.setAttribute('transform', `translate(${(a * R).toFixed(1)} ${(b * R).toFixed(1)})`);
      put_('[data-raw]', x + rx, y + ry);
      put_('[data-made]', x * made, y * made);
      put_('[data-rest]', rx, ry);
      g.classList.toggle('is-off', Math.hypot(rx, ry) > 0.015);
      const t = trails.current[i];
      t.push([(x + rx) * R, (y + ry) * R]);
      if (t.length > 16) t.shift();
      g.querySelector('[data-trail]')!.setAttribute('points', t.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' '));
    });
  });
  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(null), 1600);
    return () => window.clearTimeout(t);
  }, [said]);

  // ── With the mouse ──
  const place = (e: PointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const what = ([x, y]: [number, number]): Drag | null => {
    if (y < 32 && ((x > BAR_AT - 10 && x < BAR_AT + BAR + 10) || (x > W - BAR_AT - BAR - 10 && x < W - BAR_AT + 10))) return model === 'switch2' ? null : 'trigger';
    const [l, r] = plan.sticks.map(([a, b]) => Math.hypot(x - a, y - b));
    if (l < R + 12) return l < R * pad.deadMove + 9 ? 'deadMove' : null;
    if (r > R + 12) return null;
    return r < R * pad.dead + 9 ? 'dead' : Math.abs(r - R * pad.full) < 9 ? 'full' : 'thumb';
  };
  const set = (k: Drag, [x, y]: [number, number]): void => {
    if (k === 'thumb') {
      const [dx, dy] = [(x - plan.sticks[1][0]) / R, (y - plan.sticks[1][1]) / R];
      const far = Math.max(1, Math.hypot(dx, dy));
      feel.thumb = { x: dx / far, y: dy / far };
      return;
    }
    const [cx, cy] = plan.sticks[k === 'deadMove' ? 0 : 1];
    const v = k === 'trigger' ? (x < W / 2 ? x - BAR_AT : W - BAR_AT - x) / BAR : Math.hypot(x - cx, y - cy) / R;
    const [min, max, step] = PAD_LIMITS[k];
    const to = Math.min(max, Math.max(min, Math.round(v / step) * step));
    if (Math.abs(to - pad[k]) > step / 2) put({ [k]: Number(to.toFixed(2)) });
  };
  const word = drag ?? over;
  const wordAt = word === 'trigger' ? null : word === 'deadMove' ? plan.sticks[0] : plan.sticks[1];

  return (
    <div className='sc' tabIndex={0} role='group' aria-label='Try it' data-pad='sticks' data-does='' data-drag={word ?? undefined}>
      <svg
        ref={svg} viewBox={`0 0 ${W} ${H}`} data-there={there || undefined} aria-hidden='true'
        onPointerDown={(e) => {
          const p = place(e);
          const k = e.button ? null : what(p);
          if (!k) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(k);
          set(k, p);
        }}
        onPointerMove={(e) => (drag ? set(drag, place(e)) : setOver(what(place(e))))}
        onPointerUp={() => { setDrag(null); feel.thumb = null; }}
        onPointerCancel={() => { setDrag(null); feel.thumb = null; }}
        onPointerLeave={() => setOver(null)}
      >
        <Body family={family} model={model} backs={backs} plan={plan} point={model === 'switch2' ? null : pad.trigger} />
        <Well x={plan.sticks[0][0]} y={plan.sticks[0][1]} dead={pad.deadMove} full={WALK_FULL} />
        <Well x={plan.sticks[1][0]} y={plan.sticks[1][1]} dead={pad.dead} full={pad.full} grips />
        {plan.sticks.map(([x, y], i) => <circle key={i} className='sc-click' data-b={at(i ? 'rs' : 'ls')} cx={x} cy={y} r={R + 6} />)}
        {word && word !== 'thumb' && (
          <text className='sc-word' x={wordAt ? wordAt[0] : 292} y={wordAt ? wordAt[1] + (word === 'full' ? 34 : R * pad[word] + 26) : 25} textAnchor={wordAt ? 'middle' : 'start'}>{WORD[word]} {pct(pad[word])}</text>
        )}
      </svg>
      <div className='sc-screen'>
        <TryScreen settings={settings} />
        {pad.assist && pad.gyro && <span className='sc-tag'>No aim assist with gyro</span>}
        {there && said && said.b !== 'home' && <span key={said.n} className='sc-said'><PadKey family={family} b={said.b} />{does[at(said.b)] ? nameOf(does[at(said.b)]!) : `${padWord(family, said.b)}: nothing`}</span>}
        {!there && <span className='sc-said is-wait'>Press any button on your controller</span>}
      </div>
    </div>
  );
}
