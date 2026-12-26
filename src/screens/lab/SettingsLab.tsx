import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import { slabColor } from '../look';
import { padNow } from '../../pad/now';
import { Settings, type SettingsTab } from '../Settings';
import type { AllSettings } from '../settings-rows';
import { StageView } from '../StageView';
import { YOU } from './sample';

// ?uilab=settings&tab=video&find=out&over&guest&all&set={"mapStyle":"flat"} (all: with the settings other branches add)
export default function SettingsLab() {
  const q = new URLSearchParams(window.location.search);
  const over = q.has('over');
  const [s, set] = useState<AllSettings>(() => ({ ...(q.has('changed') ? { ...DEFAULT_SETTINGS, holdToHop: true, sensitivity: 2.1, fov: 103, crosshair: { ...DEFAULT_SETTINGS.crosshair, color: '#ffe100' } } : { ...DEFAULT_SETTINGS, holdToHop: true }), ...(JSON.parse(q.get('set') ?? '{}') as Partial<AllSettings>) }));
  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    const query = new URLSearchParams(window.location.search);
    const find = query.get('find');
    const el = document.querySelector<HTMLInputElement>('.s-search input');
    if (find && el) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, find);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const press = query.get('press');
    if (press) document.querySelector<HTMLElement>(press)?.click();
  }, []);
  useEffect(() => { padNow.saved = s.pad; }, [s.pad]);
  return (
    <>
      {over
        ? <img src='/ui/aim.webp' alt='' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : <StageView place='room' you={null} stand={null} live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} turns />}
      <Settings
        settings={s}
        onChange={set}
        at={(q.get('tab') ?? 'controls') as SettingsTab}
        onBack={() => window.location.assign('?uilab=home')}
        overMatch={over}
        hands={q.has('all')}
        autoGraphics={q.has('all') ? (x) => ({ ...x, gfxAuto: true }) : undefined}
        hearVoice={() => undefined}
        name={q.has('guest') ? 'Guest' : 'biscuit'}
        guest={q.has('guest')}
        onSignIn={() => undefined}
        onLogOut={() => undefined}
        onFeedback={() => undefined}
      />
    </>
  );
}
