// ?juicelab=menu : home, Locker and Play on their real screens and stage,
// moving. &cursor draws a pointer for videos. The players and things are made up.
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { Screens, setScreenMotion } from '../../kit';
import { CARD_STYLES } from '../../game/cosmetics';
import { Home, type HomeData } from '../../screens/Home';
import { Locker } from '../../screens/Locker';
import type { Part } from '../../screens/locker-data';
import { slabColor } from '../../screens/look';
import { StageView, type StageHandle } from '../../screens/StageView';
import { lockerData, WORN, type LockerState } from '../../screens/lab/locker-sample';
import { LOOKS, YOU } from '../../screens/lab/sample';
import { mapStill } from '../../ui/map-stills';
import { growPhoto, type Grown } from '../menu/grow';
import { menuScreens } from '../menu/screens';
import { lab, labLow, labQuery } from './handle';
import './lab.css';

const HOME: HomeData = {
  level: 12, at: 0.64, coins: 1240, mail: { waiting: 2, news: true }, signIn: false,
  next: { map: 'Derrick', picture: mapStill('derrick') ?? '', players: 5, of: 8 },
  cases: 1, untilCase: null,
  weekly: { name: 'Flick', left: '2 days left', top: [{ name: 'mossy', score: '31', look: LOOKS.mossy }, { name: 'Ozzy B', score: '29', look: LOOKS['Ozzy B'] }, { name: 'pancake', score: '27', look: LOOKS.pancake }] },
  friends: { online: [{ name: 'Kettle', look: LOOKS.Kettle }], asks: 0 },
  live: [{ id: 1, killer: 'mossy', victim: 'Kettle' }, { id: 2, killer: 'plumtree', victim: 'dot' }],
};
const FILES = import.meta.glob('../../assets/name-fonts/*.woff2', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const asked = new Set<string>();
function face(id: string | undefined): CSSProperties {
  const key = (id ?? '').replace('namefont.', '');
  const url = FILES[`../../assets/name-fonts/${key}.woff2`];
  if (!url) return {};
  if (!asked.has(key)) {
    asked.add(key);
    void new FontFace(`jl-${key}`, `url(${url})`, { weight: '100 900' }).load().then((f) => document.fonts.add(f));
  }
  return { fontFamily: `"jl-${key}", var(--k-font)` };
}
const back = (id: string | undefined): string => (CARD_STYLES.find((c) => c.id === id) ?? CARD_STYLES[0]).bg;

function Cursor() {
  const el = useRef<HTMLElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => el.current && (el.current.style.transform = `translate(${e.clientX}px,${e.clientY}px)`);
    const press = (e: PointerEvent) => el.current?.classList.toggle('down', e.type === 'pointerdown');
    const all = ['pointermove', 'pointerdown', 'pointerup'] as const;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', press);
    return () => all.forEach((n, i) => window.removeEventListener(n, i ? press : move));
  }, []);
  return <i ref={el} className='jl-cursor'><svg viewBox='0 0 24 30'><path d='M2 2v22l6-5 4 9 4-2-4-9h8z' fill='#fbf0dc' stroke='#241630' strokeWidth='2' strokeLinejoin='round' /></svg></i>;
}

export default function MenuLab() {
  const [at, go] = useState<'home' | 'locker'>('home');
  const [s, set] = useState<LockerState>({ worn: WORN, bought: new Set(), gone: {}, coins: 1240 });
  const [look, setLook] = useState(YOU);
  const [home, setHome] = useState(HOME);
  const [playing, setPlaying] = useState(false);
  const [, again] = useReducer((n: number) => n + 1, 0);
  const stage = useRef<StageHandle>(null);
  const grown = useRef<Grown | null>(null);
  const data = useMemo(() => lockerData(s), [s]);
  const wear = (part: Part, id: string | undefined) => set((x) => ({ ...x, worn: { ...x.worn, [part]: id } }));

  useEffect(() => {
    setScreenMotion(menuScreens);
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    lab.friend = () => setHome((h) => ({ ...h, friends: { online: [...(h.friends?.online ?? []), { name: 'sir_reginald', look: LOOKS.sir_reginald }], asks: 0 } }));
    lab.go = (to: unknown) => go(to as 'home');
    lab.again = again;
    lab.play = () => undefined;
    // Ready once the street runs and the small pictures are drawn.
    const seen = window.setInterval(() => {
      if (document.querySelector('.k-stage canvas.on') && document.querySelector('.p-winners')) {
        window.clearInterval(seen);
        window.setTimeout(() => (lab.ready = true), 3500);
      }
    }, 200);
    return () => {
      window.clearInterval(seen);
      setScreenMotion(null);
    };
  }, []);

  const play = () => {
    const img = document.querySelector<HTMLImageElement>('.h-map');
    if (!img) return;
    grown.current = growPhoto(img);
    setPlaying(true);
  };
  lab.match = () => {
    void grown.current?.leave();
    setPlaying(false);
  };

  return (
    <>
      <StageView place={at === 'home' ? 'street' : 'room'} you={at === 'home' ? data.you : look} stand={at === 'home' ? '.k-screen:not([data-leaving]) .h-stand' : '.l-stand'} taunt='' live={!labQuery.has('still')} low={labLow} turns={at === 'locker'} active={!playing} ref={stage} />
      <Screens name={at}>
        {at === 'home' ? (
          <Home data={home} go={(d) => (d === 'locker' ? go('locker') : d === 'play' ? play() : undefined)} />
        ) : (
          <Locker
            data={data} onBack={() => go('home')} go={() => undefined}
            equip={(t) => wear(t.part, t.id)} takeOff={(t) => wear(t.part, undefined)} buy={() => true} salvage={() => undefined} salvageSpares={() => undefined}
            onTry={setLook} stage={stage} face={face}
            card={(t) => <span className='jl-card' style={{ background: back(t?.part === 'card' ? t.id : s.worn.card) }}>{data.name}</span>}
            sheet={(t) => <span style={{ width: '100%', height: '88%', borderRadius: 5, background: t.part === 'card' ? back(t.id) : back('card.steel') }} />}
          />
        )}
      </Screens>
      {playing && <div className='jl-load'><b>Derrick</b><span>Loading</span></div>}
      {labQuery.has('cursor') && <Cursor />}
    </>
  );
}
