// Bronze, silver, gold and the fourth medal; `on`: you have it.
import type { Medal } from '../../game/training/hud';
import './medal.css';

export const MedalDot = ({ of, on }: { of: Medal; on: boolean }) => (
  <svg className={`tr-medal is-${of}`} data-on={on || undefined} viewBox='0 0 20 20' aria-hidden>
    <circle cx='10' cy='10' r='9' />
    {of === 4 ? <path d='M10 3.6l1.9 4 4.4.6-3.2 3 .8 4.3L10 13.4l-3.9 2.1.8-4.3-3.2-3 4.4-.6z' /> : <path d={[...Array(of).keys()].map((i) => `M5.5 ${11.6 + (of - 1) * 1.5 - i * 3.2}L10 ${8.6 + (of - 1) * 1.5 - i * 3.2}l4.5 3v1.8L10 ${10.4 + (of - 1) * 1.5 - i * 3.2}l-4.5 3z`).join('')} />}
  </svg>
);
