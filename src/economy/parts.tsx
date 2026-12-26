// Small shared pieces of the economy screens: instance tiles, tier chips,
// quality marks and attribute pills, the balance readout, a price sparkline.
import { memo, type ReactNode } from 'react';
import { uiHover } from '../deck-core';
import { type ItemDef } from '../game/items/catalog';
import { TIER_META, type ItemInstanceWire, type ItemSlot, type Tier } from '../game/items/types';
import { ItemTile } from '../ui/item-tile';
import { TIER_COLOR, TIER_LABEL, isIridescent } from '../ui/rarity';
import { fmtCredits, instBaseName, instFullName, instTags, instTier, instTileSub, qualityTone, thumbLook, type Tag } from './display';

// One thing that can sit on a tile: an owned instance, a virtual default, or a
// level-unlocked entitlement (cards) — owned or still locked.
export type Entry = {
  key: string; // uid, or 'def:<id>'
  slot: ItemSlot;
  def: ItemDef;
  inst?: ItemInstanceWire;
  locked?: boolean;
  lockNote?: string; // "Lv 35"
};

export function TierChip({ tier, className = '' }: { tier: Tier; className?: string }) {
  const c = TIER_COLOR[tier];
  return (
    <span
      className={`lk-chip ${isIridescent(tier) ? 'ec-iri-chip' : ''} ${className}`}
      style={isIridescent(tier) ? undefined : { background: c.edge, color: tier === 'common' || tier === 'legendary' || tier === 'uncommon' ? '#0a0b0e' : '#fff' }}
    >
      {TIER_LABEL[tier]}
    </span>
  );
}

const MARK: Record<string, string> = { unusual: '✦', strange: '◎', killstreak: '▲', professional: '▲▲', festive: '❄', founder: '★', admin: '◆' };

// Compact glyph chips on a tile corner: ✦ unusual · ◎ strange · ▲ killstreak …
export function QualityMarks({ inst }: { inst: ItemInstanceWire }) {
  const q = inst.quality.filter((x) => x !== 'killstreak' || !inst.quality.includes('professional'));
  if (!q.length) return null;
  return (
    <>
      {q.map((x) => (
        <span
          key={x}
          title={x}
          className='px-[3px] py-[1px] font-display text-[14px] font-bold leading-none'
          style={{ background: 'rgba(0,0,0,0.66)', color: qualityTone(x), boxShadow: `inset 0 0 0 1px ${qualityTone(x)}77` }}
        >
          {MARK[x]}
        </span>
      ))}
    </>
  );
}

export function TagPills({ tags }: { tags: Tag[] }) {
  if (!tags.length) return null;
  return (
    <div className='flex flex-wrap gap-1.5'>
      {tags.map((t, i) => (
        <span
          key={i}
          className='inline-flex items-center px-2 py-[3px] font-sans text-[14px] font-semibold leading-tight'
          style={{ color: t.color, background: `${t.color}1f`, boxShadow: `inset 0 0 0 1px ${t.color}55` }}
        >
          {t.text}
        </span>
      ))}
    </div>
  );
}

// An instance as a tile (memoized; pass stable callbacks).
export const InstTile = memo(function InstTile({
  inst,
  size,
  fluid = true,
  selected,
  equipped,
  isNew,
  dot,
  tabbable,
  price,
  label = true,
  onPick,
  onHover,
  spin = false,
  rootProps,
}: {
  inst: ItemInstanceWire;
  spin?: boolean; // hover / keyboard focus plays the item's turntable
  label?: boolean;
  size?: number;
  fluid?: boolean;
  selected?: boolean;
  equipped?: boolean;
  isNew?: boolean;
  dot?: boolean;
  tabbable?: boolean;
  price?: ReactNode;
  onPick?: (inst: ItemInstanceWire) => void;
  onHover?: (inst: ItemInstanceWire) => void;
  rootProps?: Record<string, unknown>;
}) {
  const sub = instTileSub(inst);
  const tags = instTags(inst);
  return (
    <ItemTile
      id={inst.def}
      size={size}
      fluid={fluid}
      tier={instTier(inst)}
      name={instBaseName(inst)}
      look={thumbLook(inst)}
      sub={price ? undefined : sub || undefined}
      subColor={tags[0]?.color}
      mint={inst.mint}
      badge={<QualityMarks inst={inst} />}
      selected={selected}
      equipped={equipped}
      isNew={isNew}
      dot={dot}
      label={label}
      hint={price ?? 'none'}
      turntable={spin ? 'hover' : false}
      tabIndex={tabbable === undefined ? undefined : tabbable ? 0 : -1}
      onClick={onPick ? () => onPick(inst) : undefined}
      onPointerEnter={onHover ? (e) => { uiHover(e); onHover(inst); } : undefined}
      onFocus={onHover ? () => onHover(inst) : undefined}
      rootProps={{
        'data-tile': '',
        'data-uid': inst.uid,
        'data-def': inst.def,
        'aria-label': `${instFullName(inst)}, ${TIER_META[instTier(inst)].label}, mint ${inst.mint}${equipped ? ', equipped' : ''}`,
        ...rootProps,
      }}
    />
  );
});

// ── Price sparkline (inline SVG, one series) ───────────────────────────────
export function Sparkline({
  points,
  width = 280,
  height = 64,
  color = '#ffc71f',
  label,
}: {
  points: { ts: number; price: number }[];
  width?: number;
  height?: number;
  color?: string;
  label: string;
}) {
  if (points.length < 2) return <div className='font-sans text-[14px] text-white/45'>Not enough sales yet.</div>;
  const pad = 4;
  const min = Math.min(...points.map((p) => p.price));
  const max = Math.max(...points.map((p) => p.price));
  const span = Math.max(1, max - min);
  const x = (i: number) => pad + (i / (points.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - min) / span) * (height - pad * 2);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.price).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)} ${height} L${x(0).toFixed(1)} ${height} Z`;
  const last = points[points.length - 1];
  return (
    <figure className='m-0'>
      <svg viewBox={`0 0 ${width} ${height}`} width='100%' height={height} role='img' aria-label={label} preserveAspectRatio='none' className='block overflow-visible'>
        <path d={area} fill={color} opacity='0.12' />
        <path d={line} fill='none' stroke={color} strokeWidth='1.8' strokeLinejoin='round' strokeLinecap='round' vectorEffect='non-scaling-stroke' />
        <circle cx={x(points.length - 1)} cy={y(last.price)} r='3' fill={color} />
      </svg>
      <figcaption className='mt-1 flex justify-between font-mono text-[14px] tabular-nums text-white/50'>
        <span>low {fmtCredits(min)}</span>
        <span>last {fmtCredits(last.price)}</span>
        <span>high {fmtCredits(max)}</span>
      </figcaption>
    </figure>
  );
}

