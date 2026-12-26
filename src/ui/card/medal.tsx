// Achievement medals and emblems: one glyph (glyphs.ts) each, a medal's shape
// and metal telling its tier.
import './medal.css';
import { achievementById, type Achievement } from '../../game/achievements';
import { useCardArt } from './use-art';

const SHAPES: Record<number, string> = {
  1: 'M20 2.5 A17.5 17.5 0 1 1 19.99 2.5Z',
  2: 'M20 1.6 L36 10.8 V29.2 L20 38.4 L4 29.2 V10.8Z',
  3: 'M20 1.4 L25.4 6 L32.4 5.6 L33.6 12.6 L39 17.2 L36 23.6 L36.6 30.6 L29.8 32.4 L25.4 38 L20 34.6 L14.6 38 L10.2 32.4 L3.4 30.6 L4 23.6 L1 17.2 L6.4 12.6 L7.6 5.6 L14.6 6Z',
  4: 'M20 1 L25 7.8 L33.4 6.6 L32.2 15 L39 20 L32.2 25 L33.4 33.4 L25 32.2 L20 39 L15 32.2 L6.6 33.4 L7.8 25 L1 20 L7.8 15 L6.6 6.6 L15 7.8Z',
};
export function Glyph({ id, className = '' }: { id: string; className?: string }) {
  const art = useCardArt(true);
  return <svg className={`cglyph ${className}`} viewBox='0 0 24 24' aria-hidden='true' fill='currentColor' dangerouslySetInnerHTML={{ __html: art?.GLYPHS[id] ?? '' }} />;
}
export function Medal({ feat, off = false, title }: { feat: Achievement | string; off?: boolean; title?: string }) {
  const a = typeof feat === 'string' ? achievementById(feat) : feat;
  const art = useCardArt(true);
  if (!a) return null;
  const shape = SHAPES[a.tier] ?? SHAPES[1];
  const inner = art ? art.GLYPHS[art.featGlyph(a.id)] : '';
  return (
    <svg className={`medal medal-${a.tier}${off ? ' medal-off' : ''}`} viewBox='-1 -1 42 45' role='img' aria-label={title ?? a.name}>
      <title>{title ?? a.name}</title>
      <path className='medal-drop' d={shape} transform='translate(0 3)' />
      <path className='medal-body' d={shape} />
      <path className='medal-lip' d={shape} transform='translate(3 3) scale(.85)' />
      <g className='medal-glyph' transform='translate(9.2 9.2) scale(.9)' dangerouslySetInnerHTML={{ __html: inner }} />
    </svg>
  );
}
