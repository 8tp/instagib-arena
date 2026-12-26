// The settings page without a browser: every setting there is stands on it once, the search
// finds rows by what people say, the three looks and the reset touch only what they should,
// and a sensitivity from another game turns the view as far.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import type { Settings } from '../src/app-types';
import type { SettingsDeps } from '../src/screens/settings-rows';

// Pictures and styles are nothing here, and neither is what Vite tells the page.
registerHooks({
  resolve: (id, from, next) => (/^virtual:|\/custom\/load$|\.(css|webp|png|jpg|svg|woff2|mp3|ogg)$|\?(url|raw)$/.test(id) ? { url: 'data:text/javascript,export default ""', shortCircuit: true } : next(id, from)),
  load: (url, from, next) => {
    const got = next(url, from);
    const code = got.source && url.includes('/src/') ? String(got.source) : '';
    return code.includes('import.meta.env') ? { ...got, source: `import.meta.env ??= {};${code}` } : got;
  },
});
const { settingGroups, SETTINGS_TABS } = await import('../src/screens/settings-rows');
const { matches, textOf } = await import('../src/screens/settings-find');
const { DEFAULT_SETTINGS } = await import('../src/settings/codec');
const { PLAY } = await import('../src/settings/play');
const { LOOK_IDS, lookOf, withLook } = await import('../src/settings/looks');
const { fromGame, GAMES, inGame } = await import('../src/settings/other-games');
const { hubHere } = await import('../src/game/hub/here');
const { M_YAW_DEG, MAX_SENSITIVITY, MIN_SENSITIVITY } = await import('../src/game/constants');

const groupsOf = (settings: Settings = DEFAULT_SETTINGS) => settingGroups({ settings, onChange() {} } as unknown as SettingsDeps);
const rowsOf = (settings?: Settings) => groupsOf(settings).flatMap((g) => g.rows.map((r) => ({ ...r, tab: g.tab, text: textOf(SETTINGS_TABS.find((t) => t.id === g.tab)!.label, g, r) })));

const CROWDED: Settings = { ...DEFAULT_SETTINGS, mapStyle: 'flat', mapColors: 'own', lowSpec: true, gfxAuto: false };

test('every setting there is stands on the page', () => {
  const there = new Set<string>([DEFAULT_SETTINGS, CROWDED].flatMap((s) => rowsOf(s).flatMap((r) => r.keys ?? [])));
  const elsewhere = new Set([
    'botsEnabled', 'multiplayer', 'mapId', 'difficulty', // the Play page
    'killEffect', 'railColor', 'railgunFinish', 'hat', 'unusual', 'card', 'cardStats', 'emote', 'nameColor', 'spawnEffect', 'title', // the locker
    'playerName', // the account
    'gfxAuto', 'outlineOffered', 'hudThemes', 'serverUrl', // set by the game, by another row, or only while developing
    'showHands', // only where the game can show them
  ]);
  const missing = Object.keys({ ...DEFAULT_SETTINGS, ...PLAY }).filter((k) => !there.has(k) && !elsewhere.has(k));
  assert.deepEqual(missing, []);
});

test('where there is no games hall, the page does not mention it', () => {
  const ask = () => groupsOf().filter((g) => g.id === 'plaza').length + matches(rowsOf(), 'casino').length;
  assert.equal(ask(), 2);
  hubHere.noHall = true;
  assert.equal(ask(), 0);
  hubHere.noHall = false;
});

test('two rows of one page never have the same id', () => {
  for (const s of [DEFAULT_SETTINGS, CROWDED]) {
    const ids = rowsOf(s).map((r) => `${r.tab} ${r.id}`);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('the search finds rows by what people say', () => {
  const rows = rowsOf();
  const asks: [string, string][] = [
    ['lag', 'looks'], ['lag', 'lowSpec'], ['too bright', 'bloom'], ['too bright', 'mapColors'], ['cant see enemies', 'enemyBright'], ["can't see enemies", 'enemyOutline'],
    ['fov', 'fov'], ['hitmarker', 'hitMark'], ['hit sound', 'hitSound'], ['left handed', 'gunSide'], ['turn off the gun', 'hideViewmodel'], ['my mouse is too fast', 'sensitivity'],
    ['valorant', 'otherGame'], ['invert mouse', 'lookUp'], ['how do i mute chat', 'hideChat'], ['fast mode', 'lowSpec'], ['motion sick', 'reducedEffects'], ['colour', 'enemyColor'], ['killfeed', 'killFeed'], ['the', 'theme-window'],
  ];
  for (const [ask, id] of asks) {
    const found = matches(rows, ask).map((r) => r.id);
    assert.ok(found.includes(id), `"${ask}" finds ${found.join(', ') || 'nothing'}, not ${id}`);
    assert.ok(found.length <= 24, `"${ask}" finds ${found.length} rows`);
  }
  assert.deepEqual(matches(rows, 'cs').map((r) => r.id), ['otherGame']);
  for (const nothing of ['', '  ', 'xyzzy', 'how do i', '???']) assert.deepEqual(matches(rows, nothing), [], `"${nothing}"`);
});

test('the controller: found by what people say, and a setting that is back where it was is nothing to reset', () => {
  for (const [ask, id] of [['stick drift', 'pad-dead'], ['deadzone', 'pad-deadMove'], ['vibration', 'pad-rumble'], ['invert controller', 'pad-invert'], ['gyro', 'pad-gyro'], ['controller sensitivity', 'pad-turn']] as const) {
    const found = matches(rowsOf(), ask).map((r) => r.id);
    assert.ok(found.includes(id), `"${ask}" finds ${found.join(', ') || 'nothing'}, not ${id}`);
  }
  let now: Settings = DEFAULT_SETTINGS;
  const turn = () => {
    const row = settingGroups({ settings: now, onChange: (s: Settings) => { now = s; } } as unknown as SettingsDeps).flatMap((g) => g.rows).find((r) => r.id === 'pad-turn')!;
    return (row.node as { props: { value: number; onChange: (v: number) => void; onReset: () => void } }).props;
  };
  const { value } = turn();
  turn().onChange(value + 20);
  assert.deepEqual(now.pad, { by: { xbox: { turn: value + 20 } }, last: 'xbox' }); // for this kind of controller, and only what differs
  assert.equal(turn().value, value + 20);
  turn().onReset();
  assert.equal(now.pad, undefined);
});

test('a look is known again once picked, and leaves what is yours alone', () => {
  const mine: Settings = { ...DEFAULT_SETTINGS, sensitivity: 3.3, fov: 121, enemyBright: true, enemyColor: '#12ab34', mapColors: 'clay', mapLight: 0.2, gunSide: 'left', hitMark: 'ring', resolutionScale: 1.5, gfxAuto: false };
  assert.equal(lookOf(DEFAULT_SETTINGS), 'pretty');
  for (const id of LOOK_IDS) {
    const s = withLook(mine, id);
    assert.equal(lookOf(s), id);
    for (const k of ['sensitivity', 'fov', 'enemyBright', 'enemyColor', 'mapColors', 'mapLight', 'gunSide', 'hitMark', 'crosshair', 'keybinds'] as const) assert.deepEqual(s[k], mine[k], `${id}: ${k}`);
    for (const after of LOOK_IDS) assert.equal(lookOf(withLook(s, after)), after, `${after} after ${id}`);
  }
  assert.equal(lookOf({ ...withLook(mine, 'clean'), bloom: true }), null);
  assert.equal(withLook(mine, 'pretty').resolutionScale, 1.5);
  assert.ok(withLook(mine, 'fast').resolutionScale < 1);
});

test('a sensitivity from another game turns the view as far, and comes back the same', () => {
  for (const { id, turn } of GAMES) for (const there of [0.4, 1, 2.5]) {
    const here = fromGame(there, id);
    if (here <= MIN_SENSITIVITY || here >= MAX_SENSITIVITY) continue;
    assert.ok(Math.abs(here * M_YAW_DEG - there * turn) <= 0.0005 * M_YAW_DEG + 1e-9, `${id} ${there}`);
    assert.ok(Math.abs(inGame(here, id) - there) < 0.02, `${id} ${there} came back as ${inGame(here, id)}`);
  }
});
