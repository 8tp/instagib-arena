// The Controller tab: what is on which button, how the sticks feel, vibration, gyro.
import { memo, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Settings } from '../app-types';
import { toast } from '../deck-core';
import { Pick, Row, Select, Slab, Slider, Switch } from '../kit';
import { padWord } from '../pad/glyphs';
import { askGyro, calibrate, gyroNow, gyroOff, onGyro, type GyroSay } from '../pad/gyro/setup';
import { onPad, padNow, type PadFamily } from '../pad/now';
import { PadKey } from '../pad/PadKey';
import { bindTo, BUTTONS, decodePad, DEFAULT_PAD, encodePad, lastKind, lessPad, PAD_ACTIONS, PAD_LIMITS, padSettings, savePad, type PadAction, type PadButton, type PadSettings } from '../pad/settings';
import { askUsb, onUsb, startUsb, usbNow, type UsbSay } from '../pad/usb';
import { Console, nameOf } from './pad/Console';
import { Curve } from './pad/Curve';
import { Codes } from './settings-parts';
import type { SettingGroup, SettingRow } from './settings-rows';
import './settings-pad.css';

// The settings as the page has them now. What changes one asks here when it is pressed, so a
// row that wasn't drawn again never puts an old value back.
let page: { s: Settings; set: (p: Partial<Settings>) => void };
const kindNow = () => padNow.kind ?? lastKind(page.s.pad);
const padOf = (): PadSettings => padSettings(page.s.pad, kindNow());
const put = (p: Partial<PadSettings>): void => page.set({ pad: savePad(page.s.pad, kindNow(), { ...padOf(), ...p }) });

const useFamily = (choice: PadSettings['symbols']): PadFamily => {
  const seen = useSyncExternalStore(onPad, () => padNow.family);
  return choice === 'auto' ? seen : choice;
};
const useThere = (): boolean => useSyncExternalStore(onPad, () => padNow.tools?.here() ?? false);
// ── A Switch 2 Pro says nothing before the browser was allowed to wake it ──
const USB: Record<UsbSay, string> = {
  none: 'Needs Chrome or Edge, by cable', ready: 'Plug it in by cable first', opens: 'Waking it up', on: 'Now press any button on it', busy: 'Another program has it. Quit Steam and plug it in again', broken: 'No answer. Plug it in again',
};
function WakeRow() {
  const say = useSyncExternalStore(onUsb, usbNow);
  const there = useSyncExternalStore(onPad, () => padNow.model === 'switch2' && (padNow.tools?.here() ?? false));
  useEffect(startUsb, []);
  if (there) return null;
  return (
    <Row label='Switch 2 Pro' note={USB[say]}>
      {say !== 'none' && say !== 'on' && <Slab small mid busy={say === 'opens'} onClick={() => void askUsb()}>Connect</Slab>}
    </Row>
  );
}

// ── One button of an action ──
function PadField({ label, value, family, second, onChange }: { label: string; value: PadButton | ''; family: PadFamily; second?: boolean; onChange: (b: PadButton) => void }) {
  const [ask, setAsk] = useState(false);
  const there = useThere();
  const tell = useRef(onChange);
  useEffect(() => { tell.current = onChange; }, [onChange]);
  useEffect(() => {
    if (!ask) return;
    const end = () => setAsk(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end();
    };
    padNow.tools?.ask((i) => {
      end();
      const b = BUTTONS[i];
      if (b && b !== 'home') tell.current(b);
    });
    const t = window.setTimeout(end, 6000);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', esc, true);
      padNow.tools?.ask(null);
    };
  }, [ask]);
  return (
    <Slab small mid className='k-key sp-key' tone={ask ? 'yellow' : 'plum'} aria-label={`${label}: ${ask ? 'press a button' : value ? padWord(family, value) : 'none'}`}
      onClick={() => (there ? setAsk(!ask) : toast('Press a button on your controller first', { tone: 'warn' }))} onBlur={() => setAsk(false)}>
      {ask ? 'Press it' : value ? <PadKey family={family} b={value} /> : second ? '+' : 'None'}
    </Slab>
  );
}

// Drawn again only when its own buttons change, not with every step of a slider.
const BindRow = memo(function BindRow({ action, label, one, two, symbols }: { action: PadAction; label: string; one: PadButton | ''; two: PadButton | ''; symbols: PadSettings['symbols'] }) {
  const family = useFamily(symbols);
  const own = [one, two];
  const std = DEFAULT_PAD.binds[action];
  const bind = (slot: 0 | 1, b: PadButton) => {
    const { binds, moved } = bindTo(padOf().binds, action, slot, b);
    put({ binds });
    if (!moved) return;
    const left = binds[moved].filter(Boolean) as PadButton[];
    toast(left.length ? `${nameOf(moved)} is on ${left.map((x) => padWord(family, x)).join(' and ')} now` : `${nameOf(moved)} has no button now`, { tone: left.length ? 'plain' : 'warn' });
  };
  return (
    <Row label={label} changed={own[0] !== std[0] || own[1] !== std[1]} onReset={() => {
      let { binds } = padOf();
      for (const slot of [0, 1] as const) binds = bindTo(binds, action, slot, std[slot]).binds;
      put({ binds });
    }}>
      <PadField label={label} value={own[0]} family={family} onChange={(b) => bind(0, b)} />
      <PadField label={`${label}, second button`} value={own[1]} family={family} second onChange={(b) => bind(1, b)} />
    </Row>
  );
});

// ── Gyro ──
const useGyro = (): GyroSay => useSyncExternalStore(onGyro, gyroNow);
const WHY: Partial<Record<GyroSay, string>> = {
  browser: 'Needs Chrome or Edge', none: 'Not with this controller', waits: 'Press a button on it first', opens: 'Connecting', pick: 'Turn it on and pick your controller', broken: 'No answer. Plug it in again',
};
function GyroRow({ pad, put }: { pad: PadSettings; put: (p: Partial<PadSettings>) => void }) {
  const say = useGyro();
  const can = say === 'ready' || say === 'pick' || say === 'on' || say === 'broken' || say === 'opens';
  const on = pad.gyro && can && say !== 'pick' && say !== 'broken';
  return (
    <Switch label='Gyro aim' note={WHY[say] && !(say === 'pick' && !pad.gyro) ? WHY[say] : 'Turn the controller, aim with it'} on={on} off={!can}
      onChange={(v) => {
        if (!v) {
          put({ gyro: false });
          gyroOff(pad.backs);
        } else void askGyro().then((ok) => put({ gyro: ok })); // in this very press: the browser opens its window
      }} />
  );
}
function GyroOnly({ children }: { children: (on: boolean) => ReactNode }) {
  return children(useGyro() === 'on');
}
function Calibrate() {
  const [now, setNow] = useState<'' | 'lies' | 'done' | 'moved'>('');
  useEffect(() => {
    if (now !== 'done' && now !== 'moved') return;
    const t = window.setTimeout(() => setNow(''), 2200);
    return () => window.clearTimeout(t);
  }, [now]);
  return (
    <GyroOnly>
      {(on) => (
        <Row label='Drifts?' off={!on}>
          <Slab small disabled={!on} busy={now === 'lies'} sym={now === 'done' ? 'check' : undefined} onClick={() => { setNow('lies'); void calibrate().then((ok) => setNow(ok ? 'done' : 'moved')); }}>
            {now === 'lies' ? 'Lay it down' : now === 'done' ? 'Done' : now === 'moved' ? 'It moved. Again' : 'Calibrate'}
          </Slab>
        </Row>
      )}
    </GyroOnly>
  );
}

// A DualSense Edge says what is on its back only over the sensor's line. Gyro can stay off.
function BackRow({ on: want }: { on: boolean }) {
  const edge = useSyncExternalStore(onPad, () => padNow.model === 'edge');
  const say = useGyro();
  if (!edge) return null;
  const can = say !== 'browser' && say !== 'none' && say !== 'waits';
  const on = want && can && say !== 'pick' && say !== 'broken';
  return (
    <Switch label='Back buttons' note={say === 'pick' && !want ? 'Pick your controller once' : WHY[say] ?? (on ? '' : 'Pick your controller once')} on={on} off={!can}
      onChange={(v) => {
        if (v) return void askGyro().then((ok) => put({ backs: ok }));
        put({ backs: false });
        gyroOff(padOf().gyro);
      }} />
  );
}
// An Elite's paddles copy other buttons unless the browser tells them apart.
function PaddleNote() {
  const copies = useSyncExternalStore(onPad, () => padNow.model === 'elite' && !(padNow.tools?.backs() ?? true));
  return copies ? <p className='sp-note'>Here the paddles copy other buttons. Choose which in the Xbox Accessories app</p> : null;
}
function Picture({ settings, pad, put }: { settings: Settings; pad: PadSettings; put: (p: Partial<PadSettings>) => void }) {
  return <Console pad={pad} put={put} settings={settings} family={useFamily(pad.symbols)} />;
}

const WORDS = 'controller pad gamepad xbox playstation switch dualsense';
const deg = (v: number) => `${Math.round(v)}°/s`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const times = (v: number) => `${v.toFixed(1)}x`;
const secs = (v: number) => `${v.toFixed(2)} s`;

// All of it is about the kind of controller that is in their hands (Settings.tsx asks again
// when that changes).
export function padGroups(s: Settings, set: (p: Partial<Settings>) => void): SettingGroup[] {
  page = { s, set };
  const kind = kindNow();
  const pad = padOf();
  const fresh = Object.keys(lessPad(pad)).length ? { pad: savePad(s.pad, kind, null) } : undefined;
  type Num = keyof typeof PAD_LIMITS;
  const slide = (id: Num, label: string, words: string, show: (v: number) => string, more: { note?: ReactNode; off?: boolean } = {}): SettingRow => {
    const [min, max, step] = PAD_LIMITS[id];
    return {
      id: `pad-${id}`, words: `${label} ${words} ${WORDS}`,
      node: <Slider label={label} value={pad[id]} min={min} max={max} step={step} show={show} changed={pad[id] !== DEFAULT_PAD[id]} onReset={() => put({ [id]: DEFAULT_PAD[id] })} onChange={(v) => put({ [id]: v })} {...more} />,
    };
  };
  const flip = (id: 'invert' | 'rumble' | 'assist', label: string, words: string, note?: string): SettingRow => ({
    id: `pad-${id}`, words: `${label} ${words} ${WORDS}`,
    node: <Switch label={label} note={note} on={pad[id]} changed={pad[id] !== DEFAULT_PAD[id]} onReset={() => put({ [id]: DEFAULT_PAD[id] })} onChange={(v) => put({ [id]: v })} />,
  });
  return [
    {
      id: 'pad-look', tab: 'pad', col: 'both', className: 'is-stuck sp-top', rows: [{ id: 'pad-picture', fresh, words: `buttons layout test try sticks triggers ${WORDS}`, node: <Picture pad={pad} put={put} settings={s} /> }],
    },
    {
      id: 'pad-sticks', tab: 'pad', col: 'both', className: 'sp-feel s-keys', rows: [
        { id: 'pad-curve', words: `curve response fine linear classic exponential dynamic ${WORDS}`, node: <Curve pad={pad} put={put} /> },
        slide('turn', 'Turning', 'look speed sensitivity sideways', deg),
        slide('tilt', 'Looking up and down', 'look speed sensitivity vertical', deg),
        slide('edge', 'Edge boost', 'extra turn speed acceleration', deg),
        ...(pad.edge ? [slide('edgeWait', 'Edge delay', 'extra turn boost wait', secs), slide('edgeRise', 'Edge ramp', 'extra turn boost rise time', secs)] : []),
        slide('zoom', 'Zoomed in', 'ads while zoom sensitivity slower', pct),
        slide('dead', 'Look dead zone', 'deadzone drift right stick', pct),
        slide('full', 'Full speed at', 'outer deadzone threshold max right stick', pct),
        slide('deadMove', 'Move dead zone', 'deadzone drift left stick', pct),
        ...(padNow.model === 'switch2' ? [] : [slide('trigger', 'Triggers fire at', 'trigger point depth hair', pct)]),
        flip('invert', 'Flip up and down', 'invert inverted y axis'),
        flip('assist', 'Aim assist', 'slow pull sticky magnet', pad.gyro ? 'Off with gyro' : 'Off in ranked and drills'),
      ],
    },
    {
      id: 'pad-gyro', tab: 'pad', col: 0, title: 'Gyro', rows: [
        { id: 'pad-gyro', words: `gyro aim motion sensor tilt splatoon ${WORDS}`, node: <GyroRow pad={pad} put={put} /> },
        ...(pad.gyro ? [
          {
            id: 'pad-gyroWhen', words: `gyro when always zoom hold ${WORDS}`,
            node: (
              <Row label='When' changed={pad.gyroWhen !== 'always'} onReset={() => put({ gyroWhen: 'always' })}>
                <Pick label='When' value={pad.gyroWhen} onChange={(gyroWhen) => put({ gyroWhen })} choices={[{ id: 'always', label: 'Always' }, { id: 'zoom', label: 'Zoomed' }, { id: 'hold', label: 'Held' }]} />
              </Row>
            ),
          },
          slide('gyroTurn', 'Sideways', 'gyro speed', times, { note: `Turn it 10°, look ${Math.round(pad.gyroTurn * 10)}°` }),
          slide('gyroTilt', 'Up and down', 'gyro speed', times),
          { id: 'pad-calibrate', words: `gyro calibrate drift ${WORDS}`, node: <Calibrate /> },
        ] : []),
      ],
    },
    {
      id: 'pad-more', tab: 'pad', col: 0, title: 'Controller', rows: [
        { id: 'pad-wake', words: `switch 2 pro connect usb cable ${WORDS}`, node: <WakeRow /> },
        { id: 'pad-backs', words: `back buttons fn edge ${WORDS}`, node: <BackRow on={pad.backs} /> },
        { id: 'pad-paddles', words: `paddles back elite ${WORDS}`, node: <PaddleNote /> },
        flip('rumble', 'Vibration', 'rumble haptics shake'),
        {
          id: 'pad-symbols', words: `button symbols letters shapes ${WORDS}`,
          node: (
            <Row label='Symbols' changed={pad.symbols !== 'auto'} onReset={() => put({ symbols: 'auto' })}>
              <Select label='Symbols' value={pad.symbols} onChange={(symbols) => put({ symbols })} choices={[{ id: 'auto', label: 'Automatic' }, { id: 'xbox', label: 'Xbox' }, { id: 'playstation', label: 'PlayStation' }, { id: 'nintendo', label: 'Switch' }]} />
            </Row>
          ),
        },
        {
          id: 'pad-code', words: `code share copy paste import export ${WORDS}`,
          node: <Codes copy={() => encodePad(pad)} paste={(text) => { const got = decodePad(text); if (got) put({ ...got, gyro: pad.gyro, backs: pad.backs }); return got !== null; }} />,
        },
      ],
    },
    {
      id: 'pad-buttons', tab: 'pad', col: 1, title: 'Buttons', className: 's-keys', rows: [
        ...PAD_ACTIONS.map(({ id, label }): SettingRow => ({ id: `pad-bind-${id}`, words: `${label} button bind ${WORDS}`, node: <BindRow action={id} label={id === 'gyro' && pad.gyroWhen === 'hold' ? 'Gyro, held' : label} one={pad.binds[id][0]} two={pad.binds[id][1]} symbols={pad.symbols} /> })),
      ],
    },
  ];
}
