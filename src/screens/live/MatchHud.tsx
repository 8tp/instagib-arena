// The HUD in the real game: the pieces of ../match/Hud and ../../juice/hud, each
// fed with just its part of the game's state. A push re-renders only what
// changed; what changes all the time (speed, FPS, a running clock) is written
// straight into the page. Nothing here runs per frame: the browser does the
// motion. Rules for what shows: hud-state.ts.
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CrosshairConfig, Settings } from '../../app-types';
import { DASH_COOLDOWN } from '../../game/constants';
import { shallowEqual, useHudLatched, useHudSlice, useHudStore, type HudSnapshot } from '../../hud-store';
import { KillLines, type KillLine } from '../../juice/hud/KillLines';
import { MatchFeedback } from '../../juice/hud/MatchFeedback';
import type { JuiceMode, MatchJuice, MatchState } from '../../juice/hud/match-juice';
import '../../kit';
import { calmly } from '../../juice/level';
import { Music } from '../../music/Music';
import { nameFit, useNameFace } from '../../ui/name-font';
import { slabColor } from '../look';
import { HillHint, HillPointer, HillTag } from '../match/HillTag';
import { PLAY } from '../../settings/play';
import { HudAim, HudClock, HudNote, type HitLook, type Run } from '../match/Hud';
import { doing, hillHint, hillTag, killLine, saidNote, spoken, standingNote, TEAM_HUD } from './hud-state';
import { KeyRow } from './KeyRow';
import { useText } from './live-text';

const TrainingHud = lazy(() => import('../../ui/training/TrainingHud')); // comes with the range

const TEXT = "'Sofia Sans Condensed', 'Arial Narrow', system-ui, sans-serif";

const Aim = memo(function Aim({ crosshair, shape, color, calm }: { crosshair: CrosshairConfig; shape: HitLook['shape']; color: string; calm: boolean }) {
  const s = useHudSlice((h) => ({ shot: h.railFireId, total: h.railCooldownTotal, cooling: h.railCooldown > 0, dash: h.dashId, dashing: h.dashCooldown > 0, boost: h.boostReady, hit: h.hitMarker && h.hitMarker.kind !== 'hit' ? h.hitMarker.id : 0 }), shallowEqual);
  const shotLate = useHudLatched(s.shot, (h) => (h.railCooldownTotal - h.railCooldown) * 1000);
  const dashLate = useHudLatched(s.dash, (h) => (DASH_COOLDOWN - h.dashCooldown) * 1000);
  const rail = useMemo<Run>(() => ({ id: s.shot, seconds: s.total, late: shotLate, off: !s.cooling }), [s.shot, s.total, shotLate, s.cooling]);
  const dash = useMemo<Run>(() => ({ id: s.dash, seconds: DASH_COOLDOWN, late: dashLate, off: !s.dashing }), [s.dash, dashLate, s.dashing]);
  const mark = useMemo(() => ({ shape, color }), [shape, color]);
  return <HudAim aim={{ crosshair, rail, dash, boost: s.boost, hit: s.hit, mark }} calm={calm} />;
});

// ── Top middle ──────────────────────────────────────────────────────────────
export const Clock = memo(function Clock() {
  const c = useHudSlice((s) => ({ seconds: s.match?.secondsLeft ?? null, overtime: s.match?.overtime ?? false }), shallowEqual);
  return <HudClock {...c} />;
});
// King of the Hill: whose it is and how long it stays, and which way it is.
export const Hill = memo(function Hill() {
  const t = useHudSlice(hillTag, shallowEqual);
  return t && <><HillTag {...t} /><HillPointer color={t.color} rival={t.rival} /></>;
});
// What to do there, until this browser's player has done it once.
const STOOD = 'instagib-hill-stood';
const Hint = memo(function Hint() {
  const [stood, setStood] = useState(() => {
    try {
      return localStorage.getItem(STOOD) !== null;
    } catch {
      return true; // nothing can be kept: better never than every time
    }
  });
  const now = useHudSlice(hillHint);
  if (now === 'done' && !stood) setStood(true);
  useEffect(() => {
    if (now !== 'done') return;
    try {
      localStorage.setItem(STOOD, '1');
    } catch { /* storage blocked */ }
  }, [now]);
  return !stood && now === 'show' && <HillHint />;
});

// Nobody can hit you yet. The line runs out with it.
const Shield = memo(function Shield() {
  const ms = useHudLatched(0, (s) => s.localInvulnMs);
  return (
    <div className='o-note is-shield' role='status'>
      <svg viewBox='0 0 16 18' aria-hidden='true'><path d='M8 0 16 3v6c0 4.5-3 7.5-8 9C3 16.5 0 13.5 0 9V3Z' /></svg>
      Spawn shield
      <i style={{ '--ms': `${ms}ms` } as CSSProperties} />
    </div>
  );
});
const Notes = memo(function Notes({ comes }: { comes: boolean }) {
  const stays = useHudSlice(standingNote) ?? (comes ? 'Waiting for opponent' : null);
  const said = useHudSlice(saidNote);
  const shield = useHudSlice((s) => s.netStatus !== 'off' && s.localInvulnMs > 0 && s.warmupMsLeft <= 0 && !s.killcam);
  return (
    <div className='o-notes'>
      {stays && <HudNote>{stays}</HudNote>}
      {shield && <Shield />}
      {!stays && !shield && said && <HudNote>{said}</HudNote>}
    </div>
  );
});

// 3, 2, 1, Fight!
const Count = memo(function Count() {
  const secs = useHudSlice((s) => {
    return s.warmupMsLeft > 0 && !s.vote && !s.matchOver && !s.killcam && !s.taunting ? Math.max(1, Math.ceil(s.warmupMsLeft / 1000)) : 0;
  });
  const [was, setWas] = useState(secs);
  const [fight, setFight] = useState(false);
  if (secs !== was) {
    setWas(secs);
    setFight(was > 0 && secs === 0);
  }
  if (!secs && !fight) return null;
  return <div key={secs} className={`o-count k-big ${secs ? '' : 'is-go'}`} onAnimationEnd={secs ? undefined : () => setFight(false)} aria-hidden='true'>{secs || 'Fight!'}</div>;
});

// ── Top left ────────────────────────────────────────────────────────────────
const heads = new Map<string, string>();
// The robot's head from the front, in its color, while there is no picture of it.
function headIn(color: string): string {
  let url = heads.get(color);
  if (!url) heads.set(color, (url = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 96"><path fill="${color}" d="M6 84 0 48Q2 2 52 0q50 2 52 48l-6 36q-2 12-16 12H22Q8 96 6 84z"/><rect x="6" y="36" width="92" height="32" rx="10" fill="#241630"/></svg>`)}`));
  return url;
}

// Your place, kills and streak, and everything a kill of yours sets off.
const Feedback = memo(function Feedback({ settings, goal, earns, mode }: { settings: Settings; goal: number | null; earns: boolean; mode: JuiceMode }) {
  const store = useHudStore();
  const h = useHudSlice((s) => ({ scores: s.scores, mode: s.mode, teamScores: s.teamScores, localTeam: s.localTeam, currentStreak: s.currentStreak, training: s.training !== null, spectator: s.spectator }), shallowEqual);
  const d = useMemo(() => doing({ ...h, training: h.training ? ({} as HudSnapshot['training']) : null }), [h]);
  const face = useNameFace(d?.rival?.font);
  const state = useMemo<MatchState | null>(() => d && {
    place: d.place, kills: d.kills, limit: goal, streak: d.streak,
    rival: d.rival && { name: d.rival.name, kills: d.rival.kills, head: headIn(slabColor(d.rival.color)), ...(face && { font: `"${face.family}", ${TEXT}`, fit: nameFit(face, d.rival.name, 800, TEXT) }) },
    teams: d.teams && [{ score: d.teams[0], color: TEAM_HUD[d.mySide] }, { score: d.teams[1], color: TEAM_HUD[1 - d.mySide] }],
  }, [d, goal, face]);

  // Straight from the push, so a kill never waits for React, and two pushes in
  // one tick are two kills.
  const juice = useRef<MatchJuice | null>(null);
  const pays = useRef(earns);
  useEffect(() => { pays.current = earns; }, [earns]);
  useEffect(() => {
    let kill = store.getSnapshot().killConfirm?.id ?? 0;
    let toast = Math.max(0, ...store.getSnapshot().toasts.map((t) => t.id));
    return store.subscribe(() => {
      const s = store.getSnapshot();
      const k = s.killConfirm;
      const fresh = k !== null && k.id !== kill;
      const medals = s.toasts.filter((t) => t.id > toast).flatMap((t) => t.medal ?? []);
      if (!fresh && !medals.length) return;
      toast = Math.max(toast, ...s.toasts.map((t) => t.id));
      if (fresh) kill = k.id;
      const paid = fresh && pays.current && !s.training && !s.practice;
      juice.current?.kill({ xp: paid ? k.xp : undefined, twice: paid ? k.twice : undefined, medals });
    });
  }, [store]);
  return <MatchFeedback state={state} badges={settings.killBadge ?? 'top'} mode={mode} onReady={useCallback((j: MatchJuice | null) => { juice.current = j; }, [])} />;
});

// ── Top right ───────────────────────────────────────────────────────────────
export const Kills = memo(function Kills({ calm }: { calm: boolean }) {
  const store = useHudStore();
  const feed = useHudSlice((s) => s.killfeed);
  // A line is worked out once: who was on whose side is what counted then.
  const [known] = useState(() => new Map<number, KillLine>());
  const lines = useMemo(() => {
    const now = feed.slice(0, 4).map((k) => known.get(k.id) ?? killLine(k, store.getSnapshot()));
    known.clear();
    for (const l of now) known.set(l.id, l);
    return now;
  }, [feed, known, store]);
  return <KillLines lines={lines} calm={calm} />;
});

// ── The rest ────────────────────────────────────────────────────────────────
const speedText = (s: HudSnapshot) => s.raw.speed.toFixed(1);
const Speed = memo(function Speed() {
  return <div className='o-speed k-big'><span ref={useText<HTMLSpanElement>(speedText)} /><small>m/s</small></div>;
});
const fpsText = (s: HudSnapshot) => `${Math.round(s.fps)} FPS${s.netStatus === 'open' ? `  ${Math.round(s.netRttMs)} ms` : ''}`;
const Fps = memo(function Fps() {
  return <div ref={useText<HTMLDivElement>(fpsText)} className='o-fps' />;
});
const Hurt = memo(function Hurt() {
  const id = useHudSlice((s) => (s.damageFlash > 0 ? s.damageId : 0));
  return id ? <i key={id} className='o-hurt' /> : null;
});
const Captions = memo(function Captions({ shown }: { shown: boolean }) {
  const text = useHudSlice(spoken);
  return (
    <>
      {/* Always there: this is what a screen reader says. */}
      <div aria-live='assertive' aria-atomic='true' className='sr-only'>{text}</div>
      {shown && text && <div key={text} className='o-caption' aria-hidden='true'>{text}</div>}
    </>
  );
});

export function MatchHud({ settings, goal, earns, comes = false, covered = false, open = false, keys = null }: {
  settings: Settings;
  goal: number | null; // kills to win
  earns: boolean; // kills pay XP here: someone the server knows, in a match that counts
  comes?: boolean; // the other one of a match for two isn't here yet
  covered?: boolean; // the pause menu is over it
  open?: boolean; // the loading screen is gone
  keys?: 'show' | 'count' | null; // the key row (KeyRow.tsx)
}) {
  const playing = useHudSlice((s) => s.killcam === null);
  const range = useHudSlice((s) => s.training !== null);
  const plaza = useHudSlice((s) => s.hub !== null); // no clock, no kills
  const board = useHudSlice((s) => s.showScoreboard); // it says the same, larger
  const calm = calmly(settings.reducedEffects);
  const mode: JuiceMode = calm ? 'calm' : settings.lowSpec ? 'low' : 'full';
  const k = settings.uiScale || 1;
  // The "HUD size" setting: laid out in a smaller window, then blown up to this
  // one, so what stands in a corner stays there.
  const css = k === 1 ? undefined : { width: `${100 / k}%`, height: `${100 / k}%`, transform: `scale(${k})` };
  return (
    <div className='k is-match o-root' style={css} data-calm={calm ? '' : undefined}>
      <div className='o-hud' style={covered || board ? { visibility: 'hidden' } : undefined}>
        <i className='o-shade is-left' />
        <i className='o-shade is-right' />
        <Hurt />
        {!plaza && <><Clock /><Hill /></>}
        {!plaza && settings.killFeed !== 'off' && <Kills calm={calm} />}
        {range && <Suspense fallback={null}><TrainingHud settings={settings} /></Suspense>}
        <Notes comes={comes} />
        {!plaza && <><Feedback settings={settings} goal={goal} earns={earns} mode={mode} /><Count /></>}
        {playing && !plaza && <Hint />}
        {playing && <Aim crosshair={settings.crosshair} shape={settings.hitMark ?? PLAY.hitMark} color={settings.hitColor ?? PLAY.hitColor} calm={calm} />}
        {playing && (settings.showSpeed || range) && <Speed />}
        {settings.showFps && <Fps />}
        {playing && <Music title reduced={settings.reducedEffects} />}
        {keys && <KeyRow keys={settings.keybinds} open={open} count={keys === 'count'} />}
      </div>
      <Captions shown={settings.captions} />
    </div>
  );
}
