// The gun you look at: its name, and on a Tracked one its kills. Upper right,
// clear of the gun, which rises into the lower middle.
import type { CSSProperties } from 'react';
import type { Settings } from '../../app-types';
import { itemDef } from '../../game/items/catalog';
import { qualityPrefix, STRANGE_RANKS, strangeRank, TIER_META } from '../../game/items/types';
import { Bar } from '../../kit';
import '../match/theme.css';
import '../match/hud.css';

export function Inspect({ settings, kills }: { settings: Settings; kills: number | null }) {
  const item = settings.finishItem ?? null;
  const def = itemDef(item?.def ?? settings.looks?.finish?.d ?? settings.railgunFinish);
  const tier = item?.tier ?? def?.tier ?? 'common';
  const attrs = item?.attrs ?? {};
  const base = attrs.customName ?? def?.name ?? 'Railgun';
  const prefix = item ? qualityPrefix(item.quality, { ...attrs, kills: kills ?? attrs.kills }) : '';
  const facts = [typeof attrs.seed === 'number' ? `Pattern ${attrs.seed}` : '', item ? `#${item.mint}` : ''].filter(Boolean);
  const next = kills === null ? undefined : STRANGE_RANKS.find((r) => r.kills > kills);
  const from = kills === null ? 0 : [...STRANGE_RANKS].reverse().find((r) => kills >= r.kills)?.kills ?? 0;
  return (
    <div className='k is-match o-gun' aria-hidden='true' style={{ '--tier': TIER_META[tier].color } as CSSProperties}>
      <b>{prefix ? `${prefix} ${base}` : base}</b>
      {facts.length > 0 && <small>{facts.join('  ')}</small>}
      {kills !== null && (
        <>
          <p><span>{strangeRank(kills)}</span><span>{kills.toLocaleString('en-US')} kills</span></p>
          <Bar at={next ? (kills - from) / Math.max(1, next.kills - from) : 1} />
        </>
      )}
    </div>
  );
}
