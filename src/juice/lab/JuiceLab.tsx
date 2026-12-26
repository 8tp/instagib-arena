// Menu motion with sample data, one page per address: ?juicelab=results, =case,
// =menu. Nothing here is downloaded unless the address asks for it. A video
// drives it through window.__juice: the clock only moves when it is told to.
import { lazy, Suspense, type ComponentType } from 'react';
import '../../kit';
import { labQuery } from './handle';

const LABS: Record<string, () => Promise<{ default: ComponentType }>> = {
  results: () => import('./ResultsLab'),
  case: () => import('./CaseLab'),
  match: () => import('./MatchLab'),
  menu: () => import('./MenuLab'),
  vote: () => import('./VoteLab'),
  goals: () => import('./GoalsLab'),
  spots: () => import('./SpotsLab'),
};

const name = labQuery.get('juicelab') ?? '';
const Lab = LABS[name] ? lazy(LABS[name]) : null;

export default function JuiceLab() {
  return (
    <div className='k' style={{ position: 'fixed', inset: 0, background: '#6b4a68', overflow: 'hidden' }}>
      {Lab ? (
        <Suspense fallback={null}><Lab /></Suspense>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, padding: 40 }}>
          {Object.keys(LABS).map((k) => <a key={k} className='k-slab k-plum' href={`?juicelab=${k}`}>{k}</a>)}
        </div>
      )}
    </div>
  );
}
