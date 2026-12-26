// The real Game class without a browser: enough of one to fire its gun and read
// the scoreboard it would draw. Everything it draws or plays goes nowhere.
import { registerHooks } from 'node:module';
import type { NetClient } from '../../src/game/net';
import type { PlayerScore } from '../../src/game/types';

// What only Vite can load: the baked lightmaps, the bundle's optional guns, file addresses.
registerHooks({
  resolve: (id, from, next) => (/^virtual:|\/custom\/load$|\?url$/.test(id) ? { url: 'data:text/javascript,export default {}', shortCircuit: true } : next(id, from)),
});
const { Game } = await import('../../src/game/game');
const { Railgun } = await import('../../src/game/weapon');
const { mapById } = await import('../../src/game/arena-map-data');
const THREE = await import('three');

// Answers anything with itself, and is nothing: a sound, an effect, a recorder.
const nowhere: any = new Proxy(() => {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : nowhere),
  apply: () => nowhere,
});

export type FakeBot = { state: { id: string; name: string; alive: boolean; pos: { x: number; y: number; z: number } } };
export type Screen = {
  /** One click, looking along -z (or straight up). */
  click(up?: boolean): void;
  /** Seconds go by for the gun. */
  wait(sec: number): void;
  bot(id: string, z: number): FakeBot;
  rows(): PlayerScore[];
  /** What the match reports at its end. */
  stats(): { shotsFired: number; shotsHit: number; kills: number };
  game: any;
};

export function screen(net: NetClient | null = null): Screen {
  const bots: FakeBot[] = [];
  const own: Record<string, unknown> = {
    net, practiceBots: false, spectator: false, training: false, trainingRange: null, challenge: false, ranked: false,
    bots: net ? null : { bots, hearShot() {} }, botFrags: new Map(), botDeathCounts: new Map(), botShotsHit: new Map(), botShotsFired: new Map(), streaks: new Map(), remotePlayers: new Map(),
    playerName: 'Me', playerFrags: 0, playerDeaths: 0, playerHeadshots: 0, playerShotsFired: 0, playerShotsHit: 0,
    localTeam: null, netMode: 'ffa', localHill: null, killcam: null, vote: null, matchOver: false, replay: null, reducedEffects: true, elapsed: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, onGround: true },
    seenEyeOk: false, viewmodelOffset: { x: 0, y: 0 }, localRespawnInvuln: 0, predictedHitMs: 0, lastShotMs: 0, nextEventId: 1,
    // An open field: nothing to hit but the bots.
    map: { ...mapById('reactor'), boxes: [] }, scene: new THREE.Scene(), weapon: new Railgun(), medals: { bestStreak: 0, currentStreak: 0, onKill: () => [] },
    emitHud() {}, pushKillfeed() {}, awardMedals() {}, checkMatchEnd() {}, railPassed() {}, localShotFacts: () => undefined, spawnKillEffect() {},
  };
  for (const k of ['tmpEuler']) own[k] = new THREE.Euler();
  for (const k of ['tmpForward', 'tmpRight', 'tmpUp', 'tmpBeamOrigin']) own[k] = new THREE.Vector3();
  const game: any = new Proxy(Object.create(Game.prototype, Object.fromEntries(Object.entries(own).map(([k, value]) => [k, { value, writable: true }]))), { get: (t, k, me) => (k in t ? Reflect.get(t, k, me) : nowhere) });
  return {
    game,
    click: (up = false) => game.handleFire({ yaw: 0, pitch: up ? Math.PI / 2 : 0 }),
    wait: (sec) => game.weapon.step(sec, game.scene),
    bot(id, z) {
      const pos = { x: 0, y: 0, z };
      const b = {
        state: { id, name: id, alive: true, pos },
        getTeam: () => null, centerY: () => 0.9, loadout: undefined,
        bounds: () => ({ min: { x: -0.4, y: 0, z: z - 0.4 }, max: { x: 0.4, y: 1.8, z: z + 0.4 } }),
        kill() { b.state.alive = false; },
      };
      bots.push(b);
      return b;
    },
    rows: () => game.scoreboard(),
    stats: () => game.collectStats(true),
  };
}
