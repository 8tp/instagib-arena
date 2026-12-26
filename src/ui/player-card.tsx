// The player card, shared by every screen that shows one.
import './player-card.css';
import { memo, type CSSProperties } from 'react';
import { PIN_MAX } from '../game/achievements';
import { statName } from '../game/card-stats';
import { NAME_COLORS, cardById } from '../game/cosmetics';
import type { CardPayload } from '../game/types';
import { useFit } from '../screens/fit';
import { NameBadges } from './badges';
import { Glyph, Medal } from './card/medal';
import { useCardArt, useCardsStill, useOnScreen, useQuietMotion } from './card/use-art';
import { PlayerName } from './PlayerName';

const colorOf = (id: string | undefined): string => (id ? (NAME_COLORS.find((c) => c.id === id)?.color ?? '') : '');

// A player's card, the same everywhere it shows: killcam, replay, results,
// profile, lobby. A background with an effect over it, in a border; on top the
// emblem and level, name, title, stats and pinned achievements. Drawn at one
// size and scaled (1em = 10 units of a 340 x 148 card). The art arrives in its
// own file and moves only while the card is on screen. `large`, `normal`
// (medium) and `small` are the same card; `row` is a strip with the emblem,
// level, name and title for lists; `picture` is the art with nothing on it.
export const PlayerCard = memo(function PlayerCard({
  card,
  size = 'normal',
  reduced = false,
}: {
  card: CardPayload;
  size?: 'normal' | 'small' | 'large' | 'row' | 'picture';
  reduced?: boolean;
}) {
  const style = cardById(card.style);
  const border = card.border && card.border !== 'border.none' ? card.border : '';
  const fx = card.fx && card.fx !== 'cardfx.none' ? card.fx : '';
  const emblem = card.emblem && card.emblem !== 'emblem.none' ? card.emblem.slice('emblem.'.length) : '';
  const art = useCardArt(!!(style.scene || border || fx));
  const [ref, onScreen] = useOnScreen<HTMLDivElement>();
  const allStill = useCardsStill();
  const still = reduced || allStill || !onScreen;
  useQuietMotion(ref, !still, `${art ? 1 : 0}|${style.id}|${border}|${fx}`);
  useFit(ref, `${card.name}|${card.font}|${size}`);
  const nameColor = colorOf(card.nameColor);
  const pins = (card.pins ?? []).slice(0, PIN_MAX);
  return (
    <div
      ref={ref}
      className={`pcard pcard-${size}${border && art ? ' pcard-framed' : ''}${still ? ' pc-still' : ''}`}
      style={{ '--card-bg': style.bg, '--card-accent': style.accent } as CSSProperties}
    >
      {border && art && <div className='pcard-layer' dangerouslySetInnerHTML={{ __html: art.frameHtml(border) }} />}
      <div className='pcard-face'>
        <div className='pcard-scene'>
          {style.scene && art && <div className='pcard-layer' dangerouslySetInnerHTML={{ __html: art.sceneHtml(style.scene) }} />}
          {style.anim && <div className={`pcard-anim pcard-anim-${style.anim}`} aria-hidden />}
          {fx && art && !(reduced || allStill) && <div className='pcard-layer' dangerouslySetInnerHTML={{ __html: art.fxHtml(fx) }} />}
        </div>
        {size !== 'picture' && <div className='pcard-strip' />}
      </div>
      {border && art && <div className='pcard-layer' dangerouslySetInnerHTML={{ __html: art.overHtml(border) }} />}
      {size !== 'picture' && (
        <>
          <div className='pcard-pennant'>
            {emblem && <Glyph id={emblem} />}
            <b>{card.level}</b>
          </div>
          <div className='pcard-who'>
            <div className='pcard-name' style={nameColor ? { color: nameColor } : undefined}>
              <span data-fit=''>
                <PlayerName name={card.name} font={card.font} />
              </span>
              <NameBadges admin={card.admin} verified={card.verified} aim={card.aim} />
            </div>
            {card.title && <div className='pcard-title'>{card.title}</div>}
          </div>
          {size !== 'row' && (
            <div className='pcard-foot'>
              {card.stats.map((s, i) => (
                <div key={i} className={`pcard-stat${s.value.length > 7 ? ' pcard-long' : ''}`}>
                  <b>{s.value}</b>
                  <span>{statName(s.label)}</span>
                </div>
              ))}
              {pins.length > 0 && (
                <div className='pcard-pins'>
                  {pins.map((id) => (
                    <Medal key={id} feat={id} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
});
