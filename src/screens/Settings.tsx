import { useDeferredValue, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Ask, kitSfx, Page, Slab, Tabs } from '../kit';
import { onPad, padNow } from '../pad/now';
import { DEFAULT_SETTINGS } from '../settings/codec';
import { GRAPHICS } from '../settings/gfx-auto';
import { PLAY } from '../settings/play';
import { matches, textOf } from './settings-find';
import { SETTINGS_TABS, settingGroups, type AllSettings, type SettingGroup, type SettingRow, type SettingsDeps, type SettingsTab } from './settings-rows';
import './settings.css';

export type { SettingsTab } from './settings-rows';

// What matches, tab by tab, in two columns of about the same length.
function search(groups: SettingGroup[], q: string): SettingGroup[] {
  const every = SETTINGS_TABS.flatMap((t) => groups.filter((g) => g.tab === t.id).flatMap((g) => g.rows.filter((r) => r.id !== 'live').map((row) => ({ tab: t.id, row, text: textOf(t.label, g, row) }))));
  const found = matches(every, q);
  const hits = SETTINGS_TABS.flatMap((t) => {
    const rows = found.filter((f) => f.tab === t.id).map((f) => f.row);
    return rows.length ? [{ id: `found-${t.id}`, tab: t.id, col: 0 as 0 | 1, title: t.label, rows }] : [];
  });
  const all = hits.reduce((n, g) => n + g.rows.length + 1, 0);
  let before = 0;
  for (const g of hits) {
    if (before > 0 && before + (g.rows.length + 1) / 2 > all / 2) g.col = 1;
    before += g.rows.length + 1;
  }
  return hits;
}

// One page as the game comes, and back again if that was a mistake.
const UNDO_MS = 7000;
function PageReset({ settings, onChange, rows, auto }: { settings: AllSettings; onChange: (s: AllSettings) => void; rows: readonly SettingRow[]; auto?: (s: AllSettings) => AllSettings }) {
  const [before, setBefore] = useState<AllSettings | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const keys = [...new Set(rows.flatMap((r) => r.keys ?? []))];
  const fresh: AllSettings = Object.assign({ ...settings }, Object.fromEntries(keys.map((k) => [k, (DEFAULT_SETTINGS as AllSettings)[k]])), ...rows.map((r) => r.fresh));
  // Graphics go back to the game, which picks for this computer.
  const next = auto && keys.includes('lowSpec') ? auto(fresh) : fresh;
  const same = (k: keyof AllSettings) => JSON.stringify(settings[k] ?? PLAY[k as keyof typeof PLAY]) === JSON.stringify((DEFAULT_SETTINGS as AllSettings)[k] ?? PLAY[k as keyof typeof PLAY]);
  const graphics = settings.gfxAuto ? GRAPHICS : [];
  if (before) return <Slab small sym='undo' onClick={() => { onChange(before); setBefore(null); }}>Undo</Slab>;
  if (!rows.some((r) => r.fresh) && keys.every((k) => graphics.includes(k) || same(k))) return null;
  return (
    <Slab
      small sym='undo' className='s-all' aria-label='Reset page'
      onClick={() => {
        setBefore(settings);
        onChange(next);
        timer.current = window.setTimeout(() => setBefore(null), UNDO_MS);
      }}
    >
      Reset page
    </Slab>
  );
}

export function Settings({ at = 'controls', onTab, onBack, overMatch, ...d }: Omit<SettingsDeps, 'onResetAll' | 'overMatch'> & {
  at?: SettingsTab;
  onTab?: (t: SettingsTab) => void;
  onBack: () => void;
  overMatch?: boolean; // opened from the pause menu: the match runs behind it
}) {
  const [tab, setTab] = useState(at);
  const [text, setText] = useState('');
  const [reset, setReset] = useState(false);
  const q = useDeferredValue(text.trim().toLowerCase());
  const body = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useSyncExternalStore(onPad, () => padNow.kind); // each kind of controller has its own setup
  const groups = settingGroups({ ...d, overMatch, onResetAll: () => setReset(true) });
  const shown = q ? search(groups, q) : groups.filter((g) => g.tab === tab);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [tab, q]);
  useEffect(() => {
    // Ctrl+F searches here, like everywhere else.
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
        e.preventDefault();
        field.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <Page
      title='Settings'
      className={`s-page ${overMatch ? 'is-over' : ''}`}
      onBack={onBack}
      right={(
        <>
        <span className='s-reset'>{!q && <PageReset key={tab} settings={d.settings} onChange={d.onChange} rows={shown.flatMap((g) => g.rows)} auto={d.autoGraphics} />}</span>
        <div className='k-field s-search'>
          <input
            ref={field} value={text} placeholder='Search' aria-label='Search settings' autoComplete='off' spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || !text) return;
              e.preventDefault();
              setText('');
            }}
          />
          {text && <button type='button' className='s-clear' aria-label='Clear' onClick={() => { kitSfx.back(); setText(''); field.current?.focus(); }}><svg viewBox='0 0 26 26' aria-hidden='true'><path d='M5.800 2.600 13 9.800l7.200-7.200 3.200 3.200-7.200 7.200 7.200 7.200-3.200 3.200-7.200-7.200-7.200 7.200-3.200-3.200L9.800 13 2.600 5.800z' /></svg></button>}
        </div>
        </>
      )}
    >
      <div className='s-tabs'>
        <Tabs
          side label='Settings' controls='s-body' tabs={SETTINGS_TABS} value={q ? ('' as SettingsTab) : tab}
          onChange={(t) => {
            setText('');
            setTab(t);
            onTab?.(t);
          }}
        />
      </div>
      <div ref={body} id='s-body' className={`s-body k-more is-${q ? 'found' : tab}`} role='tabpanel' aria-label={q ? 'Found' : SETTINGS_TABS.find((t) => t.id === tab)?.label} tabIndex={-1}>
        {q && !shown.length && <p className='k-x s-none'>Nothing found</p>}
        {(['both', 0, 1] as const).map((col) => (col !== 'both' || shown.some((g) => g.col === col)) && (
          <div key={col} className={col === 'both' ? 's-both' : undefined}>
            {shown.filter((g) => g.col === col).map((g) => (
              <section key={g.id} className={`s-group ${g.className ?? ''}`}>
                {g.title && <h2 className='k-x'>{g.title}</h2>}
                {g.rows.map((r) => <div key={r.id} data-row={r.id}>{r.node}</div>)}
              </section>
            ))}
          </div>
        ))}
      </div>
      {reset && (
        <Ask
          title='Reset every setting?'
          onClose={() => setReset(false)}
          actions={(
            <>
              <Slab tone='red' onClick={() => { d.onChange({ ...DEFAULT_SETTINGS, playerName: d.settings.playerName, looks: d.settings.looks, equippedUids: d.settings.equippedUids, finishItem: d.settings.finishItem, hudThemes: d.settings.hudThemes }); setReset(false); }}>Reset</Slab>
              <Slab data-first='' sound='back' onClick={() => setReset(false)}>Cancel</Slab>
            </>
          )}
        />
      )}
    </Page>
  );
}
