// A player as the match shows them: the name plate, their pinned badges, their
// three numbers, their card's picture. The replays and the small card are made of
// these. What a player can wear on it (emblem, name font, pins) goes in here and
// nowhere else.
import '../kit/type.css';
import '../kit/tokens.css';
import '../kit/kit.css';
import './player-plate.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PIN_MAX } from '../game/achievements';
import { botShortName } from '../game/bot-name';
import { borderPicture, cardPicture, effectPicture, plainColor } from '../game/card-look';
import { cardById } from '../game/cosmetics';
import type { CardPayload, Picture, ReplayStar } from '../game/types';
import { Sym } from '../kit/symbols';
import { slabColor } from '../screens/look';
import { NameBadges } from './badges';
import { Glyph, Medal } from './card/medal';
import { useCardArt, useCardsStill, useQuietMotion } from './card/use-art';
import { nameEdge } from './contrast';
import { PlayerName } from './PlayerName';

// Long names get smaller, so the plate stays a plate.
const fit = (name: string) => (name.length > 15 ? 0.55 : name.length > 12 ? 0.64 : name.length > 9 ? 0.74 : name.length > 7 ? 0.82 : 0.89);

function Name({ star: { card, nameColor } }: { star: ReplayStar }) {
  const el = useRef<HTMLSpanElement>(null);
  const name = botShortName(card.name) ?? card.name;
  // The panel can have any color (a player's own theme), so it is asked, not assumed.
  useLayoutEffect(() => {
    const panel = el.current?.closest('.pl');
    const edge = nameColor && panel ? nameEdge(nameColor, getComputedStyle(panel).backgroundColor) : null;
    if (edge) el.current!.dataset.edge = edge;
    else delete el.current?.dataset.edge;
  }, [nameColor]);
  return (
    <span ref={el} className='pl-name' style={{ fontSize: `${3.9 * fit(name)}em`, color: nameColor }}>
      <span>
        <PlayerName name={name} font={card.font} />
      </span>
      <NameBadges admin={card.admin} verified={card.verified} aim={card.aim} />
    </span>
  );
}

// Emblem and level (a bot, or somebody whose level isn't known: a robot), name, one
// line. What else is given stands under them on the same panel.
export function Plate({ star, left, sub, children }: { star: ReplayStar; left?: ReactNode; sub?: string; children?: ReactNode }) {
  const { card } = star;
  const line = sub ?? (botShortName(card.name) ? 'Bot' : card.title);
  const emblem = card.emblem && card.emblem !== 'emblem.none' ? card.emblem.slice('emblem.'.length) : '';
  return (
    <div className='pl' style={{ '--c': slabColor(star.color) } as CSSProperties}>
      <div className='pl-top'>
        <div className='pl-l'>{left ?? (card.level > 0 ? <>{emblem && <Glyph id={emblem} />}<b>{card.level}</b></> : <Sym name='robot' />)}</div>
        <div className='pl-clip'>
          <div className='pl-n'>
            <Name star={star} />
            {line && <i>{line}</i>}
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

// "9000" → "9,000"; everything else as it came.
const comma = (v: string) => (/^\d{4,}$/.test(v) ? Number(v).toLocaleString('en-US') : v);

export function Numbers({ card }: { card: CardPayload }) {
  return (
    <div className='pl-nums'>
      {card.stats.slice(0, 3).map((s, i) => (
        <span key={i} style={{ '--i': i } as CSSProperties}>
          <b>{comma(s.value)}</b> {s.value === '1' ? s.label.replace(/s$/i, '') : s.label}
        </span>
      ))}
    </div>
  );
}

// A small picture of somebody (Game.pictureOf), in as many places as it is needed.
export function Drawn({ of }: { of: Picture }) {
  const draw = useCallback((c: HTMLCanvasElement | null) => c?.getContext('2d')?.drawImage(of as HTMLCanvasElement, 0, 0), [of]);
  return <canvas ref={draw} width={of.width} height={of.height} aria-hidden />;
}

// The achievements they pinned, if any.
export function Pins({ card }: { card: CardPayload }) {
  const pins = (card.pins ?? []).slice(0, PIN_MAX);
  if (!pins.length) return null;
  return (
    <div className='pl-pins'>
      {pins.map((id, i) => (
        <span key={id} style={{ '--i': i } as CSSProperties}>
          <Medal feat={id} />
        </span>
      ))}
    </div>
  );
}

// The same card, drawn and moving, over its pictures: what moves is the drawn
// picture, the effect and the border. (The older gradient cards repaint every
// frame and are made for a card's size, so under those two they hold still.)
const LIVE_AFTER_MS = 380; // the picture is down and still
const Layers = ({ html, className }: { html: string; className: string }) => (html ? <div className={className} dangerouslySetInnerHTML={{ __html: html }} /> : null);

function LiveArt({ card, around }: { card: CardPayload; around: 'card' | 'window' }) {
  const art = useCardArt(true);
  const el = useRef<HTMLDivElement>(null);
  const { scene } = cardById(card.style);
  const fx = effectPicture(card.fx) ? card.fx! : '';
  const border = borderPicture(card.border, around) ? card.border! : '';
  // Around the window: as many card units as fit, so the frame is as thick as the picture's.
  const [size] = useState(() => {
    if (around === 'card') return { w: 340, h: 148, rim: `${800 / 340}cqw` };
    const px = Math.max(window.innerWidth / 1440, window.innerHeight / 810) * 4;
    return { w: Math.round(window.innerWidth / px), h: Math.round(window.innerHeight / px), rim: `${8 * px}px` };
  });
  useQuietMotion(el, !!art, `${scene}|${fx}|${border}`);
  if (!art) return null;
  return (
    <div ref={el} className='pl-live' style={{ '--rim': size.rim } as CSSProperties}>
      <div className='pl-fit'>
        {scene && cardPicture(card.style) && <Layers className='pl-lay' html={art.sceneHtml(scene)} />}
        {fx && <Layers className='pl-lay' html={art.fxHtml(fx)} />}
      </div>
      {border && (
        <div className='pl-rim'>
          <Layers className='pl-lay pl-ring' html={art.frameHtml(border, size.w, size.h)} />
          <Layers className='pl-lay' html={art.overHtml(border, size.w, size.h)} />
        </div>
      )}
    </div>
  );
}

// The picture of the card with the effect over it and the border round it, filling
// its box (the border goes round a small card, or round the whole window); without a
// picture the player's colour. The still one is always there first and is all there
// is on the lowest graphics and with reduced effects.
export function CardArt({ card, color, around }: { card: CardPayload; color: string; around: 'card' | 'window' }) {
  const src = cardPicture(card.style);
  const fx = effectPicture(card.fx);
  const border = borderPicture(card.border, around);
  const moves = !useCardsStill() && !!((src && cardById(card.style).scene) || fx || border);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!moves) return;
    const t = window.setTimeout(() => setLive(true), LIVE_AFTER_MS);
    return () => {
      window.clearTimeout(t);
      setLive(false);
    };
  }, [moves]);
  const img = (url: string | null, className?: string) => url && <img className={className} src={url} alt='' decoding='sync' draggable={false} />;
  return (
    <div className='pl-art' data-live={live || undefined} style={{ '--plain': plainColor(color) } as CSSProperties}>
      {img(src)}
      {img(fx, 'pl-still')}
      {live && <LiveArt card={card} around={around} />}
      {border && <div className='pl-rim'>{img(border, 'pl-still')}</div>}
    </div>
  );
}
