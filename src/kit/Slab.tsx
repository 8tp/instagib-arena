import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { kitSfx, type KitSound } from './sfx';
import { Sym, type SymbolName } from './symbols';

export type SlabTone = 'yellow' | 'paper' | 'plum' | 'you' | 'red';

type Common = {
  tone?: SlabTone; // yellow: the one main action. paper: the second, or what is chosen. you: on, equipped. plum: the rest. red: something is gone for good (leave, delete, reset).
  small?: boolean; // tabs, items: a thinner lip and shadow
  sym?: SymbolName;
  count?: ReactNode; // small, at the right end
  two?: boolean; // tall: symbol, big word, and `sub` under it when there is news
  sub?: ReactNode;
  object?: ReactNode; // the thing this button is about, standing on it (<Obj>)
  mid?: boolean; // centre the label
  wide?: boolean;
  sound?: KitSound;
  anchor?: string; // data-anchor: where motion attaches
};

export type SlabProps = Common & {
  busy?: boolean;
  href?: string; // renders a link that looks and works the same
  ref?: Ref<HTMLButtonElement>;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>;

export function Slab({
  tone = 'plum', small, sym, count, two, sub, object, mid, wide, busy, href, sound = 'press', anchor, className = '', children, onClick, ref, ...rest
}: SlabProps) {
  const cls = `k-slab k-${tone} ${small ? 'k-s' : ''} ${two ? 'k-two' : ''} ${mid ? 'k-mid' : ''} ${wide ? 'k-wide' : ''} ${className}`;
  const hear = () => sound !== 'none' && kitSfx[sound]();
  const inner = (
    <>
      {sym && <Sym name={sym} />}
      {children !== undefined && children !== null && <span className='k-name'>{children}</span>}
      {two && sub !== undefined && sub !== null && <span className='k-sub'>{sub}</span>}
      {count !== undefined && <span className='k-count'>{count}</span>}
    </>
  );
  if (href) {
    return (
      <a className={cls} href={href} data-anchor={anchor} target={/^https?:/.test(href) ? '_blank' : undefined} rel='noreferrer' onPointerEnter={kitSfx.hover} onClick={hear} aria-label={rest['aria-label']}>
        {inner}
        {object}
      </a>
    );
  }
  return (
    <button
      type='button'
      ref={ref}
      className={cls}
      data-anchor={anchor}
      data-out={sound === 'back' || undefined}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onPointerEnter={kitSfx.hover}
      onClick={(e) => {
        if (busy) return;
        hear();
        onClick?.(e);
      }}
      {...rest}
    >
      {inner}
      {object}
      {busy && <span className='k-busy' aria-hidden='true'><i /><i /><i /></span>}
    </button>
  );
}

// A picture that stands on a slab. Sizes and place come from the page's CSS.
export function Obj({ src, className = '', children }: { src?: string | null; className?: string; children?: ReactNode }) {
  return (
    <span className={`k-obj ${className}`} aria-hidden='true'>
      {src && <img src={src} alt='' draggable={false} decoding='async' />}
      {children}
    </span>
  );
}
