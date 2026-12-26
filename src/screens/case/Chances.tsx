// What a case can give and how often: the server's own published numbers, for
// everyone, before anything is opened or paid.
import { useState } from 'react';
import { Ask, Slab } from '../../kit';
import { qualityTone } from '../../economy/display';
import { QUALITY_LABEL, TIERS, TIER_META, type ItemSlot, type Quality } from '../../game/items/types';
import type { CaseLike } from './deck';

const percent = (p: number): string => `${Number((p * 100).toFixed(2))}%`;

// `of`: the kinds a quality is rolled on. Said only where a case has others too.
type Row = { key: keyof NonNullable<CaseLike['qualityOdds']>; q: Quality; of: readonly ItemSlot[]; also?: string };
const ROWS: readonly Row[] = [
  { key: 'unusualHat', q: 'unusual', of: ['hat'] },
  { key: 'unusualHatLegendaryPlus', q: 'unusual', of: ['hat'], also: 'Legendary and up' },
  { key: 'unusualEmote', q: 'unusual', of: ['emote'] },
  { key: 'strange', q: 'strange', of: ['finish', 'beam', 'finisher'] },
  { key: 'killstreak', q: 'killstreak', of: ['finish'] },
  { key: 'professional', q: 'professional', of: ['finish'] },
];
const KIND: Partial<Record<ItemSlot, string>> = { hat: 'hats', emote: 'taunts', finish: 'guns', beam: 'beams', finisher: 'finishers' };

const kindsOf = (r: Row, c: CaseLike): string => {
  const here = r.of.filter((s) => c.slots.includes(s));
  return [here.length < c.slots.length ? here.map((s) => KIND[s]).join(', ') : '', r.also ?? ''].filter(Boolean).join(', ');
};

export function Chances({ odds: c }: { odds: CaseLike }) {
  const [open, setOpen] = useState(false);
  const rows = ROWS.filter((r) => c.qualityOdds?.[r.key]);
  return (
    <>
      <Slab small onClick={() => setOpen(true)} aria-haspopup='dialog'>Chances</Slab>
      {open && (
        <Ask title='Chances' className='cs-odds' onClose={() => setOpen(false)} actions={<Slab tone='yellow' data-first sound='back' onClick={() => setOpen(false)}>Close</Slab>}>
          <table>
            <tbody>
              {TIERS.filter((t) => c.odds[t] > 0).map((t) => (
                <tr key={t}><th scope='row'><i style={{ background: TIER_META[t].color }} />{TIER_META[t].label}</th><td>{percent(c.odds[t])}</td></tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}><th scope='row'><i style={{ background: qualityTone(r.q) }} />{QUALITY_LABEL[r.q]}{kindsOf(r, c) && <small>{kindsOf(r, c)}</small>}</th><td>{percent(c.qualityOdds![r.key]!)}</td></tr>
                ))}
              </tbody>
            )}
          </table>
        </Ask>
      )}
    </>
  );
}
