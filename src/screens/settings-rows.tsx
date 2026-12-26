// Every setting there is, as rows in groups. The page places them, search picks
// from them. Changes work at once.

import { useState, type ReactNode } from 'react';
import type { CrosshairConfig, Settings } from '../app-types';
import { ANNOUNCER_PACKS, previewHit } from '../game/audio';
import {
  cm360, DEFAULT_KEYBINDS, KEYBIND_ACTIONS, MAX_DPI, MAX_FOV, MAX_SENSITIVITY, MAX_VERT_SCALE, MAX_VIEWMODEL_OFFSET, MAX_ZOOM_FOV,
  MIN_DPI, MIN_FOV, MIN_SENSITIVITY, MIN_VERT_SCALE, MIN_VIEWMODEL_OFFSET, MIN_ZOOM_FOV, SENSITIVITY_STEP, type KeybindAction,
} from '../game/constants';
import { Color, KeyField, NumberRow, Pick, Row, Select, Slab, Slider, Switch, TextField, Toggle, Track, type Choice, type SymbolName } from '../kit';
import { decodeCrosshair, decodeSettings, DEFAULT_CROSSHAIR, DEFAULT_SETTINGS, encodeCrosshair, encodeSettings, ENEMY_OUTLINE_MAX, ENEMY_OUTLINE_MIN } from '../settings/codec';
import { PLAY, playOf, rangeOf, type HitSound, type Play } from '../settings/play';
import { FLAT_LIGHT } from '../game/world/flat-sets';
import { hubHere } from '../game/hub/here';
import { HUB_NAME } from '../game/hub/protocol';
import { PRIVACY_URL, TERMS_URL } from '../links';
import { AimPicture, Codes, EnemyPicture, Shapes } from './settings-parts';
import { LiveWindow } from './settings-live';
import { OwnColors } from './settings-color';
import { Few, HitShapes, Looks, MapColors, OtherGame } from './settings-picks';
import { keyName } from './keys';
import { decodeTheme, encodeTheme, themeOf } from './match/theme';
import { padGroups } from './settings-pad';
import { ThemeEditor, ThemeList, ThemeWindow, withTheme } from './settings-theme';

export type SettingsTab = 'controls' | 'pad' | 'crosshair' | 'theme' | 'gun' | 'video' | 'sound' | 'comfort' | 'account';
export const SETTINGS_TABS: readonly { id: SettingsTab; label: string; sym: SymbolName }[] = [
  { id: 'controls', label: 'Controls', sym: 'mouse' },
  { id: 'pad', label: 'Controller', sym: 'pad' },
  { id: 'crosshair', label: 'Crosshair', sym: 'cross' },
  { id: 'video', label: 'Video', sym: 'screen' },
  { id: 'gun', label: 'Gun', sym: 'gun' },
  { id: 'theme', label: 'HUD', sym: 'brush' },
  { id: 'sound', label: 'Sound', sym: 'sound' },
  { id: 'comfort', label: 'Comfort', sym: 'eye' },
  { id: 'account', label: 'Account', sym: 'robot' },
];

// Settings other branches add; their rows show up once they exist.
export type AllSettings = Settings & { showHands?: boolean };

export type SettingsDeps = {
  settings: AllSettings;
  onChange: (s: AllSettings) => void;
  autoGraphics?: (s: AllSettings) => AllSettings; // hands the graphics back to the game
  hands?: boolean; // the game can show hands
  robotColor?: string; // yours
  overMatch?: boolean; // the match runs behind the page
  hearVoice?: (id: Settings['announcerPack']) => void;
  soundCredits?: () => void;
  name: ReactNode; // the player's name in its own font, or "Guest"
  guest: boolean;
  onSignIn?: () => void;
  onLogOut?: () => void;
  onAdmin?: () => void;
  onDelete?: () => void; // the account
  onMail?: () => void;
  email?: ReactNode; // the email on the account, with its buttons
  onFeedback: () => void;
  onResetAll: () => void;
};

// `keys`: what it sets, for "Reset page"; `fresh`: what that is instead, where it isn't all
// of a key and something was changed. `words`: what people call it, for the search.
export type SettingRow = { id: string; words: string; node: ReactNode; keys?: readonly (keyof AllSettings)[]; fresh?: Partial<AllSettings> };
export type SettingGroup = { id: string; tab: SettingsTab; col: 0 | 1 | 'both'; title?: string; rows: SettingRow[]; className?: string };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const deg = (v: number) => `${v.toFixed(0)}°`;
const times = (v: number) => `${v.toFixed(2)}x`;

const KEY_LABELS: Partial<Record<string, string>> = {
  forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump', dash: 'Dash', zoom: 'Zoom', scoreboard: 'Scoreboard', chat: 'Chat',
  taunt: 'Taunt', inspect: 'Inspect gun', view: 'Third person', restart: 'Restart drill', fire: 'Fire', boost: 'Boost',
};

type Binds = Settings['keybinds'];
type Action = { id: KeybindAction; label: string; alt?: KeybindAction };

// Fire and Boost come from KEYBIND_ACTIONS once the client branch is in.
const MOUSE = [{ id: 'fire', label: 'Fire', alt: 'fireAlt' }, { id: 'boost', label: 'Boost', alt: 'boostAlt' }] as unknown as readonly Action[];
const KEYS = KEYBIND_ACTIONS as readonly Action[];
const ACTIONS = KEYS.some((a) => a.id === MOUSE[0].id) ? KEYS : [...MOUSE, ...KEYS];
const DEFAULT_KEYS = DEFAULT_KEYBINDS as Binds;

// Whoever had this key gets the old one, so nothing ends up without a key.
function assign(binds: Binds, action: KeybindAction, code: string): Binds {
  const next = { ...binds, [action]: code };
  const other = (Object.keys(binds) as KeybindAction[]).find((a) => a !== action && binds[a] === code);
  if (other) next[other] = binds[action];
  return next;
}

function VoiceRow({ on, value, onChange, hear, onReset, changed }: { on: boolean; value: Settings['announcerPack']; onChange: (v: Settings['announcerPack'] | 'off') => void; hear?: SettingsDeps['hearVoice']; onReset: () => void; changed: boolean }) {
  return (
    <Row label='Voice' changed={changed} onReset={onReset}>
      {hear && <Slab small className='s-hear' sym='play' disabled={!on} aria-label='Hear it' sound='none' onClick={() => hear(value)} />}
      <Select label='Voice' value={on ? value : 'off'} choices={[...ANNOUNCER_PACKS.map((p) => ({ id: p.id, label: p.name })), { id: 'off' as const, label: 'Off' }]} onChange={onChange} />
    </Row>
  );
}

function HitSoundRow({ value, volume, onChange, onReset, changed }: { value: HitSound; volume: number; onChange: (v: HitSound) => void; onReset: () => void; changed: boolean }) {
  return (
    <Row label='Hit sound' changed={changed} onReset={onReset}>
      <Slab small className='s-hear' sym='play' disabled={value === 'off'} aria-label='Hear it' sound='none' onClick={() => previewHit(value, volume)} />
      <Select label='Hit sound' value={value} choices={[{ id: 'tick', label: 'Tick' }, { id: 'bell', label: 'Bell' }, { id: 'knock', label: 'Knock' }, { id: 'off', label: 'Off' }]} onChange={(v) => { onChange(v); if (v !== 'off') previewHit(v, volume); }} />
    </Row>
  );
}

function ServerRow({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  return <TextField label='Server (only while developing)' value={text} placeholder='ws://…' spellCheck={false} onChange={setText} onBlur={() => onChange(text.trim())} />;
}

export function settingGroups(d: SettingsDeps): SettingGroup[] {
  const s = d.settings;
  // On automatic graphics what the game picked is the default.
  const D: AllSettings = s.gfxAuto
    ? { ...DEFAULT_SETTINGS, resolutionScale: s.resolutionScale, lowSpec: s.lowSpec, plainWater: s.plainWater, bloom: s.bloom, shadows: s.shadows, antialias: s.antialias, vignette: s.vignette }
    : DEFAULT_SETTINGS;
  const play = playOf(s);
  const set = (patch: Partial<AllSettings>) => d.onChange({ ...s, ...patch });
  const ch = s.crosshair;
  const aim = (patch: Partial<CrosshairConfig>) => set({ crosshair: { ...ch, ...patch } });
  const X = DEFAULT_CROSSHAIR;
  const robot = d.robotColor ?? '#99df2c';

  type Num = { [K in keyof AllSettings]-?: NonNullable<AllSettings[K]> extends number ? K : never }[keyof AllSettings];
  type Flag = { [K in keyof AllSettings]-?: NonNullable<AllSettings[K]> extends boolean ? K : never }[keyof AllSettings];
  type Hex = 'worldColor' | 'enemyColor' | 'enemyOutlineColor';

  const slide = (key: Num, label: string, words: string, min: number, max: number, step: number, show?: (v: number) => string, more: { note?: ReactNode; off?: boolean } = {}): SettingRow => ({
    id: key, words: `${label} ${words}`, keys: [key],
    node: <Slider label={label} value={(s[key] as number | undefined) ?? (D[key] as number)} min={min} max={max} step={step} show={show} changed={s[key] !== D[key]} onReset={() => set({ [key]: D[key] })} onChange={(v) => set({ [key]: v })} {...more} />,
  });
  const flip = (key: Flag, label: string, words: string, more: { note?: ReactNode; off?: boolean; children?: ReactNode } = {}): SettingRow => ({
    id: key, words: `${label} ${words}`, keys: [key],
    node: <Switch label={label} on={!!s[key] && !more.off} changed={!more.off && !!s[key] !== !!D[key]} onReset={() => set({ [key]: D[key] })} onChange={(v) => set({ [key]: v })} {...more} />,
  });
  const paint = (key: Hex, label: string, words: string, off = false): SettingRow => ({
    id: key, words: `${label} ${words} color colour`, keys: [key],
    node: (
      <Row label={label} off={off} changed={s[key] !== D[key]} onReset={() => set({ [key]: D[key] })}>
        <Color label={label} value={s[key]} onChange={(v) => set({ [key]: v })} />
      </Row>
    ),
  });
  const shape = (key: 'size' | 'thickness' | 'gap' | 'dotSize' | 'outlineThickness', label: string, words: string, min: number, max: number, off: boolean, value = ch[key], patch = (v: number): Partial<CrosshairConfig> => ({ [key]: v })): SettingRow => ({
    id: `aim-${key}`, words: `${label} ${words}`, keys: ['crosshair'],
    node: <Slider label={label} value={value} min={min} max={max} step={1} off={off} changed={!off && ch[key] !== X[key]} onReset={() => aim(patch(X[key]))} onChange={(v) => aim(patch(v))} />,
  });

  // Settings that may be unset (settings/play.ts): unset is how the game comes.
  type Share = 'gunSize' | 'killVolume' | 'beamWidth' | 'beamGlow' | 'beamTime';
  const share = (key: Share, label: string, words: string, more: { off?: boolean } = {}): SettingRow => {
    const [, least, most] = rangeOf(key);
    return {
      id: key, words: `${label} ${words}`, keys: [key],
      node: <Slider label={label} value={play[key]} min={least} max={most} step={0.05} show={pct} changed={play[key] !== PLAY[key]} onReset={() => set({ [key]: undefined })} onChange={(v) => set({ [key]: v })} {...more} />,
    };
  };
  type Few = 'gunSide' | 'names' | 'otherShots' | 'killFx';
  const few = <K extends Few>(key: K, label: string, words: string, choices: readonly Choice<Play[K]>[], off = false): SettingRow => ({
    id: key, words: `${label} ${words}`, keys: [key],
    node: (
      <Row label={label} off={off} changed={play[key] !== PLAY[key]} onReset={() => set({ [key]: undefined })}>
        <Pick label={label} value={play[key]} choices={choices.map((c) => ({ ...c, off }))} onChange={(v) => set({ [key]: v })} />
      </Row>
    ),
  });
  // `is`: what it is set to when it isn't as the game comes; `on`: how the switch stands then.
  const either = (key: 'lookUp' | 'killFeed' | 'push', label: string, words: string, is: 'down' | 'off', on: boolean): SettingRow => ({
    id: key, words: `${label} ${words}`, keys: [key],
    node: <Switch label={label} on={(play[key] === is) === on} changed={play[key] === is} onReset={() => set({ [key]: undefined })} onChange={(v) => set({ [key]: v === on ? is : undefined })} />,
  });
  const window_ = (words: string): SettingRow => ({ id: 'live', words, node: <LiveWindow settings={s} /> });
  const amount = [{ id: 'full', label: 'All' }, { id: 'less', label: 'Less' }] as const;

  const dot = ch.style === 'dot';
  const cm = cm360(s.sensitivity, s.dpi);
  const slow = s.lowSpec;
  const binds = { ...DEFAULT_KEYS, ...s.keybinds };

  return [
    /* ── Controls ── */
    {
      id: 'mouse', tab: 'controls', col: 0, title: 'Mouse', rows: [
        slide('sensitivity', 'Sensitivity', 'sens cm 360 turn mouse too fast slow speed', MIN_SENSITIVITY, MAX_SENSITIVITY, SENSITIVITY_STEP, undefined, { note: `${cm < 10 ? cm.toFixed(1) : Math.round(cm)} cm per turn` }),
        { id: 'otherGame', words: 'same as in sensitivity convert converter from another game cs cs2 csgo counter strike valorant apex quake overwatch cod call of duty fortnite', node: <OtherGame value={s.sensitivity} onChange={(sensitivity) => set({ sensitivity })} /> },
        slide('vertScale', 'Up and down', 'vertical sensitivity y axis', MIN_VERT_SCALE, MAX_VERT_SCALE, 0.05, times),
        either('lookUp', 'Flip up and down', 'invert inverted mouse y axis look', 'down', true),
        {
          id: 'dpi', words: 'mouse dpi', keys: ['dpi'],
          node: <NumberRow label='Mouse DPI' value={s.dpi} min={MIN_DPI} max={MAX_DPI} step={50} changed={s.dpi !== D.dpi} onReset={() => set({ dpi: D.dpi })} onChange={(v) => set({ dpi: v })} />,
        },
        flip('rawInput', 'Raw input', 'mouse acceleration smoothing'),
      ],
    },
    {
      id: 'view', tab: 'controls', col: 0, title: 'View', rows: [
        window_('field of view fov zoom picture preview'),
        slide('fov', 'Field of view', 'fov see more wide angle zoomed in motion sick dizzy', MIN_FOV, MAX_FOV, 1, deg),
        slide('zoomFov', 'Zoom view', 'zoom fov ads scope', MIN_ZOOM_FOV, MAX_ZOOM_FOV, 1, deg),
        slide('zoomSens', 'Zoom sensitivity', 'ads aim', 0.1, 2, 0.05, times),
      ],
    },
    {
      id: 'keys', tab: 'controls', col: 1, title: 'Keys', className: 's-keys', rows: [
        ...ACTIONS.flatMap(({ id, label, alt }) => {
          const name = KEY_LABELS[id] ?? label;
          const click = /^(fire|boost)/.test(id); // only these take a left click
          const field = (a: KeybindAction, l: string) => <KeyField label={l} value={binds[a]} show={(c) => (c || a === id ? keyName(c) : '+')} mouse left={click} onChange={(code) => set({ keybinds: assign(binds, a, code) })} />;
          const row: SettingRow = {
            id: `key-${id}`, keys: ['keybinds'], words: `${name} ${label} key bind keyboard mouse button ${click ? 'shoot rocket jump' : ''} ${keyName(binds[id])}`,
            node: (
              <Row
                label={name}
                changed={binds[id] !== DEFAULT_KEYS[id] || (!!alt && binds[alt] !== DEFAULT_KEYS[alt])}
                onReset={() => {
                  const next = assign(binds, id, DEFAULT_KEYS[id]);
                  set({ keybinds: alt ? { ...next, [alt]: DEFAULT_KEYS[alt] } : next });
                }}
              >
                {field(id, name)}
                {alt && field(alt, `${name}, second key`)}
              </Row>
            ),
          };
          return id !== 'jump' || s.holdToHop === undefined ? [row] : [row, {
            id: 'holdToHop', keys: ['holdToHop' as const], words: 'hold jump to keep hopping bunny hop bhop auto space',
            node: <Switch label='Hold jump to keep hopping' on={s.holdToHop} changed={!s.holdToHop} onReset={() => set({ holdToHop: true })} onChange={(v) => set({ holdToHop: v })} />,
          }];
        }),
      ],
    },

    ...padGroups(s, set),

    /* ── Crosshair ── */
    {
      id: 'aim', tab: 'crosshair', col: 0, rows: [
        { id: 'aim-picture', words: 'crosshair test preview reticle hit marker', node: <AimPicture cfg={ch} hit={{ shape: play.hitMark, color: play.hitColor }} sound={play.hitSound} volume={play.killVolume} /> },
        { id: 'aim-shapes', keys: ['crosshair'], words: 'crosshair shape style gap plus cross dot circle preset', node: <Shapes cfg={ch} onPick={aim} /> },
      ],
    },
    {
      id: 'hit', tab: 'crosshair', col: 0, title: 'Hit marker', rows: [
        { id: 'hitMark', keys: ['hitMark'], words: 'hit marker hitmarker shape cross ring dots off', node: <HitShapes value={play.hitMark} color={play.hitColor} onPick={(hitMark) => set({ hitMark })} /> },
        { id: 'hitColor', keys: ['hitColor'], words: 'hit marker hitmarker color colour', node: play.hitMark !== 'off' && <Few label='Hit marker color' value={play.hitColor} colors={['#ff4d2e', '#ffffff', '#ffe100', '#00e5ff', '#ff2bd6', '#00ff88']} onChange={(hitColor) => set({ hitColor })} /> },
        { id: 'hitSound', keys: ['hitSound'], words: 'hit sound hitsound marker ding tick bell knock', node: <HitSoundRow value={play.hitSound} volume={play.killVolume} changed={play.hitSound !== PLAY.hitSound} onReset={() => set({ hitSound: undefined })} onChange={(hitSound) => set({ hitSound })} /> },
      ],
    },
    {
      id: 'aim-shape', tab: 'crosshair', col: 1, title: 'Shape', rows: [
        shape('size', 'Length', 'crosshair size', 0, 30, dot),
        shape('thickness', 'Thickness', 'crosshair width', 1, 8, dot),
        shape('gap', 'Gap', 'crosshair spread', 0, 20, dot),
        // "Cross with dot" is a cross with this above 0.
        shape('dotSize', 'Dot', 'crosshair center centre dot', dot ? 1 : 0, 10, false, dot || ch.style === 'cross-dot' ? Math.max(ch.dotSize, ch.thickness) : ch.dotSize,
          (v) => (dot ? { dotSize: Math.max(1, v), thickness: Math.min(ch.thickness, Math.max(1, v)) } : { dotSize: v, style: ch.style === 'cross-dot' ? 'cross' : ch.style })),
      ],
    },
    {
      id: 'aim-color', tab: 'crosshair', col: 1, title: 'Color', rows: [
        {
          id: 'aim-color', keys: ['crosshair'], words: 'crosshair color colour', node: (
            <Few label='Crosshair color' value={ch.color} colors={['#00ff88', '#ffffff', '#ff2bd6', '#ffe100', '#00e5ff', '#ff3b30']} onChange={(color) => aim({ color })} />
          ),
        },
        {
          id: 'aim-outline', keys: ['crosshair'], words: 'crosshair outline border',
          node: <Switch label='Outline' on={ch.outline} changed={ch.outline !== X.outline} onReset={() => aim({ outline: X.outline })} onChange={(outline) => aim({ outline })} />,
        },
        shape('outlineThickness', 'Outline width', 'crosshair border thickness', 1, 4, !ch.outline),
        {
          id: 'aim-outlineColor', keys: ['crosshair'], words: 'crosshair outline color colour',
          node: (
            <Row label='Outline color' off={!ch.outline} changed={ch.outlineColor !== X.outlineColor} onReset={() => aim({ outlineColor: X.outlineColor })}>
              <Color label='Outline color' value={ch.outlineColor} onChange={(outlineColor) => aim({ outlineColor })} />
            </Row>
          ),
        },
      ],
    },

    {
      id: 'aim-share', tab: 'crosshair', col: 1, rows: [
        {
          id: 'aim-code', words: 'crosshair code share copy paste import export',
          node: <Codes copy={() => encodeCrosshair(ch)} paste={(text) => { const c = decodeCrosshair(text); if (c) set({ crosshair: c }); return !!c; }} />,
        },
      ],
    },

    /* ── HUD ── */
    {
      id: 'theme-look', tab: 'theme', col: 0, title: 'Colors', rows: [
        { id: 'theme-window', words: 'theme hud colors colours preview', node: <ThemeWindow theme={themeOf(s)} robot={robot} overMatch={d.overMatch} /> },
        { id: 'theme-pick', keys: ['hudTheme'], words: 'theme hud colors colours black white plum clear skin', node: <ThemeList settings={s} robot={robot} set={set} /> },
        { id: 'theme-edit', words: 'theme hud own background text mark opacity transparent name', node: <ThemeEditor key={s.hudTheme} settings={s} robot={robot} set={set} /> },
        {
          id: 'theme-code', words: 'theme hud code share copy paste import export',
          node: <Codes copy={() => encodeTheme(themeOf(s))} paste={(text) => { const t = decodeTheme(text); const next = t && withTheme(s, t); if (next) set(next); return !!next; }} />,
        },
      ],
    },
    {
      id: 'hud', tab: 'theme', col: 1, title: 'On screen', rows: [
        slide('uiScale', 'Size', 'hud ui scale interface text too big small', 0.7, 1.5, 0.05, pct),
        few('names', 'Names over players', 'nametags name tags plates enemy enemies', [{ id: 'always', label: 'Always' }, { id: 'near', label: 'Near' }, { id: 'off', label: 'Off' }]),
        either('killFeed', 'Kill feed', 'killfeed kills list who shot whom hud', 'off', false),
        {
          id: 'killBadge', keys: ['killBadge'], words: 'kill badge medal double kill place position hud',
          node: (
            <Row label='Kill badge' changed={(s.killBadge ?? 'top') !== 'top'} onReset={() => set({ killBadge: 'top' })}>
              <Select label='Kill badge' value={s.killBadge ?? 'top'} onChange={(v) => set({ killBadge: v })} choices={[{ id: 'top', label: 'Top' }, { id: 'low', label: 'Low left' }, { id: 'off', label: 'Off' }]} />
            </Row>
          ),
        },
        { id: 'hideChat', keys: ['hideChat'], words: 'hide chat messages mute turn off', node: <Switch label='Chat' on={!s.hideChat} changed={s.hideChat} onReset={() => set({ hideChat: false })} onChange={(v) => set({ hideChat: !v })} /> },
        { id: 'showSpeed', keys: ['showSpeed'], words: 'show speed velocity hud speedometer', node: <Switch label='Speed' on={!!s.showSpeed} changed={!!s.showSpeed} onReset={() => set({ showSpeed: false })} onChange={(v) => set({ showSpeed: v })} /> },
        flip('showFps', 'FPS', 'show frame rate counter'),
        flip('showPing', 'Ping', 'show scoreboard latency lag connection'),
      ],
    },

    /* ── Video ── */
    { id: 'looks', tab: 'video', col: 'both', rows: [{ id: 'looks', words: 'look preset pretty clean fast quality lag slow fps performance low spec potato best competitive', node: <Looks settings={s} onChange={d.onChange} /> }] },
    { id: 'video-live', tab: 'video', col: 0, className: 'is-stuck', rows: [window_('map picture preview')] },
    {
      id: 'map', tab: 'video', col: 0, title: 'Map', rows: [
        { id: 'mapColors', keys: ['mapStyle', 'mapColors'], words: 'map colors colours flat painted solid plain textures walls floor own ink paper clay frost chalk iris too bright dark cant see enemies ratz fullbright', node: <MapColors settings={s} set={set} /> },
        ...(s.mapStyle === 'flat' ? [
          ...(s.mapColors === 'own' ? [{ id: 'mapOwn', words: 'map own colors walls floor ceiling edges', node: <OwnColors settings={s} set={set} /> }] : []),
          {
            id: 'mapLight', keys: ['mapLight' as const], words: 'map light shade shadow too dark bright',
            node: <Slider label='Light and shade' value={s.mapLight ?? FLAT_LIGHT} min={0} max={1} step={0.05} show={pct} changed={(s.mapLight ?? FLAT_LIGHT) !== FLAT_LIGHT} onReset={() => set({ mapLight: undefined })} onChange={(v) => set({ mapLight: v })} />,
          },
        ] : [
          slide('worldBrightness', 'Brightness', 'map world light too dark bright gamma fullbright', 0, 1, 0.05, pct),
          paint('worldColor', 'Tint', 'map world'),
        ]),
      ],
    },
    {
      id: 'screen', tab: 'video', col: 1, title: 'Screen', rows: [
        slide('resolutionScale', 'Resolution', 'render scale quality sharp blurry pixelated lag slow fps', 0.5, 2, 0.05, pct),
        {
          id: 'fpsLimit', keys: ['fpsLimit'], words: 'frame limit rate fps vsync unlimited cap',
          node: (
            <Row label='Frame limit' changed={s.fpsLimit !== D.fpsLimit} onReset={() => set({ fpsLimit: D.fpsLimit })}>
              <Select
                label='Frame limit' value={s.fpsLimit} onChange={(v) => set({ fpsLimit: v })}
                choices={[{ id: 0, label: 'VSync' }, { id: 240, label: '240 fps' }, { id: 144, label: '144 fps' }, { id: 120, label: '120 fps' }, { id: 60, label: '60 fps' }, { id: -1, label: 'No limit' }]}
              />
            </Row>
          ),
        },
      ],
    },
    {
      id: 'effects', tab: 'video', col: 1, title: 'Effects', rows: [
        ...(d.autoGraphics ? [{
          id: 'gfxAuto', words: 'automatic quality graphics performance fps',
          node: <Switch label='Automatic quality' on={!!s.gfxAuto} onChange={(v) => d.onChange(v && d.autoGraphics ? d.autoGraphics(s) : { ...s, gfxAuto: false })} />,
        }] : []),
        flip('lowSpec', 'Simple graphics', 'fast mode low spec performance slow computer laptop chromebook lag stutter choppy fps'),
        ...(slow ? [flip('plainWater', 'Plain water', 'pool no graphics chip performance slow computer lag')] : []),
        flip('shadows', 'Shadows', 'effects lag', { off: slow }),
        flip('antialias', 'Smooth edges', 'anti-aliasing antialiasing smaa jagged pixels', { off: slow }),
        flip('vignette', 'Dark corners', 'vignette', { off: slow || s.mapStyle === 'flat' }),
        {
          id: 'bloom', keys: ['bloom', 'bloomIntensity'], words: 'bloom glow intensity strength too bright lag',
          node: (
            <Row label='Bloom' off={slow} changed={!slow && (s.bloom !== D.bloom || (s.bloomIntensity ?? 0.8) !== 0.8)} onReset={() => set({ bloom: D.bloom, bloomIntensity: 0.8 })}>
              {s.bloom && !slow && <span className='s-short'><Track label='Bloom strength' value={s.bloomIntensity ?? 0.8} min={0} max={1.5} step={0.05} show={pct} onChange={(v) => set({ bloomIntensity: v })} /></span>}
              <Toggle label='Bloom' on={s.bloom && !slow} off={slow} onChange={(v) => set({ bloom: v })} />
            </Row>
          ),
        },
        few('otherShots', 'Shots of others', 'other players beams effects distracting lag', amount),
        few('killFx', 'Kill effects', 'kills explosion sparks parts paint blood gibs distracting lag', amount),
      ],
    },
    {
      id: 'gun-look', tab: 'gun', col: 0, rows: [window_('gun viewmodel weapon picture preview')],
    },
    {
      id: 'beam', tab: 'gun', col: 0, title: 'Your beam', rows: [
        share('beamWidth', 'Width', 'beam rail trail thick thin laser shot'),
        share('beamGlow', 'Strength', 'beam rail trail bright glow laser shot too bright'),
        share('beamTime', 'Time', 'beam rail trail how long stays laser shot'),
        either('push', 'Shot pushes the view', 'recoil kick shake camera punch motion sick', 'off', false),
      ],
    },
    {
      id: 'gun', tab: 'gun', col: 1, title: 'Gun', rows: [
        few('gunSide', 'Side', 'gun hand left handed right middle center centre quake viewmodel weapon', [{ id: 'left', label: 'Left' }, { id: 'middle', label: 'Middle' }, { id: 'right', label: 'Right' }], s.hideViewmodel),
        share('gunSize', 'Size', 'gun viewmodel weapon big small scale', { off: s.hideViewmodel }),
        flip('hideViewmodel', 'Hide gun', 'viewmodel weapon in the way'),
        ...(d.hands ? [{
          id: 'showHands', keys: ['showHands' as const], words: 'show hands arms viewmodel',
          node: <Switch label='Show hands' on={(s.showHands ?? true) && !s.hideViewmodel} off={s.hideViewmodel} changed={s.showHands === false} onReset={() => set({ showHands: true })} onChange={(v) => set({ showHands: v })} />,
        }] : []),
        slide('viewmodelMotion', 'Movement', 'gun bob bobbing sway motion viewmodel sick', 0, 1, 0.05, pct, { off: s.hideViewmodel }),
        {
          id: 'viewmodelOffset', keys: ['viewmodelOffset'], words: 'gun position offset x y z viewmodel weapon place',
          node: (
            <div className='s-place'>
              <Row label='Position' off={s.hideViewmodel} changed={(['x', 'y', 'z'] as const).some((a) => s.viewmodelOffset[a] !== D.viewmodelOffset[a])} onReset={() => set({ viewmodelOffset: { ...D.viewmodelOffset } })}>{null}</Row>
              <div>
                {([['x', 'Sideways'], ['y', 'Height'], ['z', 'Depth']] as const).map(([axis, label]) => (
                  <Slider key={axis} label={label} value={s.viewmodelOffset[axis]} min={MIN_VIEWMODEL_OFFSET} max={MAX_VIEWMODEL_OFFSET} step={0.01} off={s.hideViewmodel} onChange={(v) => set({ viewmodelOffset: { ...s.viewmodelOffset, [axis]: v } })} />
                ))}
              </div>
            </div>
          ),
        },
      ],
    },
    /* ── Sound ── */
    {
      id: 'volume', tab: 'sound', col: 0, title: 'Volume', rows: [
        slide('volume', 'Everything', 'master volume loud quiet mute sound', 0, 1, 0.01, pct),
        slide('sfxVolume', 'Game sounds', 'sfx effects volume loud quiet mute', 0, 1, 0.01, pct),
        share('killVolume', 'Your kills', 'kill sound volume loud quiet explosion burst'),
        slide('announcerVolume', 'Announcer', 'voice volume loud quiet mute', 0, 1, 0.01, pct, { off: !s.announcerEnabled }),
        flip('uiSounds', 'Menu sounds', 'ui click hover interface'),
      ],
    },
    {
      id: 'music', tab: 'sound', col: 1, title: 'Music', rows: [
        {
          id: 'music', keys: ['music'], words: 'music songs soundtrack on off everywhere menus match',
          node: (
            <Row label='Songs' changed={s.music !== D.music} onReset={() => set({ music: D.music })}>
              <Select label='Songs' value={s.music} onChange={(v) => set({ music: v })} choices={[{ id: 'all', label: 'Everywhere' }, { id: 'menu', label: 'Menus' }, { id: 'off', label: 'Off' }]} />
            </Row>
          ),
        },
        slide('musicVolume', 'Volume', 'music songs loud quiet', 0, 1, 0.01, pct, { off: s.music === 'off' }),
        flip('musicShuffle', 'Shuffle', 'music songs random order', { off: s.music === 'off' }),
        flip('matchTunes', 'Win and lose tunes', 'music match end victory defeat', { off: s.music !== 'all' }),
      ],
    },
    {
      id: 'announcer', tab: 'sound', col: 1, title: 'Announcer', rows: [
        {
          id: 'announcerPack', keys: ['announcerPack', 'announcerEnabled'], words: 'announcer voice pack on off mute',
          node: <VoiceRow on={s.announcerEnabled} value={s.announcerPack} hear={d.hearVoice} changed={s.announcerPack !== D.announcerPack || s.announcerEnabled !== D.announcerEnabled} onReset={() => set({ announcerPack: D.announcerPack, announcerEnabled: D.announcerEnabled })} onChange={(v) => set(v === 'off' ? { announcerEnabled: false } : { announcerPack: v, announcerEnabled: true })} />,
        },
        flip('captions', 'Show the words', 'announcer captions subtitles deaf text'),
        ...(d.soundCredits ? [{ id: 'soundCredits', words: 'sound credits license licence', node: <div className='s-acts'><Slab small onClick={d.soundCredits}>Sound credits</Slab></div> }] : []),
      ],
    },

    /* ── Comfort ── */
    {
      id: 'calm', tab: 'comfort', col: 0, title: 'Motion', rows: [
        flip('reducedEffects', 'Reduced effects', 'motion shake flash explosions epilepsy sick dizzy', { note: 'No shake, no flashes' }),
      ],
    },
    ...(hubHere.noHall ? [] : [{
      id: 'plaza', tab: 'comfort' as const, col: 0 as const, title: HUB_NAME, rows: [
        flip('gamesCorner', 'Games hall', 'drive-in plaza games hall machines slots casino gambling cards hide close', { note: 'Off: its shutters are down' }),
      ],
    }]),
    {
      id: 'others', tab: 'comfort', col: 1, title: 'Other players', rows: [
        { id: 'enemyPicture', words: 'enemy players outline preview', node: <EnemyPicture settings={s} /> },
        flip('enemyBright', 'One bright color', 'enemy enemies glow colorblind color colour blind visibility cant see find spot'),
        paint('enemyColor', 'Their color', 'enemy enemies', !s.enemyBright),
        flip('enemyOutline', 'Outline', 'enemy enemies players visibility colorblind cant see find spot'),
        paint('enemyOutlineColor', 'Outline color', 'enemy enemies players', !s.enemyOutline),
        slide('enemyOutlineWidth', 'Outline width', 'enemy enemies players thickness', ENEMY_OUTLINE_MIN, ENEMY_OUTLINE_MAX, 0.5, undefined, { off: !s.enemyOutline }),
        flip('partingShots', 'Parting Shots', 'parting shot killcam death screen effect cosmetic killed kill crack', { note: 'Off: a red edge', off: s.reducedEffects }),
      ],
    },

    /* ── Account ── */
    {
      id: 'you', tab: 'account', col: 0, title: 'You', rows: [
        {
          id: 'name', words: 'player name account username guest sign in register log out mail letters gift code redeem',
          node: (
            <div className='s-you'>
              <span className='k-x'>{d.name}</span>
              <div className='s-acts'>
                {d.guest && d.onSignIn && <Slab tone='yellow' small sym='person' onClick={d.onSignIn}>Sign in</Slab>}
                {!d.guest && d.onLogOut && <Slab small sym='leave' onClick={d.onLogOut}>Log out</Slab>}
                {d.onMail && <Slab small sym='mail' data-to='mail' onClick={d.onMail}>Mail</Slab>}
                {d.onAdmin && <Slab small sym='settings' onClick={d.onAdmin}>Admin</Slab>}
              </div>
            </div>
          ),
        },
        ...(d.email ? [{ id: 'email', words: 'email mail address lost forgot password recovery', node: d.email }] : []),
        {
          id: 'feedback', words: 'feedback bug report contact help privacy terms data legal',
          node: (
            <div className='s-acts'>
              <Slab small sym='chat' onClick={d.onFeedback}>Feedback</Slab>
              <a href={PRIVACY_URL} target='_blank' rel='noreferrer' className='k-slab k-plum k-s'>Privacy</a>
              <a href={TERMS_URL} target='_blank' rel='noreferrer' className='k-slab k-plum k-s'>Terms</a>
            </div>
          ),
        },
        ...(d.onDelete ? [{ id: 'delete', words: 'delete remove account erase data privacy', node: <div className='s-acts'><Slab small onClick={d.onDelete}>Delete account</Slab></div> }] : []),
        ...(import.meta.env.DEV ? [{ id: 'serverUrl', words: 'server url lan', node: <ServerRow value={s.serverUrl} onChange={(v) => set({ serverUrl: v })} /> }] : []),
      ],
    },
    {
      id: 'all', tab: 'account', col: 1, title: 'All settings', rows: [
        {
          id: 'settings-code', words: 'settings code backup copy paste import export move transfer',
          node: <Codes copy={() => encodeSettings(s)} paste={(text) => { const next = decodeSettings(text); if (next) d.onChange(next); return !!next; }} />,
        },
        { id: 'reset-all', words: 'reset all settings defaults', node: <div className='s-acts'><Slab small sym='undo' onClick={d.onResetAll}>Reset all</Slab></div> },
      ],
    },
  ];
}
