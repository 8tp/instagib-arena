// The "i" page: a printed program that lies over the machine. What pays, what the odds are,
// and where to check a past round. Every number comes from the machine's own table.
import { useEffect, useRef, type ReactNode } from 'react';
import { Slab, Sym } from '../../kit';
import { artUrl, canvasOf, loadArt, type ArtName } from './art';
import { figure, PIC, poster, type Sym as Picture } from './late-show/film';

export function Frame({ sym, w = 108 }: { sym: Picture; w?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let gone = false;
    const need: Record<string, ArtName> = { sheriff: 'hero-sheriff', viking: 'hero-viking', wizard: 'hero-wizard', sleuth: 'hero-sleuth', wild: 'clapboard', double: 'film-reel' };
    void loadArt([need[sym] ?? (sym as ArtName), 'clapstick']).then(() => {
      if (gone) return;
      const c = canvasOf(PIC.w, PIC.h, 2, (g) => { poster(g, sym, 0, 0, PIC.w, PIC.h); figure(g, sym, PIC.w / 2, PIC.h / 2); });
      box.current?.replaceChildren(c);
    });
    return () => { gone = true; };
  }, [sym]);
  return <span className='cas-frame' ref={box} style={{ width: `calc(${w} * var(--u))` }} />;
}

export type Pay = readonly [Picture, string, readonly [number, number, number]]; // five, four, three
export type Fact = readonly [string, string];

export function Program({ title, by, pays, lines, rule, more, facts, onClose, onCheck }: { title: string; by: string; pays: readonly Pay[]; lines: readonly (readonly number[])[]; rule: string; more: readonly { pic: Picture; name: string; text: ReactNode }[]; facts: readonly Fact[]; onClose?: () => void; onCheck?: () => void }) {
  return (
    <div className='cas-program' role='dialog' aria-label={title}>
      <div className='cas-page cas-left'>
        <header><h2>{title}</h2><span>{by}</span></header>
        <div className='cas-pays'>
          {pays.map(([s, name, v]) => (
            <div key={s} className='cas-pay'>
              <Frame sym={s} w={98} />
              <b>{name}</b>
              <ol>{v.map((n, i) => <li key={i}><i>{5 - i}</i>{n}</li>)}</ol>
            </div>
          ))}
        </div>
        <div className='cas-lines'>
          {lines.map((l, i) => (
            <svg key={i} viewBox='0 0 50 30' aria-hidden='true'>{l.map((row, reel) => [0, 1, 2].map((r) => <rect key={`${reel}${r}`} x={reel * 10 + 1} y={r * 10 + 1} width='8' height='8' rx='1.4' className={r === row ? 'is-on' : ''} />))}</svg>
          ))}
        </div>
        <p className='cas-rule'>{rule}</p>
      </div>
      <div className='cas-page cas-right'>
        {more.map((m) => (
          <div key={m.name} className='cas-more'>
            <Frame sym={m.pic} w={138} />
            <div><h3>{m.name}</h3><p>{m.text}</p></div>
          </div>
        ))}
        <dl className='cas-facts'>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {onCheck && <button type='button' className='cas-check' onClick={onCheck}>Check a past roll</button>}
      </div>
      <img className='cas-corn' src={artUrl('popcorn')} alt='' />
      <Slab tone='yellow' small data-first className='cas-square cas-shut' aria-label='Close' onClick={onClose} sound='back'><Sym name='close' /></Slab>
    </div>
  );
}

// The same as one page, for the games with fewer words.
export function Page({ title, rows, pics, wide, text, facts, check, onClose, onCheck }: { title: string; rows: readonly (readonly [string, string])[]; pics?: readonly ReactNode[]; wide?: boolean; text: readonly string[]; facts: readonly Fact[]; check: string; onClose?: () => void; onCheck?: () => void }) {
  return (
    <div className='cas-program is-one' role='dialog' aria-label={title}>
      <div className='cas-page'>
        <header><h2>{title}</h2><span>Program</span></header>
        <dl className={`cas-rows${wide ? ' is-wide' : ''}`}>{rows.map(([k, v], i) => <div key={k}>{pics?.[i]}<dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {text.map((t) => <p key={t}>{t}</p>)}
        <dl className='cas-facts'>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {onCheck && <button type='button' className='cas-check' onClick={onCheck}>{check}</button>}
      </div>
      <Slab tone='yellow' small data-first className='cas-square cas-shut' aria-label='Close' onClick={onClose} sound='back'><Sym name='close' /></Slab>
    </div>
  );
}
