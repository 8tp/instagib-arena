// The front page: Home's street, logo and Play, where they will be a moment
// later, and a robot where yours will be. Only words, pictures and links; the game is downloaded after Play.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../backend';
import { megabytes, SYSTEM_NAMES, systemOf, SYSTEMS, type AppSizes, type Visitor } from '../game/app-release';
import { known, type EventsNow } from '../game/events';
import { useLiveCount } from '../live';
import { DISCORD_URL, GITHUB_URL, PRIVACY_URL, TERMS_URL } from '../links';
import { isTouch } from '../pad/touch';
import { useTouchOnly } from '../pad/use';
import { EventTab, useEventSays } from '../screens/Event';
import { mapName } from '../screens/live/map-names';
import { useStreet } from '../ui/sharp-street';
import '../kit/type.css';
import '../kit/tokens.css';
import '../kit/kit.css';
import './landing.css';

const Feedback = lazy(() => import('../screens/live/Feedback').then((m) => ({ default: m.Feedback })));

// Pages the server draws (server/seo-pages.ts), so plain links.
const GUIDES = [['/how-to-play', 'How to play'], ['/leaderboard', 'Leaderboard']] as const;

// What is on, or comes within a day: the sign Home has, on the same Play.
function useEvent() {
  const [e, setE] = useState<ReturnType<typeof known>>();
  useEffect(() => {
    let here = true;
    void apiFetch('/api/events', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d: EventsNow | null) => { if (here && Array.isArray(d?.events)) setE(known(d)); }).catch(() => {});
    return () => { here = false; };
  }, []);
  const says = useEventSays(e, mapName);
  return says?.on || says?.soon ? says : null;
}

type Hints = { platform?: string; mobile?: boolean; getHighEntropyValues?(names: string[]): Promise<{ architecture?: string; bitness?: string }> };

/** What the browser says of this computer. Which chip it has, some say only when asked. */
function useVisitor(): Visitor {
  const hints = (navigator as { userAgentData?: Hints }).userAgentData;
  const [asked, setAsked] = useState<Pick<Visitor, 'chip' | 'bits'>>({});
  useEffect(() => {
    let here = true;
    void hints?.getHighEntropyValues?.(['architecture', 'bitness']).then((h) => { if (here) setAsked({ chip: h.architecture?.toLowerCase(), bits: h.bitness }); }).catch(() => {});
    return () => { here = false; };
  }, [hints]);
  return { platform: hints?.platform, mobile: hints?.mobile, agent: navigator.userAgent, fingers: navigator.maxTouchPoints, ...asked };
}

/** "For Windows, 24 MB", or the systems there are where nobody can say which of them it is. */
function forWhom(app: AppSizes, visitor: Visitor): string {
  const { system, sure } = systemOf(visitor);
  const size = system && sure && app[system];
  return size ? `For ${SYSTEM_NAMES[system]}, ${megabytes(size)}` : SYSTEMS.filter((s) => app[s]).map((s) => SYSTEM_NAMES[s]).join(', ');
}

export default function Landing() {
  const touch = useTouchOnly();
  const live = useLiveCount();
  const event = useEvent();
  const street = useStreet();
  const visitor = useVisitor();
  const app = isTouch() ? undefined : live?.app; // phones and tablets have nothing to do with it, a controller or not
  const [writing, setWriting] = useState(false);
  const navigate = useNavigate();

  // Enter plays, unless something else has the focus.
  useEffect(() => {
    if (touch || writing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || (e.target as HTMLElement | null)?.closest('a, button, input, textarea, [role="dialog"]')) return;
      e.preventDefault();
      navigate('/play');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [touch, writing, navigate]);

  return (
    <div className={app ? 'k y-page y-with-app' : 'k y-page'}>
      <picture>
        <source media='(max-aspect-ratio: 4/5)' srcSet='/ui/street-tall.webp' />
        <img className='y-street' src={street} alt='' draggable={false} fetchPriority='high' />
      </picture>
      <img className='y-robot' src='/ui/front.webp' alt='' width={527} height={742} draggable={false} fetchPriority='high' />
      <main>
        <h1 className='y-logo'><img src='/ui/logo.webp' alt='Instagib Arena' width={760} height={266} draggable={false} /></h1>
        <p className='y-say k-x k-big'><span>One railgun.</span> <span>One shot.</span> <span>One kill.</span></p>
        <Link to='/play' className='k-slab k-yellow y-play'>
          {event && <EventTab says={event} />}
          <span className='y-word'>{touch ? 'Look around' : 'Play'}</span>
          <span className='y-sub'>
            <span>{touch ? 'To play: controller or keyboard and mouse' : 'Free, no download'}</span>
            {!!live?.online && <span className='k-num'>{live.online} online</span>}
          </span>
        </Link>
        {app && (
          <a href='/download' className='k-slab k-paper y-app'>
            <span className='y-app-word'>Download</span>
            <span className='y-app-sub'>{forWhom(app, visitor)}</span>
          </a>
        )}
      </main>
      <nav className='y-top' aria-label='Guides'>
        {app && <a href='/download' className='k-slab k-paper y-app-top'>Download</a>}
        {GUIDES.map(([to, label]) => <a key={to} href={to} className='k-slab k-plum'>{label}</a>)}
      </nav>
      <nav className='y-low k-x' aria-label='More'>
        <a href='/what-is-instagib'>What is instagib?</a>
        <a href='/maps'>Maps</a>
        {DISCORD_URL && <a href={DISCORD_URL} target='_blank' rel='noreferrer'>Discord</a>}
        <button type='button' onClick={() => setWriting(true)}>Feedback</button>
        <a href={GITHUB_URL} target='_blank' rel='noreferrer'>Source code</a>
        <a href={PRIVACY_URL}>Privacy</a>
        <a href={TERMS_URL}>Terms</a>
      </nav>
      {writing && <Suspense fallback={null}><Feedback onClose={() => setWriting(false)} /></Suspense>}
    </div>
  );
}
