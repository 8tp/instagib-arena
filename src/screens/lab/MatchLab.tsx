import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_KEYBINDS } from '../../game/constants';
import { NowPlayingView } from '../../music/NowPlaying';
import { mapStill } from '../../ui/map-stills';
import { slabColor, type RobotLook } from '../look';
import type { MatchNow, MatchPlayer, Side } from '../match/match-data';
import { MatchMenu, type PauseMenu } from '../match/MatchMenu';
import { StageView } from '../StageView';
import behind from './match/match.webp';
import { nameFace, useNameFaces } from './name-face';
import { LOOKS, YOU } from './sample';

const CARDS = import.meta.glob('./match/card-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const TEAM = ['#cf4a3a', '#3f78b8'];

type Line = [name: string, look: RobotLook, card: string, font: string, color: string, kills: number, deaths: number, accuracy: number | null, streak: number, ping: number];
const LINES: Line[] = [
  ['mossy', LOOKS.mossy, 'mossy', 'block', '', 19, 8, 52, 9, 24],
  ['biscuit', YOU, 'you', 'round', '#c4f25a', 17, 9, 47, 6, 18],
  ['Ozzy B', LOOKS['Ozzy B'], 'ozzy', 'serif', '#c79bff', 14, 11, 41, 5, 62],
  ['plumtree', LOOKS.plumtree, 'plum', 'round', '', 11, 10, 38, 4, 31],
  ['Juniper', LOOKS.Juniper, 'juniper', 'script', '', 9, 12, 33, 3, 45],
  ['Kettle', LOOKS.Kettle, 'kettle', 'wide', '#ffc71f', 7, 14, 29, 3, 88],
  ['sir_reginald', LOOKS.sir_reginald, 'reg', 'narrow', '', 6, 13, 31, 2, 40],
  ['dot', LOOKS.dot, 'dot', 'pixel', '', 2, 16, null, 1, 140],
];
const MORE = ['TheLongestNameEver20', 'pancake', 'nine_lives', 'Rolo', 'Hatch', 'zed', 'moonmilk', 'Tuesday'];

// ?uilab=match is the pause menu. &tab: only the board. &teams &many=12|16 &duel
// &bots &ranked &training &overtime &lead
export default function MatchLab() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  useNameFaces();
  const [left, setLeft] = useState(161);
  const [paused, setPaused] = useState(!q.has('tab'));
  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    const t = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, []);

  const teams = q.has('teams');
  const players = useMemo(() => {
    let lines = LINES;
    if (q.has('duel') || q.has('ranked')) lines = LINES.slice(0, 2);
    const many = Number(q.get('many') ?? 0);
    const extra = Array.from({ length: Math.max(0, many - lines.length) }, (_, i): Line => [MORE[i % MORE.length], LINES[(i * 3) % 8][1], '', '', '', Math.max(0, 5 - i), 9 + i, 20 + i, 1, 50 + 9 * i]);
    return [...lines, ...extra].map(([name, look, card, font, color, kills, deaths, accuracy, streak, ping], i): MatchPlayer => {
      const me = name === 'biscuit';
      const side: Side = me || i > 2 && i % 2 === 1 || name === 'sir_reginald' ? 0 : 1;
      const bot = q.has('bots') && !me;
      const art = CARDS[`./match/card-${card}.webp`];
      return {
        id: `${name}${i}`, name, me, bot, kills: me && q.has('lead') ? 21 : kills, deaths, accuracy, streak, ping: bot ? null : ping,
        side: teams ? side : null,
        look: teams ? { ...look, color: TEAM[side] } : look,
        label: bot ? undefined : <span style={{ ...nameFace(font), color: color || undefined }}>{name}</span>,
        card: art && !bot ? <img src={art} alt='' /> : undefined,
      };
    });
  }, [q, teams]);

  const match: MatchNow = {
    map: { name: 'Cul-de-sac', picture: mapStill('nuketown', 'card') },
    mode: teams ? 'teams' : q.has('ranked') ? 'ranked' : q.has('duel') ? 'duel' : q.has('training') ? 'training' : 'ffa',
    goal: q.has('training') ? null : teams ? 40 : 25,
    secondsLeft: q.has('training') ? null : left,
    overtime: q.has('overtime'),
    players: q.has('training') ? players.filter((p) => p.me) : players,
    sides: teams ? [31, 28] : null,
    run: 4,
    showPing: !q.has('noping'),
  };
  const pause: PauseMenu = {
    onResume: () => setPaused(false),
    onSettings: () => window.location.assign('?uilab=settings&over'),
    onInvite: q.has('bots') ? undefined : () => undefined,
    onLeave: () => window.location.assign('?uilab=home'),
    askLeave: q.has('ranked') ? 'You lose the match' : undefined,
    keys: { ...DEFAULT_KEYBINDS },
  };
  return (
    <>
      <StageView place='street' you={null} stand={null} live={!q.has('still')} plain />
      <img src={q.get('behind') ? (mapStill(q.get('behind') ?? '') ?? behind) : behind} alt='' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      <MatchMenu match={match} pause={paused ? pause : undefined} music={<NowPlayingView name='Loose Bolts' on still={q.has('still')} />} />
    </>
  );
}
