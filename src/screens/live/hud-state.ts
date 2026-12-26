// What the HUD shows, worked out from the state the game sends 20 times a
// second. Plain data in and out, so tests/hud-state.test.ts can hold it to the
// rules. MatchHud.tsx draws it.
import { botShortName } from '../../game/bot-name';
import { skinColorFor } from '../../game/character/skin';
import type { HudState, KillfeedEntry, PlayerScore } from '../../game/types';
import type { KillLine, NameSide } from '../../juice/hud/KillLines';
import { lookColor } from '../look';
import type { HillTagData } from '../match/HillTag';
import { overtimeNote, SIDES } from '../match/match-data';

export const TEAM_SLABS = ['#cf4a3a', '#3f78b8'] as const; // a robot in its team's color
export const TEAM_HUD = ['var(--hud-red)', 'var(--hud-blue)'] as const; // the same on the HUD, readable there
export const robotColor = (p: Pick<PlayerScore, 'name' | 'looks'>): string => lookColor({ color: skinColorFor(p.name), items: p.looks ?? {} });

// Top left: how you are doing. null: nobody to compare with (training, waiting
// alone, watching).
export type Doing = {
  place: number;
  kills: number;
  streak: number;
  rival: { id: string; name: string; kills: number; color: string; font?: string } | null;
  teams: [mine: number, theirs: number] | null;
  mySide: 0 | 1;
};
export function doing(h: Pick<HudState, 'scores' | 'mode' | 'teamScores' | 'localTeam' | 'currentStreak' | 'training' | 'spectator'>): Doing | null {
  const me = h.scores.find((p) => p.isLocal);
  if (!me || h.training || h.spectator || h.scores.length < 2) return null;
  const others = h.scores.filter((p) => p !== me);
  const ahead = others.filter((p) => p.frags > me.frags);
  // The next one ahead of you, or whoever is closest behind when you lead.
  const by = (a: PlayerScore, b: PlayerScore) => (ahead.length ? a.frags - b.frags : b.frags - a.frags);
  const r = [...(ahead.length ? ahead : others)].sort(by)[0];
  const mySide = h.localTeam === 1 ? 1 : 0;
  const teams = h.teamScores && h.localTeam !== null;
  return {
    place: 1 + ahead.length,
    kills: me.frags,
    streak: h.currentStreak,
    rival: r && { id: r.id, name: botShortName(r.name) ?? r.name, kills: r.frags, color: robotColor(r), font: r.nameFont },
    teams: teams ? [h.teamScores![mySide], h.teamScores![1 - mySide]] : null,
    mySide,
  };
}

// Under the clock, what stays until it is over.
export function standingNote(h: Pick<HudState, 'netStatus' | 'practice' | 'match' | 'scores' | 'teamScores' | 'localTeam' | 'mode'>): string | null {
  if (h.netStatus === 'connecting' || h.netStatus === 'closed' || h.netStatus === 'error') return 'Reconnecting';
  if (h.practice) return 'Waiting for players'; // bots until then
  if (!h.match?.overtime) return null;
  if (h.teamScores) {
    const mine = h.localTeam === 1 ? 1 : 0;
    return overtimeNote(h.teamScores[mine], [h.teamScores[1 - mine]], h.mode);
  }
  return overtimeNote(h.scores.find((p) => p.isLocal)?.frags ?? 0, h.scores.filter((p) => !p.isLocal).map((p) => p.frags), h.mode);
}
// And what is said once: "Match point". Medals have their badge, and a map its
// name on the loading screen.
// King of the Hill, beside the clock: whose it is, in which colors.
export function hillTag(h: Pick<HudState, 'hill' | 'scores' | 'localTeam'>): HillTagData | null {
  const s = h.hill;
  if (!s) return null;
  const by = h.scores.find((p) => p.id === s.by);
  const holder = s.team === 0 || s.team === 1 ? SIDES[s.team] : by ? (by.isLocal ? 'You' : botShortName(by.name) ?? by.name) : null;
  return { holder, color: s.color, rival: s.rival, contested: s.contested, seconds: s.secondsLeft };
}
// 'done' as soon as you stand on it.
export function hillHint(h: Pick<HudState, 'hill' | 'killcam' | 'vote' | 'matchOver'>): 'show' | 'done' | null {
  if (!h.hill || h.killcam || h.vote || h.matchOver) return null;
  return h.hill.here ? 'done' : 'show';
}
export const saidNote = (h: Pick<HudState, 'banner'>): string | null => (h.banner && !h.banner.quiet ? h.banner.title : null);

const side = (name: string, h: Pick<HudState, 'scores' | 'localTeam' | 'mode'>): NameSide | undefined => {
  const p = h.mode === 'tdm' || h.mode === 'hill' ? h.scores.find((s) => s.name === name) : undefined;
  return p && (p.team === 0 || p.team === 1) ? { color: TEAM_HUD[p.team], ours: p.team === h.localTeam && !p.isLocal } : undefined;
};
export function killLine(k: KillfeedEntry, h: Pick<HudState, 'scores' | 'localTeam' | 'mode'>): KillLine {
  const by = botShortName(k.killer);
  const to = botShortName(k.victim);
  return {
    id: k.id,
    by: by ?? k.killer,
    to: to ?? k.victim,
    byBot: by !== null,
    toBot: to !== null,
    head: k.special === 'headshot',
    mine: k.killerLocal,
    dead: !k.killerLocal && h.scores.some((p) => p.isLocal && p.name === k.victim),
    byFont: k.killerFont,
    toFont: k.victimFont,
    bySide: side(k.killer, h),
    toSide: side(k.victim, h),
  };
}

// What the captions show and a screen reader says.
export function spoken(h: Pick<HudState, 'matchOver' | 'warmupMsLeft' | 'banner'>): string {
  if (h.matchOver) return h.matchOver.won ? 'Victory' : 'Defeat';
  if (h.warmupMsLeft > 0) return 'Match starting';
  if (!h.banner) return '';
  return h.banner.subtitle ? `${h.banner.title}: ${h.banner.subtitle}` : h.banner.title;
}
