import { nameFit, useNameFace } from './name-font';

// The usual font of each place a name shows; it must match that place's CSS,
// since a name is measured against it.
const BASES = {
  kit: "'Sofia Sans Condensed', 'Arial Narrow', system-ui, sans-serif",
} as const;
export type NameBase = keyof typeof BASES;

// A name in its own font. Zero line height keeps the row exactly as tall as it
// is without one.
export function PlayerName({ name, font, base = 'kit', weight = 800 }: { name: string; font?: string; base?: NameBase; weight?: number }) {
  const face = useNameFace(font);
  if (!face) return <>{name}</>;
  return (
    <span style={{ fontFamily: `"${face.family}", ${BASES[base]}`, fontSize: `${nameFit(face, name, weight, BASES[base])}em`, lineHeight: 0, letterSpacing: 0, fontSynthesis: 'none', textTransform: 'none' }}>
      {name}
    </span>
  );
}
