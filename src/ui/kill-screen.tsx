// What a kill puts on the screen of whoever it hit, while they are thrown out of their robot
// and flown over to the killer: the killer's Parting Shot (game/parting.ts). One piece per kind,
// and nothing else knows what it looks like: a new one is a line in LAYERS and its rules in
// kill-screen.css.
import './kill-screen.css';
import type { CSSProperties, ReactNode } from 'react';
import type { PartingKind } from '../game/parting';
import { partingArt } from '../game/parting-art';

export const KILL_SCREEN_SEC = 0.95; // all of it is over by then: the killer is in the picture

// ── Shattered: rays from where the shot came through, two broken rings, and the glass between
// them. Always the same; it comes apart in three pieces.
const RAYS = [3, 31, 74, 98, 141, 166, 205, 232, 268, 301, 335];
const RINGS = [0, 52, 128, 250, 620];
const spot = (deg: number, r: number) => `${(Math.cos((deg * Math.PI) / 180) * r).toFixed(1)} ${(Math.sin((deg * Math.PI) / 180) * r).toFixed(1)}`;
const knot = (i: number, k: number) => {
  const n = (i + RAYS.length) % RAYS.length;
  return k ? spot(RAYS[n] + ((n * 47 + k * 29) % 13) - 6, RINGS[k] * (0.86 + ((n * 31 + k * 17) % 9) / 28)) : '0 0';
};
const GLASS = RAYS.flatMap((_, i) => RINGS.slice(1).map((__, k) => ({
  d: `M${knot(i, k)}L${knot(i, k + 1)}L${knot(i + 1, k + 1)}${k ? `L${knot(i + 1, k)}` : ''}Z`,
  tone: (i * 5 + k * 3) % 7, // how the light falls on it
  whole: (i + k) % 4 === 3 && k > 1, // no crack here
  part: Math.floor(i / 4) % 3,
})));
const shattered = (
  <>
    <i className='ks-dark' />
    {[0, 1, 2].map((part) => (
      <svg key={part} className={`ks-glass is-${part}`} viewBox='-400 -400 800 800'>
        {GLASS.filter((g) => g.part === part).map((g) => <path key={g.d} d={g.d} data-tone={g.tone} className={g.whole ? 'is-whole' : undefined} />)}
      </svg>
    ))}
  </>
);

// ── Splat: five splashes, each with the film it leaves as it runs down.
const PAINT: [of: string, x: number, y: number, size: number, turned: boolean][] = [ // the middle of each and how wide, in % of the picture's height
  ['b', 14, 17, 62, true], ['a', 60, 60, 118, false], ['b', 143, 36, 82, false], ['b', 139, 92, 58, true], ['b', 13, 101, 70, false],
];
const splat = PAINT.map(([of, x, y, size, turned], i) => {
  const place = { left: `calc(50% + ${x - 88}vh)`, top: `${y}vh`, width: `${size}vh`, '--art': `url(${partingArt(`splat-${of}`)})`, '--film': `url(${partingArt(`film-${of}`)})`, '--turn': turned ? -1 : 1 } as CSSProperties;
  return [<div key={`f${i}`} className={`ks-film of-${of} is-${i}`} style={place}><b /></div>, <div key={i} className={`ks-paint of-${of} is-${i}`} style={place}><b /></div>];
});

// ── Bite: three bites out of the picture's edge, each a ring of tooth marks, and what fell off.
const any = (n: number) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1; // (always the same)
const BITES = [{ x: 1500, y: 120, r: 285, from: 95, to: 268 }, { x: 40, y: 560, r: 300, from: -92, to: 92 }, { x: 1330, y: 905, r: 262, from: 180, to: 362 }];
const teeth = (b: (typeof BITES)[number], n: number, more: number) => {
  const marks = Array.from({ length: 8 }, (_, i) => {
    const a = ((b.from + ((b.to - b.from) * i) / 7) * Math.PI) / 180, r = b.r * (0.95 + 0.1 * any(n * 9 + i));
    return <circle key={i} cx={b.x + Math.cos(a) * r} cy={b.y + Math.sin(a) * r} r={b.r * 0.235 + more} />;
  });
  return <><circle cx={b.x} cy={b.y} r={b.r + more} />{marks}</>;
};
const VIEW = { viewBox: '0 0 1600 900', preserveAspectRatio: 'xMidYMid slice' };
const bite = BITES.map((b, n) => [
  <svg key={n} className={`ks-bite is-${n}`} {...VIEW}>
    <g className='ks-crust'>{teeth(b, n, 22)}</g>
    <g className='ks-crumb'>{teeth(b, n, 12)}</g>
    <g className='ks-gone'>{teeth(b, n, 0)}</g>
  </svg>,
  <svg key={`c${n}`} className={`ks-bits is-${n}`} {...VIEW}>
    {Array.from({ length: 26 }, (_, i) => {
      const a = ((b.from + (b.to - b.from) * any(i + n * 40)) * Math.PI) / 180, r = b.r * (1.24 + 0.62 * any(i * 3 + n) ** 2), s = 4 + 17 * any(i * 7 + n) ** 3;
      const [x, y] = [b.x + Math.cos(a) * r, b.y + Math.sin(a) * r + 50 * any(i)];
      return <path key={i} d={`M${x - s} ${y - s * 0.3}l${s * 0.8} ${-s * 0.7}l${s * 1.1} ${s * 0.5}l${-s * 0.3} ${s}l${-s * 1.2} ${s * 0.2}Z`} />;
    })}
  </svg>,
]);

// ── Ducks: where each one floats (across, up, how big, in % of the picture's height), which of the
// pictures, to which side it looks. The ones behind first.
const DUCKS: [x: number, up: number, size: number, of: string, turned: boolean][] = [
  [9, 27, 27, 'a', false], [31, 24, 23, 'c', true], [52, 25, 25, 'b', false], [71, 26, 24, 'a', true], [92, 28, 28, 'b', true],
  [20, 9, 34, 'b', true], [41, 8, 31, 'a', false], [62, 7, 33, 'c', false], [82, 9, 35, 'a', true],
  [4, -13, 45, 'a', false], [30, -17, 43, 'c', false], [54, -18, 46, 'a', true], [77, -16, 42, 'b', false], [97, -12, 47, 'a', true],
];

// ── Denied: the rubber comes down, goes up again and leaves its ink.
const DROPS = Array.from({ length: 22 }, (_, i) => { // of ink, round the edge of it
  const a = any(i + 3) * 6.283, far = 1 + 0.16 * any(i * 5);
  return <circle key={i} cx={Math.cos(a) * 640 * far} cy={Math.sin(a) * 270 * far} r={3 + 13 * any(i * 11) ** 3} />;
});

const LAYERS: Record<PartingKind, ReactNode> = {
  red: <><i className='ks-red' /><i className='ks-beat' /></>,
  shattered,
  splat,
  frostbite: <><i className='ks-cold' />{[0, 1, 2, 3].map((i) => <img key={i} className={`ks-ice is-${i}`} src={partingArt('frost')} alt='' />)}</>,
  signal: (
    <>
      {[0, 1, 2, 3].map((i) => <i key={i} className={`ks-bars is-${i}`} />)}
      <i className='ks-snow' style={{ backgroundImage: `url(${partingArt('snow')})` }} />
      <i className='ks-tube' />
      <i className='ks-shut is-top' /><i className='ks-shut is-low' /><i className='ks-line' />
    </>
  ),
  denied: (
    <>
      <i className='ks-paper' />
      <div className='ks-ink'><svg viewBox='-800 -400 1600 800'>{DROPS}</svg><b style={{ maskImage: `url(${partingArt('ink')})` }}>Denied</b></div>
      <div className='ks-rubber'><b>Denied</b></div>
    </>
  ),
  bite,
  ducks: DUCKS.map(([x, up, size, of, turned], i) => <div key={i} className={`ks-duck is-${i % 3}`} style={{ left: `${x}%`, bottom: `${up}vh`, width: `${size}vh` }}><img src={partingArt(`duck-${of}`)} alt='' data-turned={turned || undefined} /></div>),
  swallowed: <><i className='ks-hole' /><img className='ks-swirl' src={partingArt('swirl')} alt='' /></>,
  curtains: <><i className='ks-dim' />{['left', 'right'].map((s) => <i key={s} className={`ks-velvet is-${s}`} style={{ backgroundImage: `url(${partingArt('curtain')})` }} />)}<i className='ks-rail' /></>,
};

// It plays by itself from the moment it is there. With `progress` (0 to 1) it stands still at
// that point of it. `color`: the killer's. `calm`: reduced effects, always the red one. `low`:
// lowest graphics, nothing that has to be mixed with the picture. `bent`: the 3D picture under it
// is being swallowed already (game/swallow.ts), so this one only darkens its edges.
export type KillScreenProps = { kind?: PartingKind; color?: string; progress?: number; calm?: boolean; low?: boolean; bent?: boolean };
export function KillScreen({ kind = 'red', color, progress, calm, low, bent }: KillScreenProps) {
  const still = progress === undefined ? undefined : { animationPlayState: 'paused', animationDelay: `${-progress * KILL_SCREEN_SEC}s` };
  const now = calm ? 'red' : kind;
  return <div className='ks' data-kind={now} data-calm={calm || undefined} data-low={low || undefined} data-bent={bent || undefined} data-still={still && ''} style={{ '--by': color, ...still } as CSSProperties} aria-hidden>{LAYERS[now]}</div>;
}
