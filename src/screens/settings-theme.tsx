// Settings, "Theme": the colors of everything that lies over a match. Ready-made
// ones, your own, and a window to see them in: onto the running match, or onto a
// picture of one from the menu.
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Settings } from '../app-types';
import bright from '../assets/maps/lounge.webp';
import dark from '../assets/maps/causeway.webp';
import { Color, Row, Slab, Slider, TextField } from '../kit';
import { KillLines, type KillLine } from '../juice/hud/KillLines';
import { HudClock } from './match/Hud';
import { cleanName, HUD_READY, hudVars, NAME_MOST, OWN_MOST, themeOf, type HudTheme, type OwnTheme } from './match/theme';
import './match/match.css';

type Named = HudTheme & { id: string; name: string };

const PLACES = [{ id: 'Bright', src: bright }, { id: 'Dark', src: dark }] as const;
const LINES: readonly KillLine[] = [{ id: 1, by: 'You', to: 'Juniper', mine: true, head: true }, { id: 2, by: 'Mossy', to: 'Kettle' }];
const BOARD = [['You', 14, true], ['Mossy', 12, false]] as const;

// The parts of a match with the most to read.
const Parts = memo(function Parts() {
  return (
    <>
      <div className='m-standing'><div><span className='m-kills k-big'>14<small>/25</small></span><span className='m-bar'><b style={{ transform: 'scaleX(0.56)' }} /></span></div></div>
      <HudClock seconds={252} />
      <KillLines lines={LINES} />
      <div className='s-chat o-chat'><p><b>Mossy</b>Nice shot</p></div>
      <div className='b-board'>{BOARD.map(([name, kills, me], i) => <div key={name} className={`b-row ${me ? 'is-me' : ''}`}><span className='k-big'>{i + 1}</span><span>{name}</span><span className='k-big'>{kills}</span></div>)}</div>
    </>
  );
});

export function ThemeWindow({ theme, robot, overMatch }: { theme: HudTheme; robot: string; overMatch?: boolean }) {
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { bg, text, mark, opacity } = theme;
  const vars = useMemo(() => hudVars({ bg, text, mark, opacity }, robot), [bg, text, mark, opacity, robot]);
  // Over a match the page's shade gets a hole here.
  useLayoutEffect(() => {
    const el = box.current;
    const page = el?.closest<HTMLElement>('.s-page');
    const list = el?.closest<HTMLElement>('.s-body');
    if (!overMatch || !el || !page || !list) return;
    const cut = () => {
      const p = page.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const top = Math.max(r.top, list.getBoundingClientRect().top) - p.top; // scrolled away in part
      const [x0, y0, x1, y1] = [r.left - p.left, top, r.right - p.left, Math.max(top, r.bottom - p.top)].map((v) => `${v.toFixed(1)}px`);
      page.style.setProperty('--s-hole', `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`);
    };
    cut();
    const see = new ResizeObserver(cut);
    see.observe(el);
    see.observe(page);
    list.addEventListener('scroll', cut, { passive: true });
    return () => {
      see.disconnect();
      list.removeEventListener('scroll', cut);
      page.style.removeProperty('--s-hole');
    };
  }, [overMatch]);
  return (
    <div ref={box} className='s-aim s-window'>
      {!overMatch && <img src={PLACES[at].src} alt='' draggable={false} />}
      <div className='k is-match' style={vars as CSSProperties} aria-hidden='true'><Parts /></div>
      {!overMatch && <Slab small mid className='s-aim-zoom' aria-label={`Behind it: ${PLACES[at].id}`} onClick={() => setAt((at + 1) % PLACES.length)} sym='next'>{PLACES[at].id}</Slab>}
    </div>
  );
}

// Each in its own colors, over a piece of a map.
function Swatch({ t, on, robot, onPick }: { t: Named; on: boolean; robot: string; onPick: () => void }) {
  const vars = useMemo(() => hudVars(t, robot), [t, robot]);
  return (
    <Slab mid tone={on ? 'paper' : 'plum'} className='s-swatch' role='radio' aria-checked={on} aria-label={t.name} sound={on ? 'none' : 'press'} onClick={() => !on && onPick()}>
      <span style={vars as CSSProperties}><i /><b>{t.name}</b></span>
    </Slab>
  );
}

const plain = (t: HudTheme): HudTheme => ({ bg: t.bg, text: t.text, mark: t.mark, opacity: t.opacity });
const freeName = (own: readonly OwnTheme[]): string => {
  for (let n = 1; ; n++) {
    const name = n === 1 ? 'Mine' : `Mine ${n}`;
    if (!own.some((t) => t.name === name)) return name;
  }
};
// `own` with one more, and that one picked.
export function withTheme(s: Settings, t: HudTheme & { name?: string }): Pick<Settings, 'hudTheme' | 'hudThemes'> | null {
  const own = s.hudThemes ?? [];
  if (own.length >= OWN_MOST) return null;
  let n = 1;
  while (own.some((o) => o.id === `own-${n}`)) n++;
  const id = `own-${n}`;
  return { hudTheme: id, hudThemes: [...own, { id, name: cleanName(t.name) || freeName(own), ...plain(t) }] };
}

export function ThemeList({ settings, robot, set }: { settings: Settings; robot: string; set: (p: Partial<Settings>) => void }) {
  const own = settings.hudThemes ?? [];
  const now = themeOf(settings);
  const full = own.length >= OWN_MOST;
  return (
    <div className='s-themes' role='radiogroup' aria-label='Theme'>
      {[...HUD_READY, ...own].map((t) => <Swatch key={t.id} t={t} on={t.id === now.id} robot={robot} onPick={() => set({ hudTheme: t.id })} />)}
      <Slab mid sym='plus' className='s-swatch' disabled={full} aria-label='New theme' onClick={() => { const next = withTheme(settings, { ...now, name: undefined }); if (next) set(next); }} />
    </div>
  );
}

// Your own one, while it is picked. Colors that would not read are shown as they
// will be drawn.
export function ThemeEditor({ settings, robot, set }: { settings: Settings; robot: string; set: (p: Partial<Settings>) => void }) {
  const own = settings.hudThemes ?? [];
  const t = own.find((o) => o.id === settings.hudTheme);
  const [sure, setSure] = useState('');
  const [name, setName] = useState<string | null>(null);
  const vars = useMemo(() => (t ? hudVars(t, robot) : null), [t, robot]);
  if (!t || !vars) return null;
  const change = (p: Partial<OwnTheme>) => set({ hudThemes: own.map((o) => (o === t ? { ...o, ...p } : o)) });
  const moved = (picked: string, drawn: string) => (picked === drawn ? undefined : <span className='s-moved' style={{ background: drawn }} role='img' aria-label='Made readable' />);
  return (
    <div className='s-theme'>
      <Row label='Name'>
        <span className='s-name'>
          <TextField
            label='Name' hideLabel value={name ?? t.name} maxLength={NAME_MOST} spellCheck={false} autoComplete='off'
            onChange={(v) => { setName(v); if (cleanName(v)) change({ name: cleanName(v) }); }} onBlur={() => setName(null)}
          />
        </span>
      </Row>
      <Row label='Panel'><Color label='Panel' value={t.bg} onChange={(bg) => change({ bg })} /></Row>
      <Row label='Text' note={moved(t.text, vars['--hud-text'])}><Color label='Text' value={t.text} onChange={(text) => change({ text })} /></Row>
      <Row label='You' note={moved(t.mark ?? robot, vars['--hud-mark'])}>
        <Slab small sym='robot' tone={t.mark === null ? 'paper' : 'plum'} aria-pressed={t.mark === null} aria-label='My robot’s color' onClick={() => change({ mark: t.mark === null ? t.text : null })} />
        <Color label='You' value={t.mark ?? robot} onChange={(mark) => change({ mark })} />
      </Row>
      <Slider label='Opacity' value={t.opacity} min={0} max={100} step={1} show={(v) => `${v}%`} onChange={(opacity) => change({ opacity })} />
      <div className='s-acts'>
        <Slab small sym='plus' disabled={own.length >= OWN_MOST} onClick={() => { const next = withTheme(settings, { ...t, name: undefined }); if (next) set(next); }}>Duplicate</Slab>
        <Slab
          small sym='close' tone={sure === t.id ? 'red' : 'plum'} onBlur={() => setSure('')}
          onClick={() => {
            if (sure !== t.id) return setSure(t.id);
            setSure('');
            set({ hudTheme: undefined, hudThemes: own.length > 1 ? own.filter((o) => o !== t) : undefined });
          }}
        >
          {sure === t.id ? 'Sure?' : 'Delete'}
        </Slab>
      </div>
    </div>
  );
}
