// The browser's color window belongs to the mouse. This one doesn't.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Slab } from '../kit';
import { hsvOf, hexOf } from './color';
import { setValue } from './keys';
import { openPanel } from './panel';
import './panel.css';

function Colors({ field, close }: { field: HTMLInputElement; close: () => void }) {
  const [c, setC] = useState(() => hsvOf(field.value));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('input')?.focus({ preventScroll: true }); }, []);
  const put = (n: [number, number, number]) => {
    setC(n);
    setValue(field, hexOf(...n));
  };
  const [h, s, v] = c;
  const bar = (label: string, at: 0 | 1 | 2, max: number, step: number, track: string) => (
    <label className='pad-mix-row'>
      <span>{label}</span>
      <input type='range' min={0} max={max} step={step} value={c[at]} aria-label={label} style={{ '--track': track, '--dot': hexOf(...c) } as CSSProperties}
        onChange={(e) => { const n = [...c] as [number, number, number]; n[at] = Number(e.target.value); put(n); }} />
    </label>
  );
  return (
    <div ref={box} className='pad-kb pad-mix' role='dialog' aria-modal='true' aria-label={field.getAttribute('aria-label') ?? 'Color'}>
      <div className='pad-mix-now' style={{ background: hexOf(...c) }} />
      {bar('Color', 0, 360, 1, 'linear-gradient(90deg, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)')}
      {bar('Strong', 1, 100, 1, `linear-gradient(90deg, ${hexOf(h, 0, v)}, ${hexOf(h, 100, v)})`)}
      {bar('Bright', 2, 100, 1, `linear-gradient(90deg, #000, ${hexOf(h, s, 100)})`)}
      <div className='k-acts'><Slab tone='yellow' sound='go' onClick={close}>Done</Slab></div>
    </div>
  );
}
export const paintInto = (field: HTMLInputElement): void => {
  if (!field.disabled) openPanel(field, (close) => <Colors field={field} close={close} />);
};
