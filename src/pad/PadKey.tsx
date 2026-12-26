// A pad's button as a small picture, wherever a key's name would stand.
import { glyph, padWord, stickGlyph } from './glyphs';
import type { PadFamily } from './now';
import './pad.css';
import type { PadButton } from './settings';

export function PadKey({ family, b, className = '' }: { family: PadFamily; b: PadButton | 'L' | 'R'; className?: string }) {
  const stick = b === 'L' || b === 'R';
  return (
    <svg className={`pad-key ${className}`} viewBox='0 0 32 32' role='img' aria-label={stick ? (b === 'L' ? 'Left stick' : 'Right stick') : padWord(family, b)}
      dangerouslySetInnerHTML={{ __html: stick ? stickGlyph(b) : glyph(family, b) }} />
  );
}
