// The bigger things on the Settings page: test pictures, crosshair shapes, codes.

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { CrosshairConfig, Settings } from '../app-types';
import causeway from '../assets/maps/causeway.webp';
import lounge from '../assets/maps/lounge.webp';
import { previewHit } from '../game/audio';
import { Slab, TextField } from '../kit';
import { DEFAULT_CROSSHAIR } from '../settings/codec';
import type { HitSound, Play } from '../settings/play';
import { Crosshair } from './Crosshair';
import { HitMark } from './match/Hud';
import { usePicture } from './pictures';

const STREET = '/ui/aim.webp';
const PLACES = [{ id: 'Street', src: STREET }, { id: 'Bright', src: lounge }, { id: 'Dark', src: causeway }] as const;
const ZOOMS = [1, 2, 4] as const;

// Real pieces of maps, one mid, one bright, one dark, to see the crosshair on.
// Pressed, it shows and sounds a hit; so does another marker.
export function AimPicture({ cfg, hit, sound, volume }: { cfg: CrosshairConfig; hit: { shape: Play['hitMark']; color: string }; sound: HitSound; volume: number }) {
  const [at, setAt] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [n, setN] = useState(0);
  const { shape, color } = hit;
  const [was, setWas] = useState(`${shape}${color}`);
  if (was !== `${shape}${color}`) {
    setWas(`${shape}${color}`);
    setN(n + 1);
  }
  return (
    <div className='s-aim'>
      <img src={PLACES[at].src} alt='' draggable={false} />
      <span style={{ scale: String(ZOOMS[zoom]) }}><Crosshair cfg={cfg} />{n > 0 && <HitMark key={n} shape={shape} color={color} />}</span>
      <button type='button' className='s-aim-hit' aria-label='Try a hit' onClick={() => { setN(n + 1); if (sound !== 'off') previewHit(sound, volume); }} />
      <Slab small mid className='s-aim-place' aria-label={`Behind it: ${PLACES[at].id}`} onClick={() => setAt((at + 1) % PLACES.length)} sym='next'>{PLACES[at].id}</Slab>
      <Slab small mid className='s-aim-zoom' aria-label={`Size of the picture: ${ZOOMS[zoom]} times`} onClick={() => setZoom((zoom + 1) % ZOOMS.length)} sym='search'>{ZOOMS[zoom]}x</Slab>
    </div>
  );
}

const SHAPES: readonly { id: string; is: (c: CrosshairConfig) => boolean; cfg: Partial<CrosshairConfig>; show: Partial<CrosshairConfig> }[] = [
  { id: 'Gap', is: (c) => /cross/.test(c.style) && c.gap > 0, cfg: { style: 'cross', size: 6, thickness: 2, gap: 4, dotSize: 0 }, show: { style: 'cross', size: 12, thickness: 4, gap: 8 } },
  { id: 'Plus', is: (c) => /cross/.test(c.style) && c.gap === 0, cfg: { style: 'cross', size: 8, thickness: 2, gap: 0, dotSize: 0 }, show: { style: 'cross', size: 20, thickness: 4, gap: 0 } },
  { id: 'Dot', is: (c) => c.style === 'dot', cfg: { style: 'dot', size: 0, thickness: 2, gap: 0, dotSize: 3 }, show: { style: 'dot', dotSize: 6 } },
  { id: 'Circle', is: (c) => c.style === 'circle', cfg: { style: 'circle', size: 6, thickness: 2, gap: 4, dotSize: 0 }, show: { style: 'circle', size: 8, gap: 7, thickness: 4 } },
];

export function Shapes({ cfg, onPick }: { cfg: CrosshairConfig; onPick: (c: Partial<CrosshairConfig>) => void }) {
  return (
    <div className='s-shapes' role='group' aria-label='Shape'>
      {SHAPES.map((s) => {
        const on = s.is(cfg);
        return (
          <Slab key={s.id} mid tone={on ? 'paper' : 'plum'} aria-pressed={on} sound={on ? 'none' : 'press'} onClick={() => !on && onPick(s.cfg)}>
            <Crosshair cfg={{ ...DEFAULT_CROSSHAIR, ...s.show, outline: false, color: on ? '#241630' : '#fbf0dc' }} />
            {s.id}
          </Slab>
        );
      })}
    </div>
  );
}

// Copy a code, or take one. The buttons say how it went.
export function Codes({ copy, paste }: { copy: () => string; paste: (text: string) => boolean }) {
  const [copied, setCopied] = useState(false);
  const [took, setTook] = useState<boolean | null>(null);
  const [slot, setSlot] = useState<string | null>(null); // the browser won't read the clipboard: paste it here
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const soon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setCopied(false);
      setTook(null);
    }, 1800);
  };
  const take = (text: string) => {
    const ok = paste(text);
    setTook(ok);
    if (ok) setSlot(null);
    soon();
  };
  return (
    <div className='s-codes'>
      <div className='s-acts'>
        <Slab
          small sym={copied ? 'check' : 'copy'}
          onClick={() => {
            const code = copy();
            const ask = navigator.clipboard?.writeText(code) ?? Promise.reject(new Error('no clipboard'));
            ask.then(() => { setCopied(true); soon(); }, () => setSlot(code));
          }}
        >
          {copied ? 'Copied' : 'Copy code'}
        </Slab>
        <Slab
          small sym={took ? 'check' : 'paste'}
          onClick={() => {
            const ask = navigator.clipboard?.readText?.() ?? Promise.reject(new Error('no clipboard'));
            ask.then((text) => (text.trim() ? take(text) : setSlot('')), () => setSlot(''));
          }}
        >
          {took === null ? 'Paste code' : took ? 'Done' : 'Not a code'}
        </Slab>
      </div>
      {slot !== null && (
        <TextField
          label='Code' hideLabel autoFocus value={slot} placeholder='Paste it here' spellCheck={false} autoComplete='off' onFocus={(e) => e.target.select()}
          onChange={(v) => {
            setSlot(v);
            if (v.trim().length > 12) take(v);
          }}
        />
      )}
    </div>
  );
}

// Another player as they will look in a match: their color and outline.
export function EnemyPicture({ settings }: { settings: Settings }) {
  const { enemyBright, enemyColor, enemyOutline, enemyOutlineColor, enemyOutlineWidth } = settings;
  const pic = usePicture({ kind: 'robot', look: { color: enemyBright ? enemyColor : '#5a86b0', items: {} }, turn: 0.4 });
  const w = enemyOutlineWidth;
  const line = enemyOutline ? [[w, 0], [-w, 0], [0, w], [0, -w]].map(([x, y]) => `drop-shadow(${x}px ${y}px 0 ${enemyOutlineColor})`).join(' ') : '';
  return (
    <div className='s-aim s-enemy' style={{ '--glow': enemyBright ? 1.25 : 1 } as CSSProperties}>
      <img src={STREET} alt='' draggable={false} />
      {pic && <img className='s-enemy-robot' src={pic.src} alt='' draggable={false} style={{ filter: `brightness(var(--glow)) ${line}` }} />}
    </div>
  );
}
