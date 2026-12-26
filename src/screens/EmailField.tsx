// An email address, with a hint when it looks like a slip.
import { Slab, Sym, TextField } from '../kit';
import { meantEmail } from './email-hint';

export function EmailField({ label, value, onChange, wrong, first }: { label: string; value: string; onChange: (v: string) => void; wrong?: string | null; first?: boolean }) {
  const meant = meantEmail(value);
  return (
    <div className='x-email'>
      <TextField label={label} value={value} onChange={onChange} wrong={wrong} data-first={first ? '' : undefined} name='email' placeholder='For a lost password' type='email' inputMode='email' autoComplete='email' autoCapitalize='none' spellCheck={false} maxLength={254} />
      {meant && <Slab small className='x-meant' onClick={() => onChange(meant)}>Did you mean {meant}?</Slab>}
    </div>
  );
}

export function Eye({ open, onChange }: { open: boolean; onChange: (open: boolean) => void }) {
  return <button type='button' className='i-eye' aria-label='Show password' aria-pressed={open} onClick={() => onChange(!open)}><Sym name='eye' /></button>;
}
