// The settings of the maps, the gun, the hit and the screen: what is read from the browser
// and from a pasted code, and that nothing saved before them changes.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Settings } from '../src/app-types';
import { decodeSettings, DEFAULT_SETTINGS, encodeSettings } from '../src/settings/codec';
import { PLAY, playOf, rangeOf } from '../src/settings/play';
import { loadSettings, SETTINGS_KEY } from '../src/settings/stored';

// Both ways a saved setting comes in.
const saved = new Map<string, string>();
Object.assign(globalThis, { window: { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) } } });
const fromBrowser = (s: object): Settings => {
  saved.set(SETTINGS_KEY, JSON.stringify(s));
  return loadSettings();
};
const fromCode = (s: object): Settings => {
  const got = decodeSettings(encodeSettings(s as Settings));
  assert.ok(got);
  return got;
};
const ways = [['browser', fromBrowser], ['code', fromCode]] as const;

const BROKEN: Record<string, unknown[]> = {
  mapStyle: ['neon', 1, null], mapColors: ['lava', {}, 7], mapLight: ['1', null, 'NaN'],
  mapOwn: [null, 'red', {}, { walls: '#112233', floor: 'red', ceiling: '#112233', details: '#112233' }],
  gunSide: ['up', 3], hitMark: [{}, 'star'], hitSound: ['../x', 0], names: [true], killFeed: [false], lookUp: [-1], otherShots: [0.5], killFx: ['none'], push: [0],
  gunSize: ['big', null], killVolume: ['1'], beamWidth: [null], beamGlow: [[]], beamTime: [{}], hitColor: ['red', '#12', 5, '#ff4d2e;}'],
};
test('a broken value is as if it had never been set', () => {
  for (const [way, read] of ways) for (const [key, values] of Object.entries(BROKEN)) for (const v of values) {
    assert.equal(read({ ...DEFAULT_SETTINGS, [key]: v })[key as keyof Settings], undefined, `${way}: ${key} = ${JSON.stringify(v)}`);
  }
});

test('a number too small or too large stops at its end', () => {
  for (const [way, read] of ways) {
    for (const key of ['gunSize', 'killVolume', 'beamWidth', 'beamGlow', 'beamTime'] as const) {
      const [, least, most] = rangeOf(key);
      assert.equal(read({ [key]: -50 })[key], least, `${way}: ${key}`);
      assert.equal(read({ [key]: 50 })[key], most, `${way}: ${key}`);
    }
    assert.equal(read({ mapLight: 9 }).mapLight, 1);
    assert.equal(read({ mapLight: -9 }).mapLight, 0);
  }
});

test('what was picked comes back, from the browser and from a code', () => {
  const mine: Partial<Settings> = {
    mapStyle: 'flat', mapColors: 'own', mapOwn: { walls: '#112233', floor: '#445566', ceiling: '#000000', details: '#ffffff' }, mapLight: 0.3,
    gunSize: 0.8, gunSide: 'left', hitMark: 'ring', hitColor: '#00ff88', hitSound: 'bell', killVolume: 0.4, names: 'near', killFeed: 'off', lookUp: 'down',
    beamWidth: 0.6, beamGlow: 0.7, beamTime: 1.4, otherShots: 'less', killFx: 'less', push: 'off',
  };
  for (const [way, read] of ways) {
    const got = read({ ...DEFAULT_SETTINGS, ...mine });
    for (const [k, v] of Object.entries(mine)) assert.deepEqual(got[k as keyof Settings], v, `${way}: ${k}`);
  }
});

// As the game online writes them today, with everything moved away from where it comes.
const BEFORE = {
  sensitivity: 2.35, dpi: 1600, vertScale: 0.9, zoomSens: 1.2, rawInput: false, fov: 100, zoomFov: 40, viewmodelOffset: { x: 0.1, y: -0.05, z: 0.02 }, hideViewmodel: false, showHands: false, viewmodelMotion: 0.4,
  keybinds: { forward: 'KeyE', back: 'KeyD', left: 'KeyS', right: 'KeyF', jump: 'Mouse4', dash: 'KeyQ', zoom: 'KeyZ', scoreboard: 'Tab', chat: 'KeyT', taunt: 'KeyG', inspect: 'KeyV', restart: 'KeyR', fire: 'Mouse0', fireAlt: 'KeyK', boost: 'Mouse2', boostAlt: 'KeyL' },
  volume: 0.4, sfxVolume: 0.7, uiSounds: false, announcerVolume: 0.5, announcerEnabled: false, captions: true, showFps: true, showPing: false, fpsLimit: 144, resolutionScale: 0.8, lowSpec: true, plainWater: true, gfxAuto: false,
  bloom: false, bloomIntensity: 0.3, shadows: false, antialias: false, vignette: false, uiScale: 1.2, killBadge: 'low', hudTheme: 'own-1', hudThemes: [{ id: 'own-1', name: 'Mine', bg: '#101010', text: '#ffffff', mark: null, opacity: 60 }], showSpeed: true,
  crosshair: { style: 'dot', color: '#ffffff', size: 3, thickness: 3, gap: 1, dotSize: 2, outline: false, outlineThickness: 2, outlineColor: '#111111' },
  worldColor: '#ffeedd', worldBrightness: 0.35, enemyColor: '#00ff00', enemyBright: true, enemyOutline: false, enemyOutlineColor: '#00ff00', enemyOutlineWidth: 3, outlineOffered: true,
  reducedEffects: true, hideChat: true, holdToHop: false, gamesCorner: false, partingShots: false, playerName: 'Somebody', mapId: 'causeway', difficulty: 'hard', soloPlayers: 5,
};
test('settings saved before all this stay as they are, every key too', () => {
  for (const [way, read] of ways) {
    const got = read(BEFORE);
    for (const [k, v] of Object.entries(BEFORE)) {
      if (k === 'keybinds') for (const [a, key] of Object.entries(BEFORE.keybinds)) assert.equal(got.keybinds[a as keyof Settings['keybinds']], key, `${way}: key ${a}`);
      else assert.deepEqual(got[k as keyof Settings], v, `${way}: ${k}`);
    }
    assert.deepEqual(playOf(got), PLAY, `${way}: the gun, the hit and the screen as they were`);
    assert.equal(got.mapStyle, undefined, `${way}: maps stay painted`);
  }
});
