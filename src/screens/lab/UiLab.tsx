import { lazy, Suspense, type ComponentType } from 'react';
import '../../kit';

// Every new screen with sample data, one per address: ?uilab=home, =locker, …
// Nothing here is downloaded unless the address asks for it.
const LABS: Record<string, () => Promise<{ default: ComponentType }>> = {
  kit: () => import('./KitLab'),
  home: () => import('./HomeLab'),
  locker: () => import('./LockerLab'),
  settings: () => import('./SettingsLab'),
  vote: () => import('./VoteLab'),
  found: () => import('./FoundLab'),
  match: () => import('./MatchLab'),
  leaderboard: () => import('./LadderLab'),
  ranked: () => import('./LadderLab'),
  weekly: () => import('./LadderLab'),
  create: () => import('./CreateLab'),
  signin: () => import('./PagesLab'),
  friends: () => import('./PagesLab'),
  loading: () => import('./PagesLab'),
  welcome: () => import('./PagesLab'),
  progress: () => import('./PagesLab'),
  shelf: () => import('./ShelfLab'), // the Top Shelf in the Market
  hud: () => import('./HudLab'),
  hudbench: () => import('./HudBench'),
  live: () => import('./LiveLab'), // the first visit, Locker and sign in on the real server
  game: () => import('./GameLab'), // a real match, straight away
  plaza: () => import('./PlazaLab'), // the Plaza's cards and the trade window, over a picture of a street
  parting: () => import('./PartingLab'), // what kills put on the screen of whoever they hit
  bake: () => import('./BakeLab'),
  casino: () => import('./CasinoLab'), // the machines of the casino corner with made-up results, over a picture of the Drive-in
  casinobake: () => import('./CasinoBake'), // draws the machines' pictures
  screen: () => import('./ScreenLab'), // the Plaza's big screen, and people in its light
  padview: () => import('./PadView'), // what the browser says about a controller, and what the game makes of it
};

const name = new URLSearchParams(window.location.search).get('uilab') ?? '';
const Lab = LABS[name] ? lazy(LABS[name]) : null;

export default function UiLab() {
  return (
    <div className='k' style={{ position: 'fixed', inset: 0, background: '#6b4a68' }}>
      {Lab ? (
        <Suspense fallback={null}><Lab /></Suspense>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, padding: 40 }}>
          {Object.keys(LABS).map((k) => <a key={k} className='k-slab k-plum' href={`?uilab=${k}`}>{k}</a>)}
        </div>
      )}
    </div>
  );
}
