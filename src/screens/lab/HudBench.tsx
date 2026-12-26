// ?uilab=hudbench: the match HUD on its own, fed the same made-up match every
// time, 20 states a second as the game sends them. For measuring what the HUD
// costs and for looking at it with real data, without a game.
// &teams &training &alone &overtime &quiet (nobody kills)
import { useEffect, useMemo, useState } from 'react';
import type { Settings } from '../../app-types';
import { HudStore } from '../../hud-store';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import type { HudState, KillConfirm, Medal, PlayerScore } from '../../game/types';
import { MEDAL_LABELS } from '../../game/medals';
import { BenchHud } from './bench-hud';

const NAMES = ['biscuit', 'mossy', 'Juniper', 'BOT Vex', 'Ozzy B', 'plumtree', 'BOT Kettle', 'dot'];
const FONTS = [undefined, 'namefont.block', 'namefont.script', undefined, 'namefont.serif', 'namefont.round', undefined, 'namefont.pixel'];
const HZ = 20;
// A person's seed: the same numbers every run.
const dice = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

export const BASE: HudState = {
  frags: 0, railCooldown: 0, railCooldownTotal: 1.2, dashCooldown: 0, airJumpsLeft: 1, boostReady: false, speed: 0, locked: true, currentStreak: 0, bestStreak: 0, fps: 60,
  scores: [], killfeed: [], toasts: [], banner: null, mapId: 'causeway', netJoined: true, mapSwitchId: 0, hitMarker: null, killConfirm: null, killFlash: null, damageFlash: 0,
  killcam: null, taunting: false, showScoreboard: false, matchOver: null, netStatus: 'open', netPeers: 7, practice: false, netRttMs: 41, warmupMsLeft: 0, localInvulnMs: 0,
  vote: null, mode: 'ffa', localTeam: null, teamScores: null, match: null, hill: null, training: null, pom: null, chat: { open: false, lines: [] }, netDebug: null, spectator: null, hub: null,
};

type Kill = { by: number; to: number; medals: Medal[] };
export function match(q: URLSearchParams): (tick: number) => HudState {
  const rnd = dice();
  const teams = q.has('teams');
  const kills = NAMES.map((_, i) => (q.has('overtime') ? 24 : 12 - i));
  const deaths = NAMES.map(() => 5);
  let streak = 0;
  let id = 1;
  let fired = -99;
  let dashed = -99;
  let feed: HudState['killfeed'] = [];
  let toasts: HudState['toasts'] = [];
  let banner: HudState['banner'] = null;
  let hit: HudState['hitMarker'] = null;
  let confirm: KillConfirm | null = null;
  let flash: HudState['killFlash'] = null;
  const warm = q.has('warm') ? 4 * HZ : 0;
  const shield = warm + 2 * HZ;
  const kill = ({ by, to, medals }: Kill) => {
    kills[by]++;
    deaths[to]++;
    const head = medals.includes('headshot');
    feed = [{ id: id++, killer: NAMES[by], killerLocal: by === 0, victim: NAMES[to], killerFont: FONTS[by], victimFont: FONTS[to], weapon: 'rail' as const, special: head ? 'headshot' as const : null, remaining: 5, total: 5 }, ...feed].slice(0, 5);
    if (to === 0) streak = 0;
    if (by !== 0) return;
    streak++;
    toasts = [...medals.map((m) => ({ id: id++, medal: m, title: MEDAL_LABELS[m].title, subtitle: MEDAL_LABELS[m].subtitle, tier: MEDAL_LABELS[m].tier, remaining: 2.6, total: 2.6 })), ...toasts].slice(0, 4);
    const big = medals.find((m) => m !== 'headshot' && m !== 'mid-air');
    if (big) banner = { id: id++, tier: MEDAL_LABELS[big].tier, title: MEDAL_LABELS[big].title, subtitle: MEDAL_LABELS[big].subtitle, remaining: 2, total: 2, quiet: true };
    hit = { id: id++, kind: head ? 'headshot' : 'kill', remaining: 0.4, total: 0.4 };
    flash = { id: id++, headshot: head, remaining: 0.3, total: 0.3 };
    confirm = { id: id++, victimName: NAMES[to], headshot: head, remaining: 1.6, total: 1.6, xp: [{ why: 'kill', xp: 10 }, ...medals.map((m) => ({ why: m, xp: 5 }))] };
  };
  const age = <T extends { remaining: number }>(x: T | null): T | null => (x && x.remaining > 1 / HZ ? { ...x, remaining: x.remaining - 1 / HZ } : null);
  let speed = 8;
  return (tick) => {
    const t = tick - warm;
    feed = feed.flatMap((k) => age(k) ?? []);
    toasts = toasts.flatMap((k) => age(k) ?? []);
    banner = age(banner);
    hit = age(hit);
    flash = age(flash);
    confirm = age(confirm);
    speed = Math.max(0, Math.min(19, speed + (rnd() - 0.5) * 2));
    if (t > 0 && !q.has('quiet')) {
      if (t % 34 === 0) fired = tick; // a shot every 1.7 s, every other one a kill
      if (t % 68 === 0) kill({ by: 0, to: 1 + Math.floor(rnd() * 7), medals: (['headshot'] as Medal[]).slice(0, t % 3 ? 0 : 1).concat(t % 272 === 0 ? ['double-kill'] : [], streak === 4 ? ['killing-spree'] : []) });
      if (t % 26 === 0) { const by = 1 + Math.floor(rnd() * 7); kill({ by, to: 1 + ((by + 2) % 7), medals: [] }); }
      if (t % 61 === 0) dashed = tick;
      if (t % 700 === 0) kill({ by: 1, to: 0, medals: [] });
    }
    const scores: PlayerScore[] = NAMES.map((name, i) => ({ id: `p${i}`, name, isLocal: i === 0, frags: kills[i], deaths: deaths[i], bestStreak: 0, currentStreak: i ? 0 : streak, accuracy: 30, team: teams ? i % 2 : null, nameFont: FONTS[i], bot: name.startsWith('BOT') }))
      .slice(0, q.has('alone') ? 1 : 8).sort((a, b) => b.frags - a.frags || a.deaths - b.deaths);
    const total = (s: number) => kills.reduce((a, k, i) => a + (i % 2 === s ? k : 0), 0);
    const left = 252 - Math.floor(Math.max(0, t) / HZ);
    return {
      ...BASE, scores, killfeed: feed.map((k) => ({ ...k })), toasts: toasts.map((k) => ({ ...k })), banner, hitMarker: hit, killFlash: flash, killConfirm: confirm,
      frags: kills[0], currentStreak: streak, speed, fps: 58 + Math.round(rnd() * 4), boostReady: t % 40 < 9,
      railCooldown: Math.max(0, 1.2 - (tick - fired) / HZ), dashCooldown: Math.max(0, 2.5 - (tick - dashed) / HZ),
      warmupMsLeft: Math.max(0, (warm - tick) * 50), localInvulnMs: tick < warm ? 0 : Math.max(0, (shield - tick) * 50),
      mode: teams ? 'tdm' : 'ffa', localTeam: teams ? 0 : null, teamScores: teams ? [total(0), total(1)] : null,
      match: q.has('training') ? null : { limit: teams ? 60 : 25, secondsLeft: q.has('overtime') ? 0 : left, overtime: q.has('overtime') },
      training: q.has('training') ? { weekly: null, drill: 'flick', phase: 'live', left: 20, time: 20 - ((tick / HZ) % 20), score: streak, against: null, level: 5, best: null, split: null, down: false, list: false, bests: {}, result: null, miss: null, free: { robots: 3, moves: 'strafe', shoot: false, fast: false }, first: null } : null,
    };
  };
}

export default function HudBench() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  const [store] = useState(() => new HudStore(BASE));
  const settings = useMemo<Settings>(() => ({ ...DEFAULT_SETTINGS, showFps: q.has('fps'), captions: q.has('captions'), reducedEffects: q.has('calm'), lowSpec: q.has('low'), uiScale: Number(q.get('scale') ?? 1), showSpeed: q.has('speed'), playerName: NAMES[0] }), [q]);
  useEffect(() => {
    const next = match(q);
    const began = performance.now();
    let tick = 0;
    // As the game does it: from the frame, each time 50 ms are over.
    let raf = 0;
    const cost: number[] = [];
    const loop = () => {
      while (tick < (performance.now() - began) / (1000 / HZ)) {
        const s = next(tick++);
        const a = performance.now();
        store.push(s);
        cost.push(performance.now() - a);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    (window as unknown as { __bench: unknown }).__bench = { cost, store };
    return () => cancelAnimationFrame(raf);
  }, [q, store]);
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#56606e' }}>
      <BenchHud store={store} settings={settings} info={{ fragLimit: q.has('teams') ? 60 : 25 }} />
    </div>
  );
}
