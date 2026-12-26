import { memo } from 'react';
import type { CrosshairConfig } from '../app-types';

// The crosshair, exactly as the match draws it.
export const Crosshair = memo(function Crosshair({ cfg }: { cfg: CrosshairConfig }) {
  const { style, color, size, thickness, gap, dotSize, outline } = cfg;
  const arms = style === 'cross' || style === 'cross-dot';
  const ring = style === 'circle';
  const ringR = gap + size;
  const dotR = style === 'dot' || style === 'cross-dot' ? Math.max(dotSize, thickness) : dotSize;
  const ext = Math.max(arms ? gap + size : 0, ring ? ringR + thickness : 0, dotR);
  // The outline is drawn under the fill, twice as wide, so all of it lies outside.
  const sw = outline ? cfg.outlineThickness : 0;
  const stroke = outline ? cfg.outlineColor : 'none';
  const c = ext + sw + thickness + 2;
  const line = { stroke, strokeWidth: sw * 2, paintOrder: 'stroke' as const };
  return (
    <svg className='crosshair' width={c * 2} height={c * 2} viewBox={`0 0 ${c * 2} ${c * 2}`} aria-hidden='true'>
      {arms && (
        <g fill={color} {...line}>
          <rect x={c - thickness / 2} y={c - gap - size} width={thickness} height={size} />
          <rect x={c - thickness / 2} y={c + gap} width={thickness} height={size} />
          <rect x={c - gap - size} y={c - thickness / 2} width={size} height={thickness} />
          <rect x={c + gap} y={c - thickness / 2} width={size} height={thickness} />
        </g>
      )}
      {ring && <circle cx={c} cy={c} r={ringR} fill='none' stroke={color} strokeWidth={thickness} />}
      {dotR > 0 && <circle cx={c} cy={c} r={dotR} fill={color} {...line} />}
    </svg>
  );
});
