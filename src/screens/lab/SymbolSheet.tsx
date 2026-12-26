import { Sym, SYMBOLS } from '../../kit/symbols';

export function SymbolSheet() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '14px 0' }}>
      {SYMBOLS.map((n) => <span key={n} title={n}><Sym name={n} /></span>)}
    </div>
  );
}
