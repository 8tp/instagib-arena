// Before there is anything to press: Home's street and its logo, where they will
// be, so the menu only has to appear on top.
import type { ReactNode } from 'react';
import '../kit/type.css';
import '../kit/tokens.css';
import './splash.css';

// `children` in place of the dots: when it won't load (Broken.tsx).
export function Splash({ children }: { children?: ReactNode }) {
  return (
    <div className='k q-splash' {...(children ? {} : { role: 'status', 'aria-label': 'Loading', 'aria-busy': true })}>
      <picture>
        <source media='(max-aspect-ratio: 4/5)' srcSet='/ui/street-tall.webp' />
        <img className='q-street' src='/ui/street.webp' alt='' draggable={false} fetchPriority='high' />
      </picture>
      <img className='q-logo' src='/ui/logo.webp' alt='instagib' width={760} height={266} draggable={false} />
      {children ?? <span className='q-busy' aria-hidden='true'><i /><i /><i /></span>}
    </div>
  );
}
