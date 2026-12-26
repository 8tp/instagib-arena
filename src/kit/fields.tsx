import { useEffect, useId, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { padNow, type PadSign } from '../pad/now';
import { usePad } from '../pad/use';
import { kitSfx } from './sfx';
import { Slab } from './Slab';
import { Sym, type SymbolName } from './symbols';

type RowProps = { label: string; note?: ReactNode; changed?: boolean; onReset?: () => void; off?: boolean };

function Name({ id, label, changed, onReset, note }: RowProps & { id: string }) {
  return (
    <span className='k-row-name'>
      <span id={id}>{label}</span>
      {changed && onReset && <Slab small className='k-reset' sym='undo' aria-label={`Reset ${label}`} onClick={onReset}>Reset</Slab>}
      {note && <small>{note}</small>}
    </span>
  );
}

// One thing to set: its name, "Reset" once it was changed, and the control at the right.
export function Row({ children, ...p }: RowProps & { children: ReactNode }) {
  const id = useId();
  return (
    <div className={`k-row ${p.off ? 'is-off' : ''}`} role='group' aria-labelledby={id}>
      <Name id={id} {...p} />
      {children}
    </div>
  );
}

// Only the track, for a row that already has a name.
export function Track({ label, value, min, max, step, onChange, show, off, first }: { first?: boolean; label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: (v: number) => string; off?: boolean }) {
  const at = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return <input className='k-slider' type='range' data-first={first || undefined} aria-label={label} aria-valuetext={show?.(value)} title={show?.(value)} min={min} max={max} step={step} value={value} disabled={off} style={{ '--at': `${at}%` } as CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />;
}

// Name and number above, the track below. The number can be typed too.
export function Slider({ value, min, max, step, onChange, show, ...p }: RowProps & {
  value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: (v: number) => string;
}) {
  const id = useId();
  const { label, off } = p;
  const [text, setText] = useState<string | null>(null);
  const digits = String(step).split('.')[1]?.length ?? 0;
  const commit = () => {
    const n = text === null ? NaN : Number.parseFloat(text.replace(',', '.'));
    setText(null);
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
  };
  return (
    <div className={`k-row k-slide ${off ? 'is-off' : ''}`} role='group' aria-labelledby={id}>
      <Name id={id} {...p} />
      <input
        className='k-num-in' aria-label={`${label}, type a number`} inputMode='decimal' disabled={off}
        value={text ?? (show ? show(value) : value.toFixed(digits))}
        onFocus={(e) => { setText(value.toFixed(digits)); requestAnimationFrame(() => e.target.select()); }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape' && text !== null && text !== value.toFixed(digits)) { e.preventDefault(); e.stopPropagation(); setText(null); }
        }}
      />
      <Track label={label} value={value} min={min} max={max} step={step} onChange={onChange} show={show} off={off} />
    </div>
  );
}

// Esc takes back what was typed; with nothing typed it is the page's.

// A whole number, typed or stepped with the arrow keys.
export function NumberRow({ value, min, max, step, onChange, ...p }: RowProps & { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const fit = (n: number) => Math.min(max, Math.max(min, n));
  const commit = () => {
    const n = text === null ? NaN : Number.parseInt(text, 10);
    setText(null);
    if (Number.isFinite(n)) onChange(fit(n));
  };
  return (
    <Row {...p}>
      <span className='k-field is-num'>
        <input
          aria-label={p.label} inputMode='numeric' disabled={p.off} value={text ?? String(value)}
          onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            const by = { ArrowUp: step, ArrowDown: -step }[e.key];
            if (by) { e.preventDefault(); setText(null); onChange(fit(value + by)); }
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape' && text !== null) { e.preventDefault(); e.stopPropagation(); setText(null); }
          }}
        />
      </span>
    </Row>
  );
}

export function Toggle({ label, on, onChange, off }: { label: string; on: boolean; onChange: (v: boolean) => void; off?: boolean }) {
  return (
    <button type='button' role='switch' className='k-switch' aria-checked={on} aria-label={label} disabled={off} onPointerEnter={kitSfx.hover} onClick={() => { kitSfx.toggle(); onChange(!on); }}>
      <span className={on ? 'k-fill' : 'k-plum'}>{on ? 'On' : 'Off'}</span>
    </button>
  );
}

export function Switch({ on, onChange, ...p }: RowProps & { on: boolean; onChange: (v: boolean) => void }) {
  return <Row {...p}><Toggle label={p.label} on={on} onChange={onChange} off={p.off} /></Row>;
}

export type Choice<T extends string | number> = { id: T; label: string; off?: boolean; sym?: SymbolName };

// Up to four short choices, all visible.
export function Pick<T extends string | number>({ label, value, choices, onChange }: { label: string; value: T; choices: readonly Choice<T>[]; onChange: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = choices.findIndex((c) => c.id === value);
    const to = (i + step + choices.length) % choices.length;
    onChange(choices[to].id);
    box.current?.querySelectorAll<HTMLElement>('[role=radio]')[to]?.focus();
  };
  return (
    <div ref={box} className='k-pick' role='radiogroup' aria-label={label} onKeyDown={onKey}>
      {choices.map((c, i) => {
        const on = c.id === value;
        return (
          <Slab key={c.id} role='radio' sym={c.sym} aria-checked={on} disabled={c.off} tabIndex={on || (i === 0 && !choices.some((x) => x.id === value)) ? 0 : -1} tone={on ? 'paper' : 'plum'} sound={on ? 'none' : 'press'} onClick={() => !on && onChange(c.id)}>
            {c.label}
          </Slab>
        );
      })}
    </div>
  );
}

// Many choices: a slab that opens a list.
export function Select<T extends string | number>({ label, value, choices, onChange, off }: { label: string; value: T; choices: readonly Choice<T>[]; onChange: (v: T) => void; off?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [at, setAt] = useState(0);
  const now = () => choices.findIndex((c) => c.id === value);
  // The current one stays on top, so the list skips it.
  const step = (from: number, by: number) => {
    for (let i = from + by; i >= 0 && i < choices.length; i += by) if (i !== now() && !choices[i].off) return i;
    return from === now() ? choices.findIndex((c, i) => i !== now() && !c.off) : from;
  };
  const show = () => {
    const r = box.current?.getBoundingClientRect();
    setUp(!!r && r.bottom + 260 > window.innerHeight && r.top > window.innerHeight / 2);
    setAt(step(now(), 1));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  }, [open, at]);
  const take = (i: number) => {
    const c = choices[i];
    if (!c || c.off) return;
    setOpen(false);
    if (c.id !== value) { kitSfx.press(); onChange(c.id); }
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); take(at); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(step(at, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(step(at, -1)); }
    else if (e.key.length === 1) {
      const i = choices.findIndex((c) => c.id !== value && !c.off && c.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) setAt(i);
    }
  };
  return (
    <div className='k-select' ref={box} onKeyDown={onKey}>
      <Slab small role='combobox' aria-label={label} aria-haspopup='listbox' aria-expanded={open} aria-controls={id} aria-activedescendant={open ? `${id}-${at}` : undefined} disabled={off} count={<Sym name='down' />} onClick={() => (open ? setOpen(false) : show())}>
        {choices.find((c) => c.id === value)?.label ?? ''}
      </Slab>
      {open && (
        <ul ref={list} id={id} className={`k-list ${up ? 'is-up' : ''}`} role='listbox' aria-label={label}>
          {choices.map((c, i) => c.id !== value && (
            <li key={c.id} id={`${id}-${i}`} role='option' aria-selected={false} aria-disabled={c.off || undefined} className={i === at ? 'at' : ''} onPointerMove={() => setAt(i)} onClick={() => take(i)}>{c.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Press it, then press the new key; Esc keeps the old one. With `mouse` a mouse
// button works too: a left click only on the key itself, and only if `left`.
export function KeyField({ label, value, show, onChange, mouse, left }: {
  label: string; value: string; show: (code: string) => string; onChange: (code: string) => void; mouse?: boolean; left?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  const el = useRef<HTMLButtonElement>(null);
  const tell = useRef(onChange);
  useEffect(() => { tell.current = onChange; }, [onChange]);
  useEffect(() => {
    if (!ask) return;
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    // Capture phase, so neither the game nor the page sees this press.
    const onKey = (e: globalThis.KeyboardEvent) => {
      stop(e);
      setAsk(false);
      if (e.code !== 'Escape') tell.current(e.code);
    };
    const onMouse = (e: globalThis.MouseEvent) => {
      const here = el.current?.contains(e.target as Node);
      if (e.button === 0 && !(here && left)) {
        if (!here) setAsk(false); // on the key: its own click ends it
        return;
      }
      stop(e);
      setAsk(false);
      tell.current(`Mouse${e.button}`);
      // The click, menu or page-back that follows this press belongs to it.
      const after = ['mouseup', 'click', 'auxclick', 'contextmenu'];
      for (const t of after) window.addEventListener(t, stop, true);
      window.addEventListener('mouseup', () => window.setTimeout(() => {
        for (const t of after) window.removeEventListener(t, stop, true);
      }, 50), { capture: true, once: true });
    };
    window.addEventListener('keydown', onKey, true);
    if (mouse) window.addEventListener('mousedown', onMouse, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
    };
  }, [ask, mouse, left]);
  return (
    <Slab ref={el} small className='k-key' tone={ask ? 'yellow' : 'plum'} mid aria-label={`${label}: ${ask ? 'press a key' : show(value)}`} onClick={() => setAsk(!ask)} onBlur={() => setAsk(false)}>
      {ask ? 'Press a key' : show(value)}
    </Slab>
  );
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0) as [number, number, number];
// Where each name ends, in degrees round the color wheel.
const HUES: readonly (readonly [number, string])[] = [[14, 'Red'], [42, 'Orange'], [68, 'Yellow'], [94, 'Lime'], [155, 'Green'], [178, 'Teal'], [198, 'Cyan'], [252, 'Blue'], [290, 'Purple'], [342, 'Pink'], [360, 'Red']];
function colorName(hex: string): string {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [light, spread] = [(most + least) / 2, most - least];
  if (light < 0.09) return 'Black';
  if (light > 0.95) return 'White';
  if (spread < 0.07 || spread / most < 0.12) return light > 0.86 ? 'White' : 'Gray';
  const hue = ((most === r ? (g - b) / spread : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4) * 60 + 360) % 360;
  const name = HUES.find(([end]) => hue <= end)![1];
  if (/Orange|Red/.test(name) && light < 0.38 && hue > 8 && hue < 45) return 'Brown';
  return light < 0.27 ? `Dark ${name.toLowerCase()}` : light > 0.76 ? `Light ${name.toLowerCase()}` : name;
}
const bright = (hex: string) => {
  const [r, g, b] = rgbOf(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 118;
};

// A slab in the color itself; pressing it opens the system's color picker.
export function Color({ label, value, onChange, children, className = '' }: { label: string; value: string; onChange: (hex: string) => void; children?: ReactNode; className?: string }) {
  return (
    <label className={`k-slab k-s k-color ${className}`} style={{ '--b': value, '--h': value, '--l': `color-mix(in srgb, ${value}, #241630 45%)`, '--c': bright(value) ? 'var(--k-ink)' : 'var(--k-cream)', '--ac': 'currentColor' } as CSSProperties} onPointerEnter={kitSfx.hover}>
      <input type='color' aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className='k-name'>{children ?? colorName(value)}</span>
    </label>
  );
}

// A key that can't be changed, or a hint: flat, so it doesn't look pressable. While they
// use a controller it is that one's button (`pad`: which; Esc, Enter, Space and digits
// are known), or nothing. Every key a page names goes through here. `plain`: in a sentence.
// `code`: that button presses this key for as long as the hint is there.
export function Cap({ children, pad, plain, code }: { children: ReactNode; pad?: PadSign; plain?: boolean; code?: string }) {
  const on = usePad();
  const what = pad ?? (/^(Enter|Esc|Space|Tab|[1-4])$/.test(String(children)) ? (children as PadSign) : '');
  useEffect(() => {
    padNow.shown[what] = (padNow.shown[what] ?? 0) + 1;
    if (code) padNow.keys[what] = code;
    return () => {
      padNow.shown[what]--;
      if (code) delete padNow.keys[what];
    };
  }, [what, code]);
  if (!on) return plain ? <>{children}</> : <kbd className='k-cap'>{children}</kbd>;
  const svg = padNow.sign?.(what);
  return svg ? <kbd className='k-cap is-pad' dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}

export function TextField({ label, value, onChange, wrong, hideLabel, action, ...rest }: {
  label: string; value: string; onChange: (v: string) => void; wrong?: string | null; hideLabel?: boolean; action?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const id = useId();
  return (
    <div className='k-label'>
      {!hideLabel && <label className='k-x' htmlFor={id}>{label}</label>}
      <div className={`k-field ${wrong ? 'is-wrong' : ''}`}>
        <input id={id} aria-label={hideLabel ? label : undefined} aria-invalid={!!wrong} aria-describedby={wrong ? `${id}-w` : undefined} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
        {action}
      </div>
      {wrong && <span className='k-wrong k-x' id={`${id}-w`} role='alert'>{wrong}</span>}
    </div>
  );
}
