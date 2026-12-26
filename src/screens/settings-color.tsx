// Your own four colors of a flat map, picked on the page: which part, a field of every hue
// from soft to strong, and how light. The field is painted with what the map gets (own
// colors stay as fair as the sets, world/flat-sets.ts), so what is under the knob is true.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Settings } from '../app-types';
import { colorsOf, fairOwn, lumOf, OWN_LIGHT, OWN_STRONG, rgbOf, type FlatColors, type Rgb } from '../game/world/flat-sets';
import { kitSfx } from '../kit/sfx';

const PARTS = [['walls', 'Walls'], ['floor', 'Floor'], ['ceiling', 'Ceiling'], ['details', 'Edges']] as const;
type Part = keyof FlatColors;
const strongest = (part: Part) => (part === 'details' ? 255 : OWN_STRONG);

// hue 0 to 360, strength 0 to 1, light 0 to 255 → '#rrggbb', less strong where light or dark leaves no room.
function mix(part: Part, hue: number, strength: number, light: number): string {
  const pure = [5, 3, 1].map((n) => { const k = (n + hue / 60) % 6; return 1 - Math.max(0, Math.min(1, k, 4 - k)); }) as Rgb;
  const tint = pure.map((v) => (v - lumOf(pure)) * strength * strongest(part));
  const room = Math.min(1, (255 - light) / Math.max(1, ...tint), light / Math.max(1, ...tint.map((v) => -v)));
  return `#${tint.map((v) => Math.round(light + v * room).toString(16).padStart(2, '0')).join('')}`;
}
function unmix(part: Part, hex: string): { hue: number | null; strength: number; light: number } {
  const [r, g, b] = rgbOf(hex);
  const most = Math.max(r, g, b);
  const spread = most - Math.min(r, g, b);
  const hue = spread < 3 ? null : ((most === r ? (g - b) / spread : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4) * 60 + 360) % 360;
  return { hue, strength: Math.min(1, spread / strongest(part)), light: lumOf([r, g, b]) };
}

const [W, H] = [60, 14];
export function OwnColors({ settings, set }: { settings: Settings; set: (p: Partial<Settings>) => void }) {
  const [part, setPart] = useState<Part>('walls');
  const [gray, setGray] = useState(0); // the hue of a gray one: where it was left
  const field = useRef<HTMLCanvasElement>(null);
  const held = useRef(0); // how light it is stays put while the knob is dragged
  const picked = settings.mapOwn ?? colorsOf(settings);
  const shown = colorsOf(settings);
  const { hue, strength, light } = unmix(part, shown[part]);
  const { enemyOutline, enemyOutlineColor, enemyBright, enemyColor } = settings;
  const { walls, floor, ceiling, details } = picked;

  useEffect(() => {
    const x = field.current?.getContext('2d');
    if (!x) return;
    const image = x.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const hex = mix(part, ((i % W) / W) * 360, 1 - Math.floor(i / W) / (H - 1), light);
      const got = fairOwn({ walls, floor, ceiling, details, [part]: hex }, { enemyOutline, enemyOutlineColor, enemyBright, enemyColor });
      image.data.set([...rgbOf(got[part]), 255], i * 4);
    }
    x.putImageData(image, 0, 0);
  }, [part, light, walls, floor, ceiling, details, enemyOutline, enemyOutlineColor, enemyBright, enemyColor]);

  const pick = (h: number, s: number, l = light) => {
    setGray(h);
    const own = { ...picked, [part]: mix(part, h, s, l) };
    set({ mapOwn: { ...own, [part]: fairOwn(own, settings)[part] } });
  };
  const at = hue ?? gray;
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture(e.pointerId);
      held.current = light;
    } else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect();
    const to = (v: number) => Math.max(0, Math.min(1, v));
    pick(to((e.clientX - b.left) / b.width) * 359.9, 1 - to((e.clientY - b.top) / b.height), held.current);
  };
  const [least, most] = OWN_LIGHT[part];
  const name = PARTS.find(([id]) => id === part)![1];
  return (
    <div className='s-own'>
      <div className='s-parts' role='radiogroup' aria-label='Own colors'>
        {PARTS.map(([id, label]) => (
          <button
            key={id} type='button' className='k-slab k-s k-mid' role='radio' aria-checked={id === part}
            style={{ '--b': shown[id], '--h': shown[id], '--l': `color-mix(in srgb, ${shown[id]}, #241630 45%)`, '--c': lumOf(rgbOf(shown[id])) > 118 ? 'var(--k-ink)' : 'var(--k-cream)' } as CSSProperties}
            onPointerEnter={kitSfx.hover} onClick={() => { if (id !== part) { kitSfx.press(); setPart(id); } }}
          >
            <span className='k-name'>{label}</span>
          </button>
        ))}
      </div>
      <div
        className='s-field' role='slider' tabIndex={0} aria-label={`${name}, color`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(at)} aria-valuetext={shown[part]}
        onPointerDown={drag} onPointerMove={drag}
        onKeyDown={(e) => {
          const by = ({ ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] } as Record<string, [number, number]>)[e.key];
          if (!by) return;
          e.preventDefault();
          pick((at + by[0] + 360) % 360, Math.max(0, Math.min(1, strength + by[1])));
        }}
      >
        <canvas ref={field} width={W} height={H} />
        <i style={{ left: `${(at / 360) * 100}%`, top: `${(1 - strength) * 100}%`, background: shown[part] }} />
      </div>
      <input
        className='k-slider s-lightness' type='range' aria-label={`${name}, how light`} min={least} max={most} step={1} value={Math.round(light)}
        style={{ '--from': mix(part, at, strength, least), '--mid': mix(part, at, strength, (least + most) / 2), '--to': mix(part, at, strength, most) } as CSSProperties}
        onChange={(e) => pick(at, strength, Number(e.target.value))}
      />
    </div>
  );
}
