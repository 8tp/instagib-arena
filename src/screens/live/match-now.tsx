// The running match as the board and the pause menu want it (MatchNow).
import { useMemo, useState, type CSSProperties } from 'react';
import { botShortName } from '../../game/bot-name';
import { bodyOf } from '../../game/bodies';
import { DEFAULT_NAME_COLOR, nameColorById } from '../../game/cosmetics';
import { skinColorFor } from '../../game/character/skin';
import type { PlayerScore } from '../../game/types';
import { shallowEqual, useHudSlice } from '../../hud-store';
import { NameBadges } from '../../ui/badges';
import { mapStill } from '../../ui/map-stills';
import { PlayerName } from '../../ui/PlayerName';
import type { RobotLook } from '../look';
import type { MatchNow, MatchPlayer, Side } from '../match/match-data';
import type { ModeId } from '../match/modes';
import { TEAM_SLABS } from './hud-state';

export type MatchInfo = {
  mapId: string | null;
  mapName: string;
  mode: ModeId;
  goal: number | null; // kills to win
};

// In a team match everybody wears their team's color, as the robots do.
export function lookOf(p: PlayerScore, team: Side | null): RobotLook {
  const items = { ...p.looks };
  if (team !== null) delete items.dye;
  return { color: team === null ? skinColorFor(p.name) : TEAM_SLABS[team], who: p.name, items, body: bodyOf(p.looks) };
}

function Label({ p }: { p: PlayerScore }) {
  const color = p.nameColor && p.nameColor !== DEFAULT_NAME_COLOR ? nameColorById(p.nameColor).color : undefined;
  return (
    <span className={color && 'm-own'} style={{ '--own': color } as CSSProperties}>
      <PlayerName name={botShortName(p.name) ?? p.name} font={p.nameFont} base='kit' weight={800} />
      {(p.admin || p.verified || p.aim === 'pad') && <span className='m-badges' style={{ marginLeft: '0.3em' }}><NameBadges admin={p.admin} verified={p.verified} aim={p.aim} /></span>}
    </span>
  );
}

type Kept = { of: string; look: RobotLook; label: React.ReactNode };
// `look` and `label` stay the same objects until something about them changes, so
// a row is only drawn again when its numbers do.
export function usePlayers(): readonly MatchPlayer[] {
  const h = useHudSlice((s) => ({ scores: s.scores, teams: s.teamScores !== null, online: s.netStatus !== 'off' && !s.practice }), shallowEqual);
  const [kept] = useState(() => new Map<string, Kept>());
  return useMemo(() => h.scores.map((p) => {
    const side: Side | null = h.teams && (p.team === 0 || p.team === 1) ? p.team : null;
    const of = JSON.stringify([p.name, side, p.looks, p.nameFont, p.nameColor, p.admin, p.verified, p.aim]);
    let k = kept.get(p.id);
    if (k?.of !== of) kept.set(p.id, (k = { of, look: lookOf(p, side), label: <Label p={p} /> }));
    return {
      id: p.id, name: botShortName(p.name) ?? p.name, label: k.label, look: k.look, me: p.isLocal, bot: p.bot || (!h.online && !p.isLocal), side,
      kills: p.frags, deaths: p.deaths, streak: p.isLocal ? p.bestStreak : null, accuracy: p.accuracy, ping: p.ping,
    };
  }), [h, kept]);
}

export function useMatchNow(info: MatchInfo, showPing: boolean): MatchNow {
  const players = usePlayers();
  const s = useHudSlice((h) => ({ left: h.match?.secondsLeft ?? null, overtime: h.match?.overtime ?? false, sides: h.teamScores, run: h.currentStreak, online: h.netStatus !== 'off' }), shallowEqual);
  return {
    map: { name: info.mapName, picture: info.mapId && mapStill(info.mapId, 'card') },
    mode: info.mode, goal: info.goal, secondsLeft: s.left, overtime: s.overtime,
    players, sides: s.sides, run: s.run, showPing: showPing && s.online,
  };
}
