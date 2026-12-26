// A keyboard for the pad: names, a friend, a room code, a line in the chat. Every letter
// goes into the field at once, as if it was typed there.
import { useEffect, useRef, useState } from 'react';
import { Slab } from '../kit';
import { key, setValue } from './keys';
import type { PadMenu } from './menu';
import { padNow } from './now';
import { PadKey } from './PadKey';
import { openPanel } from './panel';
import './panel.css';
import { usePad } from './use';

type Field = HTMLInputElement | HTMLTextAreaElement;
const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl_', 'zxcvbnm'];
const NUMBERS = ['123', '456', '789'];

function Keyboard({ field, menu, close }: { field: Field; menu: PadMenu; close: () => void }) {
  usePad();
  const { family } = padNow;
  const [text, setText] = useState(field.value);
  const [big, setBig] = useState(/characters/i.test(field.autocapitalize));
  const box = useRef<HTMLDivElement>(null);
  const numbers = /numeric|decimal|tel/.test(field.inputMode) || field.type === 'number';
  const put = (to: string) => {
    if (field.maxLength > 0 && to.length > field.maxLength) return;
    setValue(field, to);
    window.setTimeout(() => setText(field.value), 0);
  };
  const erase = () => put(field.value.slice(0, -1));
  const space = () => put(`${field.value} `);
  const done = () => {
    close();
    // What Enter does there.
    if (!key(field, 'Enter') && field.isConnected) field.form?.requestSubmit();
  };
  const latest = useRef({ erase, space, done });
  useEffect(() => { latest.current = { erase, space, done }; });
  useEffect(() => {
    menu.typing = { erase: () => latest.current.erase(), space: () => latest.current.space(), done: () => latest.current.done() };
    if (numbers) setValue(field, '');
    box.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    return () => { menu.typing = null; };
  }, [menu, field, numbers]);
  const letter = (c: string) => (
    <Slab key={c} small mid className='pad-kb-key' data-first={c === (numbers ? '5' : 'g') ? '' : undefined} onClick={() => put(field.value + (big ? c.toUpperCase() : c))}>{big ? c.toUpperCase() : c}</Slab>
  );
  const delKey = <Slab small mid sound='back' className='pad-kb-key is-wide' aria-label='Delete' onClick={erase}><PadKey family={family} b='x' /><Erase /></Slab>;
  const doneKey = <Slab small mid sound='go' tone='yellow' className='pad-kb-key is-done' onClick={done}>Done<PadKey family={family} b='menu' /></Slab>;
  return (
    <div ref={box} className={`pad-kb ${numbers ? 'is-numbers' : ''}`} role='dialog' aria-modal='true' aria-label='Keyboard'>
      <p className='pad-kb-text' data-empty={text ? undefined : ''}><span>{text || field.placeholder || field.getAttribute('aria-label') || ''}</span><i /></p>
      {numbers ? (
        <>
          {NUMBERS.map((r) => <div key={r}>{[...r].map(letter)}</div>)}
          <div>{letter('.')}{letter('0')}{letter('-')}</div>
          <div>{delKey}{doneKey}</div>
        </>
      ) : (
        <>
          {ROWS.slice(0, 3).map((r) => <div key={r}>{[...r].map(letter)}</div>)}
          <div>
            <Slab small mid tone={big ? 'paper' : 'plum'} sound='toggle' className='pad-kb-key is-wide' aria-label='Capitals' aria-pressed={big} onClick={() => setBig(!big)}><Caps /></Slab>
            {[...ROWS[3]].map(letter)}
            {delKey}
          </div>
          <div>
            {[...',.!?'].map(letter)}
            <Slab small mid className='pad-kb-key is-space' aria-label='Space' onClick={space}><PadKey family={family} b='y' />Space</Slab>
            {doneKey}
          </div>
        </>
      )}
    </div>
  );
}
const Caps = () => <svg viewBox='0 0 26 26' aria-hidden='true'><path d='M13 2l11 11h-6v5H8v-5H2zM8 20.500h10V24H8z' /></svg>;
const Erase = () => <svg viewBox='0 0 26 26' aria-hidden='true'><path fillRule='evenodd' d='M9 4h15v18H9L1 13zM12 8.800l-2 2 2.300 2.200L10 15.200l2 2 2.300-2.200 2.200 2.200 2-2-2.200-2.200 2.200-2.200-2-2-2.200 2.200z' /></svg>;

export function typeInto(field: Field, menu: PadMenu): void {
  if (field.disabled || field.readOnly) return;
  openPanel(field, (close) => <Keyboard field={field} menu={menu} close={close} />);
}
