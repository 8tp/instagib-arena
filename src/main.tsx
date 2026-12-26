import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter, Routes, Route } from 'react-router-dom';
import './index.css';
import Landing from './pages/Landing';
import { Broken } from './ui/Broken';
import { Splash } from './ui/Splash';
import { watchErrors } from './telemetry';
import { wavedashBuild } from './wavedash';
import { comesFirst } from './downloads';
import { watchPads } from './pad/watch';

watchErrors();

// The menu, and behind it the game with the whole engine, are downloads of their
// own: the front page doesn't pay for them.
const Game = lazy(() => comesFirst(import('./Shell')));
const LockerLab = lazy(() => import('./LockerLab'));
const CardLab = lazy(() => import('./ui/CardLab'));
const GunLab = lazy(() => import('./game/gun/GunLab'));
const FxLab = lazy(() => import('./game/fx/FxLab'));
const CustomGunLab = lazy(() => import('./game/gun/custom/CustomGunLab'));
const UiLab = lazy(() => import('./screens/lab/UiLab')); // new screens with sample data: ?uilab=home
const uiLab = new URLSearchParams(window.location.search).has('uilab');
const JuiceLab = lazy(() => import('./juice/lab/JuiceLab')); // menu motion with sample data: ?juicelab=results
const juiceLab = new URLSearchParams(window.location.search).has('juicelab');
const IntroLab = lazy(() => import('./game/intros/lab/IntroLab')); // intros of the play of the game: ?introlab=touchdown
const introLab = new URLSearchParams(window.location.search).has('introlab');
const ResetPage = lazy(() => import('./screens/live/ResetPage')); // the link in the mail
const AdminDashboard = lazy(() => import('./AdminDashboard'));
// Portal entrypoints run inside /embed rather than a website route. Keep their
// navigation in memory so URL paths don't depend on the platform's host page.
const Router = wavedashBuild ? MemoryRouter : BrowserRouter;

watchPads();

// NOTE: intentionally NOT wrapped in <StrictMode>. The game client owns a WebGL
// context, pointer-lock, and a WebSocket; React 18/19 StrictMode double-invokes
// effects in dev, which would spin up two GL contexts / two sockets. Production
// builds never run StrictMode anyway, so we keep dev and prod identical here.
// (What <Broken> catches is still counted: reportError() leads to watchErrors.)
createRoot(document.getElementById('root')!, { onCaughtError: (e) => reportError(e) }).render(
  introLab ? <Suspense fallback={null}><IntroLab /></Suspense> : juiceLab ? <Suspense fallback={null}><JuiceLab /></Suspense> : uiLab ? <Suspense fallback={null}><UiLab /></Suspense> : <Broken><Router>
    <Routes>
      <Route
        path="/"
        element={wavedashBuild ? (
          <Suspense fallback={<Splash />}><Game /></Suspense>
        ) : <Landing />}
      />
      <Route
        path="/play"
        element={
          <Suspense fallback={<Splash />}>
            <Game />
          </Suspense>
        }
      />
      <Route
        path="/cardlab"
        element={
          <Suspense fallback={<Splash />}>
            <CardLab />
          </Suspense>
        }
      />
      <Route
        path="/lockerlab"
        element={
          <Suspense fallback={<Splash />}>
            <LockerLab />
          </Suspense>
        }
      />
      <Route
        path="/gunlab"
        element={
          <Suspense fallback={<Splash />}>
            <GunLab />
          </Suspense>
        }
      />
      <Route
        path="/fxlab"
        element={
          <Suspense fallback={<Splash />}>
            <FxLab />
          </Suspense>
        }
      />
      <Route
        path="/customgunlab"
        element={
          <Suspense fallback={<Splash />}>
            <CustomGunLab />
          </Suspense>
        }
      />
      <Route
        path="/reset"
        element={
          <Suspense fallback={<Splash />}>
            <ResetPage />
          </Suspense>
        }
      />
      <Route
        path="/admin"
        element={
          <Suspense fallback={<Splash />}>
            <AdminDashboard />
          </Suspense>
        }
      />
    </Routes>
  </Router></Broken>,
);
