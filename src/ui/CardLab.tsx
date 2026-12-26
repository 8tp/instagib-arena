// Dev-only sheet of every card part. /cardlab?show=sheet|cards|old|borders|fx|fonts|glyphs|medals|pile|tags &name=
import { lazy, Suspense } from 'react';
import { ACHIEVEMENTS } from '../game/achievements';
import { CARD_BORDERS, CARD_FX, EMBLEMS, NAME_FONTS } from '../game/card-parts';
import { CARD_STYLES } from '../game/cosmetics';
import type { CardPayload } from '../game/types';
import { Glyph, Medal } from './card/medal';
import { setCardsStill, useCardArt } from './card/use-art';
import { PlayerCard } from './player-card';

const BASE: CardPayload = {
  name: 'pancake', level: 23, style: 'card.tide', title: 'Slipstream',
  stats: [{ label: 'KILLS', value: '4,210' }, { label: 'WINS', value: '87' }, { label: 'BEST STREAK', value: '14' }],
  emblem: 'emblem.star', pins: ['frags_500', 'win_50', 'odd_drought'],
};
const TagLab = lazy(() => import('./TagLab'));
const SCENES = CARD_STYLES.filter((c) => c.scene);
export default function CardLab() {
  const q = new URLSearchParams(location.search);
  const show = q.get('show') ?? 'cards';
  const size = (q.get('size') as 'small' | 'normal' | 'large' | 'row' | 'picture' | null) ?? 'normal';
  const one = q.get('one');
  const art = useCardArt(true);
  setCardsStill(q.get('still') === '1');
  const base = { ...BASE, name: q.get('name') ?? BASE.name };
  let cards: CardPayload[] = [];
  if (show === 'cards' || show === 'sheet') cards = SCENES.map((c, i) => ({ ...base, style: c.id, emblem: EMBLEMS[1 + (i % (EMBLEMS.length - 1))].id }));
  if (show === 'old') cards = CARD_STYLES.filter((c) => !c.scene).map((c) => ({ ...base, style: c.id }));
  if (show === 'borders' || show === 'sheet') cards = cards.concat(CARD_BORDERS.slice(1).map((b, i) => ({ ...base, border: b.id, style: SCENES[(i * 4 + 1) % SCENES.length].id })));
  if (show === 'fx' || show === 'sheet') cards = cards.concat(CARD_FX.slice(1).map((f, i) => ({ ...base, fx: f.id, style: SCENES[(i * 7 + 4) % SCENES.length].id })));
  if (show === 'fonts') cards = NAME_FONTS.map((f, i) => ({ ...base, name: ['Quiet Goose', 'jäger_92', 'WWWWWWWWWW', 'iillii'][i % 4], font: f.id, title: f.name, style: SCENES[(i * 4) % SCENES.length].id }));
  if (show === 'pile') cards = SCENES.slice(0, 8).map((c, i) => ({ ...base, style: c.id, border: CARD_BORDERS[1 + ((i * 5) % 12)].id, fx: CARD_FX[1 + (i % 8)].id }));
  if (show === 'tags') return <Suspense><TagLab /></Suspense>;
  if (one) cards = cards.filter((c) => one.split(',').some((k) => c.style === `card.${k}` || c.border === `border.${k}` || c.fx === `cardfx.${k}`));
  return (
    <div id='lab' data-ready={!!art} style={{ minHeight: '100vh', padding: 16, background: '#6b4a78' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {cards.map((c, i) => (
          <PlayerCard key={i} card={c} size={size} reduced={q.get('still') === '1'} />
        ))}
        {show === 'glyphs' &&
          Object.keys(art?.GLYPHS ?? {}).map((g) => (
            <div key={g} style={{ width: 72, color: '#fff4dc', font: '11px sans-serif', textAlign: 'center', '--cut': '#6b4a78' } as React.CSSProperties}>
              <div style={{ fontSize: 56, display: 'grid', placeItems: 'center' }}>
                <Glyph id={g} />
              </div>
              {g}
            </div>
          ))}
        {show === 'medals' &&
          ACHIEVEMENTS.map((a) => (
            <div key={a.id} style={{ width: 78, color: '#fff4dc', font: '11px sans-serif', textAlign: 'center' }}>
              <Medal feat={a} off={q.get('off') === '1'} />
              {a.name}
            </div>
          ))}
      </div>
    </div>
  );
}
