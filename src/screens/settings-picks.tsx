// What is picked from pictures on the settings page: the three looks, the colors of maps,
// the hit marker. And the sensitivity of another game.
import { useMemo, useState, type CSSProperties } from 'react';
import type { Settings } from '../app-types';
import clean from '../assets/looks/clean.webp';
import fast from '../assets/looks/fast.webp';
import pretty from '../assets/looks/pretty.webp';
import { sidesOf } from '../game/world/flat-mix';
import { colorsOf, FLAT_LIGHT, FLAT_READY, type FlatColors, type FlatPick } from '../game/world/flat-sets';
import { Color, Row, Select, Slab } from '../kit';
import { LOOK_IDS, lookOf, type LookId, withLook } from '../settings/looks';
import { fromGame, GAMES, inGame, type Game } from '../settings/other-games';
import type { Play } from '../settings/play';
import { HitMark } from './match/Hud';

type Set = (p: Partial<Settings>) => void;

/* ── Pretty, Clean, Fast ──────────────────────────────────────────────── */

const LOOKS: Record<LookId, readonly [name: string, picture: string]> = { pretty: ['Pretty', pretty], clean: ['Clean', clean], fast: ['Fast', fast] };

export function Looks({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const now = lookOf(settings);
  return (
    <div className='s-looks' role='radiogroup' aria-label='Look'>
      {LOOK_IDS.map((id) => {
        const on = id === now;
        const [name, picture] = LOOKS[id];
        return (
          <Slab key={id} mid tone={on ? 'paper' : 'plum'} role='radio' aria-checked={on} sound={on ? 'none' : 'press'} onClick={() => !on && onChange(withLook(settings, id))}>
            <img src={picture} alt='' draggable={false} />
            {name}
          </Slab>
        );
      })}
    </div>
  );
}

/* ── The colors of maps ───────────────────────────────────────────────── */

// A corner of a street in four colors, with somebody in it.
function Scene({ c, light, you }: { c: FlatColors; light: number; you: string }) {
  const sides = `#${sidesOf(c).toString(16).padStart(6, '0')}`;
  const dim = (points: string, k: number) => <path d={points} fill='#000' opacity={k * light} />;
  const [left, right, floor, far] = ['M0 4 36 19V41L0 57z', 'M120 2 88 17V41l32 15z', 'M0 57 36 41H88l32 15V68H0z', 'M36 24H88V41H36z'];
  return (
    <svg viewBox='0 0 120 68' preserveAspectRatio='xMidYMid slice' aria-hidden='true'>
      <path d='M0 0H120V68H0z' fill={c.ceiling} />
      <path d={`${left}${far}${right}`} fill={c.walls} />
      {dim(left, 0.3)}{dim(far, 0.12)}
      <path d={floor} fill={c.floor} />
      {dim('M0 57 36 41H60L30 68H0z', 0.22)}
      <path d='M74 46 80 42H101L99 46z' fill={c.floor} />
      <path d='M74 46H99V59H74z' fill={sides} />
      <path d='M99 46 101 42V53L99 59z' fill={sides} />
      {dim('M99 46 101 42V53L99 59z', 0.4)}
      <path d='M74 46H99V48H74zM99 46 101 42V44L99 48z' fill={c.details} />
      <path d='M36 41H88V42H36z' fill={c.details} opacity='.5' />
      <path d='M54 34.500a3 3 0 0 1 6 0v2l3 2-1 7h-2l-.5 9H55l-.5-9h-2l-1-7 2.500-2z' fill='#5a86b0' stroke={you} strokeWidth='1.600' strokeLinejoin='round' />
    </svg>
  );
}

export function MapColors({ settings, set }: { settings: Settings; set: Set }) {
  const { mapStyle, mapColors, mapOwn, mapLight = FLAT_LIGHT, enemyOutline, enemyOutlineColor } = settings;
  const at = mapStyle !== 'flat' ? 'painted' : (mapColors ?? FLAT_READY[0].id);
  const you = enemyOutline ? enemyOutlineColor : 'none';
  const own = useMemo(() => mapOwn ?? colorsOf({ mapColors }), [mapOwn, mapColors]);
  const shown = colorsOf({ ...settings, mapColors: 'own', mapOwn: own });
  const card = (id: FlatPick | 'own' | 'painted', name: string, picture: React.ReactNode, patch: Partial<Settings>) => {
    const on = id === at;
    return <Slab key={id} mid tone={on ? 'paper' : 'plum'} role='radio' aria-checked={on} sound={on ? 'none' : 'press'} onClick={() => !on && set(patch)}>{picture}{name}</Slab>;
  };
  return (
    <div className='s-maps' role='radiogroup' aria-label='Map colors'>
      {card('painted', 'Painted', <img src={pretty} alt='' draggable={false} />, { mapStyle: undefined })}
      {FLAT_READY.map((f) => card(f.id, f.name, <Scene c={f} light={mapLight} you={you} />, { mapStyle: 'flat', mapColors: f.id }))}
      {card('own', 'Own', <Scene c={shown} light={mapLight} you={you} />, { mapStyle: 'flat', mapColors: 'own', mapOwn: own })}
    </div>
  );
}

/* ── Hit marker ───────────────────────────────────────────────────────── */

const HITS: readonly (readonly [Play['hitMark'], string])[] = [['cross', 'Cross'], ['ring', 'Ring'], ['dots', 'Dots'], ['off', 'Off']];
export function HitShapes({ value, color, onPick }: { value: Play['hitMark']; color: string; onPick: (v: Play['hitMark']) => void }) {
  return (
    <div className='s-shapes s-hits' role='radiogroup' aria-label='Hit marker'>
      {HITS.map(([id, name]) => {
        const on = id === value;
        return (
          <Slab key={id} mid tone={on ? 'paper' : 'plum'} role='radio' aria-checked={on} sound={on ? 'none' : 'press'} onClick={() => !on && onPick(id)}>
            {id === 'off' ? <svg viewBox='0 0 80 80' aria-hidden='true' /> : <HitMark shape={id} color={color} />}
            {name}
          </Slab>
        );
      })}
    </div>
  );
}

/* ── Your sensitivity in another game ─────────────────────────────────── */

export function OtherGame({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [game, setGame] = useState<Game>('source');
  const [text, setText] = useState<string | null>(null);
  const there = inGame(value, game);
  const commit = () => {
    const n = text === null ? NaN : Number.parseFloat(text.replace(',', '.'));
    setText(null);
    if (Number.isFinite(n) && n > 0) onChange(fromGame(n, game));
  };
  return (
    <Row label='Same as in'>
      <Select label='Game' value={game} choices={GAMES} onChange={setGame} />
      <span className='k-field is-num'>
        <input
          aria-label='Sensitivity in that game' inputMode='decimal' value={text ?? String(Number(there.toFixed(3)))} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape' && text !== null) { e.preventDefault(); e.stopPropagation(); setText(null); }
          }}
        />
      </span>
    </Row>
  );
}

// The six crosshair colors' slabs, for any color that is picked from a few.
export function Few({ label, value, colors, onChange }: { label: string; value: string; colors: readonly string[]; onChange: (v: string) => void }) {
  return (
    <div className='s-colors' role='group' aria-label={label}>
      {colors.map((c) => {
        const on = value.toLowerCase() === c;
        return <Slab key={c} small mid tone='paper' aria-pressed={on} aria-label={c} sym={on ? 'check' : undefined} style={{ '--b': c, '--h': c, '--l': `color-mix(in srgb, ${c}, #241630 45%)` } as CSSProperties} onClick={() => onChange(c)} />;
      })}
      <Color label='Any color' value={value} onChange={onChange}>Any</Color>
    </div>
  );
}
